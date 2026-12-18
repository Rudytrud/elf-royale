// /dev/netbot — end-to-end check of online battles with two headless AI players in one tab.
// Both use the real /api/online endpoints and the real Supabase Realtime channel, play a full match
// with the lockstep link, then report to the server and wait for its verdict. No rendering.
import { useState } from 'react';
import { STARTERS, STARTER_DECK } from '../../game/starters';
import { createAI } from '../../ai/ai';
import { step } from '../../sim/sim';
import { Lockstep } from '../../net/lockstep';
import { newOnlineMatch, applyTickInputs, simHash, quantize } from '../../net/replay';
import { onlineCall, connectTransport, savePass, type OnlineMatch } from '../../net/onlineClient';
import { OnlineBattle } from '../OnlineBattle';
import '../../ui/battle/battle.css';
import type { RosterEntry } from '../../game/characterConfig';
import type { Team } from '../../sim/types';

const byId = new Map(STARTERS.map((e) => [e.config.id, e]));
const deckIds = [STARTER_DECK, STARTERS.slice(2, 10).map((e) => e.config.id)];

async function bot(log: (s: string) => void, m: OnlineMatch, token: string, leaveAtTick: number | null) {
  const decks = m.decks!.map((d) => d.map((id) => byId.get(id)!)) as [RosterEntry[], RosterEntry[]];
  const tr = await connectTransport(m, token);
  const s = newOnlineMatch(m.seed!, decks);
  const net = new Lockstep(m.seat, tr, Date.parse(m.startAt!), () => s.tick);
  net.clockOffset = Date.parse(m.now) - Date.now();
  await net.resync();
  const ai = createAI(m.seat === 0 ? 'hard' : 'normal', m.seat as Team, { seed: m.seed! + m.seat });
  log(`seat ${m.seat}: connected, seed ${m.seed}`);
  const t0 = performance.now();
  let sent = 0, rejected = 0, ended: OnlineMatch | null = null;
  const poll = setInterval(async () => {
    const r = await onlineCall<{ match: OnlineMatch }>('state', { id: m.id, token }).catch(() => null);
    if (r && r.match.status !== 'active') ended = r.match;
  }, 5000);
  await new Promise<void>((resolve) => {
    const iv = setInterval(() => {
      if (ended) { clearInterval(iv); resolve(); return; }
      for (let n = 0; n < 10 && !s.result; n++) {
        if (leaveAtTick !== null && s.tick >= leaveAtTick) { clearInterval(iv); onlineCall('leave', { id: m.id, token }).catch(() => {}); log(`seat ${m.seat}: left at tick ${s.tick}`); resolve(); return; }
        const inputs = net.inputsFor(s.tick);
        if (!inputs) break;
        const cmd = ai.decide(s);
        if (cmd && Math.random() < 0.6 && !net.pendingMine().some((p) => p.h === cmd.handIndex)) { sent++; net.send(cmd.handIndex, quantize(cmd.pos.x), quantize(cmd.pos.y)).catch(() => rejected++); }
        applyTickInputs(s, inputs); step(s);
      }
      if (s.result) { clearInterval(iv); resolve(); }
    }, 16);
  });
  clearInterval(poll);
  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  if (!s.result) { tr.close(); return { hash: '', result: null, verdict: ended }; }
  const hash = simHash(s);
  log(`seat ${m.seat}: finished tick ${s.tick} in ${secs}s, winner ${s.result.winner}, crowns ${s.result.crowns}, hash ${hash}, sent ${sent}, rejected ${rejected}, late ${net.late}`);
  let verdict: OnlineMatch | null = null;
  for (let i = 0; i < 30 && !verdict; i++) {
    const r = await onlineCall<{ match?: OnlineMatch }>('finish', { id: m.id, token, hash, tick: s.tick }).catch(() => ({ match: undefined }));
    if (r.match && r.match.status !== 'active') verdict = r.match; else await new Promise((res) => setTimeout(res, 1500));
  }
  log(`seat ${m.seat}: server says ${verdict?.status} winner ${verdict?.result?.winner} hash ${verdict?.result?.verifiedHash} ${verdict?.result?.verifiedHash === hash ? 'MATCH' : 'MISMATCH'}`);
  tr.close();
  return { hash, result: s.result, verdict };
}

