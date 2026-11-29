import React, { useEffect, useRef } from 'react';
import { Receipt, ScanLine, FileText, Percent, Calculator, Wallet, Users, Landmark, CreditCard, Calendar, BarChart3, FileCheck } from '../icons';

// ── Bakgrund bakom startsidans rubrik (2026-11-29) ───────────────────────
// Ren vit grund med ett prickmönster, som rutorna i ett kollegieblock, i
// svart (vitt i mörkt läge), samma som ikonerna. Prickarna tonas ut mot kanterna
// och är svagare rakt bakom texten. Två saker gör dem levande:
//  - en ljusvåg sveper långsamt snett över ytan och tänder prickarna,
//  - prickarna närmast muspekaren lyser upp och blir större, som en
//    ficklampa över mönstret, i samma färg (bara med mus, inte på pekskärm).
//
// Utspridda över hjälten svävar tolv ikoner, en för varje del av Bokix:
// kvitton, skanning, fakturor, moms, skatt, lön, anställda, bank, kort,
// deadlines, rapporter och bokslut. De ligger huller om buller med olika
// storlek och lutning och vandrar sakta runt var för sig. Platserna är
// handplockade så att ingen hamnar bakom texten. Brickorna är solida vita med
// svart ikon; i mörkt läge solida mörka med vit ikon.
// Döljs på smal skärm. Står still vid minskad rörelse.

const DOT = 'radial-gradient(circle, #000 1.9px, rgba(0,0,0,0.5) 2.4px, transparent 3px)';
const DOT_BIG = 'radial-gradient(circle, #000 2.8px, rgba(0,0,0,0.5) 3.4px, transparent 4px)';

const CSS = `
.bxhero { position: absolute; inset: 0; overflow: hidden; pointer-events: none; background: #ffffff; --mx: -999px; --my: -999px; }
:root[data-theme="dark"] .bxhero { background: transparent; }

/* Tonad yta: svag i mitten bakom texten, tydligast runt om, borta i kanterna. */
.bxhero-grid { position: absolute; inset: 0;
  -webkit-mask-image: radial-gradient(ellipse 62% 72% at 50% 45%, rgba(0,0,0,0.3) 0%, #000 50%, transparent 82%);
          mask-image: radial-gradient(ellipse 62% 72% at 50% 45%, rgba(0,0,0,0.3) 0%, #000 50%, transparent 82%); }
.bxhero-dots { position: absolute; inset: 0; background: #111a14;
  -webkit-mask-image: ${DOT}; mask-image: ${DOT}; -webkit-mask-size: 30px 30px; mask-size: 30px 30px; }
.bxhero-dots.base { opacity: 0.22; }
:root[data-theme="dark"] .bxhero-dots { background: #f3f6f2; }
:root[data-theme="dark"] .bxhero-dots.base { opacity: 0.16; }
/* Ljusvågen: samma prickar i full styrka, synliga i ett snett band som glider över. */
.bxhero-wave { position: absolute; inset: 0; opacity: 0.5;
  -webkit-mask-image: linear-gradient(115deg, transparent 34%, #000 50%, transparent 66%); mask-image: linear-gradient(115deg, transparent 34%, #000 50%, transparent 66%);
  -webkit-mask-size: 300% 100%; mask-size: 300% 100%; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat;
  animation: bxheroWave 12s ease-in-out infinite; }
/* Ficklampan: större, starkare prickar i en mjuk cirkel kring muspekaren. */
.bxhero-lamp { position: absolute; inset: 0;
  -webkit-mask-image: radial-gradient(circle 170px at var(--mx) var(--my), #000 0%, transparent 100%);
          mask-image: radial-gradient(circle 170px at var(--mx) var(--my), #000 0%, transparent 100%); }
.bxhero-lamp { opacity: 0.75; }
.bxhero-lamp .bxhero-dots {
  -webkit-mask-image: ${DOT_BIG}; mask-image: ${DOT_BIG}; }
.lp-hero-sub { text-wrap: balance; }

/* Ikonerna: solid vit bricka med svart ikon (mörkt läge: solid mörk med vit ikon). */
.bxhero-float { position: absolute; inset: 0; }
.bxhero-ico { position: absolute; display: grid; place-items: center; width: var(--s); height: var(--s); margin-left: calc(var(--s) / -2);
  border-radius: calc(var(--s) * 0.3); color: #111a14;
  background: #ffffff; border: 1px solid rgba(17, 26, 20, 0.08);
  box-shadow: 0 14px 28px -16px rgba(10, 30, 20, 0.35);
  transform: rotate(var(--r)); animation: bxheroBob var(--d) ease-in-out infinite; animation-delay: var(--dl); }
:root[data-theme="dark"] .bxhero-ico { color: #f3f6f2; background: #1a2a1f; border-color: rgba(255, 255, 255, 0.1);
  box-shadow: 0 14px 28px -16px rgba(0, 0, 0, 0.8); }

/* Vandrar runt i en mjuk, oregelbunden bana (olika tid per ikon gör att de aldrig går i takt). */
@keyframes bxheroBob {
  0%, 100% { transform: translate(0, 0) rotate(var(--r)); }
  25% { transform: translate(14px, -12px) rotate(calc(var(--r) * 0.3)); }
  50% { transform: translate(4px, -22px) rotate(calc(var(--r) * -1)); }
  75% { transform: translate(-12px, -8px) rotate(calc(var(--r) * -0.4)); }
}
@keyframes bxheroWave { 0% { -webkit-mask-position: 100% 0; mask-position: 100% 0; } 70%, 100% { -webkit-mask-position: 0% 0; mask-position: 0% 0; } }
@media (max-width: 760px) { .bxhero-float, .bxhero-lamp { display: none; } }
@media (prefers-reduced-motion: reduce) { .bxhero-wave { display: none; } .bxhero-ico { animation: none; } }
`;

