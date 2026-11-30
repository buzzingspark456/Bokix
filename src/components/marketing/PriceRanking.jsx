import React from 'react';
import { Reveal } from './MarketingLayout';

// ── Samma innehåll, olika pris (2026-11-30) ─────────────────────────────
// Användaren: ranka våra priser mot vad samma sak skulle kosta hos andra.
// Exempel: ett aktiebolag med cirka 30 kvitton och 10 kundfakturor i månaden,
// bokslut och årsredovisning. Team: dessutom två anställda. Listpriser enligt
// prissidorna 30 november 2026 (årsbetalning eller 12 månaders avtal där det
// finns). Varje belopp har sin uträkning, så att den går att kontrollera.
//
// Fortnox Solo: Liten 349 (Bokföring + Fakturering Plus) + Access 99 (100–999
//   verifikationer/år) + 20 kvittotolkningar utöver de 10 som ingår × 4,90 = 98
//   + Bokslut & Skatt 349 (årsredovisning ingår) = 895.
// Fortnox Team: Solo 895 + Lön 199 + 2 × 25 = 1 144.
// Spiris Solo: Driva 349 + 20 tolkningar × 3,90 = 78 + Deklaration &
//   Årsredovisning AB 1 896/år = 158 = 585.
// Spiris Team: Växa 749 (lön och tolkning obegränsat) + 158 = 907.
// Bokio Solo: Premium 359 (fakturering och bank ingår) + årsredovisning
//   1 795/år = 150 = 509.
// Bokio Team: Business 459 + 1 extra anställd 29 + 150 = 638.

export const PRICES_CHECKED = '30 november 2026';

export const SCENARIOS = {
  solo: {
    title: 'Samma som Solo',
    who: 'Aktiebolag utan anställda: cirka 30 kvitton och 10 fakturor i månaden, bokslut och årsredovisning.',
    rows: {
      bokix: { price: 129, how: 'Solo, bokslut och årsredovisning ingår' },
      fortnox: { price: 895, how: 'Liten 349 + Access 99 + 20 kvitton 98 + Bokslut & Skatt 349' },
      spiris: { price: 585, how: 'Driva 349 + 20 kvitton 78 + årsredovisning 158' },
      bokio: { price: 509, how: 'Premium 359 + årsredovisning 150' },
    },
  },
  team: {
    title: 'Samma som Team',
    who: 'Samma aktiebolag med två anställda och lön varje månad.',
    rows: {
      bokix: { price: 179, how: 'Team, lön, bokslut och årsredovisning ingår' },
      fortnox: { price: 1144, how: 'Som Solo 895 + Lön 199 + 2 anställda 50' },
      spiris: { price: 907, how: 'Växa 749 + årsredovisning 158' },
      bokio: { price: 638, how: 'Business 459 + extra anställd 29 + årsredovisning 150' },
    },
  },
};

const NAMES = { bokix: 'Bokix', fortnox: 'Fortnox', spiris: 'Spiris', bokio: 'Bokio' };
const fmt = (n) => n.toLocaleString('sv-SE');

