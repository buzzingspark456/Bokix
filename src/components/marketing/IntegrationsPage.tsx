import React from 'react';
import { useNavigate } from 'react-router-dom';
import MarketingLayout, { Reveal } from './MarketingLayout';
import { KitStyles, PrimaryButton } from './subpageKit';
import { PRODUCT_KIT_CSS } from './productKit';
import { StripeIconLogo, ZettleLogo, GmailLogo, BolagsverketLogo, SkatteverketLogo, ShopifyLogo, WooCommerceLogo } from '../shared/BrandLogos';
import { Landmark, Download } from '../icons';
import { PageMeta, JsonLd } from '../../utils/seo';

// ── Integrationer (/integrationer), omgjord 2026-11-30 ──────────────────
// Användaren: ingen särskild bakgrund, men rätt och bra. Bara det som finns
// (Stripe, Zettle, Gmail och SMTP, Bolagsverket-uppslag, Skatteverkets filer,
// SIE4), sedan det som är på gång (bankkoppling under utveckling; Shopify och
// WooCommerce planerade, samma som startsidans kopplingskort) och det vi inte
// har. Kortbetalning via Stripe är ett tillägg du slår på, inte en grund-
// funktion (användaren 2026-11-30).

const CONNECTIONS = [
  {
    name: 'Stripe',
    logo: <StripeIconLogo height={40} />,
    body: 'Ta betalt med kort på fakturan om du vill. Betalningar, Stripes avgifter och utbetalningar till banken hämtas in och bokförs.',
  },
  {
    name: 'Zettle',
    logo: <ZettleLogo height={26} />,
    body: 'Kassaförsäljningen från butiken hämtas in och bokförs i samma bokföring som fakturorna.',
  },
  {
    name: 'Gmail',
    logo: <GmailLogo height={30} />,
    body: 'Logga in med ditt Google-konto. Fakturor, offerter och påminnelser skickas från din Gmail och svaren kommer till din inkorg.',
    chipsLabel: 'Annan e-post via SMTP',
    chips: ['Outlook och Microsoft 365', 'one.com', 'Loopia', 'Annan leverantör'],
  },
];

const OFFICIAL = [
  {
    name: 'Bolagsverket',
    logo: <BolagsverketLogo height={30} />,
    body: 'Skriv organisationsnumret, så hämtas företagets namn, adress och bolagsform. Samma sak när du lägger upp en kund.',
  },
  {
    name: 'Skatteverket',
    logo: <SkatteverketLogo height={30} />,
    body: 'Momsdeklaration, arbetsgivardeklaration och SRU-filer till inkomstdeklarationen. Du laddar upp filen hos Skatteverket med BankID.',
  },
  {
    name: 'SIE4',
    logo: <Download size={30} color="var(--mkt-ink)" />,
    body: 'Läs in bokföringen från ditt gamla program, och ta ut hela bokföringen när du vill. Fungerar med alla svenska bokföringsprogram.',
  },
];

const COMING = [
  { name: 'Bankkoppling', logo: <Landmark size={30} color="var(--mkt-ink)" />, status: 'Under utveckling', body: 'Kontoutdragen hämtas direkt från banken. Tills dess läser du in kontoutdraget som fil.' },
  { name: 'Shopify', logo: <ShopifyLogo height={28} />, status: 'Planerad', body: 'Ordrar och utbetalningar från webbutiken bokförda.' },
  { name: 'WooCommerce', logo: <WooCommerceLogo height={22} />, status: 'Planerad', body: 'Ordrar och utbetalningar från webbutiken bokförda.' },
];

const NOT_YET = [
  { title: 'E-faktura via Peppol', body: 'Fakturorna skickas som PDF med e-post.' },
  { title: 'Öppet API', body: 'Det finns inget publikt API i dag.' },
];

const SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Integrationer i Bokix',
  itemListElement: [...CONNECTIONS, ...OFFICIAL].map((x, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'Thing', name: x.name, description: x.body } })),
};

/** En koppling i listan. */
interface Integration { name: string; logo: React.ReactNode; body: string; chipsLabel?: string; chips?: string[] }

function Row({ c, status, soon, i }: { c: Integration; status: string; soon?: boolean; i: number }) {
  return (
    <Reveal delay={i * 60} className={'ig-row' + (soon ? ' is-soon' : '')}>
      <span className="ig-logo">{c.logo}</span>
      <div>
        <h3 className="ig-name">{c.name}<span className={'ig-status' + (soon ? ' soon' : '')}><i aria-hidden="true" />{status}</span></h3>
        <p className="ig-body">{c.body}</p>
        {c.chips && (
          <div className="ig-more">
            <span className="ig-more-label">{c.chipsLabel}</span>
            <div className="ig-chips">{c.chips.map(ch => <span key={ch}>{ch}</span>)}</div>
          </div>
        )}
      </div>
    </Reveal>
  );
}

