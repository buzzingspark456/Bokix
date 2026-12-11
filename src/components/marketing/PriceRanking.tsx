import React from 'react';
import { Reveal } from './MarketingLayout';
import BokixWordmark from '../shared/BokixWordmark';

// ── Samma innehåll, olika pris (2026-11-30) ─────────────────────────────
// Användaren: ranka våra priser mot vad samma sak kostar hos andra, och visa
// aldrig något som inte ingår. Därför räknas bara det som finns i båda:
// bokföring, cirka 30 kvitton och 10 kundfakturor i månaden. Bokslut och
// årsredovisning är inte med (hos andra säljs de ihop, och Bokix har ingen
// årsredovisning). Team: dessutom lön till två anställda. Handel: dessutom
// lager och order. Listpriser enligt prissidorna 30 november 2026
// (årsbetalning eller 12 månaders avtal där det finns).
//
// Fortnox Solo: Liten 349 (Bokföring + Fakturering Plus) + Access 99 (100–999
//   verifikationer/år) + 20 kvittotolkningar utöver de 10 som ingår × 4,90 = 98
//   → 546.
// Fortnox Team: 546 + Lön 199 + 2 × 25 = 795.
// Fortnox Handel: 795 + Lager 369 + Offert & Order 99 = 1 263.
// Spiris Solo: Driva 349 + 20 tolkningar × 3,90 = 78 → 427.
// Spiris Team: Växa 749 (lön och tolkning obegränsat).
// Spiris Handel: 749 + Lager 249 + Offert & Order 129 = 1 127.
// Bokio Solo: Premium 359 (fakturering och bank ingår).
// Bokio Team: Business 459 + 1 extra anställd 29 = 488.
// Bokio Handel: lager och order finns inte på prissidan.

export const PRICES_CHECKED = '30 november 2026';

/** Ett exempel: vad samma innehåll kostar hos var och en (null = finns inte). */
interface Scenario {
  title: string;
  who: string;
  rows: Record<string, { price: number | null; how: string }>;
  note?: string;
}

export const SCENARIOS: Record<string, Scenario> = {
  solo: {
    title: 'Samma som Solo',
    who: 'Cirka 30 kvitton och 10 fakturor i månaden, utan anställda.',
    rows: {
      bokix: { price: 129, how: 'Solo' },
      fortnox: { price: 546, how: 'Liten 349 + Access 99 + 20 kvitton 98' },
      spiris: { price: 427, how: 'Driva 349 + 20 kvitton 78' },
      bokio: { price: 359, how: 'Premium 359' },
    },
  },
  team: {
    title: 'Samma som Team',
    who: 'Samma sak, och lön till två anställda varje månad.',
    rows: {
      bokix: { price: 179, how: 'Team, lön ingår' },
      fortnox: { price: 795, how: 'Som Solo 546 + Lön 199 + 2 anställda 50' },
      spiris: { price: 749, how: 'Växa 749, lön ingår' },
      bokio: { price: 488, how: 'Business 459 + extra anställd 29' },
    },
  },
  trade: {
    title: 'Samma som Handel',
    who: 'Samma sak, och lager och order för dig som säljer varor.',
    note: 'Handel går inte att välja än. Anmäl intresse på prissidan.',
    rows: {
      bokix: { price: 349, how: 'Handel, lön, lager och order ingår' },
      fortnox: { price: 1263, how: 'Som Team 795 + Lager 369 + Offert & Order 99' },
      spiris: { price: 1127, how: 'Växa 749 + Lager 249 + Offert & Order 129' },
      bokio: { price: null, how: 'Lager och order finns inte på prissidan' },
    },
  },
};

const NAMES: Record<string, string> = { bokix: 'Bokix', fortnox: 'Fortnox', spiris: 'Spiris', bokio: 'Bokio' };
const fmt = (n: number) => n.toLocaleString('sv-SE');

