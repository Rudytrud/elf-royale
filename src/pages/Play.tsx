// Merry Mayhem Play — approved design (merry-mayhem-frontend/dist/app.js play()), now in-app:
// Practice vs AI (Easy/Normal/Hard -> /battle?ai=) and the AI-vs-AI demo (/battle?demo=1).
// Online PvP: /online (Quick Match or invite link; never fake opponents). Shows the exact deck the
// battle will use (resolveDeck reads 'elfroyale.activeDeck') and the practice record on this device.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { MMShell, MMPage } from '../ui/mm/MMShell';
import { mmChar } from '../ui/mm/roster';
import { useRosterSafe } from '../ui/data/sources';
import { usePortrait } from '../ui/data/portraits';
import { readPractice } from '../ui/data/practiceStats';
import { resolveDeck } from '../ui/battle/deck';
import { useDecks, isComplete, DECK_SIZE } from '../ui/data/decks';
import { audio } from '../audio/audio';
import type { RosterEntry } from '../game/characterConfig';
import '../ui/mm/deck-play-lb.css';

const LEVELS = [
  { id: 'easy', label: 'Easy', desc: 'Slow to react' },
  { id: 'normal', label: 'Normal', desc: 'Defends & pushes' },
  { id: 'hard', label: 'Hard', desc: 'Punishes mistakes' },
] as const;
const click = () => { audio.unlock(); audio.play('click'); };

function DeckCard({ e }: { e: RosterEntry }) {
  const c = mmChar(e);
  const rendered = usePortrait(c.art ? undefined : e.config, 240, c.art ? undefined : e.portraitUrl);
  const src = c.art ?? rendered;
  return (
    <li className="mm-slot">
      {src ? <img src={src} alt={c.name} loading="lazy" /> : <div className="mm-skeleton" style={{ width: '70%', height: '70%' }} aria-label={`${c.name} portrait loading`} />}
      <div className="mm-slot-name">{c.name}</div>
    </li>
  );
}

export default function Play() {
  const roster = useRosterSafe();
  const battleDeck = useMemo(() => resolveDeck(roster), [roster]);
  const stats = useMemo(() => readPractice(), []);
  const { decks, activeId } = useDecks();
  const selected = decks.find((d) => d.id === activeId);
  const selectedIncomplete = selected && !isComplete(selected);
  const avg = battleDeck.length ? (battleDeck.reduce((s, e) => s + mmChar(e).cost, 0) / battleDeck.length).toFixed(1) : '—';
  return (
    <MMShell title="Play">
      <MMPage title="The North Pole arena" desc="Build your deck, deploy troops and defend your kingdom.">
        <div className="mm-play-banner">
          <img src="/mm/arena-concept.webp" alt="Merry Mayhem approved winter arena concept" />
          <span className="mm-image-note" style={{ top: 12, bottom: 'auto' }}>Arena concept art</span>
          <div>
            <h2>Battle for the crown.</h2>
            <p>Three-minute real-time strategy battles. Free to play.</p>
            <Link className="mm-btn mm-btn-primary" to="/battle?ai=normal" onClick={click}>Play a match</Link>
          </div>
        </div>
        <div className="mm-play-modes">
          <section className="mm-panel" aria-labelledby="practice-h">
            <h3 id="practice-h">Practice battle</h3>
            <p>Take on the AI opponent with your deck. It follows the same rules and Spirit as you. Practice results stay on this device and are never ranked.</p>
            <div className="mm-ai-levels" role="group" aria-label="AI difficulty">
              {LEVELS.map((l) => (
                <Link key={l.id} to={`/battle?ai=${l.id}`} className={`mm-btn ${l.id === 'normal' ? 'mm-btn-green' : 'mm-btn-outline'}`} onClick={click} aria-label={`Practice vs ${l.label} AI: ${l.desc}`}>
                  {l.label}<small>{l.desc}</small>
                </Link>
              ))}
            </div>
          </section>
          <section className="mm-panel" aria-labelledby="online-h">
            <h3 id="online-h">Battle a real player</h3>
            <p>Live three-minute battles against another person: Quick Match with anyone online, or invite a friend with a link.</p>
            <div className="mm-inline">
              <Link className="mm-btn mm-btn-primary" to="/online" onClick={click}>Play online</Link>
            </div>
          </section>
          <section className="mm-panel" aria-labelledby="demo-h">
            <h3 id="demo-h">Watch a battle</h3>
            <p>See the two kingdoms compete automatically in demonstration mode.</p>
            <Link className="mm-btn mm-btn-outline" to="/battle?demo=1" onClick={click}>Watch demo</Link>
          </section>
        </div>

        <section className="mm-panel mm-play-deck" aria-labelledby="deck-h">
          <h3 id="deck-h">Your battle deck</h3>
          <p>
            {selectedIncomplete
              ? `“${selected!.name}” has ${selected!.cards.filter(Boolean).length} of ${DECK_SIZE} characters, so battles use your last complete deck, shown below.`
              : 'These eight characters are used in your next battle. The deck is shuffled at the start of each battle: four cards are in your hand and the rest rotate in as you play.'}
          </p>
          <ol className="mm-slots" aria-label="Battle deck, in rotation order">
            {battleDeck.map((e) => <DeckCard key={e.config.id} e={e} />)}
          </ol>
          <div className="mm-stats">
            <div className="mm-stat"><span>Average Spirit</span><strong>{avg}</strong></div>
            <div className="mm-stat"><span>Practice record (this device)</span><strong>{stats.matches ? `${stats.wins}W · ${stats.losses}L` : '—'}</strong></div>
          </div>
          <Link className="mm-btn mm-btn-outline" to="/decks">Edit my deck</Link>
        </section>
        <p className="mm-notice">Online opponents are always real people. Matches are never filled with bots pretending to be players.</p>
      </MMPage>
    </MMShell>
  );
}