export default function IntegrationsPage() {
  const navigate = useNavigate();
  const enterApp = () => navigate('/', { state: { enterApp: true, authMode: 'signup' } });
  return (
    <MarketingLayout>
      <PageMeta
        title="Integrationer: Stripe, Zettle, Gmail och Skatteverket | Bokix"
        description="Bokix kopplas till Stripe, Zettle och Gmail, och annan e-post via SMTP. Företag hämtas från Bolagsverket, och moms, AGI och SRU tas fram som filer till Skatteverket. Bankkoppling är under utveckling."
        path="/integrationer"
      />
      <JsonLd data={SCHEMA} />
      <KitStyles />
      <style>{PRODUCT_KIT_CSS + IG_CSS}</style>

      <section className="pk-hero is-text">
        <Reveal className="pk-hero-text">
          <h1 className="pk-h1-wrap"><span className="kx-h1 pk-h1">Integrationer</span></h1>
          <p className="pk-hero-lead">Det Bokix kopplas till i dag. Kopplingarna slås på under Inställningar och ingår i alla planer.</p>
          <div className="kx-actions pk-hero-actions"><PrimaryButton onClick={enterApp}>Prova gratis i 30 dagar</PrimaryButton></div>
        </Reveal>
      </section>

      <section className="pk-section">
        <div className="pk-wrap ig-wrap">
          <h2 className="ig-h2">Kopplingar</h2>
          <div className="ig-list">{CONNECTIONS.map((c, i) => <Row key={c.name} c={c} status="Ingår" i={i} />)}</div>

          <h2 className="ig-h2">Myndigheter och filer</h2>
          <div className="ig-list">{OFFICIAL.map((c, i) => <Row key={c.name} c={c} status="Ingår" i={i} />)}</div>

          <h2 className="ig-h2">På gång</h2>
          <div className="ig-list">{COMING.map((c, i) => <Row key={c.name} c={c} status={c.status} soon i={i} />)}</div>

          <h2 className="ig-h2">Det här har vi inte</h2>
          <ul className="ig-not">
            {NOT_YET.map(n => <li key={n.title}><strong>{n.title}.</strong> {n.body}</li>)}
          </ul>
        </div>
      </section>
    </MarketingLayout>
  );
}

const IG_CSS = `
.ig-wrap { max-width: 860px; }
.ig-h2 { font-size: 15px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--mkt-muted); margin: 56px 0 4px; }
.ig-h2:first-child { margin-top: 0; }
.ig-list { border-top: 1px solid var(--mkt-border-soft); }
.ig-row { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 26px; align-items: start; padding: 28px 0; border-bottom: 1px solid var(--mkt-border-soft); }
.ig-logo { display: inline-flex; align-items: center; justify-content: center; width: 72px; height: 72px; border-radius: 18px; background: #fff; border: 1px solid #eceae4; overflow: hidden; }
.ig-logo > svg, .ig-logo > img { max-width: 52px; max-height: 46px; width: auto; }
html[data-theme="dark"] #lp-root .ig-logo { background: #22382a; border-color: #2f4a35; }
.ig-name { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 21px; font-weight: 700; letter-spacing: -0.01em; color: var(--mkt-ink); margin: 4px 0 8px; }
.ig-status { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px 3px 8px; border-radius: 999px; font-size: 12.5px; font-weight: 700; color: var(--mkt-accent-green-fg); background: color-mix(in srgb, #2fbf63 12%, transparent); }
.ig-status i { width: 7px; height: 7px; border-radius: 50%; background: #2fbf63; }
.ig-status.soon { color: #a16207; background: color-mix(in srgb, #f59e0b 14%, transparent); }
.ig-status.soon i { background: #f59e0b; }
html[data-theme="dark"] #lp-root .ig-status.soon { color: #fbbf24; }
.ig-row.is-soon .ig-logo { border-style: dashed; }
.ig-body { font-size: 16.5px; line-height: 1.6; color: var(--mkt-ink-soft); margin: 0; max-width: 620px; }
.ig-more { margin-top: 14px; }
.ig-more-label { display: block; font-size: 13.5px; font-weight: 600; color: var(--mkt-ink); margin-bottom: 8px; }
.ig-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.ig-chips span { font-size: 13.5px; font-weight: 600; color: var(--mkt-ink-soft); padding: 5px 12px; border-radius: 999px; border: 1px solid var(--mkt-card-border); background: var(--mkt-card-bg); }
.ig-not { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--mkt-border-soft); }
.ig-not li { padding: 14px 0; border-bottom: 1px solid var(--mkt-border-soft); font-size: 16px; line-height: 1.55; color: var(--mkt-ink-soft); }
.ig-not strong { color: var(--mkt-ink); }
@media (max-width: 640px) {
  .ig-row { grid-template-columns: 56px minmax(0, 1fr); gap: 16px; padding: 22px 0; }
  .ig-logo { width: 56px; height: 56px; border-radius: 14px; }
  .ig-logo > svg, .ig-logo > img { max-width: 40px; max-height: 36px; }
  .ig-name { font-size: 19px; }
}
`;
