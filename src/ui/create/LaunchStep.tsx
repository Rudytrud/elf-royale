// Step 4: token details, token artwork, wallet, transaction review, signing and
// confirmation tracking. Honest "Launches open soon" state when the backend is blocked.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useCreator } from './useCreator';
import { CandyButton } from '../components/kit';
import { Icon } from '../components/Icon';
import { useWalletModal } from '../data/wallet';
import { useWallet } from '../../solana/wallet';
import { LIMITS, sanitizeToken, type BuildResponse, type FieldErrors, type LaunchStatusResponse } from '../../solana/launchShared';
import {
  ApiError, buildLaunch, checkBuiltTransaction, checkRegistration, clearPending, decodeTx, lamportsToSol, loadPending,
  newMintKeypair, prepareLaunch, savePending, submitLaunch, type PendingLaunch,
} from '../../solana/launchClient';
import { WalletRejectedError, shortAddress } from '../../solana/wallet';

type Phase = 'form' | 'preparing' | 'review' | 'signing' | 'sending' | 'tracking' | 'done' | 'error' | 'blocked';
type Track = 'submitted' | 'confirmed' | 'verified' | 'registered';

export function TokenForm({ errors, disabled }: { errors: FieldErrors; disabled?: boolean }) {
  const token = useCreator((s) => s.token); const setToken = useCreator((s) => s.setToken);
  const f = (id: keyof typeof token, label: string, opts: { max?: number; placeholder?: string; optional?: boolean; area?: boolean; transform?: (v: string) => string; prefix?: string } = {}) => {
    const err = errors[id as string];
    const val = (token[id] as string) ?? '';
    const common = {
      id: `tok-${id}`, value: val, disabled, maxLength: opts.max, placeholder: opts.placeholder, 'aria-invalid': !!err, 'aria-describedby': err ? `tok-${id}-err` : undefined,
      onChange: (e: { target: { value: string } }) => setToken({ [id]: opts.transform ? opts.transform(e.target.value) : e.target.value }),
    };
    return (
      <div className={`field ${err ? 'has-err' : ''}`}>
        <label htmlFor={`tok-${id}`}>{label}{opts.optional && <em> optional</em>}{opts.max && <span className="field__count num">{val.length}/{opts.max}</span>}</label>
        <div className="field__box">{opts.prefix && <span className="field__prefix">{opts.prefix}</span>}{opts.area ? <textarea rows={3} {...common} /> : <input type="text" autoComplete="off" spellCheck={id === 'description'} {...common} />}</div>
        {err && <p className="field__err" id={`tok-${id}-err`}>{err}</p>}
      </div>
    );
  };
  return (
    <div className="tokform">
      {f('name', 'Token name', { max: LIMITS.name, placeholder: 'Royal Elf' })}
      {f('ticker', 'Ticker', { max: LIMITS.ticker, placeholder: 'RELF', prefix: '$', transform: (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
      {f('description', 'Description', { max: LIMITS.description, area: true, placeholder: 'What makes this character worth fighting for?' })}
      <div className="tokform__links">
        {f('website', 'Website', { optional: true, placeholder: 'https://…' })}
        {f('x', 'X', { optional: true, placeholder: '@handle' })}
        {f('telegram', 'Telegram', { optional: true, placeholder: 't.me/group' })}
      </div>
    </div>
  );
}

export function LaunchPanel({ status, portrait, onRetakePortrait, onTryBattle, errors, setErrors }: {
  status: LaunchStatusResponse | null; portrait: string | null; onRetakePortrait(): void; onTryBattle(): void;
  errors: FieldErrors; setErrors(e: FieldErrors): void;
}) {
  const config = useCreator((s) => s.config);
  const token = useCreator((s) => s.token);
  const address = useWallet((s) => s.address);
  const sign = useWallet((s) => s.signTransaction);
  const openWallet = useWalletModal((s) => s.setOpen);
  const [phase, setPhase] = useState<Phase>('form');
  const [msg, setMsg] = useState<string | null>(null);
  const [review, setReview] = useState<{ nonce: string; built: BuildResponse; mintKey: ReturnType<typeof newMintKeypair>; metadataUri: string; name: string; ticker: string } | null>(null);
  const [track, setTrack] = useState<Track>('submitted');
  const [sig, setSig] = useState<string | null>(null);
  const [resumed, setResumed] = useState<PendingLaunch | null>(null);
  const [slow, setSlow] = useState(false);
  const poller = useRef<number | null>(null);

  const stopPoll = () => { if (poller.current) { clearTimeout(poller.current); poller.current = null; } };
  useEffect(() => stopPoll, []);

  const poll = useCallback((nonce: string, signature: string, started = Date.now()) => {
    stopPoll();
    const tick = async () => {
      const r = await checkRegistration(nonce, signature);
      if (r.status === 'registered') { setTrack('registered'); setPhase('done'); clearPending(); return; }
      if (r.status === 'confirmed') setTrack('verified');
      if (r.status === 'failed') { setPhase('error'); setMsg(r.reason ?? 'The launch failed.'); clearPending(); return; }
      if (r.status === 'not_found') { setPhase('error'); setMsg(r.reason ?? 'The transaction was not found on the network.'); clearPending(); return; }
      const age = Date.now() - started;
      setSlow(age > 90_000);
      poller.current = window.setTimeout(tick, age > 180_000 ? 15_000 : 3000);
    };
    void tick();
  }, []);

  // Interrupted-session resume.
  useEffect(() => {
    const p = loadPending();
    if (!p) return;
    setResumed(p);
    if (p.signature) { setSig(p.signature); setPhase('tracking'); setTrack('submitted'); poll(p.nonce, p.signature); }
  }, [poll]);


  const start = async () => {
    setMsg(null);
    const { errors: e } = sanitizeToken(token);
    setErrors(e);
    if (Object.keys(e).length) { setMsg('Fix the highlighted fields first.'); return; }
    if (!status?.enabled) { setPhase('blocked'); return; }
    if (!address) { openWallet(true); setMsg('Connect a wallet to review the launch.'); return; }
    if (!portrait) { setMsg('The token image is still rendering. Try again in a moment.'); return; }
    setPhase('preparing');
    try {
      const prep = await prepareLaunch({ wallet: address, config: config(), token, portrait });
      if (prep.status === 'blocked') { setPhase('blocked'); return; }
      if (prep.status === 'invalid') { setErrors(prep.errors); setPhase('form'); setMsg('Fix the highlighted fields first.'); return; }
      const mintKey = newMintKeypair();
      const built = await buildLaunch(prep.nonce, mintKey.publicKey.toBase58());
      const tx = decodeTx(built.transaction);
      const problem = checkBuiltTransaction(tx, { wallet: address, mint: mintKey.publicKey.toBase58(), name: prep.token.name, ticker: prep.token.ticker, metadataUri: prep.metadataUri });
      if (problem) throw new ApiError(0, 'tx_check', `Safety check failed: ${problem} Nothing was signed.`);
      savePending({ nonce: prep.nonce, mint: mintKey.publicKey.toBase58(), name: prep.token.name, ticker: prep.token.ticker, createdAt: Date.now() });
      setReview({ nonce: prep.nonce, built, mintKey, metadataUri: prep.metadataUri, name: prep.token.name, ticker: prep.token.ticker });
      setPhase('review');
    } catch (e) {
      setPhase('error'); setMsg(e instanceof Error ? e.message : 'Could not prepare the launch.');
    }
  };

  const approve = async () => {
    if (!review || !address) return;
    setMsg(null); setPhase('signing');
    try {
      const tx = decodeTx(review.built.transaction);
      const signed = await sign(tx); // wallet signs first (Phantom's guidance for multi-signer txs)
      const again = checkBuiltTransaction(signed, { wallet: address, mint: review.mintKey.publicKey.toBase58(), name: review.name, ticker: review.ticker, metadataUri: review.metadataUri });
      if (again) throw new ApiError(0, 'tx_check', `The wallet changed the transaction (${again}). Nothing was sent.`);
      signed.sign([review.mintKey]); // throwaway coin-address key, never stored
      setPhase('sending');
      const signature = await submitLaunch(review.nonce, signed);
      setSig(signature);
      savePending({ nonce: review.nonce, mint: review.mintKey.publicKey.toBase58(), signature, name: review.name, ticker: review.ticker, createdAt: Date.now() });
      setTrack('submitted'); setPhase('tracking');
      poll(review.nonce, signature);
    } catch (e) {
      if (e instanceof WalletRejectedError) { setPhase('review'); setMsg(e.message); return; }
      setPhase('error'); setMsg(e instanceof Error ? e.message : 'The transaction could not be sent.');
    }
  };

  const reset = () => { stopPoll(); setReview(null); setSig(null); setPhase('form'); setMsg(null); setSlow(false); clearPending(); setResumed(null); };
  const fees = review?.built.fees ?? [];
  const busy = phase === 'preparing' || phase === 'signing' || phase === 'sending';

  return (
    <div className="launch" aria-live="polite">
      <h2 className="h-side">Launch Token</h2>

      <div className="launch__art">
        <div className="launch__img">{portrait ? <img src={portrait} alt={`Token image for ${token.name || config().name}`} /> : <span className="stage__spinner" />}</div>
        <div>
          <p className="launch__tok">{token.name || config().name}</p>
          <p className="launch__tick num">${token.ticker || 'TICKER'}</p>
          <button type="button" className="linkbtn" onClick={onRetakePortrait} disabled={busy || phase === 'tracking'}>Use current pose</button>
        </div>
      </div>

      {resumed && !resumed.signature && phase === 'form' && (
        <div className="note note--info"><Icon name="info" size={18} /><p>You started launching <b>${resumed.ticker}</b> earlier but never signed it. Nothing was sent. Review it again to continue.</p></div>
      )}

      {(phase === 'form' || phase === 'preparing') && (
        <>
          <div className="launch__wallet">
            {address
              ? <><Icon name="wallet" size={18} /><span>Wallet <b className="num">{shortAddress(address)}</b></span></>
              : <><Icon name="wallet" size={18} /><span>No wallet connected</span><button type="button" className="linkbtn" onClick={() => openWallet(true)}>Connect</button></>}
          </div>
          {status && !status.enabled && <div className="note note--warn"><Icon name="lock" size={18} /><p><b>Launches open soon.</b> You can finish your coin details now; nothing will be created yet.</p></div>}
          <CandyButton tone="green" size="lg" block icon="rocket" onClick={start} disabled={busy}>{phase === 'preparing' ? 'Preparing…' : 'Review launch'}</CandyButton>
          <p className="launch__fine">You'll see every cost before anything happens. Nothing is sent until you approve it in your wallet.</p>
          <ol className="howto" aria-label="How launching works">
            <li><span className="howto__n">1</span><Icon name="search" size={14} /><span><b>Review</b> the exact costs and coin details</span></li>
            <li><span className="howto__n">2</span><Icon name="wallet" size={14} /><span><b>Approve</b> one transaction in your wallet</span></li>
            <li><span className="howto__n">3</span><Icon name="verified" size={14} /><span><b>Verify</b> — we confirm the coin on Solana</span></li>
            <li><span className="howto__n">4</span><Icon name="swords" size={14} /><span><b>Play</b> — your character joins every roster</span></li>
          </ol>
        </>
      )}

      {phase === 'blocked' && (
        <div className="soon">
          <span className="soon__badge"><Icon name="lock" size={26} /></span>
          <h3>Launches open soon</h3>
          <p>{status?.message ?? 'Token launches are not open yet.'} Nothing was created and no wallet request was made.</p>
          <CandyButton tone="red" icon="swords" block onClick={onTryBattle}>Try in battle</CandyButton>
          <button type="button" className="linkbtn" onClick={() => setPhase('form')}>Back to token details</button>
        </div>
      )}

      {(phase === 'review' || phase === 'signing' || phase === 'sending') && review && (
        <div className="review">
          <h3>Review the transaction</h3>
          <dl className="review__fees">
            {fees.map((f) => (<div key={f.label}><dt>{f.label}{f.note && <small>{f.note}</small>}</dt><dd className="num">{lamportsToSol(f.lamports)} SOL</dd></div>))}
            <div className="review__total"><dt>Total{review.built.feesAreEstimate ? ' (estimate)' : ''}</dt><dd className="num">{lamportsToSol(review.built.totalLamports)} SOL</dd></div>
          </dl>
          <ul className="review__facts">
            <li>Creates <b>${review.ticker}</b> on pump.fun (Solana {status?.network}). You are the creator.</li>
            <li>Coin address <span className="num">{shortAddress(review.mintKey.publicKey.toBase58())}</span></li>
            <li>Merry Mayhem never holds your keys and takes no fee.</li>
          </ul>
          {review.built.simulationError && <div className="note note--warn"><Icon name="info" size={18} /><p>{review.built.simulationError}</p></div>}
          <p className="review__promise"><Icon name="lock" size={16} /> Nothing is sent until you approve it in your wallet.</p>
          <CandyButton tone="green" size="lg" block icon="wallet" onClick={approve} disabled={busy || !!review.built.simulationError}>
            {phase === 'signing' ? 'Approve in your wallet…' : phase === 'sending' ? 'Sending…' : 'Approve in wallet'}
          </CandyButton>
          <button type="button" className="linkbtn" onClick={reset} disabled={busy}>Cancel</button>
        </div>
      )}

      {(phase === 'tracking' || phase === 'done') && (
        <div className="track">
          <h3>{phase === 'done' ? 'Character registered' : 'Launching…'}</h3>
          <ol className="track__steps">
            {(['submitted', 'confirmed', 'verified', 'registered'] as Track[]).map((t, i) => {
              const order = ['submitted', 'confirmed', 'verified', 'registered'];
              const cur = order.indexOf(track); const done = i < cur || phase === 'done'; const active = i === cur && phase !== 'done';
              return <li key={t} className={`${done ? 'is-done' : ''} ${active ? 'is-active' : ''}`}><span className="track__dot">{done ? <Icon name="check" size={14} /> : i + 1}</span>{{ submitted: 'Submitted', confirmed: 'Confirmed', verified: 'Verified', registered: 'Registered' }[t]}</li>;
            })}
          </ol>
          {slow && phase === 'tracking' && <p className="launch__fine">The network is slow. Your launch is saved; you can leave this page and come back — we'll keep checking.</p>}
          {sig && <p className="launch__fine num">Signature {shortAddress(sig)}</p>}
          {phase === 'done' && <p className="launch__fine">Your character is now playable by every player.</p>}
        </div>
      )}

      {phase === 'error' && (
        <div className="note note--err" role="alert"><Icon name="info" size={18} /><div><p>{msg}</p><button type="button" className="linkbtn" onClick={reset}>Start over</button></div></div>
      )}
      {msg && phase !== 'error' && <p className="launch__msg" role="status">{msg}</p>}
    </div>
  );
}
