import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, FileText, ScanLine, Inbox, Landmark, Percent, FileCheck, BarChart3, Wallet, Mail, Send, Calendar, Banknote, ClipboardList, Package, Truck, Tag } from '../icons';
import { Reveal } from './MarketingLayout';
import { PLAN_TIERS, TRADE_TIER } from '../../utils/plans';
import TradeInterestModal from './TradeInterestModal';
import type { IconProps } from '../icons';

/** En plans rader på kortet: ikon och text, och ev. en inledning ("Allt i Solo, och"). */
interface CardList { intro: string | null; items: [React.ComponentType<IconProps>, string][] }

// Planernas innehåll på korten. En källa för prissidan och plankorten på
// produktsidorna (2026-11-30), så att de aldrig säger olika saker.
export const CARD_LISTS: Record<string, CardList> = {
  solo: { intro: null, items: [[BookOpen, 'Verifikationer, kontoplan och huvudbok'], [FileText, 'Fakturor och offerter med din logga'], [ScanLine, 'Avläsning av kvitton och fakturor'], [Inbox, 'Leverantörsfakturor med förfallopåminnelse'], [Landmark, 'Bank: import och avstämning'], [Percent, 'Momsdeklaration, fil till Skatteverket'], [FileCheck, 'Bokslut och inkomstdeklaration'], [BarChart3, 'Resultat, balans och SIE-export']] },
  employer: { intro: 'Allt i Solo, och', items: [[Wallet, 'Lönekörning med skatteavdrag'], [Mail, 'Lönebesked som PDF och mejl'], [Send, 'Arbetsgivardeklaration till Skatteverket'], [Calendar, 'Semester och utlägg i lönen'], [Banknote, 'Betalfil till banken']] },
  trade: { intro: 'Allt i Team, och', items: [[ClipboardList, 'Order, delleverans och restorder'], [Package, 'Artikelregister och lager som dras automatiskt'], [Truck, 'Inköpsorder till leverantörer'], [Tag, 'Prissättning med marginalmål'], [FileText, 'Orderbekräftelse och följesedel']] },
};

const PLANS = [...PLAN_TIERS, TRADE_TIER];

/** Alla planer som kort, i stället för en "Från 129 kr"-ruta. `featured` är
 * planen som passar sidan bäst (t.ex. Team på lönesidan). */
export default function PlanCards({ featured = 'solo', only, badge = true, title = 'Välj det som passar ditt företag', lead = '30 dagar gratis. Ingen moms tillkommer och ingen bindningstid på månadsplanen.' }: {
  /** Planen som passar sidan bäst. */
  featured?: string;
  /** Bara dessa planer, annars alla. */
  only?: string[];
  badge?: boolean;
  title?: React.ReactNode;
  lead?: React.ReactNode;
}) {
  const navigate = useNavigate();
  const [interestOpen, setInterestOpen] = useState(false);
  const start = (id: string) => navigate('/', { state: { enterApp: true, authMode: 'signup', plan: `${id}_monthly` } });
  return (
    <>
      <style>{PLAN_CARDS_CSS}</style>
      <Reveal className="plc-head">
        <h2 className="kx-h2 plc-h2">{title}</h2>
        <p className="plc-lead">{lead}</p>
      </Reveal>
      <div className="plc-grid">
        {PLANS.filter(t => !only || only.includes(t.id)).map((t, i) => {
          const soon = t.id === TRADE_TIER.id;
          const list = CARD_LISTS[t.id];
          return (
            <Reveal key={t.id} delay={i * 80} className={'plc-card' + (t.id === featured ? ' is-featured' : '')}>
              {badge && t.id === featured && !soon && <span className="plc-badge">Rekommenderas</span>}
              <h3 className="plc-name">{t.name}</h3>
              <p className="plc-sub">{t.subtitle}</p>
              <div className="plc-price">{t.monthlyPrice} kr<small>/mån</small></div>
              <p className="plc-year">{t.yearlyMonthlyPrice} kr/mån med årsplan</p>
              {soon
                ? <button type="button" className="plc-btn" onClick={() => setInterestOpen(true)}>Anmäl intresse</button>
                : <button type="button" className="plc-btn" onClick={() => start(t.id)}>Prova gratis i 30 dagar</button>}
              {list.intro && <p className="plc-intro">{list.intro}</p>}
              <ul className="plc-list">
                {list.items.map(([Icon, text]) => (
                  <li key={text}><span className={`plc-ico plc-ico-${t.id}`} aria-hidden="true"><Icon size={14} /></span>{text}</li>
                ))}
              </ul>
            </Reveal>
          );
        })}
      </div>
      <p className="plc-more"><Link to="/priser">Se allt som ingår i varje plan</Link></p>
      <TradeInterestModal open={interestOpen} onClose={() => setInterestOpen(false)} />
    </>
  );
}

