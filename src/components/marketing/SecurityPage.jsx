import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import MarketingLayout, { Reveal } from './MarketingLayout';
import SecurityFlow from './SecurityFlow';
import { KitStyles, PrimaryButton } from './subpageKit';
import { PRODUCT_KIT_CSS } from './productKit';
import { PageMeta, JsonLd, SITE_URL } from '../../utils/seo';
import { Lock, Fingerprint, Database, ShieldCheck, Users, Download, Clock, FileCheck, Check } from '../icons';

// ── Säkerhet (/sakerhet), omgjord 2026-11-30 ────────────────────────────
// Samma stil som produktsidorna. Absolut regel som tidigare: varje påstående
// motsvarar något som finns i koden eller står i integritetspolicyn
// (PrivacyPolicy.jsx avsnitt 4, 7 och 9): radnivåskydd i databasen, HTTPS
// och kryptering i vila, tvåstegsverifiering och Face ID, utloggning efter
// 30 dagars inaktivitet, data i Stockholm, krypterad nattkopia på ett separat
// ställe inom EU (35 dagar, leverantören namnges inte här, användaren 2026-11-30), dagskopior 14 dagar, filer utan post
// bort efter 7 dagar, konton utan prenumeration bort efter 7 dagar, bokförda
// verifikationer kan inte raderas, bokföringen sparas i sju år.

const PROTECTION = [
  { icon: ShieldCheck, title: 'Bara ditt företag', body: 'Databasen släpper bara igenom ditt eget företags rader. Det kontrolleras vid varje fråga, inte bara i appen.' },
  { icon: Lock, title: 'Krypterat', body: 'HTTPS hela vägen, och datan är krypterad där den lagras. Lösenord sparas aldrig i klartext.' },
  { icon: Fingerprint, title: 'Säker inloggning', body: 'Tvåstegsverifiering och inloggning med Face ID eller fingeravtryck. Appen kan låsas med Face ID.' },
  { icon: Clock, title: 'Utloggad efter 30 dagar', body: 'Används Bokix inte på 30 dagar loggas du ut, så att en borttappad telefon inte är inloggad för alltid.' },
  { icon: Users, title: 'Bara de du bjuder in', body: 'Konsult eller revisor kommer bara åt företaget via en inbjudan från dig, och du kan ta bort dem när du vill.' },
  { icon: Database, title: 'Lagras i Stockholm', body: 'Databasen och dina underlag ligger i ett datacenter i Stockholm.' },
  { icon: FileCheck, title: 'Bokfört raderas inte', body: 'En bokförd verifikation kan inte tas bort av misstag. Fel rättas med en ny verifikation.' },
  { icon: Download, title: 'Ingen inlåsning', body: 'Hela bokföringen ut som SIE4 när du vill, utan att fråga oss.' },
];

const CLOCKS = [
  { n: '14', unit: 'dagar', body: 'Varje natt tas en kopia av kontot, som sparas i 14 dagar.' },
  { n: '35', unit: 'dagar', body: 'Varje natt sparas också en krypterad kopia på ett separat ställe inom EU. Den är krypterad innan den lämnar oss.' },
  { n: '7', unit: 'år', body: 'Bokföringen sparas i sju år, som lagen kräver, även om du säger upp abonnemanget.' },
];

const PRACTICES = [
  'Bankfiler du importerar läses i webbläsaren och sparas aldrig',
  'Uppladdade filer som ingen post längre pekar på raderas efter sju dagar',
  'Ett konto där prenumerationen aldrig startats raderas efter sju dagar',
  'Botskydd på registrering och kontaktformulär',
  'Säkerhetsrubriker på varje svar, och sajten kan inte bäddas in någon annanstans',
  'PUB-avtal enligt GDPR artikel 28 gäller automatiskt för alla konton',
];

const SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  name: 'Säkerhet: så skyddar vi din bokföring | Bokix',
  url: `${SITE_URL}/sakerhet`,
  inLanguage: 'sv-SE',
  description: 'Hur Bokix skyddar din bokföring: åtkomstkontroll i databasen, kryptering, tvåstegsverifiering, säkerhetskopior och lagring i Stockholm.',
  publisher: { '@type': 'Organization', name: 'Bokix', url: SITE_URL },
};

