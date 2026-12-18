// /online — find a real opponent: Quick Match (anyone waiting), invite a friend with a link/code,
// or join a friend's code (/online?join=CODE). Guests play with a nickname; a connected wallet that
// signs the ranked-play message makes the battle count on the leaderboard (only when both players do).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MMShell, MMPage } from '../ui/mm/MMShell';
import { useRosterSafe } from '../ui/data/sources';
import { resolveDeck } from '../ui/battle/deck';
import { useSolanaWallet, useWalletModal, shortAddress } from '../ui/data/wallet';
import { onlineCall, savePass, loadPass, savedName, saveName, onlineConfigured, OnlineError, type OnlineMatch, type WalletProof } from '../net/onlineClient';
import { rankedProofMessage } from '../net/replay';
import { audio } from '../audio/audio';
import '../ui/mm/deck-play-lb.css';
import '../ui/mm/online.css';

type Phase =
  | { k: 'idle' }
  | { k: 'busy'; text: string }
  | { k: 'waiting'; m: OnlineMatch; token: string }
  | { k: 'matched'; m: OnlineMatch }
  | { k: 'error'; text: string };

const click = () => { audio.unlock(); audio.play('click'); };

export default function Online() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const roster = useRosterSafe();
  const deck = useMemo(() => resolveDeck(roster), [roster]);
  const unlaunched = deck.filter((e) => e.config.id.startsWith('custom:'));
  const joinCode = (params.get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const [name, setName] = useState(() => savedName());
  const [code, setCode] = useState(joinCode);
  const [ranked, setRanked] = useState(false);
  const [phase, setPhase] = useState<Phase>({ k: 'idle' });
  const [copied, setCopied] = useState(false);
  const { address, signProof } = useSolanaWallet();
  const { setOpen: openWallet } = useWalletModal();
  const proofRef = useRef<WalletProof | null>(null);
  const configured = onlineConfigured();

  useEffect(() => { if (!address) setRanked(false); }, [address]);

  async function walletProof(): Promise<WalletProof | null> {
    if (!ranked || !address) return null;
    const cached = proofRef.current;
    if (cached && cached.address === address && Date.now() - cached.ts < 10 * 60_000) return cached;
    const ts = Date.now();
    const sig = await signProof(rankedProofMessage(address, ts, location.host));
    proofRef.current = { address, ts, sig };
    return proofRef.current;
  }

  async function start(op: 'quick' | 'invite' | 'join') {
    click();
    if (unlaunched.length) { setPhase({ k: 'error', text: `${unlaunched.map((e) => e.config.name).join(', ')} ${unlaunched.length > 1 ? 'have' : 'has'} not been launched yet, so ${unlaunched.length > 1 ? 'they' : 'it'} can only battle the AI. Swap ${unlaunched.length > 1 ? 'them' : 'it'} out of your deck to play online.` }); return; }
    saveName(name.trim());
    try {
      setPhase({ k: 'busy', text: ranked ? 'Confirm the ranked-play message in your wallet…' : op === 'quick' ? 'Looking for an opponent…' : op === 'invite' ? 'Creating your invite…' : 'Joining…' });
      const wallet = await walletProof();
      setPhase({ k: 'busy', text: op === 'quick' ? 'Looking for an opponent…' : op === 'invite' ? 'Creating your invite…' : 'Joining…' });
      const r = await onlineCall<{ match: OnlineMatch; token: string }>(op, { name: name.trim(), deck: deck.map((e) => e.config.id), wallet, code: op === 'join' ? code : undefined });
      savePass(r.match.id, r.token);
      if (r.match.status === 'active') setPhase({ k: 'matched', m: r.match });
      else setPhase({ k: 'waiting', m: r.match, token: r.token });
    } catch (e) {
      setPhase({ k: 'error', text: e instanceof OnlineError ? e.message : (e as Error)?.message || 'Something went wrong. Try again.' });
    }
  }

  // waiting: poll until someone joins (this also tells the server we are still here)
  useEffect(() => {
    if (phase.k !== 'waiting') return;
    let stop = false;
    const id = phase.m.id, token = phase.token;
    const poll = async () => {
      if (stop) return;
      try {
        const r = await onlineCall<{ match: OnlineMatch }>('state', { id, token });
        if (stop) return;
        if (r.match.status === 'active') { setPhase({ k: 'matched', m: r.match }); return; }
        if (r.match.status !== 'waiting') { setPhase({ k: 'error', text: 'That invite expired. Start a new one.' }); return; }
      } catch { /* keep trying */ }
      setTimeout(poll, 1500);
    };
    const t = setTimeout(poll, 1200);
    return () => { stop = true; clearTimeout(t); };
  }, [phase]);

  // matched: short pause to show the opponent, then into the arena
  useEffect(() => {
    if (phase.k !== 'matched') return;
    audio.play('victory', 0.4);
    const t = setTimeout(() => nav(`/battle?online=${phase.m.id}`), 1400);
    return () => clearTimeout(t);
  }, [phase, nav]);

  async function cancel() {
    click();
    if (phase.k === 'waiting') { const token = loadPass(phase.m.id); onlineCall('cancel', { id: phase.m.id, token }).catch(() => {}); }
    setPhase({ k: 'idle' });
  }

  const inviteUrl = phase.k === 'waiting' && phase.m.code ? `${location.origin}/online?join=${phase.m.code}` : '';
  async function share() {
    click();
    try {
      if (navigator.share) await navigator.share({ title: 'Merry Mayhem battle', text: 'Battle me in Merry Mayhem!', url: inviteUrl });
      else { await navigator.clipboard.writeText(inviteUrl); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    } catch { /* user closed the share sheet */ }
  }
  async function copy() {
    click();
    try { await navigator.clipboard.writeText(inviteUrl); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ignore */ }
  }

  const busy = phase.k === 'busy' || phase.k === 'waiting' || phase.k === 'matched';
  return (
    <MMShell title="Online battle">
      <MMPage title="Battle a real player" desc="Three-minute live battles against another person. Free to play.">
        {!configured && <p className="mm-status-note">Online battles are not switched on for this site yet.</p>}

        {phase.k === 'waiting' && (
          <section className="mm-panel mm-online-wait" aria-live="polite">
            {phase.m.mode === 'quick' ? (
              <>
                <div className="mm-online-spinner" aria-hidden />
                <h2>Looking for an opponent…</h2>
                <p>You will be matched with the next person who presses Quick Match. Keep this page open.</p>
              </>
            ) : (
              <>
                <h2>Invite a friend</h2>
                <p>Send this link or code. The battle starts as soon as they open it.</p>
                <div className="mm-online-code" aria-label={`Invite code ${phase.m.code}`}>{phase.m.code}</div>
                <div className="mm-online-link"><input readOnly value={inviteUrl} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} /><button className="mm-btn mm-btn-outline" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button></div>
                <button className="mm-btn mm-btn-primary" onClick={share}>Share invite</button>
                <p className="mm-notice">Waiting for your friend… The invite expires if you leave this page.</p>
              </>
            )}
            <button className="mm-btn mm-btn-outline" onClick={cancel}>Cancel</button>
          </section>
        )}

        {phase.k === 'matched' && (
          <section className="mm-panel mm-online-wait" aria-live="assertive">
            <h2>Opponent found!</h2>
            <p className="mm-online-vs"><strong>{name.trim() || 'You'}</strong> <span>vs</span> <strong>{phase.m.names[phase.m.seat === 0 ? 1 : 0]}</strong></p>
            <p>{phase.m.ranked ? 'Ranked battle: the result counts on the leaderboard.' : 'Casual battle.'} Entering the arena…</p>
          </section>
        )}

        {!busy && (
          <div className="mm-online-grid">
            <section className="mm-panel" aria-labelledby="you-h">
              <h3 id="you-h">You</h3>
              <div className="mm-field">
                <label htmlFor="mm-name">Name shown to your opponent</label>
                <input id="mm-name" maxLength={16} value={name} placeholder="e.g. FrostyRudy" onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
              </div>
              <div className="mm-online-ranked">
                {address ? (
                  <label className="mm-check"><input type="checkbox" checked={ranked} onChange={(e) => setRanked(e.target.checked)} /> <span>Play ranked with {shortAddress(address)}<small>Your wallet signs one message to prove it is yours. No transaction, no cost.</small></span></label>
                ) : (
                  <p>Playing as a guest (casual). <button className="mm-linkbtn" onClick={() => { click(); openWallet(true); }}>Connect a wallet</button> to play ranked battles that count on the leaderboard.</p>
                )}
              </div>
              <p className="mm-notice">Battles are ranked only when both players have verified wallets. Your deck: {deck.map((e) => e.config.name).join(', ')}. <Link to="/decks">Change deck</Link></p>
            </section>

            <section className="mm-panel" aria-labelledby="quick-h">
              <h3 id="quick-h">Quick Match</h3>
              <p>Battle whoever else is looking for a match right now.</p>
              <button className="mm-btn mm-btn-primary mm-btn-block" disabled={!configured} onClick={() => start('quick')}>Find an opponent</button>
            </section>

            <section className="mm-panel" aria-labelledby="friend-h">
              <h3 id="friend-h">Play a friend</h3>
              <p>Create a private invite link, or enter a friend's code.</p>
              <button className="mm-btn mm-btn-green mm-btn-block" disabled={!configured} onClick={() => start('invite')}>Create invite link</button>
              <form className="mm-online-join" onSubmit={(e) => { e.preventDefault(); start('join'); }}>
                <input aria-label="Invite code" placeholder="CODE" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
                <button className="mm-btn mm-btn-outline" disabled={!configured || code.length !== 6}>Join</button>
              </form>
            </section>
          </div>
        )}

        {phase.k === 'busy' && <section className="mm-panel mm-online-wait" aria-live="polite"><div className="mm-online-spinner" aria-hidden /><h2>{phase.text}</h2></section>}
        {phase.k === 'error' && <p className="mm-status-note mm-online-error" role="alert">{phase.text}</p>}
      </MMPage>
    </MMShell>
  );
}