export default function NetBot() {
  const [lines, setLines] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [uiMatch, setUiMatch] = useState<string | null>(null);

  /** UI check: this tab plays seat `seat` with the real battle screen; a headless bot plays the other seat. */
  async function runUi(seat: 0 | 1) {
    setRunning(true); setLines([]);
    try {
      const host = await onlineCall<{ match: OnlineMatch; token: string }>('invite', { name: seat === 0 ? 'You' : 'BotHost', deck: deckIds[seat === 0 ? 0 : 1] });
      const guest = await onlineCall<{ match: OnlineMatch; token: string }>('join', { name: seat === 1 ? 'You' : 'BotGuest', deck: deckIds[seat === 1 ? 0 : 1], code: host.match.code });
      const human = seat === 0 ? host : guest, botSide = seat === 0 ? guest : host;
      savePass(human.match.id, human.token);
      const bm = (await onlineCall<{ match: OnlineMatch }>('state', { id: botSide.match.id, token: botSide.token })).match;
      setUiMatch(human.match.id);
      void bot(log, bm, botSide.token, null).then(() => log('bot done'));
    } catch (e) { log(`ERROR ${(e as Error).message}`); }
  }
  if (uiMatch) return <div style={{ position: 'fixed', inset: 0 }}><OnlineBattle id={uiMatch} /><pre id="netbot-log" style={{ position: 'fixed', left: 0, bottom: 0, maxHeight: 80, overflow: 'auto', fontSize: 10, color: '#fff', background: '#0008', margin: 0, zIndex: 99, pointerEvents: 'none' }}>{lines.slice(-6).join('\n')}</pre></div>;
  const log = (s: string) => { console.log('[netbot]', s); setLines((l) => [...l, `${new Date().toISOString().slice(11, 19)} ${s}`]); };

  async function run(mode: 'invite' | 'quick' | 'leave') {
    setRunning(true); setLines([]);
    try {
      let a: { match: OnlineMatch; token: string }, b: { match: OnlineMatch; token: string };
      if (mode === 'quick') {
        a = await onlineCall('quick', { name: 'BotA', deck: deckIds[0] });
        b = await onlineCall('quick', { name: 'BotB', deck: deckIds[1] });
        log(`quick: A seat ${a.match.seat} status ${a.match.status}, B seat ${b.match.seat} status ${b.match.status}, same match ${a.match.id === b.match.id}`);
      } else {
        a = await onlineCall('invite', { name: 'BotA', deck: deckIds[0] });
        log(`invite code ${a.match.code}`);
        b = await onlineCall('join', { name: 'BotB', deck: deckIds[1], code: a.match.code });
      }
      const sa = (await onlineCall<{ match: OnlineMatch }>('state', { id: a.match.id, token: a.token })).match;
      const sb = b.match;
      log(`match ${sa.id} active=${sa.status}, names ${sa.names.join(' vs ')}`);
      const [ra, rb] = await Promise.all([bot(log, sa, a.token, null), bot(log, sb, b.token, mode === 'leave' ? 700 : null)]);
      if (mode === 'leave') {
        await new Promise((res) => setTimeout(res, 1500));
        const st = (await onlineCall<{ match: OnlineMatch }>('state', { id: sa.id, token: a.token })).match;
        void ra; void rb;
        log(`after leave: status ${st.status}, winner ${st.result?.winner} reason ${st.result?.reason}`);
        log(st.status === 'finished' && st.result?.winner === 0 && (st.result?.reason as string) === 'forfeit' ? 'PASS leave' : 'FAIL leave');
      } else {
        const ok = ra.hash && ra.hash === rb.hash && ra.verdict?.status === 'finished' && ra.verdict?.result?.verifiedHash === ra.hash;
        log(ok ? `PASS ${mode}` : `FAIL ${mode}`);
      }
    } catch (e) { log(`ERROR ${(e as Error).message}`); }
    setRunning(false);
  }

  return (
    <div style={{ padding: 20, fontFamily: 'monospace', color: '#eee', background: '#111', minHeight: '100vh' }}>
      <h1>Online battle self-test</h1>
      <button disabled={running} onClick={() => run('invite')}>Invite + join</button>{' '}
      <button disabled={running} onClick={() => run('quick')}>Quick match</button>{' '}
      <button disabled={running} onClick={() => run('leave')}>Leave mid-match</button>{' '}
      <button disabled={running} onClick={() => runUi(0)}>UI as seat 0 vs bot</button>{' '}
      <button disabled={running} onClick={() => runUi(1)}>UI as seat 1 (flipped) vs bot</button>
      <pre id="netbot-log" style={{ whiteSpace: 'pre-wrap' }}>{lines.join('\n')}</pre>
    </div>
  );
}
