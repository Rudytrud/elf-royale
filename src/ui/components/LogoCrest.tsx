// Elf Royale crest (matches design-reference/01-logo.png): gold crown with red gem,
// carved cream "ELF" on a wooden board, gold "ROYALE" on a red ribbon with gold rim,
// green shield with crossed candy canes and snowflake, holly sprigs, snow caps.
import { useId } from 'react';

export function LogoCrest({ width = 220, className, title = 'Elf Royale' }: { width?: number; className?: string; title?: string }) {
  const u = useId().replace(/:/g, '');
  const id = (n: string) => `${n}-${u}`;
  const url = (n: string) => `url(#${id(n)})`;
  const snow = (d: string) => <path d={d} fill={url('snow')} stroke="#ffffff" strokeWidth="1" />;
  const cane = (flip: boolean) => (
    <g transform={flip ? 'translate(300 0) scale(-1 1)' : undefined}>
      <path d="M114 250 L178 190 C186 182 199 186 199 197 C199 204 194 208 189 206" fill="none" stroke="#7a1410" strokeWidth="13" strokeLinecap="round" />
      <path d="M114 250 L178 190 C186 182 199 186 199 197 C199 204 194 208 189 206" fill="none" stroke="#fff7ef" strokeWidth="9" strokeLinecap="round" />
      <path d="M114 250 L178 190 C186 182 199 186 199 197 C199 204 194 208 189 206" fill="none" stroke="#d3261f" strokeWidth="9" strokeDasharray="5 6" />
    </g>
  );
  const holly = (x: number, y: number, flip: boolean) => (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
      <path d="M0 0 C-10 -12 -26 -10 -34 -2 C-28 -2 -26 4 -30 8 C-20 6 -12 8 -8 14 C-8 6 -4 2 0 0Z" fill="#2f8a3a" stroke="#0f3d18" strokeWidth="1.5" />
      <path d="M0 0 C-4 -14 -16 -22 -28 -22 C-24 -18 -26 -12 -32 -10 C-22 -8 -14 -4 -12 2Z" fill="#3fa14a" stroke="#0f3d18" strokeWidth="1.5" />
      <circle cx="-4" cy="4" r="5.5" fill="#d3261f" stroke="#6e0d0a" strokeWidth="1.2" />
      <circle cx="5" cy="1" r="5" fill="#e23a30" stroke="#6e0d0a" strokeWidth="1.2" />
      <circle cx="1" cy="-7" r="4.6" fill="#d3261f" stroke="#6e0d0a" strokeWidth="1.2" />
      <circle cx="-5.5" cy="2.5" r="1.4" fill="#fff" opacity=".8" />
    </g>
  );
  return (
    <svg className={className} width={width} viewBox="0 0 300 270" role="img" aria-label={title} style={{ height: 'auto', overflow: 'visible' }}>
      <defs>
        <linearGradient id={id('gold')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff3a8" /><stop offset=".55" stopColor="#f6b21a" /><stop offset="1" stopColor="#c97a0a" /></linearGradient>
        <linearGradient id={id('rim')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe08a" /><stop offset="1" stopColor="#9a5e10" /></linearGradient>
        <linearGradient id={id('red')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d23a2c" /><stop offset=".6" stopColor="#a81d16" /><stop offset="1" stopColor="#6c0f0b" /></linearGradient>
        <linearGradient id={id('redDark')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8a1712" /><stop offset="1" stopColor="#4d0907" /></linearGradient>
        <linearGradient id={id('wood')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8a4f27" /><stop offset="1" stopColor="#4e2a12" /></linearGradient>
        <linearGradient id={id('cream')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fffaf0" /><stop offset=".6" stopColor="#efe2c8" /><stop offset="1" stopColor="#cdb994" /></linearGradient>
        <linearGradient id={id('green')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2f9a45" /><stop offset="1" stopColor="#135a24" /></linearGradient>
        <linearGradient id={id('snow')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#c7d6f2" /></linearGradient>
        <radialGradient id={id('gem')} cx=".4" cy=".35"><stop offset="0" stopColor="#ff8a7a" /><stop offset=".5" stopColor="#d41f1a" /><stop offset="1" stopColor="#6e0806" /></radialGradient>
        <linearGradient id={id('hi')} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".75" /><stop offset=".42" stopColor="#fff" stopOpacity=".12" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".18" /></linearGradient>
        <filter id={id('ds')} x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#1a0a02" floodOpacity=".55" /></filter>
      </defs>
      <title>{title}</title>
      <g filter={url('ds')}>
        {/* ribbon tails */}
        <path d="M6 132 L56 124 L60 186 L10 196 L26 162Z" fill={url('redDark')} stroke={url('rim')} strokeWidth="5" strokeLinejoin="round" />
        <path d="M294 132 L244 124 L240 186 L290 196 L274 162Z" fill={url('redDark')} stroke={url('rim')} strokeWidth="5" strokeLinejoin="round" />
        {/* shield */}
        <path d="M84 176 H216 L208 222 C196 244 174 258 150 266 C126 258 104 244 92 222Z" fill={url('green')} stroke={url('rim')} strokeWidth="7" strokeLinejoin="round" />
        <path d="M98 186 H202 L196 220 C186 238 170 249 150 255 C130 249 114 238 104 220Z" fill="none" stroke="#5fd07a" strokeOpacity=".35" strokeWidth="2" />
        {cane(false)}{cane(true)}
        <g stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity=".95">
          <path d="M150 186v20M141.3 191l17.4 10M141.3 201l17.4-10" />
        </g>
        {/* ribbon main */}
        <path d="M34 120 C100 104 200 104 266 120 L262 184 C200 170 100 170 38 184Z" fill={url('red')} stroke={url('rim')} strokeWidth="7" strokeLinejoin="round" />
        <path d="M46 130 C104 117 196 117 254 130" fill="none" stroke="#ffb59a" strokeOpacity=".55" strokeWidth="3" />
        <path d="M44 176 C104 163 196 163 256 176" fill="none" stroke="#3a0705" strokeOpacity=".55" strokeWidth="3" />
        {snow('M40 121 C60 108 78 116 92 112 C110 106 124 112 140 108 C126 118 112 116 96 120 C80 124 62 118 46 128Z')}
        {snow('M260 121 C240 108 222 116 208 112 C190 106 176 112 160 108 C174 118 188 116 204 120 C220 124 238 118 254 128Z')}
        {/* wooden board */}
        <path d="M76 64 H224 L230 124 H70Z" fill={url('wood')} stroke="#2e1606" strokeWidth="4" strokeLinejoin="round" />
        <path d="M80 82 H220 M78 104 H222" stroke="#2e1606" strokeOpacity=".45" strokeWidth="2" />
        {snow('M72 70 C88 54 104 64 118 58 C134 52 144 62 152 58 C164 52 180 62 196 58 C212 54 222 62 230 70 C214 66 200 72 186 68 C168 64 150 72 134 68 C116 64 96 72 72 70Z')}
        {holly(78, 116, false)}{holly(222, 116, true)}
        {/* crown */}
        <path d="M100 64 L94 18 L124 40 L150 6 L176 40 L206 18 L200 64Z" fill={url('gold')} stroke="#7d4a0c" strokeWidth="4" strokeLinejoin="round" />
        <path d="M100 52 H200 V66 H100Z" fill={url('rim')} stroke="#7d4a0c" strokeWidth="3" />
        <path d="M150 26 L162 42 L150 58 L138 42Z" fill={url('gem')} stroke="#5a0806" strokeWidth="2.5" />
        <circle cx="94" cy="16" r="6" fill={url('gold')} stroke="#7d4a0c" strokeWidth="2" />
        <circle cx="206" cy="16" r="6" fill={url('gold')} stroke="#7d4a0c" strokeWidth="2" />
        <circle cx="150" cy="5" r="6" fill={url('gold')} stroke="#7d4a0c" strokeWidth="2" />
        {snow('M96 22 C100 14 108 18 112 26 C106 26 100 28 96 22Z')}
        {snow('M188 26 C192 18 200 14 204 22 C200 28 194 26 188 26Z')}
        {/* ELF */}
        <text x="150" y="121" textAnchor="middle" fontFamily="'Lilita One', system-ui" fontSize="68" letterSpacing="3" fill="#2e1606" transform="translate(0 4)">ELF</text>
        <text x="150" y="121" textAnchor="middle" fontFamily="'Lilita One', system-ui" fontSize="68" letterSpacing="3" fill={url('cream')} stroke="#3a1d08" strokeWidth="4" paintOrder="stroke" strokeLinejoin="round">ELF</text>
        <text x="150" y="121" textAnchor="middle" fontFamily="'Lilita One', system-ui" fontSize="68" letterSpacing="3" fill={url('hi')}>ELF</text>
        {/* ROYALE */}
        <text x="150" y="171" textAnchor="middle" fontFamily="'Lilita One', system-ui" fontSize="50" letterSpacing="1" fill="#3a1503" transform="translate(0 5)">ROYALE</text>
        <text x="150" y="171" textAnchor="middle" fontFamily="'Lilita One', system-ui" fontSize="50" letterSpacing="1" fill={url('gold')} stroke="#3a1503" strokeWidth="5" paintOrder="stroke" strokeLinejoin="round">ROYALE</text>
        <text x="150" y="171" textAnchor="middle" fontFamily="'Lilita One', system-ui" fontSize="50" letterSpacing="1" fill={url('hi')}>ROYALE</text>
        <text x="150" y="169.5" textAnchor="middle" fontFamily="'Lilita One', system-ui" fontSize="50" letterSpacing="1" fill="none" stroke="#fff6cc" strokeOpacity=".55" strokeWidth="1">ROYALE</text>
        {holly(30, 150, false)}{holly(270, 150, true)}
      </g>
    </svg>
  );
}