export default function SecurityPage() {
  const navigate = useNavigate();
  const enterApp = () => navigate('/', { state: { enterApp: true, authMode: 'signup' } });
  return (
    <MarketingLayout>
      <PageMeta
        title="Säkerhet: så skyddar vi din bokföring | Bokix"
        description="Så skyddar Bokix din bokföring: åtkomstkontroll i databasen, kryptering, tvåstegsverifiering och Face ID, säkerhetskopior varje natt och lagring i Stockholm."
        path="/sakerhet"
      />
      <JsonLd data={SCHEMA} />
      <KitStyles />
      <style>{PRODUCT_KIT_CSS + SEC_CSS}</style>

      <section className="pk-hero is-text">
        <Reveal className="pk-hero-text">
          <h1 className="pk-h1-wrap"><span className="kx-h1 pk-h1">Säkerhet</span></h1>
          <p className="pk-hero-lead">Så skyddar vi din bokföring: krypterad, lagrad i Stockholm och säkerhetskopierad varje natt. Bara du och de du bjuder in kommer åt den.</p>
          <div className="kx-actions pk-hero-actions"><PrimaryButton onClick={enterApp}>Prova gratis i 30 dagar</PrimaryButton></div>
        </Reveal>
      </section>

      <section className="pk-section">
        <div className="pk-wrap">
          <Reveal className="pk-head">
            <h2 className="kx-h2 pk-h2">Så fungerar skyddet</h2>
            <p className="pk-lead">Klicka dig igenom vad som händer när du öppnar dina fakturor.</p>
          </Reveal>
          <Reveal className="sec-flow tone-dark"><div className="sec-flow-in"><SecurityFlow /></div></Reveal>
        </div>
      </section>

      <section className="pk-section">
        <div className="pk-wrap">
          <Reveal className="pk-head"><h2 className="kx-h2 pk-h2">Skyddet i korthet</h2></Reveal>
          <div className="sec-grid">
            {PROTECTION.map((x, i) => {
              const Icon = x.icon;
              return (
                <Reveal key={x.title} delay={(i % 4) * 60} className="sec-card">
                  <span className="sec-ico" aria-hidden="true"><Icon size={19} /></span>
                  <h3>{x.title}</h3>
                  <p>{x.body}</p>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      <section className="pk-section">
        <div className="pk-wrap pk-reasons-panel">
          <Reveal className="pk-head">
            <h2 className="kx-h2 pk-h2">Säkerhetskopior</h2>
            <p className="pk-lead">Bokföringen måste sparas. Allt annat ska bort av sig självt.</p>
          </Reveal>
          <div className="sec-clocks">
            {CLOCKS.map((c, i) => (
              <Reveal key={c.body} delay={i * 90} className="sec-clock">
                <div className="sec-clock-n"><b>{c.n}</b><span>{c.unit}</span></div>
                <p>{c.body}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="pk-section is-alt">
        <Reveal className="pk-wrap sec-split">
          <div>
            <h2 className="kx-h2 pk-h2">Rutiner</h2>
            <p className="pk-lead">Det som skyddar sajten och dina filer, utan att du behöver göra något.</p>
          </div>
          <ul className="sec-list">
            {PRACTICES.map(t => <li key={t}><span className="sec-ck" aria-hidden="true"><Check size={13} /></span>{t}</li>)}
          </ul>
        </Reveal>
      </section>

      <section className="pk-section">
        <Reveal className="pk-wrap sec-report">
          <h2 className="kx-h2 sec-report-h">Hittat något som ser fel ut?</h2>
          <p>Mejla <a href="mailto:support@bokix.se">support@bokix.se</a> med stegen för att återskapa det. Vi svarar på varje rapport. Kontaktvägen finns också i <a href="/.well-known/security.txt">security.txt</a>.</p>
          <p className="sec-links"><Link to="/privacy">Integritetspolicy</Link><Link to="/pub">PUB-avtal</Link><Link to="/status">Driftstatus</Link></p>
        </Reveal>
      </section>
    </MarketingLayout>
  );
}

const SEC_CSS = `
.sec-flow { padding: 48px 40px; border-radius: 36px; }
.sec-flow-in { max-width: 900px; margin: 0 auto; }
/* Mörk yta (användaren 2026-11-30): texten under förklaringen ljus. */
#lp-root .sec-flow.tone-dark .bx-sf-card h3 { color: #fff !important; }
#lp-root .sec-flow.tone-dark .bx-sf-card p { color: rgba(255,255,255,0.72) !important; }
#lp-root .sec-flow.tone-dark .bx-sf-stage { box-shadow: 0 34px 70px -24px rgba(0,0,0,0.6); }
.sec-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; }
.sec-card { padding: 24px 22px; border-radius: 20px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); }
.sec-card h3 { margin: 14px 0 8px; font-size: 17.5px; font-weight: 700; letter-spacing: -0.01em; color: var(--mkt-ink); }
.sec-card p { margin: 0; font-size: 15px; line-height: 1.6; color: var(--mkt-ink-soft); }
.sec-ico { display: inline-grid; place-items: center; width: 42px; height: 42px; border-radius: 13px; color: #0b6329; background: #e3f4e8; }
html[data-theme="dark"] #lp-root .sec-ico { color: #6ee7a0; background: rgba(63,191,108,.16); }
.sec-clocks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
.sec-clock { padding: 28px 26px; border-radius: 20px; background: var(--mkt-card-bg); box-shadow: 0 18px 40px -28px rgba(11, 60, 30, 0.4); }
.sec-clock-n { display: flex; align-items: baseline; gap: 8px; margin-bottom: 10px; }
.sec-clock-n b { font-size: 48px; font-weight: 800; letter-spacing: -0.03em; line-height: 1; color: var(--mkt-accent-green-fg); }
.sec-clock-n span { font-size: 15px; font-weight: 700; color: var(--mkt-muted); }
.sec-clock p { margin: 0; font-size: 15px; line-height: 1.6; color: var(--mkt-ink-soft); }
.sec-split { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: 56px; align-items: start; }
.sec-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
.sec-list li { display: flex; gap: 12px; align-items: flex-start; padding: 15px 18px; border-radius: 14px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); font-size: 15.5px; line-height: 1.5; color: var(--mkt-ink); }
.sec-ck { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; color: #fff; background: var(--mkt-accent-green-fg); margin-top: 1px; }
.sec-report { max-width: 760px; text-align: center; }
.sec-report-h { font-size: clamp(24px, 3vw, 32px); font-weight: 700; color: var(--mkt-ink); margin: 0 0 14px; }
.sec-report p { margin: 0; font-size: 16.5px; line-height: 1.6; color: var(--mkt-ink-soft); }
.sec-report a { color: var(--mkt-accent-green-fg); font-weight: 600; }
.sec-links { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px 24px; margin-top: 18px !important; }
@media (max-width: 1000px) { .sec-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 860px) { .sec-clocks { grid-template-columns: 1fr; } .sec-split { grid-template-columns: 1fr; gap: 24px; } .sec-flow { padding: 26px 12px; border-radius: 26px; } }
@media (max-width: 560px) { .sec-grid { grid-template-columns: 1fr; } }
`;
