import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { SiteShell } from '../ui/shell/SiteShell';
import { GoldTitle, Panel, CandyButton, ClassChip, SpiritDrop, StatRow, Badge, EmptyState } from '../ui/components/kit';
import { Icon, CLASS_ICON } from '../ui/components/Icon';
import { Portrait } from '../ui/components/Portrait';
import { CharacterTile } from '../ui/components/CharacterTile';
import { ScrollRow } from '../ui/components/ScrollRow';
import { toast } from '../ui/components/Toast';
import { useRosterSafe } from '../ui/data/sources';
import { useDecks, DECK_SIZE, HAND_SIZE, isComplete, type Deck } from '../ui/data/decks';
import { charPath } from '../ui/data/routes';
import { CLASS_STATS, CLASS_LABEL, type CombatClass } from '../sim/config';
import type { RosterEntry } from '../game/characterConfig';
import '../ui/pages.css';

type Slot = string | null;
const DECK_ICONS = ['crown', 'swords', 'snowflake', 'star', 'shield', 'fire'];

function avgCost(cards: Slot[], byId: Map<string, RosterEntry>) {
  const c = cards.filter(Boolean).map((id) => byId.get(id!)).filter(Boolean).map((e) => CLASS_STATS[e!.config.combatClass].cost);
  return c.length ? c.reduce((a, b) => a + b, 0) / c.length : 0;
}

function validate(cards: Slot[], byId: Map<string, RosterEntry>): string | null {
  const filled = cards.filter(Boolean) as string[];
  const missing = filled.filter((id) => !byId.has(id));
  if (missing.length) return `${missing.length} card${missing.length > 1 ? 's are' : ' is'} no longer available. Replace ${missing.length > 1 ? 'them' : 'it'} to use this deck.`;
  if (new Set(filled).size !== filled.length) return 'Each character can only be in a deck once.';
  if (filled.length < DECK_SIZE) return `Add ${DECK_SIZE - filled.length} more character${DECK_SIZE - filled.length > 1 ? 's' : ''} to battle with this deck.`;
  return null;
}

