import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import MarketingLayout, { Reveal } from './MarketingLayout';
import { KitStyles, KitSection, KitFaq, PrimaryButton } from './subpageKit';
import { PRODUCT_KIT_CSS } from './productKit';
import { PageMeta, JsonLd, SITE_URL, DEFAULT_OG_IMAGE, schemaDate } from '../../utils/seo';
import { MIGRATION_SOURCES, OTHER_PROGRAM_HINT, MENU_MOVED_HINT } from '../../utils/migrationSources';
import { PickGrid, NumberedSteps, PICKER_CSS } from './PickerKit';

// ── Byt till Bokix (/byt-bokforingsprogram), omgjord 2026-11-30 ─────────
// Användaren: som Spiris, välj programmet du flyttar ifrån och se vad du får
// med dig. Listan "Det här får du med dig" speglar exakt vad som går att läsa
// in: utils/sieImport.js läser #FNAMN/#ORGNR, #RAR, #KONTO, #IB och #VER
// (projekt i #DIM/#OBJEKT läses INTE in), och registren läses in som lista
// (csvRegister.js: kunder, leverantörer, artiklar; EmployeeImportModal:
// anställda). Programlistan kommer från migrationSources.js, samma som
// importguiden i appen. Inga konkurrentloggor, bara initialen.

// Prisjämförelsen per program, nås härifrån i stället för från sidfoten.
const COMPARE: Record<string, string> = { fortnox: '/alternativ-till-fortnox', spiris: '/alternativ-till-spiris', bokio: '/alternativ-till-bokio' };

const FROM_SIE = ['Kontoplan', 'Verifikationer', 'Räkenskapsår', 'Ingående balanser'];
const FROM_LIST = ['Kundregister', 'Leverantörsregister', 'Artikelregister', 'Anställda'];
const NOT_WITH = ['Öppna fakturor och deras betalstatus', 'Kvitto- och fakturabilder', 'Projekt och resultatenheter', 'Löneunderlag från det gamla programmet'];

const SWITCH_STEPS = [
  { title: 'Exportera en SIE4-fil', body: 'Alla svenska bokföringsprogram kan exportera SIE4. Välj ditt program ovan så visar vi var exporten brukar ligga.' },
  { title: 'Läs in filen i Bokix', body: 'Under Inställningar, Import och export. Guiden visar vad den hittade: konton, verifikationer och balanser.' },
  { title: 'Granska och bekräfta', body: 'Konton som saknas eller heter något annat flaggas. Inget sparas förrän du bekräftar.' },
  { title: 'Bokför vidare', body: 'Historiken ligger inne. Du kan när som helst ta ut allt som SIE4 igen.' },
];

const FAQ = [
  { q: 'Kan jag flytta min bokföring från Fortnox, Spiris eller Bokio till Bokix?', a: 'Ja. Exportera en SIE4-fil ur programmet du använder i dag och läs in den i Bokix under Inställningar, Import och export. Importen läser alla SIE4-filer, oavsett vilket program som skrev dem.' },
  { q: 'Skrivs något in i bokföringen innan jag har godkänt det?', a: 'Nej. Fram till sista steget är allt bara inläst och visat på skärmen. Först när du bekräftar skapas konton och verifikationer. Guiden varnar också om samma fil ser ut att ha lästs in tidigare.' },
  { q: 'Måste jag flytta all historik?', a: 'Nej. Många byter vid ett nytt räkenskapsår och tar bara med de ingående balanserna. Vill du ha hela historiken sökbar läser du in hela SIE-filen.' },
  { q: 'Måste jag säga upp det gamla programmet direkt?', a: 'Nej, och det kan vara klokt att vänta tills du sett att allt kom med. Bokföringen ska sparas i sju år, så spara exporten från det gamla programmet.' },
  { q: 'Kan jag byta mitt under räkenskapsåret?', a: 'Ja. Läs in SIE4-filen med årets verifikationer, så fortsätter du bokföra där du slutade i det gamla programmet.' },
  { q: 'Vad händer om jag inte har en SIE-fil?', a: 'Då lägger du in de ingående balanserna i Bokix själv och bokför vidare därifrån. Spara bokföringen från det gamla programmet i sju år.' },
  { q: 'Följer kvittona och fakturabilderna med?', a: 'Nej, de finns inte i SIE-filen. Spara dem från det gamla programmet, de ska finnas kvar i sju år.' },
  { q: 'Kostar bytet något?', a: 'Nej. Importen ingår, och de första 30 dagarna i Bokix är gratis.' },
];

const FAQ_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
};
const HOWTO_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'HowTo',
  name: 'Så byter du bokföringsprogram till Bokix',
  description: 'Flytta din bokföring till Bokix med en SIE4-fil, i fyra steg.',
  step: SWITCH_STEPS.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s.title, text: s.body })),
};

