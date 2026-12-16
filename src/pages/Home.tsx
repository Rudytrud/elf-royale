import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { SiteShell } from '../ui/shell/SiteShell';
import { CandyLink } from '../ui/components/kit';
import { Icon } from '../ui/components/Icon';
import { Portrait } from '../ui/components/Portrait';
import { useRosterSafe } from '../ui/data/sources';
import { webglAvailable } from '../ui/three/webgl';
import { charPath } from '../ui/data/routes';
import '../ui/pages.css';

const HomeLineup = lazy(() => import('../ui/three/HomeLineup'));
const LINEUP = ['starter:snowman', 'starter:nutcracker', 'starter:gingerbread-archer', 'starter:royal-elf', 'starter:santa-king', 'starter:reindeer-rider', 'starter:royal-polar-bear'];

function Flourish() {
  return (
    <svg className="flourish" viewBox="0 0 300 40" aria-hidden="true">
      <defs><linearGradient id="flg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff3b8" /><stop offset=".5" stopColor="#f2c255" /><stop offset="1" stopColor="#a8650f" /></linearGradient></defs>
      <path d="M10 28 L118 22 M182 22 L290 28" stroke="url(#flg)" strokeWidth="3" strokeLinecap="round" />
      <path d="M108 22 l10 0 -6 -5 M108 22 l10 0 -6 5" stroke="url(#flg)" strokeWidth="3" strokeLinecap="round" fill="none" transform="rotate(180 113 22)" />
      <path d="M192 22 l-10 0 6 -5 M192 22 l-10 0 6 5" stroke="url(#flg)" strokeWidth="3" strokeLinecap="round" fill="none" transform="rotate(180 187 22)" />
      <path d="M128 32 L124 10 L138 20 L150 4 L162 20 L176 10 L172 32Z" fill="url(#flg)" stroke="#5a2a05" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="150" cy="24" r="3.5" fill="#d3261f" />
    </svg>
  );
}

function StaticLineup({ ids }: { ids: string[] }) {
  const roster = useRosterSafe();
  const list = ids.map((id) => roster.find((r) => r.config.id === id)).filter(Boolean) as typeof roster;
  return (
    <div className="lineup-static" aria-label="Starter characters">
      {list.map((e) => <div key={e.config.id} className={`lineup-static__fig ${e.config.id === 'starter:royal-elf' ? 'is-hero' : ''}`}><Portrait entry={e} size={256} eager /></div>)}
    </div>
  );
}

export default function Home() {
  const roster = useRosterSafe();
  const [mode, setMode] = useState<'pending' | '3d' | 'static'>('pending');
  const [ready, setReady] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  useEffect(() => { setMode(webglAvailable() ? '3d' : 'static'); }, []);
  const launchedCount = useMemo(() => roster.filter((r) => !r.starter).length, [roster]);

  return (
    <SiteShell className="page-home">
      <section className="hero" aria-labelledby="hero-title">
        <div className={`hero__stage ${ready ? 'is-ready' : ''}`}>
          {mode === '3d' && (
            <Suspense fallback={null}>
              <HomeLineup roster={roster} onFail={() => setMode('static')} onReady={() => setReady(true)} />
            </Suspense>
          )}
          {/* pre-rendered poster of the same scene: shown while 3D loads, and as the no-WebGL fallback */}
          <picture><source media="(max-width: 1100px)" srcSet="/brand/home-lineup-m.webp" /><img className="hero__poster" src="/brand/home-lineup.webp" alt={mode === 'static' ? 'The starter characters standing on a snowy castle wall' : ''} aria-hidden={mode !== 'static'} onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; if (mode === 'static') setPosterFailed(true); }} /></picture>
          {mode === 'static' && posterFailed && <StaticLineup ids={LINEUP} />}
          <a className="hero__scroll" href="#how-title" aria-label="Scroll to how it works">More<Icon name="chevronDown" size={20} /></a>
        </div>
        <div className="hero__copy">
          <Flourish />
          <h1 id="hero-title" className="hero__title">
            <span data-text="Launch">Launch</span>
            <span data-text="Play">Play</span>
            <span data-text="Battle">Battle</span>
          </h1>
          <p className="hero__sub">The Christmas Gaming Launchpad on Solana</p>
          <div className="hero__ctas">
            <CandyLink to="/play" tone="green" size="xl" icon="gamepad" block>Play Now</CandyLink>
            <CandyLink to="/create" tone="red" size="xl" icon="rocket" block>Create Character</CandyLink>
          </div>
        </div>
        <ul className="features">
          <li><Icon name="rocket" size={46} /><h2>Launch a Coin</h2><p>Design a character and launch its token in minutes</p></li>
          <li><Icon name="swords" size={46} /><h2>Battle for Glory</h2><p>Build a deck of eight and outplay your rival</p></li>
          <li><Icon name="users" size={46} /><h2>Grow the Ecosystem</h2><p>Every launch adds a new character anyone can play</p></li>
          <li><Icon name="trophy" size={46} /><h2>Compete &amp; Win</h2><p>Ranked seasons open with online battles</p></li>
        </ul>
      </section>

      <section className="how" aria-labelledby="how-title">
        <div className="how__panel panel panel--snow">
          <span className="panel__snow" aria-hidden="true" />
          <h2 id="how-title" className="how__title">How the gaming launchpad works</h2>
          <ol className="how__steps">
            <li>
              <span className="how__n" aria-hidden="true">1</span>
              <div><h3>Design a character</h3><p>Pick a base, outfit, armor, weapon and color in the creator. Its combat class decides how it fights.</p></div>
            </li>
            <li>
              <span className="how__n" aria-hidden="true">2</span>
              <div><h3>Launch its coin</h3><p>Connect a wallet and launch the character's token on pump.fun. When the launch is verified on-chain, the character is registered.</p></div>
            </li>
            <li>
              <span className="how__n" aria-hidden="true">3</span>
              <div><h3>Everyone can play it</h3><p>Every verified launch adds a free playable character. Anyone can put it in a deck and battle with it, no token required.</p></div>
            </li>
          </ol>
          <div className="how__rules">
            <div><Icon name="shield" size={26} /><p><b>Stats never depend on price.</b> A character fights the same whether its coin is worth nothing or a fortune. Class sets the stats.</p></div>
            <div><Icon name="gamepad" size={26} /><p><b>No wallet needed to play.</b> Battles, decks and AI practice work as a guest. Decks are saved on this device.</p></div>
            <div><Icon name="snowflake" size={26} /><p><b>Starters are game characters.</b> The {roster.filter((r) => r.starter).length} built-in characters have no token and no market data.</p></div>
          </div>
          <div className="how__links">
            <CandyLink to="/explore" tone="navy" size="md" icon="search">Explore {launchedCount > 0 ? `${launchedCount} launched` : 'characters'}</CandyLink>
            <CandyLink to="/decks" tone="navy" size="md" icon="cards">Build a deck</CandyLink>
            <CandyLink to="/leaderboard" tone="navy" size="md" icon="trophy">Leaderboard</CandyLink>
          </div>
        </div>
        <p className="how__fine">Starter roster: {roster.filter((r) => r.starter).map((r, i, a) => <span key={r.config.id}><Link to={charPath(r)}>{r.config.name}</Link>{i < a.length - 1 ? ', ' : ''}</span>)}</p>
      </section>
    </SiteShell>
  );
}