function DeckList({ decks, activeId, dirty, onPick, onCreate }: { decks: Deck[]; activeId: string; dirty: boolean; onPick: (id: string) => void; onCreate: () => void }) {
  const { duplicate, remove } = useDecks();
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <Panel as="aside" className="dk-decks" aria-label="My decks">
      <h2 className="h-panel">My Decks</h2>
      <ul className="dk-decks__list">
        {decks.map((d, i) => {
          const on = d.id === activeId;
          return (
            <li key={d.id} className={`dk-deck ${on ? 'is-active' : ''}`}>
              <div className="dk-deck__row">
                <button type="button" className="dk-deck__pick" aria-current={on ? 'true' : undefined} onClick={() => onPick(d.id)}>
                  <Icon name={on ? 'crown' : DECK_ICONS[(i + 1) % DECK_ICONS.length]} size={22} />
                  <span className="dk-deck__name">{d.name}{on && dirty ? <i title="Unsaved changes"> •</i> : null}</span>
                  {on && <Icon name="check" size={20} className="dk-deck__check" />}
                </button>
                {on && confirm !== d.id && (
                  <span className="dk-deck__tools">
                    <button type="button" className="dk-tool" aria-label={`Duplicate ${d.name}`} title="Duplicate deck" onClick={() => { duplicate(d.id); toast(`Duplicated ${d.name}`); }}><Icon name="duplicate" size={16} /><span>Copy</span></button>
                    <button type="button" className="dk-tool" aria-label={`Delete ${d.name}`} title="Delete deck" onClick={() => setConfirm(d.id)}><Icon name="trash" size={16} /><span>Delete</span></button>
                  </span>
                )}
              </div>
              {confirm === d.id && (
                <div className="dk-deck__confirm" role="alert">
                  <span>Delete “{d.name}”?</span>
                  <button type="button" className="candy candy--red candy--sm" onClick={() => { remove(d.id); setConfirm(null); toast(`Deleted ${d.name}`, 'info'); }}><span>Delete</span></button>
                  <button type="button" className="candy candy--navy candy--sm" onClick={() => setConfirm(null)}><span>Keep</span></button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" className="dk-create" onClick={onCreate}><Icon name="plus" size={20} />Create Deck</button>
      <ul className="dk-decks__list dk-decks__locked" aria-label="Coming soon">
        {['Arena Deck', 'Event Deck'].map((n, i) => (
          <li key={n} className="dk-deck is-locked" aria-disabled="true">
            <span className="dk-deck__pick"><Icon name={i ? 'star' : 'swords'} size={22} /><span className="dk-deck__name">{n}</span><Icon name="lock" size={16} /></span>
            <span className="dk-deck__soon">Coming soon with online battles</span>
          </li>
        ))}
      </ul>
      <p className="dk-decks__note">Decks are saved on this device. No wallet needed.</p>
    </Panel>
  );
}

function MobileDeckBar({ activeId, onPick, onCreate, onRename }: { activeId: string; onPick: (id: string) => void; onCreate: () => void; onRename: () => void }) {
  const { decks, duplicate, remove } = useDecks();
  const [confirm, setConfirm] = useState(false);
  const cur = decks.find((d) => d.id === activeId);
  return (
    <div className="dk-mbar">
      <label className="field dk-mbar__pick">
        <span className="sr-only">Choose deck</span>
        <Icon name="crown" size={18} />
        <select className="select" value={activeId} onChange={(e) => onPick(e.target.value)}>
          {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
      {confirm ? (
        <span className="dk-mbar__confirm" role="alert">
          <button type="button" className="candy candy--red candy--sm" onClick={() => { remove(activeId); setConfirm(false); toast(`Deleted ${cur?.name ?? 'deck'}`, 'info'); }}><span>Delete</span></button>
          <button type="button" className="candy candy--navy candy--sm" onClick={() => setConfirm(false)}><span>Keep</span></button>
        </span>
      ) : (
        <span className="dk-mbar__tools">
          <button type="button" className="mini-btn" aria-label="Rename deck" onClick={onRename}><Icon name="pencil" size={15} /></button>
          <button type="button" className="mini-btn" aria-label="New deck" onClick={onCreate}><Icon name="plus" size={16} /></button>
          <button type="button" className="mini-btn" aria-label="Copy deck" onClick={() => { duplicate(activeId); toast('Deck copied'); }}><Icon name="duplicate" size={15} /></button>
          <button type="button" className="mini-btn" aria-label="Delete deck" onClick={() => setConfirm(true)}><Icon name="trash" size={15} /></button>
        </span>
      )}
    </div>
  );
}

function Detail({ entry, inDeck, full, slotSelected, onAdd, onRemove }: { entry?: RosterEntry; inDeck: boolean; full: boolean; slotSelected: boolean; onAdd: () => void; onRemove: () => void }) {
  if (!entry) return <Panel as="aside" className="dk-detail"><EmptyState icon="cards" title="Pick a character">Select a card to see its stats and ability.</EmptyState></Panel>;
  const st = CLASS_STATS[entry.config.combatClass];
  return (
    <Panel as="aside" className="dk-detail" aria-label={`${entry.config.name} details`}>
      <div className="dk-detail__top">
        <Link to={charPath(entry)} className="dk-detail__art" aria-label={`Open ${entry.config.name} page`}><Portrait entry={entry} size={256} /></Link>
        <div className="dk-detail__id">
          <h2 className="dk-detail__name">{entry.config.name}</h2>
          {entry.token ? <span className="dk-detail__ticker">${entry.token.ticker}<Icon name="verified" size={18} className="cp-verified" /></span> : <Badge tone="ice" icon="snowflake">Game character</Badge>}
          <div className="cp-chips"><ClassChip cls={entry.config.combatClass} compact /><SpiritDrop cost={st.cost} size="sm" /></div>
        </div>
      </div>
      <div className="stats inset">
        <StatRow tone="hp" icon="heart" label="Health" value={st.hp} />
        <StatRow tone="dmg" icon="sword" label="Damage" value={st.damage} />
        <StatRow tone="spd" icon="speed" label="Attack Speed" value={`${st.interval}s`} />
        <StatRow tone="spirit" icon="drop" label="Spirit Cost" value={st.cost} />
      </div>
      <div className="cp-ability inset dk-ability">
        <span className="ability-ico" aria-hidden="true"><Icon name="star" size={32} /></span>
        <div><span className="cp-ability__k">Special Ability</span><h3>{st.abilityName}</h3><p>{st.abilityText}</p></div>
      </div>
      {inDeck
        ? <CandyButton tone="red" size="lg" icon="close" block onClick={onRemove}>Remove from Deck</CandyButton>
        : <CandyButton tone="gold" size="lg" icon="plus" block onClick={onAdd} disabled={full && !slotSelected} title={full && !slotSelected ? 'Deck is full. Select a deck card to replace.' : undefined}>{slotSelected && full ? 'Swap into Deck' : 'Add to Deck'}</CandyButton>}
      {!inDeck && full && !slotSelected && <p className="dk-hint">Deck is full. Tap a card in your deck to swap it out.</p>}
    </Panel>
  );
}

export default function Decks() {
  const roster = useRosterSafe();
  const byId = useMemo(() => new Map(roster.map((r) => [r.config.id, r])), [roster]);
  const store = useDecks();
  const saved = store.decks.find((d) => d.id === store.activeId) ?? store.decks[0];
  const [draft, setDraft] = useState<Slot[]>(saved.cards);
  const [name, setName] = useState(saved.name);
  const [editing, setEditing] = useState(false);
  const [selId, setSelId] = useState<string | undefined>(saved.cards.find(Boolean) ?? undefined);
  const [slotSel, setSlotSel] = useState<number | null>(null);
  const [cls, setCls] = useState<CombatClass | 'all'>('all');
  const [q, setQ] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [saveAs, setSaveAs] = useState<string | null>(null);
  const dragFrom = useRef<{ kind: 'slot'; i: number } | { kind: 'col'; id: string } | null>(null);

  useEffect(() => { setDraft(saved.cards); setName(saved.name); setSlotSel(null); }, [saved.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.cards);
  const full = draft.every(Boolean);
  const err = validate(draft, byId);
  const avg = avgCost(draft, byId);

  const pick = (id: string) => { if (id === saved.id) return; if (dirty) { setPending(id); return; } store.setActive(id); };
  const doSave = () => {
    store.save({ ...saved, name, cards: draft });
    toast(err ? `Saved ${name}. ${err}` : `Saved ${name}. It's your battle deck now.`, err ? 'info' : 'ok');
  };
  const setSlot = (i: number, id: Slot) => setDraft((d) => { const n = [...d]; const at = id ? n.indexOf(id) : -1; if (at >= 0 && at !== i) n[at] = n[i]; n[i] = id; return n; });
  const add = (id: string) => {
    if (draft.includes(id)) return;
    if (slotSel !== null) { setSlot(slotSel, id); setSlotSel(null); return; }
    const empty = draft.indexOf(null);
    if (empty < 0) { toast('Deck is full. Select a deck card to swap it out.', 'info'); return; }
    setSlot(empty, id);
  };
  const removeId = (id: string) => { setDraft((d) => d.map((c) => (c === id ? null : c))); setSlotSel(null); };
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= DECK_SIZE) return; setDraft((cur) => { const n = [...cur]; [n[i], n[j]] = [n[j], n[i]]; return n; }); setSlotSel(j); };
  const onDrop = (i: number) => {
    const f = dragFrom.current; dragFrom.current = null; if (!f) return;
    if (f.kind === 'slot') { if (f.i === i) return; setDraft((cur) => { const n = [...cur]; const [x] = n.splice(f.i, 1); n.splice(i, 0, x); return n; }); }
    else setSlot(i, f.id);
  };

  const classes = Object.keys(CLASS_LABEL) as CombatClass[];
  const collection = roster.filter((r) => (cls === 'all' || r.config.combatClass === cls) && (!q.trim() || r.config.name.toLowerCase().includes(q.trim().toLowerCase()) || r.token?.ticker.toLowerCase().includes(q.trim().toLowerCase().replace(/^\$/, ''))));
  const sel = selId ? byId.get(selId) : undefined;

  return (
    <SiteShell className="page-decks">
      <header className="page-head">
        <GoldTitle icon="swords">Deck Builder</GoldTitle>
        <p>Pick eight characters and set your battle rotation.</p>
      </header>
      <div className="dk">
        <DeckList decks={store.decks} activeId={saved.id} dirty={dirty} onPick={pick} onCreate={() => { if (dirty) { toast('Save or reset your changes first.', 'info'); return; } store.create(); toast('New deck created. Add 8 characters.'); }} />

        <Panel className="dk-main">
          <MobileDeckBar activeId={saved.id} onPick={pick} onRename={() => setEditing(true)} onCreate={() => { if (dirty) { toast('Save or reset your changes first.', 'info'); return; } store.create(); toast('New deck created. Add 8 characters.'); }} />
          {pending && (
            <div className="dk-banner" role="alert">
              <span>Unsaved changes in “{name}”.</span>
              <button type="button" className="candy candy--green candy--sm" onClick={() => { doSave(); store.setActive(pending); setPending(null); }}><span>Save &amp; switch</span></button>
              <button type="button" className="candy candy--navy candy--sm" onClick={() => { store.setActive(pending); setPending(null); }}><span>Discard</span></button>
              <button type="button" className="icon-btn" aria-label="Stay on this deck" onClick={() => setPending(null)}><Icon name="close" size={18} /></button>
            </div>
          )}
          <div className="dk-head">
            {editing ? (
              <form className="dk-name-edit" onSubmit={(e) => { e.preventDefault(); const n = name.trim() || saved.name; setName(n); store.rename(saved.id, n); setEditing(false); }}>
                <label className="sr-only" htmlFor="deck-name">Deck name</label>
                <input id="deck-name" className="input" value={name} maxLength={24} autoFocus onChange={(e) => setName(e.target.value)} onBlur={(e) => { const n = e.target.value.trim() || saved.name; setName(n); store.rename(saved.id, n); setEditing(false); }} />
              </form>
            ) : (
              <button type="button" className="dk-name" onClick={() => setEditing(true)} aria-label={`Rename deck ${name}`}><span>{name}</span><Icon name="pencil" size={22} /></button>
            )}
            <span className="dk-avg"><Icon name="drop" size={22} className="dk-avg__drop" /><span><span className="dk-avg__long">Avg. Spirit Cost: </span><span className="dk-avg__short">Avg </span><b className="num">{avg ? avg.toFixed(1) : '0.0'}</b></span></span>
          </div>

          <ol className="dk-slots" aria-label="Deck cards, in rotation order">
            {draft.map((id, i) => {
              const e = id ? byId.get(id) : undefined;
              return (
                <li key={i} className={`dk-slot ${slotSel === i ? 'is-sel' : ''}`} onDragOver={(ev) => ev.preventDefault()} onDrop={() => onDrop(i)}>
                  {e ? (
                    <CharacterTile entry={e} nameless selected={slotSel === i || selId === id} draggable
                      onDragStart={() => { dragFrom.current = { kind: 'slot', i }; }}
                      onClick={() => { setSelId(id!); setSlotSel(slotSel === i ? null : i); }}
                      role="button" tabIndex={0} aria-label={`Slot ${i + 1}: ${e.config.name}`} aria-pressed={slotSel === i}
                      onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setSelId(id!); setSlotSel(slotSel === i ? null : i); } if (ev.key === 'ArrowLeft' && ev.altKey) move(i, -1); if (ev.key === 'ArrowRight' && ev.altKey) move(i, 1); }} />
                  ) : id ? (
                    <button type="button" className="dk-empty is-missing" onClick={() => { setSlotSel(i); }} aria-label={`Slot ${i + 1}: unavailable character, select to replace`}><Icon name="info" size={22} /><span>Unavailable</span></button>
                  ) : (
                    <button type="button" className={`dk-empty ${slotSel === i ? 'is-sel' : ''}`} onClick={() => setSlotSel(slotSel === i ? null : i)} aria-label={`Slot ${i + 1}: empty`}><Icon name="plus" size={26} /><span>Empty</span></button>
                  )}
                  {slotSel === i && (
                    <div className="dk-slot__tools">
                      <button type="button" className="mini-btn" aria-label="Move left" disabled={i === 0} onClick={() => move(i, -1)}><Icon name="chevronLeft" size={16} /></button>
                      {id && <button type="button" className="mini-btn mini-btn--red" aria-label="Remove card from deck" onClick={() => removeId(id)}><Icon name="close" size={14} /></button>}
                      <button type="button" className="mini-btn" aria-label="Move right" disabled={i === DECK_SIZE - 1} onClick={() => move(i, 1)}><Icon name="chevronRight" size={16} /></button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <div className={`dk-valid ${err ? 'is-warn' : dirty ? 'is-dirty' : 'is-ok'}`} role="status">
            <Icon name={err ? 'info' : dirty ? 'save' : 'check'} size={18} />
            <span>{err ?? (dirty ? 'Deck is ready. Save it to use it in battle.' : 'Deck is ready for battle.')}</span>
          </div>

          <section className="dk-rot inset" aria-labelledby="rot-title">
            <h3 id="rot-title" className="dk-rot__title">Battle Rotation <span>(Active in Battle)</span></h3>
            <div className="dk-rot__row">
              <Icon name="cycle" size={34} className="dk-rot__cycle" />
              <div className="dk-rot__hand">
                {draft.slice(0, HAND_SIZE).map((id, i) => { const e = id ? byId.get(id) : undefined; return e ? <CharacterTile key={i} entry={e} nameless selected size="sm" onClick={() => setSelId(id!)} /> : <div key={i} className="dk-empty dk-empty--sm" aria-label="Empty"><Icon name="plus" size={18} /></div>; })}
                <div className="dk-rot__next">
                  {draft[HAND_SIZE] && byId.get(draft[HAND_SIZE]!) ? <CharacterTile entry={byId.get(draft[HAND_SIZE]!)!} nameless size="sm" onClick={() => setSelId(draft[HAND_SIZE]!)} /> : <div className="dk-empty dk-empty--sm"><Icon name="plus" size={18} /></div>}
                  <span className="dk-rot__nextk">Next</span>
                </div>
              </div>
              <div className="dk-rot__text">
                <h4>4 Active Cards</h4>
                <p>Your deck cycles through all 8 characters, with 4 active in battle at a time. Play a card and the next in line takes its place.</p>
                <p className="dk-tip">Drag to reorder, or tap a deck card for arrows.</p>
              </div>
            </div>
          </section>

          <div className="dk-actions">
            <CandyButton tone="navy" size="lg" icon="reset" onClick={() => { setDraft(saved.cards); setName(saved.name); setSlotSel(null); toast('Changes reset', 'info'); }} disabled={!dirty}>Reset Deck</CandyButton>
            {!dirty && name === saved.name
              ? <button type="button" className="candy candy--green candy--lg is-saved" disabled><Icon name="check" size={24} /><span>Saved</span></button>
              : <CandyButton tone="green" size="lg" icon="save" onClick={doSave}>Save Deck</CandyButton>}
            {saveAs === null
              ? <CandyButton tone="navy" size="lg" icon="duplicate" onClick={() => setSaveAs(`${name} 2`.slice(0, 24))}>Save As…</CandyButton>
              : (
                <form className="dk-saveas" onSubmit={(e) => { e.preventDefault(); const n = saveAs.trim(); if (!n) return; store.create(n, draft); setSaveAs(null); toast(`Saved as ${n}`); }}>
                  <label className="sr-only" htmlFor="save-as">New deck name</label>
                  <input id="save-as" className="input" value={saveAs} maxLength={24} autoFocus onChange={(e) => setSaveAs(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setSaveAs(null); }} />
                  <button type="submit" className="candy candy--green candy--md"><Icon name="check" size={18} /><span>Save</span></button>
                  <button type="button" className="icon-btn" aria-label="Cancel save as" onClick={() => setSaveAs(null)}><Icon name="close" size={18} /></button>
                </form>
              )}
          </div>

          <div className="dk-filter">
            <div className="dk-filter__top">
              <h3 className="dk-rot__title">Collection <span>({collection.length})</span></h3>
              <label className="field dk-filter__search">
                <span className="sr-only">Search characters</span>
                <Icon name="search" size={18} />
                <input className="input" type="search" placeholder="Search characters…" value={q} onChange={(e) => setQ(e.target.value)} />
              </label>
            </div>
            <ScrollRow className="dk-filter__pills" label="Filter by class">
              <button type="button" role="tab" aria-selected={cls === 'all'} className={`pill ${cls === 'all' ? 'is-active' : ''}`} onClick={() => setCls('all')}><Icon name="grid" size={18} /><span>All Characters</span></button>
              {classes.map((c) => <button key={c} type="button" role="tab" aria-selected={cls === c} className={`pill ${cls === c ? 'is-active' : ''}`} onClick={() => setCls(c)}><Icon name={CLASS_ICON[c]} size={18} /><span>{CLASS_LABEL[c]}</span></button>)}
            </ScrollRow>
          </div>
          {collection.length ? (
            <div className="dk-coll" aria-label="Collection">
              {collection.map((e) => {
                const inDeck = draft.includes(e.config.id);
                return (
                  <CharacterTile key={e.config.id} entry={e} selected={selId === e.config.id} draggable={!inDeck}
                    onDragStart={() => { dragFrom.current = { kind: 'col', id: e.config.id }; }}
                    onClick={() => setSelId(e.config.id)} onDoubleClick={() => (inDeck ? removeId(e.config.id) : add(e.config.id))}
                    role="button" tabIndex={0} aria-label={`${e.config.name}${inDeck ? ', in deck' : ''}`} aria-pressed={selId === e.config.id}
                    onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setSelId(e.config.id); } }}>
                    {inDeck && <span className="tile__in" title="In your deck"><Icon name="check" size={14} /><span className="sr-only">In deck</span></span>}
                  </CharacterTile>
                );
              })}
            </div>
          ) : <EmptyState icon="search" title="No characters match">Try another name or class.</EmptyState>}

        </Panel>

        <Detail entry={sel} inDeck={!!selId && draft.includes(selId)} full={full} slotSelected={slotSel !== null}
          onAdd={() => selId && add(selId)} onRemove={() => selId && removeId(selId)} />
      </div>
      {!isComplete({ ...saved, cards: saved.cards }) && <p className="dk-foot">Battle uses your last complete saved deck until this one has 8 characters.</p>}
    </SiteShell>
  );
}