// [ikon, vänster %, topp %, storlek px, lutning grader, gungtid s]
// Spridda huller om buller på båda sidor och i hörnen, inte i en ring.
// Mitten (texten) lämnas fri. Topp räknas inom ytan under menyn.
const FLOAT = [
  [Receipt, 7, 20, 56, -8, 11.9],
  [Percent, 24, 11, 40, 9, 14.4],
  [Users, 15, 41, 44, 12, 15.3],
  [Calculator, 4, 63, 50, -4, 12.8],
  [Wallet, 21, 82, 46, 6, 13.6],
  [CreditCard, 12, 92, 38, -12, 16.1],
  [FileText, 92, 16, 52, 7, 12.2],
  [BarChart3, 79, 30, 40, -9, 15],
  [Landmark, 96, 46, 44, -6, 15.6],
  [ScanLine, 84, 62, 54, 4, 13.3],
  [Calendar, 93, 86, 42, -10, 14.1],
  [FileCheck, 74, 88, 46, 11, 16.3],
];

// Ficklampan följer musen (bara med mus och utan minskad rörelse).
function useLamp(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return undefined;
    const fine = window.matchMedia?.('(pointer: fine)').matches;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!fine || reduce) return undefined;
    let raf = 0;
    const onMove = (e) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`);
        el.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`);
      });
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => { window.removeEventListener('mousemove', onMove); cancelAnimationFrame(raf); };
  }, [ref]);
}

export default function HeroBackground() {
  const ref = useRef(null);
  useLamp(ref);
  return (
    <div className="bxhero" ref={ref} aria-hidden="true">
      <style>{CSS}</style>
      <div className="bxhero-grid">
        <div className="bxhero-dots base" />
        <div className="bxhero-wave"><div className="bxhero-dots" /></div>
        <div className="bxhero-lamp"><div className="bxhero-dots" /></div>
      </div>
      <div className="bxhero-float">
        {FLOAT.map(([Icon, x, y, size, rot, dur], i) => (
          <span
            key={i}
            className="bxhero-ico"
            style={{ left: `${x}%`, top: `calc(110px + (100% - 190px) * ${y / 100})`, '--s': `${size}px`, '--r': `${rot}deg`, '--d': `${dur}s`, '--dl': `${-i * 1.3}s` }}
          >
            <Icon size={Math.round(size * 0.42)} />
          </span>
        ))}
      </div>
    </div>
  );
}
