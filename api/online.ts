import { route, send, HttpError, clientIp } from './_lib/http.js';
import { BUCKETS, takeToken } from './_lib/rateLimit.js';
import { getStore } from './_lib/store.js';
import { toRosterEntry } from './roster.js';
import {
  supabaseDb, resolveDeck, cleanName, verifyWallet, seatOf, isUuid, publicView, judge, forfeit, elapsedTicks, newToken, newCode, sha256,
  NET_VERSION, type MatchRow, type Db, type Verdict,
} from './_lib/online.js';
import { randomBytes, randomInt } from 'node:crypto';
import { STARTERS } from '../src/game/starters.js';
import type { RosterEntry } from '../src/game/characterConfig.js';
import { quantize, SERVER_LEAD, MAX_TICKS, ARENA_W, ARENA_H, type NetInput } from '../src/net/replay.js';

// POST /api/online {op, ...}
//   quick | invite {name, deck, wallet?}      -> {match, token}
//   join {code, name, deck, wallet?}           -> {match, token}
//   state {id, token}                          -> {match}            (also "I'm still here")
//   input {id, token, seq, h, x, y}           -> {tick}             (the server decides when the move lands)
//   inputs {id, token}                         -> {inputs}           (resync after a dropped message)
//   finish {id, token, hash, tick}             -> {match} | {pending} (result = server replay of its own log)
//   leave {id, token} | claim {id, token}      -> {match}            (forfeit / opponent disappeared)
//   cancel {id, token}                         -> {ok}
const OPPONENT_GONE_MS = 40_000;

export default route({ methods: ['POST'], bucket: BUCKETS.online, maxBody: 4_000 }, async ({ req, res, env, body }) => {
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
    if (!(await takeToken(env, `matchmake:${clientIp(req)}`, BUCKETS.matchmake))) throw new HttpError(429, 'rate_limited', 'Too many battle requests. Wait a minute and try again.');
    if (body.version !== NET_VERSION) throw new HttpError(409, 'version', 'A new version of the game is out. Refresh the page to play online.');
    const deck = await resolveDeck(body.deck, lookupToken);
    const name = cleanName(body.name);
    const site = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const wallet = verifyWallet(body.wallet, site);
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
      let m = await getMatch(db, body.id, seat);
      // abandoned (both gone, or nobody asked for the result): settle it from the log
      if (m.status === 'active' && elapsedTicks(m) > MAX_TICKS + SERVER_LEAD + 40) m = await settle(db, m, lookupToken) ?? m;
      return send(res, 200, { match: publicView(m, seat) });
    }
    case 'cancel': {
      await db.rpc('mm_cancel', { p_id: body.id });
      return send(res, 200, { ok: true });
    }
    case 'input': {
      const { seq, h, x, y } = body;
      if (!Number.isInteger(seq) || seq < 1 || seq > 2000 || !Number.isInteger(h) || h < 0 || h > 3
        || typeof x !== 'number' || typeof y !== 'number' || x < 0 || x > ARENA_W || y < 0 || y > ARENA_H || quantize(x) !== x || quantize(y) !== y) {
        throw new HttpError(400, 'move', 'Invalid move.');
      }
      const r = await db.rpc<{ tick?: number; error?: string }>('mm_add_input', { p_id: body.id, p_seat: seat, p_seq: seq, p_h: h, p_x: x, p_y: y, p_lead: SERVER_LEAD, p_max_tick: MAX_TICKS });
      if (r.error === 'not_active') throw new HttpError(409, 'status', 'This battle is over.');
      if (r.error === 'too_many') throw new HttpError(429, 'too_many', 'Too many moves in one battle.');
      if (r.error === 'too_late') throw new HttpError(409, 'too_late', 'The battle is ending.');
      return send(res, 200, { tick: r.tick });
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
      // replaying costs CPU: only once the server clock is past the end this player reports (+ the move lead)
      if (elapsedTicks(m) < body.tick + SERVER_LEAD) return send(res, 200, { pending: true, retryMs: Math.max(500, (body.tick + SERVER_LEAD - elapsedTicks(m)) * 50) });
      const done = await settle(db, m, lookupToken);
      return send(res, 200, done ? { match: publicView(done, seat) } : { pending: true });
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
      // if the battle has already ended on the server clock, its real result stands (no claiming a lost match)
      const ended = await settle(db, m, lookupToken);
      if (ended) return send(res, 200, { match: publicView(ended, seat) });
      const loser = (op === 'leave' ? seat : (seat === 0 ? 1 : 0)) as 0 | 1;
      return send(res, 200, { match: publicView(await write(db, m, forfeit(m, loser, op === 'leave' ? 'forfeit' : 'left')), seat) });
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

/** Re-simulates the server's log; writes the final result once the match can no longer change. */
async function settle(db: Db, m: MatchRow, lookupToken: (mint: string) => Promise<RosterEntry | null>): Promise<MatchRow | null> {
  const byId = new Map(STARTERS.map((e) => [e.config.id, e] as const));
  const toEntries = async (ids: string[]) => Promise.all(ids.map(async (id) => byId.get(id) ?? (await lookupToken(id.slice(4)))!));
  const decks = [await toEntries(m.p0_deck), await toEntries(m.p1_deck!)] as [RosterEntry[], RosterEntry[]];
  if (decks.some((d) => d.some((e) => !e))) throw new HttpError(500, 'deck', 'A character in this battle is no longer available.');
  const inputs = await db.rpc<NetInput[]>('mm_inputs', { p_id: m.id });
  const v = judge(m, decks, inputs, SERVER_LEAD);
  return v ? write(db, m, v) : null;
}
async function write(db: Db, m: MatchRow, v: Verdict): Promise<MatchRow> {
  await db.rpc('mm_finalize', { p_id: m.id, p_status: v.status, p_result: v.result, p_deploy: v.deployments, p_replay_hash: v.replayHash });
  return getMatch(db, m.id, -1);
}
