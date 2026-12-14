// AI-practice statistics recorded on THIS device only (never competitive).
// Contract for the battle agent: call recordPracticeMatch() once per finished
// match vs AI. Key: localStorage 'elfroyale.practiceStats'.
export interface PracticeCharStats { battles: number; wins: number; deployments: number }
export interface PracticeStats {
  version: 1; matches: number; wins: number; losses: number; draws: number;
  currentStreak: number; bestStreak: number;
  characters: Record<string, PracticeCharStats>;
}
const KEY = 'elfroyale.practiceStats';
export const emptyPractice = (): PracticeStats => ({ version: 1, matches: 0, wins: 0, losses: 0, draws: 0, currentStreak: 0, bestStreak: 0, characters: {} });

export function readPractice(): PracticeStats {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (o && o.version === 1 && typeof o.matches === 'number') return { ...emptyPractice(), ...o, characters: o.characters || {} };
  } catch { /* ignore */ }
  return emptyPractice();
}

export function recordPracticeMatch(r: { outcome: 'win' | 'loss' | 'draw'; deck: string[]; deployments?: Record<string, number> }) {
  const s = readPractice();
  s.matches++;
  if (r.outcome === 'win') { s.wins++; s.currentStreak++; s.bestStreak = Math.max(s.bestStreak, s.currentStreak); }
  else { if (r.outcome === 'loss') s.losses++; else s.draws++; s.currentStreak = 0; }
  for (const id of new Set(r.deck)) {
    const c = (s.characters[id] ||= { battles: 0, wins: 0, deployments: 0 });
    c.battles++; if (r.outcome === 'win') c.wins++;
    c.deployments += r.deployments?.[id] ?? 0;
  }
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
  return s;
}
