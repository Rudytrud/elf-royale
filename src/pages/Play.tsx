// /play — mode select. Practice vs AI (Easy/Normal/Hard) is live; online PvP is honestly marked
// "Coming soon" (no fake opponents). Shows the current deck and local practice stats.
import { Link } from 'react-router-dom';
import { useMemo } from 'react';
import { SiteShell } from '../ui/shell/SiteShell';
import { Icon } from '../ui/components/Icon';
import { useRosterSafe } from '../ui/data/sources';
import { readPractice } from '../ui/data/practiceStats';
import { BattleCard } from '../ui/battle/CardTray';
import { resolveDeck } from '../ui/battle/deck';
import { audio } from '../audio/audio';
import '../ui/battle/battle.css';

const LEVELS = [
  { id: 'easy', label: 'Easy', desc: 'Slow to react' },
  { id: 'normal', label: 'Normal', desc: 'Defends & pushes' },
  { id: 'hard', label: 'Hard', desc: 'Punishes mistakes' },
] as const;

export default function Play() {
  const roster = useRosterSafe();
  const deck = useMemo(() => resolveDeck(roster), [roster]);
  const stats = useMemo(() => readPractice(), []);
  const avg = deck.length ? deck.reduce((a, e) => a + (e.config ? cost(e.config.combatClass) : 0), 0) / deck.length : 0;
  return (
    <SiteShell>
      <main className="er-play">
        <div className="er-play-inner">
          <div className="er-play-head"><Icon name="swords" size={34} style={{ color: 'var(--gold-400)' }} /><h1>Choose your battle</h1></div>
          <div className="er-play-grid">
            <section className="er-panel" aria-labelledby="pr-h">
              <h2 id="pr-h">Practice vs AI</h2>
              <p>Three-minute battle against a computer opponent that follows the same rules and Spirit as you. Practice results are kept on this device only and are never ranked.</p>
              <div className="er-diff">
                {LEVELS.map((l) => (
                  <Link key={l.id} to={`/battle?ai=${l.id}`} className={`er-btn ${l.id === 'hard' ? 'red' : 'green'}`} onClick={() => { audio.unlock(); audio.play('click'); }}>
                    {l.label}<small>{l.desc}</small>
                  </Link>
                ))}
              </div>
              {stats.matches > 0 && (
                <div className="er-stats" aria-label="Practice record on this device">
                  <span>Practice matches <b>{stats.matches}</b></span><span>Wins <b>{stats.wins}</b></span><span>Losses <b>{stats.losses}</b></span><span>Best streak <b>{stats.bestStreak}</b></span>
                </div>
              )}
            </section>
            <section className="er-panel er-soon" aria-labelledby="pvp-h">
              <h2 id="pvp-h">Online PvP <span className="er-badge">Coming soon</span></h2>
              <p>Real-time battles against other players are not available yet. We will never fill matches with fake online opponents.</p>
              <button className="er-btn navy" disabled aria-disabled="true"><Icon name="lock" size={18} /> Not available yet</button>
            </section>
          </div>
          <section className="er-panel" style={{ marginTop: 22 }} aria-labelledby="deck-h">
            <h2 id="deck-h">Your battle deck</h2>
            <p>Average Spirit cost {avg.toFixed(1)}. Change cards in the deck builder — your active deck is used in every battle.</p>
            <div className="er-deck">
              {deck.map((e, i) => (
                <BattleCard key={e.config.id} index={i} config={e.config} cost={cost(e.config.combatClass)} spirit={99} selected={false} shake={false} onPointerDown={() => {}} />
              ))}
            </div>
            <Link to="/decks" className="er-btn navy"><Icon name="cards" size={18} /> Open deck builder</Link>
          </section>
        </div>
      </main>
    </SiteShell>
  );
}

import { CLASS_STATS, type CombatClass } from '../sim/config';
function cost(c: CombatClass) { return CLASS_STATS[c].cost; }
