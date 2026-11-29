import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import MarketingLayout, { Reveal } from './MarketingLayout';
import { KitStyles, KitCta, PrimaryButton, GhostLink } from './subpageKit';
import { PRODUCT_KIT_CSS } from './productKit';
import { PageMeta, JsonLd } from '../../utils/seo';
import { META, FeatureMockup, MockupStyles } from './LandingFeatureGrid';
import { LANDING_CONTENT } from '../../content/marketing/landing';
import { Check, ArrowRight } from '../icons';

// ── Funktioner (/funktioner), fjärde versionen 2026-11-29 ────────────────
// Varje funktion som en egen rad: text till vänster, en ritad mockup av den
// nya sidan i appen till höger (samma mockups som startsidans funktionsrad,
// LandingFeatureGrid.jsx, så att de aldrig säger olika saker). Inga
// skärmdumpar längre: de visade de gamla sidorna.
// Sist vad som faktiskt skiljer planerna åt, i stället för "Allt ovan ingår"
// (lager och order finns bara i Handel sedan 2026-11-28).

const ITEMS = LANDING_CONTENT.sv.features.items;
const FEATURES = META.map((m, i) => ({ ...m, title: ITEMS[i]?.title, desc: ITEMS[i]?.desc }));

// Planerna: samma siffror som prissidan och FAQ:n (kvittogränser 100/300/1000,
// användare 1/2/3 utöver dig själv enligt FAQ:n och planbeslutet 2026-11-28).
const PLANS = [
  { name: 'Solo', price: '129 kr/mån', who: 'Du driver själv, utan anställda', adds: ['Bokföring, underlag och mejl', 'Fakturor, offerter och leverantörsfakturor', 'Bank, moms, bokslut och rapporter', 'Projekt och tid', '100 kvittoavläsningar i månaden'] },
  { name: 'Team', price: '179 kr/mån', who: 'Du har anställda och betalar lön', lead: 'Allt i Solo, och', adds: ['Lönekörning med skatteavdrag', 'Lönebesked, AGI-fil och betalfil', 'Semester per anställd', '300 kvittoavläsningar i månaden'] },
  { name: 'Handel', price: '349 kr/mån', soon: true, who: 'Du säljer varor', lead: 'Allt i Team, och', adds: ['Order från offert till leverans', 'Lager med saldo och värde', 'Inköp', '1 000 kvittoavläsningar i månaden'] },
];

const SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Funktioner i Bokix',
  itemListElement: FEATURES.map((f, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Thing', name: f.title, description: f.desc } })),
};

function Feature({ f, i }) {
  const Icon = f.icon;
  return (
    <div className={'fn-row' + (i % 2 ? ' is-rev' : '')} id={f.key}>
      <Reveal className="fn-text">
        <span className="fn-ico" aria-hidden="true"><Icon size={20} /></span>
        <h2>{f.title}</h2>
        <p className="fn-desc">{f.desc}</p>
        <ul className="fn-points">
          {f.points.map(pt => <li key={pt}><span className="fn-ck" aria-hidden="true"><Check size={13} /></span>{pt}</li>)}
        </ul>
        {f.note && <p className="fn-note">{f.note}</p>}
        {f.to && <Link to={f.to} className="fn-link">Läs mer om {String(f.title).toLowerCase()} <ArrowRight size={15} /></Link>}
      </Reveal>
      <div className="fn-art"><FeatureMockup name={f.key} /></div>
    </div>
  );
}

export default function FeaturesPage() {
  const navigate = useNavigate();
  const enterApp = () => navigate('/', { state: { enterApp: true, authMode: 'signup' } });
  return (
    <MarketingLayout>
      <PageMeta
        title="Funktioner: bokföring, fakturering, lön och moms | Bokix"
        description="Det här finns i Bokix: bokföring, underlag och mejl, fakturor och offerter, leverantörsfakturor, bank, moms, lön, projekt, order, lager och rapporter."
        path="/funktioner"
      />
      <JsonLd data={SCHEMA} />
      <KitStyles />
      <MockupStyles />
      <style>{PRODUCT_KIT_CSS + FN_CSS}</style>

      <section className="pk-hero fn-hero">
        <Reveal className="pk-hero-text">
          <h1 className="pk-h1-wrap">
            <span className="kx-h1 pk-h1">Hela företagets ekonomi i ett program.</span>
          </h1>
          <p className="pk-hero-lead">Från kvittot till bokslutet. Så här ser det ut i Bokix.</p>
          <div className="kx-actions pk-hero-actions">
            <PrimaryButton onClick={enterApp}>Prova gratis i 30 dagar</PrimaryButton>
            <GhostLink to="/priser">Se priser</GhostLink>
          </div>
        </Reveal>
        {/* Snabbhopp till varje funktion. */}
        <Reveal delay={100} className="fn-jump">
          {FEATURES.map(f => { const I = f.icon; return <a key={f.key} href={`#${f.key}`}><I size={15} />{f.title}</a>; })}
        </Reveal>
      </section>

      <section className="fn-list">
        {FEATURES.map((f, i) => <Feature key={f.key} f={f} i={i} />)}
      </section>

      <section className="pk-section is-alt">
        <div className="fn-wrap">
          <Reveal className="fn-plans-head">
            <h2>Vad skiljer planerna åt</h2>
            <p>Samma bokföring i alla. Det du lägger till är lön och, senare, order och lager.</p>
          </Reveal>
          <div className="fn-plans">
            {PLANS.map((pl, i) => (
              <Reveal key={pl.name} delay={i * 70} className={'fn-plan' + (pl.soon ? ' is-soon' : '')}>
                <div className="fn-plan-top">
                  <b>{pl.name}</b>
                  {pl.soon && <span className="fn-soon">Kommer snart</span>}
                </div>
                <div className="fn-price">{pl.price}</div>
                <div className="fn-who">{pl.who}</div>
                {pl.lead && <div className="fn-lead">{pl.lead}</div>}
                <ul>{pl.adds.map(a => <li key={a}><span className="fn-ck" aria-hidden="true"><Check size={12} /></span>{a}</li>)}</ul>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <KitCta title="Prova med ditt eget företag" lead="30 dagar gratis och ingen bindningstid på månadsplanen. Ingen moms tillkommer.">
        <PrimaryButton onClick={enterApp}>Prova gratis i 30 dagar</PrimaryButton>
        <GhostLink to="/priser">Se priser</GhostLink>
      </KitCta>
    </MarketingLayout>
  );
}

const FN_CSS = `
.fn-hero { padding-bottom: 40px; }
.fn-jump { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; max-width: 980px; margin: 40px auto 0; }
.fn-jump a { display: inline-flex; align-items: center; gap: 7px; padding: 8px 14px; border-radius: 999px; font-size: 14px; font-weight: 600; color: var(--mkt-ink); text-decoration: none;
  background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); transition: border-color 0.2s, transform 0.2s; }
.fn-jump a:hover { border-color: var(--mkt-accent-green-fg); transform: translateY(-1px); }
.fn-jump a svg { color: var(--mkt-muted); }
.fn-list { max-width: 1180px; margin: 0 auto; padding: 40px 24px 96px; display: grid; gap: 28px; }
.fn-row { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 56px; align-items: center; padding: 52px 56px; border-radius: 28px; background: #f4f6f3; scroll-margin-top: 100px; }
html[data-theme="dark"] #lp-root .fn-row { background: #16241a; border: 1px solid rgba(255,255,255,0.05); }
.fn-row.is-rev { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); }
.fn-row.is-rev .fn-text { order: 2; }
.fn-ico { display: inline-grid; place-items: center; width: 44px; height: 44px; border-radius: 13px; margin-bottom: 18px; color: #111a14; background: #fff; border: 1px solid rgba(17,26,20,0.07); box-shadow: 0 10px 22px -14px rgba(10,30,20,0.4); }
html[data-theme="dark"] #lp-root .fn-ico { color: #f3f6f2; background: #1f3226; border-color: rgba(255,255,255,0.1); box-shadow: none; }
.fn-text h2 { font-size: 30px; font-weight: 700; letter-spacing: -0.02em; color: var(--mkt-ink); margin: 0 0 10px; }
.fn-desc { font-size: 17px; line-height: 1.55; color: var(--mkt-ink-soft); margin: 0 0 20px; }
.fn-points { list-style: none; margin: 0; padding: 0; display: grid; gap: 11px; }
.fn-points li { display: flex; align-items: flex-start; gap: 11px; font-size: 15px; line-height: 1.45; color: var(--mkt-ink-soft); }
.fn-ck { flex-shrink: 0; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--mkt-accent-green-soft); color: var(--mkt-accent-green-fg); }
.fn-note { font-size: 13.5px; color: var(--mkt-muted); margin: 16px 0 0; }
.fn-link { display: inline-flex; align-items: center; gap: 6px; margin-top: 20px; font-weight: 700; font-size: 14.5px; color: var(--mkt-accent-green-fg); text-decoration: none; }
.fn-link svg { transition: transform 0.2s ease; } .fn-link:hover svg { transform: translateX(3px); }
.fn-wrap { max-width: 1100px; margin: 0 auto; }
.fn-plans-head { text-align: center; margin-bottom: 36px; }
.fn-plans-head h2 { font-family: Georgia, 'Times New Roman', serif; font-size: clamp(28px, 3.6vw, 40px); font-weight: 700; color: var(--mkt-ink); margin: 0 0 10px; }
.fn-plans-head p { font-size: 17px; color: var(--mkt-muted); margin: 0; }
.fn-plans { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.fn-plan { background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); border-radius: 22px; padding: 26px 24px; }
.fn-plan.is-soon { border-style: dashed; }
.fn-plan-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.fn-plan-top b { font-size: 19px; color: var(--mkt-ink); }
.fn-soon { font-size: 12px; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: #fbefd5; color: #8a5300; }
html[data-theme="dark"] #lp-root .fn-soon { background: rgba(245,158,11,0.18); color: #f0b429; }
.fn-price { font-size: 28px; font-weight: 800; letter-spacing: -0.02em; color: var(--mkt-ink); margin: 10px 0 2px; }
.fn-who { font-size: 14px; color: var(--mkt-muted); margin-bottom: 18px; }
.fn-lead { font-size: 13.5px; font-weight: 700; color: var(--mkt-ink-soft); margin-bottom: 10px; }
.fn-plan ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.fn-plan li { display: flex; align-items: flex-start; gap: 10px; font-size: 14.5px; line-height: 1.4; color: var(--mkt-ink-soft); }
.fn-plan .fn-ck { width: 20px; height: 20px; }
@media (max-width: 960px) {
  .fn-row, .fn-row.is-rev { grid-template-columns: minmax(0, 1fr); gap: 30px; padding: 34px 28px; }
  .fn-row.is-rev .fn-text { order: 0; }
  .fn-plans { grid-template-columns: minmax(0, 1fr); max-width: 520px; margin: 0 auto; }
}
@media (max-width: 560px) {
  .fn-list { padding: 24px 14px 72px; gap: 16px; }
  .fn-row, .fn-row.is-rev { padding: 26px 16px; border-radius: 22px; }
  .fn-text h2 { font-size: 24px; }
  .fn-desc { font-size: 15.5px; }
  .fn-jump { gap: 6px; } .fn-jump a { font-size: 13px; padding: 7px 11px; }
}
`;
