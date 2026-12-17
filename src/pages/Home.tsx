// Merry Mayhem homepage — approved design (merry-mayhem-frontend/dist, home()), live roster data.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { MMShell } from '../ui/mm/MMShell';
import { MMGrid } from '../ui/mm/parts';
import { mmChar, sortMM } from '../ui/mm/roster';
import { useRosterSafe } from '../ui/data/sources';

const FLAKES = Array.from({ length: 24 }, (_, i) => ({
  left: `${(i * 37 + 7) % 100}%`, animationDuration: `${7 + (i % 5) * 1.9}s`, animationDelay: `-${(i * 1.7) % 12}s`, opacity: 0.16 + (i % 5) * 0.09,
}));

export default function Home() {
  const roster = useRosterSafe();
  const champions = useMemo(() => sortMM(roster.filter((e) => e.starter).map(mmChar)).slice(0, 5), [roster]);
  return (
    <MMShell>
      <section className="mm-hero">
        <img className="mm-hero-art" src="/mm/hero.webp" alt="The champions of Merry Mayhem in a snowy Christmas kingdom" {...{ fetchpriority: 'high' }} />
        <div className="mm-snowfield" aria-hidden="true">{FLAKES.map((s, i) => <i key={i} className="mm-flake" style={s} />)}</div>
        <div className="mm-hero-inner"><div className="mm-hero-copy">
          <div className="mm-eyebrow">Christmas gaming launchpad</div>
          <h1>Launch.<br />Play. <em>Battle.</em></h1>
          <p className="mm-subtitle">Create your character. Launch your coin. Conquer the kingdom.</p>
          <div className="mm-actions"><Link className="mm-btn mm-btn-primary" to="/play">Play now</Link><Link className="mm-btn mm-btn-outline" to="/create">Create character</Link></div>
          <p className="mm-meta">Free to play. No wallet required to battle.</p>
        </div></div>
      </section>

      <section className="mm-section"><div className="mm-wrap">
        <div className="mm-section-head"><div><h2>Meet the champions</h2><p>Build your army from the heroes of the North Pole.</p></div><Link className="mm-btn mm-btn-outline" to="/explore">Explore characters</Link></div>
        <MMGrid list={champions} home />
      </div></section>

      <section className="mm-section" style={{ paddingTop: 0 }}><div className="mm-wrap">
        <article className="mm-showcase">
          <div className="mm-arena-art"><img src="/mm/arena-concept.webp" alt="Approved concept art for the snowy Merry Mayhem arena" loading="lazy" /><span className="mm-image-note">Arena concept art</span></div>
          <div className="mm-showcase-copy"><h2>Rule the winter kingdom.</h2><p>Deploy your troops, master the two lanes and defend your castle in fast-paced three-minute battles.</p><Link className="mm-btn mm-btn-primary" to="/play">Enter the arena</Link></div>
        </article>
      </div></section>

      <section className="mm-section mm-launch-section"><div className="mm-wrap">
        <div className="mm-section-head"><div><h2>Bring your own hero to life.</h2><p>A gaming launchpad where each verified token introduces a character anyone can play.</p></div><Link className="mm-btn mm-btn-primary" to="/create">Create character</Link></div>
        <div className="mm-how-grid">
          <div className="mm-how"><span className="mm-symbol">♙</span><h3>Customize</h3><p>Choose a Christmas champion template, style its outfit and select a combat class.</p></div>
          <div className="mm-how"><span className="mm-symbol">◈</span><h3>Launch</h3><p>Connect a Solana wallet and launch a character token when the launchpad service is connected.</p></div>
          <div className="mm-how"><span className="mm-symbol">♜</span><h3>Battle</h3><p>After verification, the character joins the shared roster and is free for everyone to use.</p></div>
        </div>
      </div></section>
    </MMShell>
  );
}
