// Merry Mayhem "My deck" — approved design (merry-mayhem-frontend/dist/app.js deckPage()/deckResults()),
// wired to the real deck store (src/ui/data/decks.ts). Every change is saved immediately; the active deck
// is written to localStorage 'elfroyale.activeDeck' (only when complete), which /battle reads.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MMShell, MMPage, MMEmpty, MMDialog } from '../ui/mm/MMShell';
import { MMGrid } from '../ui/mm/parts';
import { mmChar, sortMM, type MMChar } from '../ui/mm/roster';
import { useRosterSafe } from '../ui/data/sources';
import { usePortrait } from '../ui/data/portraits';
import { useDecks, DECK_SIZE, isComplete } from '../ui/data/decks';
import { STARTER_DECK } from '../game/starters';
import { toast } from '../ui/components/Toast';
import { audio } from '../audio/audio';
import '../ui/mm/deck-play-lb.css';

type Slot = string | null;
const pad = (c: Slot[]) => { const o = c.slice(0, DECK_SIZE); while (o.length < DECK_SIZE) o.push(null); return o; };

function SlotArt({ c }: { c: MMChar }) {
  const rendered = usePortrait(c.art ? undefined : c.entry.config, 240, c.art ? undefined : c.entry.portraitUrl);
  const src = c.art ?? rendered;
  return src
    ? <img src={src} alt={c.name} onError={(e) => { const i = e.currentTarget; if (!i.dataset.fb) { i.dataset.fb = '1'; i.src = '/mm/crest.webp'; } }} />
    : <div className="mm-skeleton" style={{ width: '70%', height: '70%' }} aria-label={`${c.name} portrait loading`} />;
}

