import React from 'react';
import { Link } from 'react-router-dom';
import MarketingLayout, { Reveal } from './MarketingLayout';
import { KitStyles } from './subpageKit';
import { PRODUCT_KIT_CSS } from './productKit';
import { PageMeta, JsonLd, SITE_URL } from '../../utils/seo';
import { BOKIX_SUMMARY, BOKIX_NOT_FOR } from '../../content/marketing/bokixFacts';
import { Search, Download, ShieldCheck, Database, FileCheck, BookOpen, Send, Lock, Fingerprint, ArrowRight } from '../icons';

// ── Om oss (/om-oss) ────────────────────────────────────────────────────
// Åttonde versionen (2026-11-30): samma stil som produktsidorna (gröna och
// grönblå ytor). Uppbyggnad: vad Bokix är, varför det finns, vad vi bryr oss
// om, hur Bokix följer svenska regler, vad Bokix inte gör, kort fakta och
// Trustpilot.
//
// Gäller fortfarande (kundens beslut 2026-09-16, 2026-10-21 och 2026-11-21,
// fråga innan något ändras): inga grundarnamn, inget om hur många som arbetar
// med Bokix, inget pris, inget om Ung Företagsamhet/UF, ingen säljande
// avslutning, inga nyckeltal, inga konkurrentnamn, inget som inte ingår.

const VALUES = [
  { icon: Search, title: 'Hellre fråga än gissa', body: 'Det som är osäkert bokförs inte i det tysta. Det markeras med en förklaring, så att du bestämmer.' },
  { icon: Download, title: 'Ingen inlåsning', body: 'Bokföringen är din. Ladda ned hela den som SIE4 när du vill och ta med den till ett annat program.' },
  { icon: ShieldCheck, title: 'Du behåller kontrollen', body: 'Bokix skickar aldrig in något åt dig. Deklarationerna lämnar du själv in hos Skatteverket med BankID.' },
];

const RULES = [
  { icon: BookOpen, title: 'BAS-kontoplanen 2026', body: 'Hela kontoplanen, så att konton och rapporter blir som revisorn förväntar sig.' },
  { icon: Lock, title: 'Bokfört är bokfört', body: 'En bokförd verifikation ändras inte. Fel rättas med en ny verifikation, som bokföringslagen kräver.' },
  { icon: FileCheck, title: 'Sparas i sju år', body: 'Verifikationer och underlag sparas i sju år, även om du slutar använda Bokix.' },
  { icon: Send, title: 'Skatteverkets filer', body: 'Momsdeklaration, arbetsgivardeklaration och SRU-filer till inkomstdeklarationen, att ladda upp med BankID.' },
  { icon: Database, title: 'Data i Sverige', body: 'Bokföringen lagras i Stockholm och skickas krypterat.' },
  { icon: Fingerprint, title: 'Säker inloggning', body: 'Logga in med Face ID eller tvåstegsverifiering.' },
];

const FACTS = [
  { label: 'Företaget', value: 'Svenskt, med webbplatsen bokix.se' },
  { label: 'Namnet', value: 'Bokix (bokix.se) är ett eget företag och program, utan koppling till Bokio.' },
  { label: 'Programmet', value: 'Körs i webbläsaren på dator och telefon, på svenska och engelska' },
  { label: 'Din data', value: 'Lagras i Stockholm och sparas i sju år, som bokföringslagen kräver' },
  { label: 'Kontakt', value: 'info@bokix.se', href: 'mailto:info@bokix.se' },
];

const TRUSTPILOT_PAGE_URL = 'https://se.trustpilot.com/review/bokix.se';
const TRUSTPILOT_WRITE_URL = 'https://se.trustpilot.com/evaluate/bokix.se';

function TrustpilotStar() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#00b67a" d="M12 1.5l2.62 8.06h8.48l-6.86 4.98 2.62 8.06L12 17.62l-6.86 4.98 2.62-8.06L.9 9.56h8.48z" />
    </svg>
  );
}

const SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'AboutPage',
  name: 'Om Bokix',
  url: `${SITE_URL}/om-oss`,
  inLanguage: 'sv-SE',
  description: BOKIX_SUMMARY,
  publisher: { '@type': 'Organization', name: 'Bokix', url: SITE_URL },
};

