// Merry Mayhem logo: the approved crest (/mm/crest.webp) with the MERRY / MAYHEM wordmark,
// on a dark badge so it reads over the snowy battlefield. Scales with `width` (the badge width).
import './logo.css';

export function LogoCrest({ width = 220, className, title = 'Merry Mayhem' }: { width?: number; className?: string; title?: string }) {
  return (
    <span className={`mm-logo${className ? ` ${className}` : ''}`} style={{ width, fontSize: `${(width / 150) * 16}px` }} role="img" aria-label={title}>
      <img src="/mm/crest.webp" alt="" width={512} height={512} decoding="async" />
      <span className="mm-logo-word" aria-hidden="true"><b>MERRY</b><b>MAYHEM</b></span>
    </span>
  );
}
