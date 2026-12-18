import { route, send, HttpError } from './_lib/http.js';
import { BUCKETS } from './_lib/rateLimit.js';
import { getStore } from './_lib/store.js';
import { toRosterEntry } from './roster.js';
import {
  supabaseDb, resolveDeck, cleanName, verifyWallet, seatOf, isUuid, publicView, judge, newToken, newCode, sha256,
  NET_VERSION, type MatchRow, type Db,
} from './_lib/online.js';
import { randomBytes, randomInt } from 'node:crypto';
import { STARTERS } from '../src/game/starters.js';
import type { RosterEntry } from '../src/game/characterConfig.js';
import { validInputShape, type NetInput } from '../src/net/replay.js';

// POST /api/online {op, ...}
//   quick | invite {name, deck, wallet?}      -> {match, token}
//   join {code, name, deck, wallet?}           -> {match, token}
//   state {id, token}                          -> {match}            (also "I'm still here")
//   input {id, token, cmds:[{seq,tick,h,x,y}]} -> {stored}
//   inputs {id, token}                         -> {inputs}           (resync after a dropped message)
//   finish {id, token, hash, tick}             -> {match} | {pending}
//   leave {id, token} | claim {id, token}      -> {match}            (forfeit / opponent disappeared)
//   cancel {id, token}                         -> {ok}
const OPPONENT_GONE_MS = 20_000;
const REPORT_WAIT_MS = 15_000;

