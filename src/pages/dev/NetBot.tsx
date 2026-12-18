// /dev/netbot — end-to-end check of online battles with two headless AI players in one tab.
// Both use the real /api/online endpoints and the real Supabase Realtime channel, play a full match
// with the lockstep link, then report to the server and wait for its verdict. No rendering.
import { useState } from 'react';
import { STARTERS, STARTER_DECK } from '../../game/starters';
import { createAI } from '../../ai/ai';
import { step } from '../../sim/sim';
import { Lockstep } from '../../net/lockstep';
import { newOnlineMatch, applyTickInputs, simHash, quantize } from '../../net/replay';
import { onlineCall, connectTransport, type OnlineMatch } from '../../net/onlineClient';
import type { RosterEntry } from '../../game/characterConfig';
import type { Team } from '../../sim/types';

const byId = new Map(STARTERS.map((e) => [e.config.id, e]));
const deckIds = [STARTER_DECK, STARTERS.slice(2, 10).map((e) => e.config.id)];

async function bot(log: (s: string) => void, m: OnlineMatch, token: string, speed: number, leaveAt: number | null) {
  const decks = m.decks!.map((d) => d.map((id) => byId.get(id)!)) as [RosterEntry[], RosterEntry[]];
  const tr = await connectTransport(m, token);
  const net = new Lockstep(m.seat, tr);
  const s = newOnlineMatch(m.seed!, decks);
  const ai = createAI(m.seat === 0 ? 'hard' : 'normal', m.seat as Team, { seed: m.seed! + m.seat });
  log(`seat ${m.seat}: connected, seed ${m.seed}`);
  const t0 = performance.now();
  let stalledTicks = 0, sent = 0, oppLeft = false;
  net.onBye = () => { oppLeft = true; };
  await new Promise<void>((resolve) => {
    let acc = 0, last = performance.now();
    const iv = setInterval(() => {
      const now = performance.now(); acc += (now - last) * speed; last = now;
      while (acc >= 50 && !s.result) {
        if (leaveAt !== null && s.tick >= leaveAt) { clearInterval(iv); net.bye(); onlineCall('leave', { id: m.id, token }).catch(() => {}); log(`seat ${m.seat}: left at tick ${s.tick}`); resolve(); return; }
        const cmd = ai.decide(s);
        if (cmd && Math.random() < 0.6) { net.send(s.tick, cmd.handIndex, quantize(cmd.pos.x), quantize(cmd.pos.y)); sent++; }
        const inputs = net.inputsFor(s.tick);
        if (!inputs) { stalledTicks++; acc = Math.min(acc, 150); break; }
        applyTickInputs(s, inputs); step(s); net.afterStep(s); acc -= 50;
      }
      if (s.result || oppLeft) { if (oppLeft) log(`seat ${m.seat}: opponent left`); clearInterval(iv); resolve(); }
    }, 16);
  });
  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  if (!s.result) { tr.close(); return { hash: '', result: null, net }; }
  const hash = simHash(s);
  log(`seat ${m.seat}: finished tick ${s.tick} in ${secs}s, winner ${s.result.winner}, crowns ${s.result.crowns}, hash ${hash}, sent ${sent}, stalls ${stalledTicks}, desync ${net.desync}`);
  let verdict: OnlineMatch | null = null;
  for (let i = 0; i < 30 && !verdict; i++) {
    const r = await onlineCall<{ match?: OnlineMatch }>('finish', { id: m.id, token, hash, tick: s.tick }).catch((e) => ({ match: undefined, err: String(e) }));
    if (r.match && r.match.status !== 'active') verdict = r.match; else await new Promise((res) => setTimeout(res, 2000));
  }
  log(`seat ${m.seat}: server says ${verdict?.status} winner ${verdict?.result?.winner} hash ${verdict?.result?.verifiedHash} ${verdict?.result?.verifiedHash === hash ? 'MATCH' : 'MISMATCH'}`);
  tr.close();
  return { hash, result: s.result, net, verdict };
}

export default function NetBot() {
  const [lines, setLines] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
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
      const [ra, rb] = await Promise.all([bot(log, sa, a.token, 4, null), bot(log, sb, b.token, 3.6, mode === 'leave' ? 400 : null)]);
      if (mode === 'leave') {
        await new Promise((res) => setTimeout(res, 2500));
        const st = (await onlineCall<{ match: OnlineMatch }>('state', { id: sa.id, token: a.token })).match;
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
      <button disabled={running} onClick={() => run('leave')}>Leave mid-match</button>
      <pre id="netbot-log" style={{ whiteSpace: 'pre-wrap' }}>{lines.join('\n')}</pre>
    </div>
  );
}