/** `vendors`: vilka som jämförs, t.ex. ['fortnox'] eller alla tre. */
export default function PriceRanking({ vendors = ['fortnox', 'spiris', 'bokio'], title = 'Samma innehåll, olika pris' }) {
  return (
    <>
      <style>{PR_CSS}</style>
      <Reveal className="prk-head">
        <h2 className="kx-h2 prk-h2">{title}</h2>
        <p className="prk-lead">Vad det du får i Bokix kostar hos {vendors.length === 1 ? NAMES[vendors[0]] : 'de andra'}, per månad. Listpriser {PRICES_CHECKED}. Moms anges inte på deras prissidor, hos Bokix tillkommer ingen.</p>
      </Reveal>
      <div className={'prk-grid' + (vendors.length === 1 ? ' is-one' : '')}>
        {Object.entries(SCENARIOS).map(([key, sc], si) => {
          const list = ['bokix', ...vendors].map(v => ({ v, ...sc.rows[v] })).sort((a, b) => a.price - b.price);
          const max = Math.max(...list.map(r => r.price));
          const bokix = sc.rows.bokix.price;
          return (
            <Reveal key={key} delay={si * 90} className="prk-card">
              <h3>{sc.title}</h3>
              <p className="prk-who">{sc.who}</p>
              <ol className="prk-list">
                {list.map((r, i) => (
                  <li key={r.v} className={r.v === 'bokix' ? 'is-us' : ''}>
                    <div className="prk-row">
                      <span className="prk-rank">{i + 1}</span>
                      <b>{NAMES[r.v]}</b>
                      <span className="prk-price">{fmt(r.price)} kr<small>/mån</small></span>
                    </div>
                    <div className="prk-bar"><span style={{ '--w': `${Math.max(6, (r.price / max) * 100)}%`, transitionDelay: `${0.2 + i * 0.12}s` }} /></div>
                    <div className="prk-how">{r.how}{r.v !== 'bokix' && <em> · {fmt((r.price - bokix) * 12)} kr mer per år</em>}</div>
                  </li>
                ))}
              </ol>
            </Reveal>
          );
        })}
      </div>
    </>
  );
}

const PR_CSS = `
.prk-head { max-width: 780px; margin: 0 auto 40px; text-align: center; }
.prk-h2 { font-size: clamp(28px, 4vw, 44px); font-weight: 700; line-height: 1.1; letter-spacing: -0.025em; color: var(--mkt-ink); margin: 0 0 14px; }
.prk-lead { font-size: 16.5px; line-height: 1.6; color: var(--mkt-muted); margin: 0; }
.prk-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; }
.prk-card { padding: 30px 30px 26px; border-radius: 24px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); }
.prk-card h3 { margin: 0; font-size: 22px; font-weight: 700; color: var(--mkt-ink); }
.prk-who { margin: 6px 0 22px; font-size: 14.5px; line-height: 1.5; color: var(--mkt-muted); }
.prk-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; }
.prk-row { display: flex; align-items: center; gap: 10px; }
.prk-rank { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; font-size: 13px; font-weight: 800; color: var(--mkt-muted); background: var(--mkt-ivory); }
.prk-row b { font-size: 16px; color: var(--mkt-ink); }
.prk-price { margin-left: auto; font-size: 18px; font-weight: 800; color: var(--mkt-ink); font-variant-numeric: tabular-nums; }
.prk-price small { font-size: 12.5px; font-weight: 600; color: var(--mkt-muted); }
.prk-bar { height: 10px; margin: 8px 0 6px 36px; border-radius: 999px; background: var(--mkt-border-soft); overflow: hidden; }
.prk-bar span { display: block; height: 100%; width: 0; border-radius: 999px; background: #9aa8a0; transition: width .8s cubic-bezier(.2,.8,.2,1); }
.lp-in .prk-bar span { width: var(--w); }
.prk-how { margin-left: 36px; font-size: 12.5px; line-height: 1.45; color: var(--mkt-muted); }
.prk-how em { font-style: normal; font-weight: 700; color: #b4462f; }
html[data-theme="dark"] #lp-root .prk-how em { color: #f19a86; }
.is-us .prk-rank { color: #fff; background: var(--mkt-accent-green-fg); }
.is-us .prk-bar span { background: linear-gradient(90deg, #14b8a6, #3fbf6c); }
.is-us .prk-price { color: var(--mkt-accent-green-fg); }
@media (max-width: 860px) { .prk-grid { grid-template-columns: 1fr; } }
@media (max-width: 640px) { .prk-head { text-align: left; } .prk-card { padding: 24px 18px 20px; } }
@media (prefers-reduced-motion: reduce) { .prk-bar span { transition: none; width: var(--w); } }
`;
