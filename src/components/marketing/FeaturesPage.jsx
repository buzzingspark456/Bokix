import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import MarketingLayout, { Reveal } from './MarketingLayout';
import { KitStyles, KitCta, PrimaryButton, GhostLink } from './subpageKit';
import { PRODUCT_KIT_CSS } from './productKit';
import { PageMeta, JsonLd } from '../../utils/seo';
import { META, FeatureMockup, MockupStyles } from './LandingFeatureGrid';
import { LANDING_CONTENT } from '../../content/marketing/landing';
import PlanCards from './PlanCards';
import { ArrowRight, Landmark, Plug, RefreshCw, ShieldCheck } from '../icons';

// ── Funktioner (/funktioner), femte versionen 2026-11-30 ─────────────────
// Användaren: "vi har allt på en plats, det är mycket på en gång". Som Spiris:
// fyra områden, vart och ett med en egen sida, en ritad mockup och en mjuk
// bakgrund i Bokix grön. Funktionerna ligger kvar men grupperade under sitt
// område, så att man ser fyra saker i stället för tretton.

const ITEMS = LANDING_CONTENT.sv.features.items;
const FEATURES = Object.fromEntries(META.map((m, i) => [m.key, { ...m, title: ITEMS[i]?.title, desc: ITEMS[i]?.desc }]));

const AREAS = [
  {
    key: 'bokforing',
    title: 'Bokföring',
    lead: 'Kvitton, mejl och kontoutdrag blir verifikationer. Moms, bokslut och rapporter tas fram ur samma bokföring.',
    mockup: 'bok',
    parts: ['bok', 'underlag', 'mejl', 'bank', 'moms', 'rap'],
    to: '/enkel-bokforing',
    link: 'Läs mer om bokföringen',
  },
  {
    key: 'fakturering',
    title: 'Fakturering',
    lead: 'Offerter och fakturor med din logga, från din egen e-post. Betalningen bokförs mot fakturan.',
    mockup: 'fak',
    parts: ['fak', 'off', 'lev'],
    to: '/faktureringsprogram',
    link: 'Läs mer om faktureringen',
  },
  {
    key: 'lon',
    title: 'Lön',
    lead: 'Lönekörning steg för steg. Skatt och arbetsgivaravgift räknas åt dig, och AGI-filen och betalfilen tas fram.',
    mockup: 'lon',
    parts: ['lon'],
    to: '/lon',
    link: 'Läs mer om lönen',
    plan: 'Ingår i Team',
  },
  {
    key: 'handel',
    title: 'Projekt, order och lager',
    lead: 'Tid och kostnader per projekt. Order, artiklar och lagersaldo för dig som säljer varor.',
    mockup: 'lager',
    parts: ['proj', 'order', 'lager'],
    to: '/bokforingsprogram-med-lager',
    link: 'Läs mer om lagret',
    plan: 'Order och lager ingår i Handel, som kommer snart',
  },
];

const ALSO = [
  { icon: Landmark, title: 'Koppla banken', desc: 'Läs in kontoutdraget och stäm av', to: '/koppla-bank' },
  { icon: Plug, title: 'Integrationer', desc: 'Stripe, Zettle och Gmail', to: '/integrationer' },
  { icon: RefreshCw, title: 'Byt till Bokix', desc: 'Flytta bokföringen med en SIE4-fil', to: '/byt-bokforingsprogram' },
  { icon: ShieldCheck, title: 'Säkerhet', desc: 'Så skyddas din bokföring', to: '/sakerhet' },
];

const SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Funktioner i Bokix',
  itemListElement: META.map((m, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Thing', name: FEATURES[m.key].title, description: FEATURES[m.key].desc } })),
};

function Area({ a, i }) {
  return (
    <section className={'fa-area' + (i % 2 ? ' is-rev' : '')} id={a.key}>
      <Reveal className="fa-text">
        <h2 className="fa-h2">{a.title}</h2>
        <p className="fa-lead">{a.lead}</p>
        <ul className="fa-parts">
          {a.parts.map(k => {
            const f = FEATURES[k];
            const Icon = f.icon;
            return <li key={k}><span className="fa-ico" aria-hidden="true"><Icon size={16} /></span>{f.title}</li>;
          })}
        </ul>
        {a.plan && <p className="fa-plan">{a.plan}</p>}
        <Link to={a.to} className="fa-link">{a.link} <ArrowRight size={16} /></Link>
      </Reveal>
      <div className="fa-stage">
        <div className="fa-blob" aria-hidden="true" />
        <div className="fa-art"><FeatureMockup name={a.mockup} /></div>
      </div>
    </section>
  );
}

export default function FeaturesPage() {
  const navigate = useNavigate();
  const enterApp = () => navigate('/', { state: { enterApp: true, authMode: 'signup' } });
  return (
    <MarketingLayout>
      <PageMeta
        title="Funktioner: bokföring, fakturering, lön och lager | Bokix"
        description="Bokix i fyra delar: bokföring med moms och bokslut, fakturering, lön och projekt, order och lager. Allt i samma program."
        path="/funktioner"
      />
      <JsonLd data={SCHEMA} />
      <KitStyles />
      <MockupStyles />
      <style>{PRODUCT_KIT_CSS + FA_CSS}</style>

      <section className="pk-hero fa-hero">
        <Reveal className="pk-hero-text">
          <h1 className="pk-h1-wrap">
            <span className="kx-h1 pk-h1">Allt för företagets ekonomi.</span>
          </h1>
          <p className="pk-hero-lead">Fyra delar i samma program. Börja med bokföringen och använd resten när du behöver det.</p>
        </Reveal>
        <Reveal delay={100} className="fa-jump">
          {AREAS.map(a => <a key={a.key} href={`#${a.key}`}>{a.title}</a>)}
        </Reveal>
      </section>

      <div className="fa-list">
        {AREAS.map((a, i) => <Area key={a.key} a={a} i={i} />)}
      </div>

      <section className="pk-section fa-also-sec">
        <div className="pk-wrap">
          <Reveal className="fa-also-head"><h2 className="fa-h2 fa-h2-sm">Också i Bokix</h2></Reveal>
          <div className="fa-also">
            {ALSO.map((x, i) => {
              const Icon = x.icon;
              return (
                <Reveal key={x.to} delay={i * 60}>
                  <Link to={x.to} className="fa-also-card">
                    <span className="fa-ico" aria-hidden="true"><Icon size={17} /></span>
                    <span><b>{x.title}</b><small>{x.desc}</small></span>
                    <ArrowRight size={16} className="fa-also-arrow" />
                  </Link>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      <section className="pk-section is-alt">
        <div className="pk-wrap">
          <PlanCards featured="solo" />
        </div>
      </section>

      <KitCta title="Prova med ditt eget företag" lead="30 dagar gratis och ingen bindningstid på månadsplanen. Ingen moms tillkommer.">
        <PrimaryButton onClick={enterApp}>Prova gratis i 30 dagar</PrimaryButton>
        <GhostLink to="/boka-genomgang?om=passar">Boka en genomgång</GhostLink>
      </KitCta>
    </MarketingLayout>
  );
}

// Den mjuka bakgrunden: Bokix grön som en stor rundad yta med ljusa fläckar,
// motsvarigheten till Spiris rosa, men i vår färg och lika lugn som resten.
const FA_CSS = `
.fa-hero { padding-bottom: 36px; }
.fa-jump { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 32px auto 0; }
.fa-jump a { padding: 9px 16px; border-radius: 999px; font-size: 14.5px; font-weight: 600; color: var(--mkt-ink); text-decoration: none; background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); transition: border-color .2s, transform .2s; }
.fa-jump a:hover { border-color: var(--mkt-accent-green-fg); transform: translateY(-1px); }
.fa-list { max-width: 1200px; margin: 0 auto; padding: 32px 24px 104px; display: grid; gap: 120px; }
.fa-area { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 64px; align-items: center; scroll-margin-top: 100px; }
.fa-area.is-rev { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); }
.fa-area.is-rev .fa-text { order: 2; }
.fa-h2 { font-size: clamp(32px, 4vw, 46px); font-weight: 700; line-height: 1.08; letter-spacing: -0.03em; color: var(--mkt-ink); margin: 0 0 16px; }
.fa-h2-sm { font-size: clamp(26px, 3vw, 34px); }
.fa-lead { font-size: 18px; line-height: 1.6; color: var(--mkt-ink-soft); margin: 0 0 26px; text-wrap: pretty; }
.fa-parts { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 8px; }
.fa-parts li { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px 6px 6px; border-radius: 999px; font-size: 14.5px; font-weight: 600; color: var(--mkt-ink); background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); }
.fa-ico { display: inline-grid; place-items: center; flex: none; width: 28px; height: 28px; border-radius: 50%; color: #0b6329; background: #e3f4e8; }
html[data-theme="dark"] #lp-root .fa-ico { color: #6ee7a0; background: rgba(63,191,108,.16); }
.fa-plan { margin: 18px 0 0; font-size: 14px; color: var(--mkt-muted); }
.fa-link { display: inline-flex; align-items: center; gap: 6px; margin-top: 26px; font-size: 16px; font-weight: 700; color: var(--mkt-accent-green-fg); text-decoration: none; }
.fa-link svg { transition: transform .2s ease; } .fa-link:hover svg { transform: translateX(3px); }
.fa-stage { position: relative; display: grid; place-items: center; min-height: 460px; padding: 48px 40px; }
.fa-blob { position: absolute; inset: 0; border-radius: 40px;
  background:
    radial-gradient(60% 70% at 18% 20%, rgba(255,255,255,0.75), transparent 70%),
    radial-gradient(55% 60% at 85% 85%, rgba(183, 228, 199, 0.9), transparent 70%),
    linear-gradient(140deg, #e6f4ea 0%, #d3ecdb 55%, #c4e5cf 100%); }
.fa-area:nth-child(2) .fa-blob { border-radius: 40px 120px 40px 40px; }
.fa-area:nth-child(3) .fa-blob { border-radius: 120px 40px 40px 40px; }
.fa-area:nth-child(4) .fa-blob { border-radius: 40px 40px 120px 40px; }
.fa-area:nth-child(1) .fa-blob { border-radius: 40px 40px 40px 120px; }
html[data-theme="dark"] #lp-root .fa-blob {
  background:
    radial-gradient(60% 70% at 18% 20%, rgba(110, 231, 160, 0.10), transparent 70%),
    radial-gradient(55% 60% at 85% 85%, rgba(63, 191, 108, 0.16), transparent 70%),
    linear-gradient(140deg, #14261a 0%, #17301f 55%, #1a3824 100%); }
.fa-art { position: relative; width: 100%; max-width: 620px; }
.fa-art .ap-win, .fa-art .ap-paper { max-width: 620px; box-shadow: 0 30px 60px -28px rgba(11, 60, 30, 0.35); }
.fa-also-head { margin-bottom: 28px; }
.fa-also { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.fa-also-card { display: flex; align-items: center; gap: 14px; height: 100%; padding: 20px 18px; border-radius: 18px; text-decoration: none; background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); transition: border-color .2s, transform .2s; }
.fa-also-card:hover { border-color: var(--mkt-accent-green-fg); transform: translateY(-2px); }
.fa-also-card b { display: block; font-size: 15.5px; color: var(--mkt-ink); }
.fa-also-card small { display: block; margin-top: 2px; font-size: 13.5px; line-height: 1.4; color: var(--mkt-muted); }
.fa-also-arrow { margin-left: auto; flex: none; color: var(--mkt-muted); }
@media (max-width: 960px) {
  .fa-list { gap: 80px; }
  .fa-area, .fa-area.is-rev { grid-template-columns: minmax(0, 1fr); gap: 32px; }
  .fa-area.is-rev .fa-text { order: 0; }
  .fa-stage { min-height: 0; padding: 32px 20px; }
  .fa-also { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 560px) {
  .fa-list { padding: 16px 16px 72px; gap: 64px; }
  .fa-jump { justify-content: flex-start; }
  .fa-stage { padding: 22px 12px; }
  .fa-blob { border-radius: 28px !important; }
  .fa-lead { font-size: 16.5px; }
  .fa-also { grid-template-columns: minmax(0, 1fr); }
}
`;