export default function AboutPage() {
  return (
    <MarketingLayout>
      <PageMeta
        title="Om Bokix: svenskt bokföringsprogram för småföretag"
        description="Om Bokix: varför vi bygger ett svenskt bokföringsprogram för småföretag, vad vi bryr oss om, hur Bokix följer svenska regler och vad Bokix inte gör."
        path="/om-oss"
      />
      <JsonLd data={SCHEMA} />
      <KitStyles />
      <style>{PRODUCT_KIT_CSS + AB_CSS}</style>

      <section className="pk-hero is-text">
        <Reveal className="pk-hero-text">
          <h1 className="pk-h1-wrap"><span className="kx-h1 pk-h1">Om Bokix</span></h1>
          <p className="pk-hero-lead">Ett svenskt bokföringsprogram för småföretag. Bokföring, fakturor, kvitton, moms, lön och bokslut på ett ställe.</p>
        </Reveal>
      </section>

      <section className="pk-section">
        <div className="pk-wrap ab-story tone-teal">
          <Reveal className="ab-story-text">
            <h2 className="ab-h2">Därför finns Bokix</h2>
            <p>Vi startade Bokix för att bokföring kändes krångligare än den behöver vara. Programmen vi provade var dyra för det man fick och skrivna för den som redan kan debet och kredit.</p>
            <p>Så vi byggde ett där du beskriver vad som har hänt, och programmet väljer konton och räknar ut momsen. Den som vill kan fortfarande se och ändra varje verifikation.</p>
          </Reveal>
          <Reveal delay={100} className="ab-quote">
            <span className="ab-quote-mark" aria-hidden="true">“</span>
            <p>Bokföring ska vara enkel att göra rätt, även för den som aldrig har gjort det förut.</p>
          </Reveal>
        </div>
      </section>

      <section className="pk-section">
        <div className="pk-wrap pk-reasons-panel">
          <Reveal className="pk-head"><h2 className="kx-h2 pk-h2">Det vi bryr oss om</h2></Reveal>
          <div className="ab-values">
            {VALUES.map((v, i) => {
              const Icon = v.icon;
              return (
                <Reveal key={v.title} delay={i * 80} className="ab-value">
                  <span className="ab-ico" aria-hidden="true"><Icon size={20} /></span>
                  <h3>{v.title}</h3>
                  <p>{v.body}</p>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      <section className="pk-section">
        <div className="pk-wrap">
          <Reveal className="pk-head">
            <h2 className="kx-h2 pk-h2">Byggt för svenska regler</h2>
            <p className="pk-lead">Det som bokföringslagen och Skatteverket kräver finns med från början.</p>
          </Reveal>
          <div className="ab-rules">
            {RULES.map((r, i) => {
              const Icon = r.icon;
              return (
                <Reveal key={r.title} delay={(i % 3) * 70} className="ab-rule">
                  <span className="ab-ico" aria-hidden="true"><Icon size={19} /></span>
                  <div><h3>{r.title}</h3><p>{r.body}</p></div>
                </Reveal>
              );
            })}
          </div>
          <p className="ab-more"><Link to="/sakerhet">Så skyddas din bokföring <ArrowRight size={15} /></Link></p>
        </div>
      </section>

      <section className="pk-section is-alt">
        <Reveal className="pk-wrap ab-split">
          <div>
            <h2 className="ab-h2">Det Bokix inte gör</h2>
            <p className="ab-sub">Bokix passar inte alla. Hellre att du vet det nu än efter att du har börjat.</p>
          </div>
          <ul className="ab-not">
            {BOKIX_NOT_FOR.map(t => <li key={t}>{t}</li>)}
          </ul>
        </Reveal>
      </section>

      <section className="pk-section">
        <div className="pk-wrap ab-split">
          <Reveal>
            <h2 className="ab-h2">Kort om Bokix</h2>
            <dl className="ab-facts">
              {FACTS.map(f => (
                <div key={f.label} className="ab-fact">
                  <dt>{f.label}</dt>
                  <dd>{f.href ? <a href={f.href}>{f.value}</a> : f.value}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
          {/* Bara länkar till Trustpilot, inget betyg: vi skriver aldrig in en siffra för hand. */}
          <Reveal delay={100} className="ab-tp tone-green">
            <span className="ab-tp-brand"><TrustpilotStar /> Trustpilot</span>
            <p>Använder du Bokix? Ett ärligt omdöme hjälper oss att bli bättre och andra företagare att välja. Allt som skrivs syns öppet.</p>
            <div className="ab-tp-actions">
              <a className="ab-tp-btn ab-tp-primary" href={TRUSTPILOT_WRITE_URL} target="_blank" rel="noopener noreferrer">Skriv ett omdöme</a>
              <a className="ab-tp-btn ab-tp-secondary" href={TRUSTPILOT_PAGE_URL} target="_blank" rel="noopener noreferrer">Läs omdömen</a>
            </div>
          </Reveal>
        </div>
      </section>
    </MarketingLayout>
  );
}

const AB_CSS = `
.ab-h2 { font-size: clamp(28px, 3.4vw, 40px); font-weight: 700; line-height: 1.12; letter-spacing: -0.025em; color: var(--mkt-ink); margin: 0 0 18px; }
.ab-story { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.8fr); gap: 48px; align-items: center; padding: 64px 60px; border-radius: 36px; }
.ab-story-text p { font-size: 18px; line-height: 1.7; color: var(--mkt-ink-soft); margin: 0 0 16px; text-wrap: pretty; }
.ab-story-text p:last-child { margin-bottom: 0; }
.ab-quote { position: relative; padding: 36px 32px 32px; border-radius: 24px; background: var(--mkt-card-bg); box-shadow: 0 24px 50px -30px rgba(11, 60, 30, 0.4); }
.ab-quote-mark { position: absolute; top: -6px; left: 24px; font-family: Georgia, 'Times New Roman', serif; font-size: 84px; line-height: 1; color: var(--mkt-accent-green-fg); opacity: .35; }
.ab-quote p { position: relative; margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: 23px; line-height: 1.4; color: var(--mkt-ink); text-wrap: balance; }
.ab-values { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
.ab-value { padding: 28px 26px; border-radius: 20px; background: var(--mkt-card-bg); box-shadow: 0 18px 40px -28px rgba(11, 60, 30, 0.4); }
.ab-value h3, .ab-rule h3 { margin: 14px 0 8px; font-size: 18.5px; font-weight: 700; letter-spacing: -0.01em; color: var(--mkt-ink); }
.ab-value p, .ab-rule p { margin: 0; font-size: 15.5px; line-height: 1.6; color: var(--mkt-ink-soft); }
.ab-ico { display: inline-grid; place-items: center; width: 42px; height: 42px; border-radius: 13px; color: #0b6329; background: #e3f4e8; flex: none; }
html[data-theme="dark"] #lp-root .ab-ico { color: #6ee7a0; background: rgba(63,191,108,.16); }
.ab-rules { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.ab-rule { display: flex; gap: 16px; padding: 22px 22px; border-radius: 18px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); }
.ab-rule h3 { margin-top: 2px; }
.ab-more { margin: 28px 0 0; text-align: center; }
.ab-more a { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; color: var(--mkt-accent-green-fg); text-decoration: none; }
.ab-split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 56px; align-items: start; }
.ab-sub { font-size: 16.5px; line-height: 1.6; color: var(--mkt-muted); margin: 0; max-width: 420px; }
.ab-not { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.ab-not li { display: flex; gap: 14px; padding: 16px 18px; border-radius: 14px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); font-size: 16px; line-height: 1.55; color: var(--mkt-ink-soft); }
.ab-not li::before { content: ''; flex-shrink: 0; width: 8px; height: 8px; margin-top: 9px; border-radius: 50%; background: var(--mkt-muted); opacity: .6; }
.ab-facts { margin: 0; border-top: 1px solid var(--mkt-border-soft); }
.ab-fact { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 7fr); gap: 20px; padding: 16px 0; border-bottom: 1px solid var(--mkt-border-soft); }
.ab-fact dt { font-size: 12.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--mkt-muted); padding-top: 3px; }
.ab-fact dd { margin: 0; font-size: 16px; line-height: 1.55; color: var(--mkt-ink); }
.ab-fact a { color: var(--mkt-ink); text-decoration: none; border-bottom: 1.5px solid var(--mkt-accent-green-fg); }
.ab-tp { display: flex; flex-direction: column; gap: 18px; padding: 34px 32px; border-radius: 28px; }
.ab-tp-brand { display: inline-flex; align-items: center; gap: 9px; font-size: 22px; font-weight: 700; letter-spacing: -0.02em; color: var(--mkt-ink); }
.ab-tp p { margin: 0; font-size: 16.5px; line-height: 1.6; color: var(--mkt-ink-soft); }
.ab-tp-actions { display: flex; gap: 12px; flex-wrap: wrap; }
.ab-tp-btn { display: inline-flex; align-items: center; justify-content: center; padding: 13px 22px; border-radius: 12px; font-size: 15px; font-weight: 700; text-decoration: none; transition: filter .15s, border-color .15s; }
.ab-tp-primary { background: #00b67a; color: #fff; }
.ab-tp-primary:hover { filter: brightness(.94); }
.ab-tp-secondary { background: var(--mkt-card-bg); color: var(--mkt-ink); border: 1px solid var(--mkt-card-border); }
@media (max-width: 960px) {
  .ab-story { grid-template-columns: 1fr; padding: 40px 28px; gap: 28px; }
  .ab-values, .ab-rules { grid-template-columns: 1fr; }
  .ab-split { grid-template-columns: 1fr; gap: 28px; }
}
@media (max-width: 560px) {
  .ab-story { padding: 30px 18px; border-radius: 26px; }
  .ab-fact { grid-template-columns: 1fr; gap: 4px; }
  .ab-quote p { font-size: 20px; }
}
`;