/** `vendors`: vilka som jämförs, t.ex. ['fortnox'] eller alla tre. */
export default function PriceRanking({ vendors = ['fortnox', 'spiris', 'bokio'], title = 'Samma innehåll, olika pris' }: { vendors?: string[]; title?: React.ReactNode }) {
  // Alla planer visas, även Handel där någon saknar lager ("Finns inte").
  const scenarios = Object.entries(SCENARIOS);
  return (
    <>
      <style>{PR_CSS}</style>
      <Reveal className="prk-head">
        <h2 className="kx-h2 prk-h2">{title}</h2>
        <p className="prk-lead">Vad det du får i varje plan kostar hos {vendors.length === 1 ? NAMES[vendors[0]] : 'de andra'}, per månad. Listpriser {PRICES_CHECKED}. Moms anges inte på deras prissidor, hos Bokix tillkommer ingen.</p>
      </Reveal>
      <div className="prk-grid">
        {scenarios.map(([key, sc], si) => {
          const list = ['bokix', ...vendors].map(v => ({ v, ...sc.rows[v] }));
          const priced = list.filter((r): r is typeof r & { price: number } => r.price != null).sort((a, b) => a.price - b.price);
          const missing = list.filter(r => r.price == null);
          const max = Math.max(...priced.map(r => r.price));
          const bokix = sc.rows.bokix.price!;
          return (
            <Reveal key={key} delay={si * 90} className="prk-card">
              <h3>{sc.title}</h3>
              <p className="prk-who">{sc.who}</p>
              <ol className="prk-list">
                {priced.map((r, i) => (
                  <li key={r.v} className={r.v === 'bokix' ? 'is-us' : ''}>
                    <div className="prk-row">
                      <span className="prk-rank">{i + 1}</span>
                      {r.v === 'bokix' ? <BokixWordmark height={19} style={{ display: 'block' }} /> : <b>{NAMES[r.v]}</b>}
                      <span className="prk-price">{fmt(r.price)} kr<small>/mån</small></span>
                    </div>
                    <div className="prk-bar"><span style={{ '--w': `${Math.max(6, (r.price / max) * 100)}%`, transitionDelay: `${0.2 + i * 0.12}s` }} /></div>
                    <div className="prk-how">{r.how}{r.v !== 'bokix' && <em> · {fmt((r.price - bokix) * 12)} kr mer per år</em>}</div>
                  </li>
                ))}
                {missing.map(r => (
                  <li key={r.v} className="is-missing">
                    <div className="prk-row"><span className="prk-rank">–</span><b>{NAMES[r.v]}</b><span className="prk-price prk-na">Finns inte</span></div>
                    <div className="prk-how">{r.how}</div>
                  </li>
                ))}
              </ol>
              {sc.note && <p className="prk-note">{sc.note}</p>}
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
.prk-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px; }
.prk-card { padding: 28px 26px 24px; border-radius: 24px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); }
.prk-card h3 { margin: 0; font-size: 21px; font-weight: 700; color: var(--mkt-ink); }
.prk-who { margin: 6px 0 22px; font-size: 14.5px; line-height: 1.5; color: var(--mkt-muted); }
.prk-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; }
.prk-row { display: flex; align-items: center; gap: 10px; }
.prk-rank { display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; font-size: 13px; font-weight: 800; color: var(--mkt-muted); background: var(--mkt-ivory); }
.prk-row b { font-size: 16px; color: var(--mkt-ink); }
.prk-price { margin-left: auto; font-size: 18px; font-weight: 800; color: var(--mkt-ink); font-variant-numeric: tabular-nums; }
.prk-price small { font-size: 12.5px; font-weight: 600; color: var(--mkt-muted); }
.prk-na { font-size: 14px; font-weight: 700; color: var(--mkt-muted); }
.prk-bar { height: 10px; margin: 8px 0 6px 36px; border-radius: 999px; background: var(--mkt-border-soft); overflow: hidden; }
.prk-bar span { display: block; height: 100%; width: 0; border-radius: 999px; background: #9aa8a0; transition: width .8s cubic-bezier(.2,.8,.2,1); }
.lp-in .prk-bar span { width: var(--w); }
.prk-how { margin: 4px 0 0 36px; font-size: 12.5px; line-height: 1.45; color: var(--mkt-muted); }
.prk-how em { font-style: normal; font-weight: 700; color: #b4462f; }
html[data-theme="dark"] #lp-root .prk-how em { color: #f19a86; }
.is-us .prk-rank { color: #fff; background: var(--mkt-accent-green-fg); }
.is-us .prk-bar span { background: linear-gradient(90deg, #14b8a6, #3fbf6c); }
.is-us .prk-price { color: var(--mkt-accent-green-fg); }
.prk-note { margin: 18px 0 0; padding-top: 14px; border-top: 1px solid var(--mkt-border-soft); font-size: 13px; color: var(--mkt-muted); }
@media (max-width: 640px) { .prk-head { text-align: left; } .prk-card { padding: 24px 18px 20px; } }
@media (prefers-reduced-motion: reduce) { .prk-bar span { transition: none; width: var(--w); } }
`;