export const PLAN_CARDS_CSS = `
.plc-head { max-width: 760px; margin: 0 auto 48px; text-align: center; }
.plc-h2 { font-size: clamp(28px, 4vw, 44px); font-weight: 700; line-height: 1.1; letter-spacing: -0.025em; color: var(--mkt-ink); margin: 0 0 14px; }
.plc-lead { font-size: 17px; line-height: 1.6; color: var(--mkt-muted); margin: 0; }
.plc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px; align-items: stretch; }
.plc-grid:has(> :nth-child(2):last-child) { max-width: 780px; margin: 0 auto; }
.plc-grid:has(> :only-child) { max-width: 420px; margin: 0 auto; }
.plc-card { position: relative; display: flex; flex-direction: column; padding: 30px 26px 30px; border-radius: 20px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); }
.plc-card.is-featured { border: 2px solid color-mix(in srgb, var(--mkt-accent-green-fg) 55%, transparent); background: color-mix(in srgb, var(--mkt-accent-green-fg) 6%, var(--mkt-card-bg)); }
.plc-badge { position: absolute; top: -12px; left: 24px; padding: 4px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; background: var(--mkt-accent-green-fg); color: #fff; }
.plc-badge.is-soon { background: #fdf3dc; color: #8a4f00; }
html[data-theme="dark"] #lp-root .plc-badge.is-soon { background: rgba(245, 180, 60, .18); color: #fcd27b; }
.plc-name { margin: 0; font-size: 22px; font-weight: 700; letter-spacing: -0.01em; color: var(--mkt-ink); }
.plc-sub { margin: 4px 0 18px; font-size: 14.5px; color: var(--mkt-muted); }
.plc-price { font-size: 40px; font-weight: 800; letter-spacing: -0.02em; line-height: 1; color: var(--mkt-ink); }
.plc-price small { font-size: 16px; font-weight: 600; color: var(--mkt-muted); letter-spacing: 0; }
.plc-year { margin: 8px 0 20px; font-size: 13.5px; color: var(--mkt-muted); }
.plc-btn { width: 100%; min-height: 46px; border-radius: 12px; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; border: 1.5px solid var(--mkt-ink); background: transparent; color: var(--mkt-ink); transition: transform .15s ease, filter .15s ease; }
.plc-btn:hover { transform: translateY(-1px); }
.plc-card.is-featured .plc-btn { background: var(--mkt-accent-green-fg); border-color: var(--mkt-accent-green-fg); color: #fff; }
.plc-card.is-featured .plc-btn:hover { filter: brightness(1.06); }
.plc-btn:focus-visible { outline: 2px solid var(--mkt-accent-green-fg); outline-offset: 2px; }
.plc-intro { margin: 22px 0 0; font-size: 13.5px; font-weight: 700; color: var(--mkt-ink); }
.plc-list { list-style: none; margin: 14px 0 0; padding: 22px 0 0; border-top: 1px solid var(--mkt-border-soft); display: grid; gap: 12px; }
.plc-intro + .plc-list { margin-top: 10px; padding-top: 0; border-top: 0; }
.plc-list li { display: flex; gap: 11px; align-items: flex-start; font-size: 14.5px; line-height: 1.45; color: var(--mkt-ink-soft); }
.plc-ico { flex: none; width: 24px; height: 24px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; background: #e3f4e8; color: #0b6329; margin-top: -1px; }
.plc-ico-employer { background: #e8f0fe; color: #1d5fd6; }
.plc-ico-trade { background: #fdf3dc; color: #a15c00; }
html[data-theme="dark"] #lp-root .plc-ico { background: rgba(63, 191, 108, .16); color: #6ee7a0; }
html[data-theme="dark"] #lp-root .plc-ico-employer { background: rgba(83, 141, 255, .16); color: #8ab4ff; }
html[data-theme="dark"] #lp-root .plc-ico-trade { background: rgba(245, 180, 60, .16); color: #fcd27b; }
.plc-more { margin: 28px 0 0; text-align: center; }
.plc-more a { font-size: 15.5px; font-weight: 700; color: var(--mkt-accent-green-fg); }
@media (max-width: 960px) { .plc-grid { grid-template-columns: 1fr; max-width: 520px; margin: 0 auto; } .plc-card.is-featured { order: -1; } }
@media (max-width: 640px) { .plc-head { text-align: left; margin-bottom: 32px; } .plc-more { text-align: left; } }
@media (prefers-reduced-motion: reduce) { .plc-btn { transition: none; } }
`;