export default route({ methods: ['POST'], bucket: BUCKETS.online, maxBody: 8_000 }, async ({ res, env, body }) => {
  const db = supabaseDb(env);
  if (!db) throw new HttpError(503, 'not_configured', 'Online battles are not switched on yet.');
  const op = String(body.op || '');
  const store = getStore(env);
  const lookupToken = async (mint: string): Promise<RosterEntry | null> => {
    if (!store || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return null;
    const row = await store.getCharacterByMint(mint);
    return row && row.status === 'verified' ? toRosterEntry(row) : null;
  };

  if (op === 'quick' || op === 'invite' || op === 'join') {
    if (body.version !== NET_VERSION) throw new HttpError(409, 'version', 'A new version of the game is out. Refresh the page to play online.');
    const deck = await resolveDeck(body.deck, lookupToken);
    const name = cleanName(body.name);
    const wallet = verifyWallet(body.wallet);
    const token = newToken();
    const th = sha256(token);
    const seed = randomInt(1, 1_000_000_000);
    const channel = randomBytes(12).toString('base64url');
    let r: { id?: string; seat?: number; error?: string };
    if (op === 'quick') {
      db.rpc('mm_expire', {}).catch(() => {});
      r = await db.rpc('mm_quick', { p_seed: seed, p_channel: channel, p_balance: NET_VERSION, p_token_hash: th, p_name: name, p_deck: deck.ids, p_wallet: wallet });
    } else if (op === 'invite') {
      r = await createWithCode(db, { p_mode: 'invite', p_seed: seed, p_channel: channel, p_balance: NET_VERSION, p_token_hash: th, p_name: name, p_deck: deck.ids, p_wallet: wallet });
    } else {
      const code = String(body.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!/^[A-Z2-9]{6}$/.test(code)) throw new HttpError(400, 'code', 'That invite code is not valid.');
      r = await db.rpc('mm_join', { p_code: code, p_token_hash: th, p_name: name, p_deck: deck.ids, p_wallet: wallet });
      if (r.error === 'not_found') throw new HttpError(404, 'code', 'No battle found for that invite. It may have expired.');
      if (r.error === 'taken') throw new HttpError(409, 'code', 'Someone already joined that battle.');
      if (r.error === 'self') throw new HttpError(409, 'code', 'That is your own invite. Send the link to a friend.');
    }
    const m = await getMatch(db, r.id!, r.seat as 0 | 1);
    if (m.balance_version !== NET_VERSION) throw new HttpError(409, 'version', 'Your opponent is on another version of the game.');
    return send(res, 200, { match: publicView(m, r.seat as 0 | 1), token });
  }

  if (!isUuid(body.id)) throw new HttpError(400, 'id', 'Missing match id.');
  const peek = await getMatch(db, body.id, -1);
  const seat = seatOf(peek, body.token);

  switch (op) {
    case 'state': {
      const m = await getMatch(db, body.id, seat);
      return send(res, 200, { match: publicView(m, seat) });
    }
    case 'cancel': {
      await db.rpc('mm_cancel', { p_id: body.id });
      return send(res, 200, { ok: true });
    }
    case 'input': {
      if (peek.status !== 'active') throw new HttpError(409, 'status', 'This battle is over.');
      const cmds = Array.isArray(body.cmds) ? body.cmds.slice(0, 20) : [];
      if (!cmds.length || !cmds.every(validInputShape)) throw new HttpError(400, 'cmds', 'Invalid move.');
      const clean = cmds.map((c: NetInput) => ({ seq: c.seq, tick: c.tick, h: c.h, x: c.x, y: c.y }));
      const n = await db.rpc<number>('mm_add_inputs', { p_id: body.id, p_seat: seat, p_cmds: clean });
      if (n === -2) throw new HttpError(429, 'too_many', 'Too many moves in one battle.');
      return send(res, 200, { stored: n });
    }
    case 'inputs': {
      const list = await db.rpc<NetInput[]>('mm_inputs', { p_id: body.id });
      return send(res, 200, { inputs: list });
    }
    case 'finish': {
      if (typeof body.hash !== 'string' || !/^[0-9a-f]{8}$/.test(body.hash) || !Number.isInteger(body.tick)) throw new HttpError(400, 'report', 'Invalid result report.');
      if (peek.status === 'active') await db.rpc('mm_report', { p_id: body.id, p_seat: seat, p_report: { hash: body.hash, tick: body.tick, at: new Date().toISOString() } });
      const m = await getMatch(db, body.id, seat);
      if (m.status !== 'active') return send(res, 200, { match: publicView(m, seat) });
      const other = (seat === 0 ? m.p1_report : m.p0_report);
      const otherSeen = Date.parse((seat === 0 ? m.p1_seen : m.p0_seen) || m.created_at);
      const mine = (seat === 0 ? m.p0_report : m.p1_report)!;
      const now = Date.parse(m.now);
      const ready = !!other || now - otherSeen > OPPONENT_GONE_MS || now - Date.parse(mine.at) > REPORT_WAIT_MS;
      if (!ready) return send(res, 200, { pending: true });
      return send(res, 200, { match: publicView(await finalize(db, m, lookupToken), seat) });
    }
    case 'leave':
    case 'claim': {
      if (peek.status === 'waiting') { await db.rpc('mm_cancel', { p_id: body.id }); return send(res, 200, { ok: true }); }
      const m = await getMatch(db, body.id, seat);
      if (m.status !== 'active') return send(res, 200, { match: publicView(m, seat) });
      if (op === 'claim') {
        const otherSeen = Date.parse((seat === 0 ? m.p1_seen : m.p0_seen) || m.created_at);
        if (Date.parse(m.now) - otherSeen < OPPONENT_GONE_MS) throw new HttpError(409, 'still_here', 'Your opponent is still connected.');
      }
      const loser = (op === 'leave' ? seat : (seat === 0 ? 1 : 0)) as 0 | 1;
      return send(res, 200, { match: publicView(await finalize(db, m, lookupToken, { loser, reason: op === 'leave' ? 'forfeit' : 'left' }), seat) });
    }
    default:
      throw new HttpError(400, 'op', 'Unknown request.');
  }
});

async function getMatch(db: Db, id: string, seat: number): Promise<MatchRow> {
  const m = await db.rpc<MatchRow | null>('mm_get', { p_id: id, p_seat: seat });
  if (!m) throw new HttpError(404, 'not_found', 'Battle not found.');
  return m;
}

async function createWithCode(db: Db, args: Record<string, unknown>) {
  for (let i = 0; i < 5; i++) {
    try { return await db.rpc('mm_create', { ...args, p_code: newCode() }); } catch (e) { if (!/duplicate|23505/.test(String(e))) throw e; }
  }
  throw new HttpError(503, 'busy', 'Could not create an invite right now. Try again.');
}

async function finalize(db: Db, m: MatchRow, lookupToken: (mint: string) => Promise<RosterEntry | null>, forfeit?: { loser: 0 | 1; reason: 'forfeit' | 'left' }): Promise<MatchRow> {
  const byId = new Map(STARTERS.map((e) => [e.config.id, e] as const));
  const toEntries = async (ids: string[]) => Promise.all(ids.map(async (id) => byId.get(id) ?? (await lookupToken(id.slice(4)))!));
  const decks = [await toEntries(m.p0_deck), await toEntries(m.p1_deck!)] as [RosterEntry[], RosterEntry[]];
  if (decks.some((d) => d.some((e) => !e))) throw new HttpError(500, 'deck', 'A character in this battle is no longer available.');
  const inputs = await db.rpc<NetInput[]>('mm_inputs', { p_id: m.id });
  const v = judge(m, decks, inputs, forfeit);
  await db.rpc('mm_finalize', { p_id: m.id, p_status: v.status, p_result: v.result, p_deploy: v.deployments, p_replay_hash: v.replayHash });
  return getMatch(db, m.id, -1);
}
