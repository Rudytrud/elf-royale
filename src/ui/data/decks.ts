// Local deck storage (guest-friendly, no wallet). Contract with battle:
//   localStorage 'elfroyale.decks'      -> { version: 1, decks: Deck[], activeId }
//   localStorage 'elfroyale.activeDeck' -> string[8] character ids (read by battle)
import { create } from 'zustand';
import { STARTER_DECK, STARTERS } from '../../game/starters';
import { MATCH } from '../../sim/config';
import { LEGACY_ID, migrateIds } from '../mm/roster';

export const DECK_SIZE = MATCH.deckSize; // 8
export const HAND_SIZE = MATCH.handSize; // 4
export interface Deck { id: string; name: string; cards: (string | null)[]; updatedAt: number }
export interface Stored { version: 1; decks: Deck[]; activeId: string }

const K_DECKS = 'elfroyale.decks';
const K_ACTIVE = 'elfroyale.activeDeck';
const uid = () => Math.random().toString(36).slice(2, 10);
export const starterDeck = (): Deck => ({ id: 'main', name: 'Main Deck', cards: [...STARTER_DECK], updatedAt: Date.now() });

function pad(cards: (string | null)[]) { const c = cards.slice(0, DECK_SIZE); while (c.length < DECK_SIZE) c.push(null); return c; }

function load(): Stored {
  try {
    const raw = localStorage.getItem(K_DECKS);
    if (raw) {
      const o = JSON.parse(raw) as Stored;
      if (o && Array.isArray(o.decks) && o.decks.length) {
        const decks = o.decks.filter((d) => d && typeof d.id === 'string').map((d) => ({ ...d, name: String(d.name || 'Deck').slice(0, 24), cards: pad(Array.isArray(d.cards) ? d.cards : []) }));
        if (decks.length) return { version: 1, decks, activeId: decks.some((d) => d.id === o.activeId) ? o.activeId : decks[0].id };
      }
    }
  } catch { /* corrupted -> reset */ }
  const d = starterDeck();
  return { version: 1, decks: [d], activeId: d.id };
}

export function isComplete(d: Deck) { return d.cards.length === DECK_SIZE && d.cards.every(Boolean) && new Set(d.cards).size === DECK_SIZE; }

function persist(s: Stored) {
  try {
    localStorage.setItem(K_DECKS, JSON.stringify(s));
    const active = s.decks.find((d) => d.id === s.activeId);
    if (active && isComplete(active)) localStorage.setItem(K_ACTIVE, JSON.stringify(active.cards));
  } catch { /* storage unavailable: decks live for this session only */ }
}

interface DeckStore extends Stored {
  setActive(id: string): void;
  create(name?: string, cards?: (string | null)[]): string;
  save(deck: Deck): void;
  rename(id: string, name: string): void;
  duplicate(id: string): string;
  remove(id: string): void;
  ensureInActive(charId: string): 'already' | 'added' | 'swapped';
}

