// Explore grid card (design-reference/05): portrait left, identity + market
// right, Play / Trade below. Starters: "Game character" badge, no market fields.
import { Link, useNavigate } from 'react-router-dom';
import type { RosterEntry } from '../../game/characterConfig';
import { CLASS_STATS } from '../../sim/config';
import { Portrait } from './Portrait';
import { ClassChip, SpiritDrop, ProgressBar, Badge, Skeleton, CandyButton, CandyLink } from './kit';
import { Icon } from './Icon';
import { useMarketSafe } from '../data/sources';
import { usd, pct, pumpUrl } from '../data/format';
import { charPath } from '../data/routes';
import { useDecks } from '../data/decks';
import { toast } from './Toast';

export function usePlayWith() {
  const nav = useNavigate();
  const ensure = useDecks((s) => s.ensureInActive);
  return (e: RosterEntry) => {
    const r = ensure(e.config.id);
    toast(r === 'swapped' ? `${e.config.name} swapped into your deck's opening hand` : `${e.config.name} is in your opening hand`);
    nav('/play');
  };
}

function MarketBlock({ mint }: { mint: string }) {
  const m = useMarketSafe(mint);
  if (m.status === 'loading') return (
    <div className="xcard__market" aria-busy="true"><Skeleton w="80%" /><Skeleton w="64%" /><Skeleton w="100%" h={12} /></div>
  );
  if (m.status !== 'ok' || !m.data) return <div className="xcard__market"><span className="na-pill"><Icon name="bars" size={14} />Market data unavailable</span></div>;
  const d = m.data;
  return (
    <div className="xcard__market">
      <div className="xcard__kv"><span>MC:</span><b>{usd(d.marketCapUsd)}</b></div>
      <div className="xcard__kv"><span>Vol:</span><b>{usd(d.volume24hUsd)}</b></div>
      {d.bonded ? <Badge tone="gold" icon="check">Bonded</Badge>
        : d.bondingProgress !== undefined ? (
          <div className="xcard__bond"><span>Bonding {Math.round(d.bondingProgress)}%</span><ProgressBar value={d.bondingProgress} label="Bonding progress" /></div>
        ) : <span className="xcard__muted">Bonding: unavailable</span>}
    </div>
  );
}

function Change({ mint }: { mint: string }) {
  const m = useMarketSafe(mint);
  const c = m.data?.change24h;
  if (m.status !== 'ok' || c === undefined) return null;
  return <span className={`chg ${c >= 0 ? 'chg--up' : 'chg--down'}`}><Icon name={c >= 0 ? 'arrowUp' : 'arrowDown'} size={12} />{pct(c)}</span>;
}

export function ExploreCard({ entry, featured }: { entry: RosterEntry; featured?: boolean }) {
  const play = usePlayWith();
  const c = entry.config; const st = CLASS_STATS[c.combatClass];
  const mint = entry.token?.mint;
  return (
    <article className={`xcard ${featured ? 'is-featured' : ''} ${entry.starter ? 'is-starter' : ''}`}>
      <Link to={charPath(entry)} className="xcard__art" aria-label={`${c.name} details`} tabIndex={-1}>
        <Portrait entry={entry} size={256} />
        {entry.starter && <span className="xcard__ribbon"><Icon name="snowflake" size={12} />Free starter</span>}
      </Link>
      <div className="xcard__body">
        <div className="xcard__head">
          <h3 className="xcard__name"><Link to={charPath(entry)}>{c.name}</Link></h3>
          {entry.token && <div className="xcard__sub"><span className="xcard__ticker">${entry.token.ticker}</span>{mint && <Change mint={mint} />}</div>}
        </div>
        <div className="xcard__chips"><ClassChip cls={c.combatClass} compact /><SpiritDrop cost={st.cost} size="sm" /></div>
        <span className="xcard__ability"><Icon name="star" size={14} />{st.abilityName}</span>
        {mint ? <MarketBlock mint={mint} /> : (
          <dl className="xcard__glance">
            <div><dt><Icon name="heart" size={13} />HP</dt><dd>{st.hp}</dd></div>
            <div><dt><Icon name="sword" size={13} />DMG</dt><dd>{st.damage}</dd></div>
            <div><dt><Icon name="bow" size={13} />Range</dt><dd>{st.range < 1.5 ? 'Melee' : st.range}</dd></div>
          </dl>
        )}
      </div>
      <div className="xcard__actions">
        <CandyButton tone="green" size="md" icon="gamepad" onClick={() => play(entry)}>Play</CandyButton>
        {mint ? <CandyLink tone="red" size="md" icon="bars" to={pumpUrl(mint)} aria-label={`Trade ${entry.token?.ticker} on pump.fun (opens in a new tab)`}>Trade</CandyLink>
          : <CandyLink tone="navy" size="md" icon="info" to={charPath(entry)}>Details</CandyLink>}
      </div>
    </article>
  );
}
