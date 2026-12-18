// Lockstep link between two browsers for an online battle.
// Each player sends only their own moves (scheduled INPUT_DELAY ticks ahead) plus a heartbeat saying
// how far they have simulated. Nobody simulates a tick until it is certain the opponent can no longer
// add a move at or before it, so both screens run the identical match. Moves are sent twice: over the
// realtime channel (fast) and to the server's input log (the record the server later verifies).
import type { SimState, Team } from '../sim/types';
import { INPUT_DELAY, HB_EVERY, sortInputs, simHash, type NetInput } from './replay';

export interface Transport {
  /** fast peer-to-peer-ish channel (Supabase Realtime broadcast) */
  broadcast(msg: NetMsg): void;
  onMessage(cb: (msg: NetMsg) => void): void;
  /** durable server log */
  postInputs(cmds: Omit<NetInput, 'seat'>[]): Promise<void>;
  fetchInputs(): Promise<NetInput[]>;
}

export type NetMsg =
  | { k: 'cmd'; seat: Team; c: Omit<NetInput, 'seat'> }
  | { k: 'hb'; seat: Team; t: number; sent: number }
  | { k: 'chk'; seat: Team; t: number; h: string }
  | { k: 'emote'; seat: Team; text: string }
  | { k: 'bye'; seat: Team };

export class Lockstep {
  private mine: NetInput[] = [];
  private theirs = new Map<number, NetInput>(); // by seq
  private oppTick = 0; // opponent has simulated up to (not including) this tick
  private oppSent = 0; // number of moves the opponent says it has sent by then
  private pendingHb: { t: number; sent: number }[] = [];
  private seq = 0;
  private lastHbSent = -1;
  private stalledSince = 0;
  private lastFetch = 0;
  private outbox: Omit<NetInput, 'seat'>[] = [];
  private posting = false;
  lastHeard = performance.now();
  desync = false;
  private myChecks = new Map<number, string>();
  private theirChecks = new Map<number, string>();
  onEmote: ((text: string) => void) | null = null;
  onBye: (() => void) | null = null;

  constructor(readonly me: Team, private tr: Transport) {
    tr.onMessage((m) => this.receive(m));
  }

  private receive(m: NetMsg) {
    if (m.seat === this.me) return;
    this.lastHeard = performance.now();
    switch (m.k) {
      case 'cmd': this.addTheirs({ ...m.c, seat: m.seat }); break;
      case 'hb': this.pendingHb.push({ t: m.t, sent: m.sent }); this.absorbHeartbeats(); break;
      case 'chk': this.theirChecks.set(m.t, m.h); this.compare(m.t); break;
      case 'emote': this.onEmote?.(String(m.text).slice(0, 40)); break;
      case 'bye': this.onBye?.(); break;
    }
  }
  private contig = 0; // the opponent's moves 1..contig have all arrived
  private addTheirs(c: NetInput) {
    if (!this.theirs.has(c.seq)) this.theirs.set(c.seq, c);
    while (this.theirs.has(this.contig + 1)) this.contig++;
    this.absorbHeartbeats();
  }
  /** a heartbeat only counts once every move it vouches for has arrived */
  private absorbHeartbeats() {
    this.pendingHb.sort((a, b) => a.t - b.t);
    while (this.pendingHb.length && this.pendingHb[0].sent <= this.contig) {
      const hb = this.pendingHb.shift()!;
      if (hb.t > this.oppTick) { this.oppTick = hb.t; this.oppSent = hb.sent; }
    }
  }
  private compare(t: number) {
    const a = this.myChecks.get(t), b = this.theirChecks.get(t);
    if (a && b && a !== b) this.desync = true;
  }

  /** Local move: scheduled INPUT_DELAY ticks from now. */
  send(now: number, h: number, x: number, y: number): NetInput {
    const c: NetInput = { seat: this.me, seq: ++this.seq, tick: now + INPUT_DELAY, h, x, y };
    this.mine.push(c);
    const { seat: _s, ...wire } = c;
    this.tr.broadcast({ k: 'cmd', seat: this.me, c: wire });
    this.outbox.push(wire);
    this.flush();
    // announce immediately so the opponent can count it before our next heartbeat
    this.tr.broadcast({ k: 'hb', seat: this.me, t: now, sent: this.mine.length });
    return c;
  }
  private flush() {
    if (this.posting || !this.outbox.length) return;
    const batch = this.outbox.splice(0, 20);
    this.posting = true;
    this.tr.postInputs(batch).catch(() => { this.outbox.unshift(...batch); setTimeout(() => this.flush(), 1000); })
      .finally(() => { this.posting = false; if (this.outbox.length) this.flush(); });
  }
  emote(text: string) { this.tr.broadcast({ k: 'emote', seat: this.me, text }); }
  bye() { this.tr.broadcast({ k: 'bye', seat: this.me }); }

  /** Highest tick we may simulate right now. */
  horizon(): number { return this.oppTick + INPUT_DELAY - 1; }

  /** Inputs for `tick` in apply order, or null if we must wait for the opponent. */
  inputsFor(tick: number): NetInput[] | null {
    if (tick > this.horizon()) { this.maybeResync(); return null; }
    this.stalledSince = 0;
    const list = [...this.mine.filter((c) => c.tick === tick), ...[...this.theirs.values()].filter((c) => c.tick === tick)];
    return sortInputs(list);
  }

  /** After each local step: heartbeat every few ticks, and a state checksum every 5 s. */
  afterStep(s: SimState) {
    const t = s.tick;
    if (t - this.lastHbSent >= HB_EVERY) this.heartbeat(t);
    if (t % 100 === 0) { const h = simHash(s); this.myChecks.set(t, h); this.tr.broadcast({ k: 'chk', seat: this.me, t, h }); this.compare(t); }
  }
  heartbeat(t: number) { this.lastHbSent = t; this.tr.broadcast({ k: 'hb', seat: this.me, t, sent: this.mine.length }); }

  /** While stuck: repeat our heartbeat (it may have been lost) and pull the opponent's moves from the server log. */
  private maybeResync() {
    const now = performance.now();
    if (!this.stalledSince) this.stalledSince = now;
    if (now - this.stalledSince > 700 && now - this.lastFetch > 1500) {
      this.lastFetch = now;
      if (this.lastHbSent >= 0) this.tr.broadcast({ k: 'hb', seat: this.me, t: this.lastHbSent, sent: this.mine.length });
      if (this.pendingHb.length) this.tr.fetchInputs().then((all) => { for (const c of all) if (c.seat !== this.me) this.addTheirs(c); }).catch(() => {});
    }
  }
  stalledMs() { return this.stalledSince ? performance.now() - this.stalledSince : 0; }
  /** moves not yet in effect (for the HUD: reserved Spirit, cards being placed) */
  pendingMine(tick: number) { return this.mine.filter((c) => c.tick >= tick); }
  get sentCount() { return this.mine.length; }
  get oppSentCount() { return this.oppSent; }
}