// One-time import of the deck saved by the standalone Merry Mayhem preview site
// ('elf-royale-deck' = design ids like 'elf', 'elf-royale-deckName'). Added as an extra deck;
// existing 'elfroyale.*' decks are never overwritten and the legacy keys are left untouched.
export const K_LEGACY_DECK = 'elf-royale-deck';
export const K_LEGACY_NAME = 'elf-royale-deckName';
export const K_LEGACY_DONE = 'elfroyale.legacyImported';
type Kv = Pick<Storage, 'getItem' | 'setItem'>;
export function importLegacyDeck(s: Stored, store: Kv, known: Set<string>, fresh = false): { stored: Stored; imported?: Deck } {
  try {
    if (store.getItem(K_LEGACY_DONE)) return { stored: s };
    const raw = store.getItem(K_LEGACY_DECK);
    if (raw === null) return { stored: s }; // nothing yet: check again next visit
    store.setItem(K_LEGACY_DONE, '1');
    let ids: unknown; try { ids = JSON.parse(raw); } catch { return { stored: s }; }
    if (!Array.isArray(ids)) return { stored: s };
    const cards = migrateIds(ids.slice(0, 32), known).slice(0, DECK_SIZE);
    if (!cards.length) return { stored: s };
    let name = 'Imported deck';
    try { const n = JSON.parse(store.getItem(K_LEGACY_NAME) ?? 'null'); if (typeof n === 'string' && n.trim()) name = n.trim().slice(0, 24); } catch { /* keep default */ }
    const d: Deck = { id: `legacy-${uid()}`, name, cards: pad(cards), updatedAt: Date.now() };
    // a first-time visitor whose only deck is the imported one battles with it (if complete)
    const activate = fresh && isComplete(d);
    return { stored: { version: 1, decks: [...s.decks, d], activeId: activate ? d.id : s.activeId }, imported: d };
  } catch { return { stored: s }; }
}
const KNOWN_IDS = new Set([...STARTERS.map((e) => e.config.id), ...Object.values(LEGACY_ID)]);
function loadWithLegacy(): Stored {
  const s = load();
  if (typeof window === 'undefined') return s;
  try {
    const fresh = !localStorage.getItem(K_DECKS);
    const r = importLegacyDeck(s, localStorage, KNOWN_IDS, fresh);
    if (r.imported) persist(r.stored);
    return r.stored;
  } catch { return s; }
}

export const useDecks = create<DeckStore>((set, get) => {
  const init = loadWithLegacy();
  const commit = (p: Partial<Stored>) => { set(p as Partial<DeckStore>); const s = get(); persist({ version: 1, decks: s.decks, activeId: s.activeId }); };
  return {
    ...init,
    setActive: (id) => commit({ activeId: id }),
    create: (name, cards) => {
      const d: Deck = { id: uid(), name: (name || `Deck ${get().decks.length + 1}`).slice(0, 24), cards: pad(cards ?? []), updatedAt: Date.now() };
      commit({ decks: [...get().decks, d], activeId: d.id });
      return d.id;
    },
    save: (deck) => commit({ decks: get().decks.map((d) => (d.id === deck.id ? { ...deck, cards: pad(deck.cards), updatedAt: Date.now() } : d)) }),
    rename: (id, name) => commit({ decks: get().decks.map((d) => (d.id === id ? { ...d, name: name.trim().slice(0, 24) || d.name } : d)) }),
    duplicate: (id) => {
      const src = get().decks.find((d) => d.id === id); if (!src) return id;
      const d: Deck = { ...src, id: uid(), name: `${src.name} copy`.slice(0, 24), updatedAt: Date.now() };
      commit({ decks: [...get().decks, d], activeId: d.id });
      return d.id;
    },
    remove: (id) => {
      let decks = get().decks.filter((d) => d.id !== id);
      if (!decks.length) decks = [starterDeck()];
      commit({ decks, activeId: decks.some((d) => d.id === get().activeId) ? get().activeId : decks[0].id });
    },
    ensureInActive: (charId) => {
      const s = get(); const d = s.decks.find((x) => x.id === s.activeId) ?? s.decks[0];
      if (d.cards.includes(charId)) {
        // move it to the front so it is in the opening hand
        const cards = [charId, ...d.cards.filter((c) => c !== charId)];
        commit({ decks: s.decks.map((x) => (x.id === d.id ? { ...x, cards, updatedAt: Date.now() } : x)) });
        return 'already';
      }
      const empty = d.cards.indexOf(null);
      const cards = [...d.cards];
      if (empty >= 0) { cards.splice(empty, 1); cards.unshift(charId); commit({ decks: s.decks.map((x) => (x.id === d.id ? { ...x, cards: pad(cards), updatedAt: Date.now() } : x)) }); return 'added'; }
      cards.pop(); cards.unshift(charId);
      commit({ decks: s.decks.map((x) => (x.id === d.id ? { ...x, cards, updatedAt: Date.now() } : x)) });
      return 'swapped';
    },
  };
});

// make sure battle always has a usable active deck, even on first visit
if (typeof window !== 'undefined') { try { if (!localStorage.getItem(K_ACTIVE)) localStorage.setItem(K_ACTIVE, JSON.stringify(STARTER_DECK)); } catch { /* ignore */ } }
