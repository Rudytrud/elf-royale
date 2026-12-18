// Online battle link (server-sequenced lockstep).
// A move is sent to the server, which stamps it with the tick it takes effect: SERVER_LEAD ticks after the
// server received it. Both players learn every move (their own too) from the database's change stream, so
// nobody can back-date, pre-schedule or fake a move, and the server's re-simulation of that same log decides
// the result. Each device simulates in step with the server clock, CLIENT_LAG ticks behind real time, which
// leaves SERVER_LEAD - CLIENT_LAG ticks for a move to reach both screens before it lands.
import type { Team } from '../sim/types';
import { CLIENT_LAG, sortInputs, type NetInput } from './replay';

export interface Transport {
  /** moves as the server recorded them (database change stream); called again after reconnects */
  onInputs(cb: (list: NetInput[]) => void): void;
  /** posts a move; resolves with the tick the server scheduled it for */
  postInput(c: { seq: number; h: number; x: number; y: number }): Promise<{ tick: number }>;
  fetchInputs(): Promise<NetInput[]>;
  /** cosmetic, peer-to-peer (never affects the match) */
  emote(id: number): void;
  onEmote(cb: (seat: Team, id: number) => void): void;
}

export const EMOTES = ['Ho ho ho!', 'Well played!', 'Oops!', 'Merry Christmas!'] as const;

export class Lockstep {
  private inputs = new Map<string, NetInput>();
  private byTick = new Map<number, NetInput[]>();
  private seq = 0;
  /** own moves sent but not yet in effect: seq -> hand slot (+ tick once the server answers) */
  private pending = new Map<number, { h: number; tick: number | null }>();
  /** server time minus local time, ms */
  clockOffset = 0;
  /** moves that arrived after their tick had already been simulated here (connection trouble) */
  late = 0;
  onEmote: ((text: string) => void) | null = null;
  lastHeard = performance.now();

  constructor(readonly me: Team, private tr: Transport, private startAtMs: number, private curTick: () => number) {
    tr.onInputs((list) => this.ingest(list));
    tr.onEmote((seat, id) => { if (seat !== this.me && EMOTES[id]) this.onEmote?.(EMOTES[id]); });
  }

  /** adds server-recorded moves (deduplicated) */
  ingest(list: NetInput[]) {
    for (const c of list) {
      if (!c || (c.seat !== 0 && c.seat !== 1) || !Number.isInteger(c.seq) || !Number.isInteger(c.tick)) continue;
      const k = `${c.seat}:${c.seq}`;
      if (this.inputs.has(k)) continue;
      this.inputs.set(k, c);
      if (c.seat === this.me && c.seq > this.seq) this.seq = c.seq; // after a reload, continue our numbering
      if (c.seat !== this.me) this.lastHeard = performance.now();
      if (c.tick < this.curTick()) this.late++;
      const arr = this.byTick.get(c.tick) ?? [];
      arr.push(c);
      this.byTick.set(c.tick, sortInputs(arr));
    }
  }

  /** ticks elapsed on the server's match clock */
  serverTick(): number { return Math.floor((Date.now() + this.clockOffset - this.startAtMs) / 50); }
  /** we may simulate ticks strictly below this */
  horizon(): number { return this.serverTick() - CLIENT_LAG; }

  /** Inputs for `tick` in apply order, or null if it is too early to simulate it. */
  inputsFor(tick: number): NetInput[] | null {
    if (tick >= this.horizon()) return null;
    const list = this.byTick.get(tick) ?? [];
    for (const c of list) if (c.seat === this.me) this.pending.delete(c.seq);
    return list;
  }

  /** Local move. The server decides when it lands; the promise resolves with that tick (or rejects). */
  async send(h: number, x: number, y: number): Promise<number> {
    const seq = ++this.seq;
    this.pending.set(seq, { h, tick: null });
    try {
      const { tick } = await this.tr.postInput({ seq, h, x, y });
      const p = this.pending.get(seq); if (p) p.tick = tick;
      return tick;
    } catch (e) {
      this.pending.delete(seq);
      throw e;
    }
  }
  emote(text: string) { const i = EMOTES.indexOf(text as (typeof EMOTES)[number]); if (i >= 0) this.tr.emote(i); }

  /** own moves not yet in effect (for the HUD: cards being placed, reserved Spirit) */
  pendingMine(): { h: number; tick: number | null }[] { return [...this.pending.values()]; }
  async resync() { this.ingest(await this.tr.fetchInputs()); }
  get count() { return this.inputs.size; }
}