function download(name: string, obj: unknown) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Decks() {
  const roster = useRosterSafe();
  const chars = useMemo(() => sortMM(roster.map(mmChar)), [roster]);
  const byId = useMemo(() => new Map(chars.map((c) => [c.id, c])), [chars]);
  const store = useDecks();
  const deck = store.decks.find((d) => d.id === store.activeId) ?? store.decks[0];
  const cards = deck.cards;
  const [name, setName] = useState(deck.name);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('all');
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => { setName(deck.name); }, [deck.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (next: Slot[]) => store.save({ ...deck, name: deck.name, cards: pad(next) });
  const filled = cards.filter(Boolean) as string[];
  const valid = filled.map((id) => byId.get(id)).filter(Boolean) as MMChar[];
  const missing = filled.length - valid.length;
  const ready = isComplete(deck) && missing === 0;
  const avg = valid.length ? (valid.reduce((s, c) => s + c.cost, 0) / valid.length).toFixed(1) : '—';
  const full = filled.length >= DECK_SIZE;

  const add = (id: string) => {
    if (!byId.has(id) || cards.includes(id)) return;
    const at = cards.indexOf(null);
    if (at < 0) return;
    const n = [...cards]; n[at] = id; commit(n);
    toast('Character added to deck');
  };
  const remove = (i: number) => { commit(cards.filter((_, k) => k !== i)); toast('Character removed'); };
  const move = (i: number, d: number) => {
    const j = i + d; if (j < 0 || j >= DECK_SIZE || !cards[j]) return;
    const n = [...cards]; [n[i], n[j]] = [n[j], n[i]]; commit(n);
  };
  const onName = (v: string) => { setName(v); if (v.trim()) store.rename(deck.id, v); };
  const saveDeck = () => {
    const n = name.trim() || deck.name; setName(n);
    store.save({ ...deck, name: n, cards });
    toast(ready ? 'Deck saved — used in your next battle' : 'Draft deck saved — choose eight characters before playing.');
  };

  const roles = useMemo(() => [...new Set(chars.map((c) => c.role))], [chars]);
  const needle = q.trim().toLowerCase().replace(/^\$/, '');
  const list = chars.filter((c) => (role === 'all' || c.role === role) && (!needle || c.name.toLowerCase().includes(needle) || !!c.entry.token?.ticker.toLowerCase().includes(needle)));

  const status = missing
    ? `${missing} card${missing > 1 ? 's are' : ' is'} no longer available. Remove ${missing > 1 ? 'them' : 'it'} to battle with this deck.`
    : ready ? 'Saved on this device. This deck is used in your next battle.'
      : `Add ${DECK_SIZE - filled.length} more character${DECK_SIZE - filled.length === 1 ? '' : 's'} to battle with this deck. Until then, battles use your last complete deck.`;

  return (
    <MMShell title="My deck">
      <MMPage title="My deck" desc="Choose eight unique characters. Four cards rotate into your hand during a match.">
        <div className="mm-deck-summary">
          <div className="mm-panel">
            <div className="mm-deck-head">
              <div className="mm-field">
                <label htmlFor="deckPick">Saved decks</label>
                <select id="deckPick" value={deck.id} onChange={(e) => store.setActive(e.target.value)}>
                  {store.decks.map((d) => <option key={d.id} value={d.id}>{d.name}{isComplete(d) ? '' : ' (draft)'}</option>)}
                </select>
              </div>
              <div className="mm-field">
                <label htmlFor="deckName">Deck name</label>
                <input id="deckName" maxLength={24} value={name} onChange={(e) => onName(e.target.value)} onBlur={() => { if (!name.trim()) setName(deck.name); }} />
              </div>
              <div className="mm-inline mm-deck-manage">
                <button type="button" className="mm-btn mm-btn-outline mm-btn-small" onClick={() => { store.create(); toast('New deck created — add eight characters'); }}>New deck</button>
                <button type="button" className="mm-btn mm-btn-outline mm-btn-small" onClick={() => { store.duplicate(deck.id); toast(`Copied ${deck.name}`); }}>Duplicate</button>
                <button type="button" className="mm-btn mm-btn-outline mm-btn-small mm-btn-danger" onClick={() => setConfirmDelete(true)}>Delete</button>
              </div>
            </div>
            <ol className="mm-slots" aria-label="Deck cards, in rotation order">
              {cards.map((id, i) => {
                const c = id ? byId.get(id) : undefined;
                if (c) return (
                  <li key={`${id}-${i}`} className="mm-slot">
                    <SlotArt c={c} />
                    <button type="button" className="mm-remove" aria-label={`Remove ${c.name}`} onClick={() => remove(i)}>×</button>
                    <div className="mm-slot-name">{c.name}</div>
                    <div className="mm-slot-order">
                      <button type="button" aria-label={`Move ${c.name} earlier`} disabled={i === 0} onClick={() => move(i, -1)}>‹</button>
                      <button type="button" aria-label={`Move ${c.name} later`} disabled={i === DECK_SIZE - 1 || !cards[i + 1]} onClick={() => move(i, 1)}>›</button>
                    </div>
                  </li>
                );
                if (id) return (
                  <li key={`${id}-${i}`} className="mm-slot">
                    Unavailable
                    <button type="button" className="mm-remove" aria-label="Remove unavailable character" onClick={() => remove(i)}>×</button>
                  </li>
                );
                return <li key={`empty-${i}`} className="mm-slot">Empty slot</li>;
              })}
            </ol>
            <div className="mm-inline" style={{ marginTop: 18 }}>
              <button type="button" className="mm-btn mm-btn-primary mm-btn-small" onClick={saveDeck}>Save deck</button>
              <button type="button" className="mm-btn mm-btn-outline mm-btn-small" onClick={() => { commit([...STARTER_DECK]); toast('Starter deck restored'); }}>Starter deck</button>
              <button type="button" className="mm-btn mm-btn-outline mm-btn-small" onClick={() => { commit([]); toast('Deck cleared'); }}>Clear</button>
            </div>
          </div>
          <div className="mm-panel mm-deck-metrics">
            <h2>Deck summary</h2>
            <div className="mm-stat"><span>Characters</span><strong>{valid.length} / {DECK_SIZE}</strong></div>
            <div className="mm-stat"><span>Average Spirit</span><strong>{avg}</strong></div>
            {ready
              ? <Link className="mm-btn mm-btn-primary mm-btn-block" to="/battle" onClick={() => { audio.unlock(); audio.play('click'); }}>Battle with this deck</Link>
              : <button type="button" className="mm-btn mm-btn-primary mm-btn-block" disabled aria-describedby="deck-status">Battle with this deck</button>}
            <button type="button" className="mm-btn mm-btn-outline mm-btn-block" disabled={!ready}
              onClick={() => { if (ready) { download('merry-mayhem-deck.json', { schemaVersion: 1, name: deck.name, characterIds: cards }); toast('Configuration exported'); } }}>Export deck</button>
            <p id="deck-status" className="mm-notice" role="status">{status}</p>
          </div>
        </div>

        <div className="mm-section-head"><div><h2>Collection</h2><p>All starter characters are available for free.</p></div></div>
        <div className="mm-toolbar">
          <input className="mm-search" type="search" aria-label="Search deck collection" placeholder="Find a character..." value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Filter deck classes" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="all">All classes</option>
            {roles.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </div>
        {list.length
          ? <MMGrid list={list} action={(c) => {
            const inDeck = cards.includes(c.id);
            return (
              <button type="button" className="mm-btn mm-btn-outline mm-btn-small" disabled={inDeck || full} onClick={() => add(c.id)}
                aria-label={inDeck ? `${c.name} is in your deck` : full ? 'Deck full' : `Add ${c.name} to deck`}>
                {inDeck ? 'In deck' : full ? 'Deck full' : 'Add to deck'}
              </button>
            );
          }} />
          : <MMEmpty title="No matching characters" text="Try another search or class." />}
      </MMPage>
      <MMDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} title={`Delete “${deck.name}”?`}>
        <p>This removes the deck from this device. {store.decks.length === 1 ? 'A new starter deck will take its place.' : ''}</p>
        <div className="mm-inline" style={{ marginTop: 18 }}>
          <button type="button" className="mm-btn mm-btn-primary mm-btn-small" onClick={() => { store.remove(deck.id); setConfirmDelete(false); toast('Deck deleted'); }}>Delete deck</button>
          <button type="button" className="mm-btn mm-btn-outline mm-btn-small" onClick={() => setConfirmDelete(false)}>Keep</button>
        </div>
      </MMDialog>
    </MMShell>
  );
}