export default function SwitchPage() {
  const navigate = useNavigate();
  const enterApp = () => navigate('/', { state: { enterApp: true, authMode: 'signup' } });
  const [selected, setSelected] = useState(MIGRATION_SOURCES[0].id);
  const active = MIGRATION_SOURCES.find(p => p.id === selected) || null;
  const fromName = active ? active.name : 'ditt program';

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'Byt bokföringsprogram till Bokix: ta med dig bokföringen',
    description: 'Så flyttar du bokföringen från Fortnox, Spiris, Bokio, Björn Lundén, Wint eller SpeedLedger till Bokix med en SIE4-fil.',
    author: { '@type': 'Organization', name: 'Bokix', url: SITE_URL },
    publisher: { '@type': 'Organization', name: 'Bokix', url: SITE_URL, logo: { '@type': 'ImageObject', url: `${SITE_URL}/icon-512.png` } },
    mainEntityOfPage: `${SITE_URL}/byt-bokforingsprogram`,
    image: DEFAULT_OG_IMAGE,
    datePublished: schemaDate('2026-09-08'),
  };

  return (
    <MarketingLayout>
      <PageMeta
        title="Byt bokföringsprogram: flytta från Fortnox, Spiris eller Bokio"
        description="Byt från Fortnox, Spiris, Bokio, Björn Lundén eller något annat program till Bokix. Läs in en SIE4-fil, så följer kontoplan, verifikationer och balanser med."
        path="/byt-bokforingsprogram"
        type="article"
      />
      <JsonLd data={articleSchema} />
      <JsonLd data={HOWTO_SCHEMA} />
      <JsonLd data={FAQ_SCHEMA} />
      <KitStyles />
      <style>{PRODUCT_KIT_CSS + PICKER_CSS}</style>

      <section className="pk-hero is-text">
        <Reveal className="pk-hero-text">
          <h1 className="pk-h1-wrap"><span className="kx-h1 pk-h1">Byt till Bokix</span></h1>
          <p className="pk-hero-lead">Ta med bokföringen från ditt gamla program med en SIE4-fil. Det tar några minuter.</p>
          <div className="kx-actions pk-hero-actions"><PrimaryButton onClick={enterApp}>Prova gratis i 30 dagar</PrimaryButton></div>
        </Reveal>
      </section>

      <section className="pk-section">
        <div className="pk-wrap">
          <Reveal className="pk-head"><h2 className="kx-h2 pk-h2">Vilket program vill du flytta ifrån?</h2></Reveal>
          <PickGrid
            items={MIGRATION_SOURCES}
            selected={selected}
            onSelect={setSelected}
            renderTile={(p) => <span className="pkr-logo" aria-hidden="true">{p.name.charAt(0)}</span>}
            otherLabel="Annat program"
            otherTile={<span className="pkr-logo" aria-hidden="true">?</span>}
          />
          <div className="pkr-panel">
            <Reveal className="pkr-card">
              <h3>Så exporterar du SIE4 från {fromName}</h3>
              {active ? <ol>{active.steps.map(s => <li key={s}>{s}</li>)}</ol> : <p className="pkr-hint" style={{ marginTop: 0 }}>{OTHER_PROGRAM_HINT}</p>}
              <p className="pkr-hint">{active?.note ? active.note + '. ' : ''}{MENU_MOVED_HINT}</p>
            </Reveal>
            <Reveal delay={80} className="pkr-card">
              <h3>Det här får du med dig från {fromName}</h3>
              <ul className="pkr-check">
                {FROM_SIE.map(t => <li key={t}><i>✓</i>{t}<small>*</small></li>)}
                {FROM_LIST.map(t => <li key={t}><i>✓</i>{t}</li>)}
              </ul>
              <p className="pkr-hint">* Följer med i SIE4-filen. Registren läser du in som en lista.</p>
              {COMPARE[selected] && <p className="pkr-compare"><Link to={COMPARE[selected]}>Se vad samma sak kostar hos {active!.name.replace('Visma / ', '')} →</Link></p>}
              <p className="pkr-sub">Följer inte med</p>
              <ul className="pkr-check">{NOT_WITH.map(t => <li key={t} className="is-no"><i>–</i>{t}</li>)}</ul>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="pk-section is-alt">
        <div className="pk-wrap">
          <Reveal className="pk-head"><h2 className="kx-h2 pk-h2">Så går bytet till</h2></Reveal>
          <NumberedSteps steps={SWITCH_STEPS} />
        </div>
      </section>

      <KitSection title="Vanliga frågor">
        <KitFaq items={FAQ} />
        <div className="pk-links">
          <Link to="/alternativ-till-fortnox">Jämför med Fortnox</Link>
          <Link to="/alternativ-till-spiris">Jämför med Spiris</Link>
          <Link to="/alternativ-till-bokio">Jämför med Bokio</Link>
          <Link to="/blogg/sie4-flytta-bokforing">SIE4 förklarat</Link>
        </div>
      </KitSection>
    </MarketingLayout>
  );
}
