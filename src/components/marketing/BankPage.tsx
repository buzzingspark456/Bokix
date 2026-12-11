import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import MarketingLayout, { Reveal } from './MarketingLayout';
import { KitStyles, KitSection, KitFaq, PrimaryButton } from './subpageKit';
import { PRODUCT_KIT_CSS } from './productKit';
import { FeatureMockup, MockupStyles } from './LandingFeatureGrid';
import { Landmark } from '../icons';
import { PageMeta, JsonLd, SITE_URL, DEFAULT_OG_IMAGE, schemaDate } from '../../utils/seo';
import { BankLogo } from '../shared/BrandLogos';
import { BANK_SOURCES, OTHER_BANK_HINT, MAX_BANK_FILE_MB, splitBankPath } from '../../utils/bankSources';
import type { BankSource } from '../../utils/bankSources';
import { PickGrid, NumberedSteps, PICKER_CSS } from './PickerKit';

// ── Banken i bokföringen (/koppla-bank), omgjord 2026-11-30 ─────────────
// Användaren: sidan var för mycket. Samma upplägg som /byt-bokforingsprogram:
// kort topp med bankmockupen, välj din bank och se var exporten ligger, fyra
// steg och några frågor. Fakta ur koden: filformat och 10 MB-taket från
// bankSources.js, kolumngissningen i utils/bankImport.js. Direkt bankkoppling
// är under utveckling (grundarens beslut 2026-11-21).

const STEPS = [
  { title: 'Exportera kontoutdraget', body: 'Spara transaktionslistan som en fil i din internetbank.' },
  { title: 'Ladda upp filen', body: `Bank, Importera transaktioner. CSV eller Excel, upp till ${MAX_BANK_FILE_MB} MB.` },
  { title: 'Bekräfta kolumnerna', body: 'Bokix gissar vilken kolumn som är datum, text och belopp. Du rättar om något blev fel.' },
  { title: 'Matcha och bokför', body: 'Inbetalningar matchas mot fakturor, utbetalningar mot leverantörsfakturor och kvitton.' },
];

const FAQ = [
  { q: 'Kopplar Bokix till min bank direkt?', a: 'Inte än, det är under utveckling. I dag läser du in kontoutdraget som en fil från internetbanken. Du lämnar aldrig ut dina bankuppgifter till oss.' },
  { q: 'Vilka banker fungerar?', a: 'Alla. Importen läser CSV- och Excelfiler från vilken bank som helst, även utländska. För de vanligaste bankerna visar vi var exporten ligger.' },
  { q: 'Vad händer med en inbetalning från en kund?', a: 'Den föreslås mot dina obetalda kundfakturor utifrån belopp, datum och text. Godkänner du förslaget registreras betalningen på fakturan och bokförs.' },
  { q: 'Kan jag läsa in flera konton?', a: 'Ja, ladda upp en fil per konto.' },
];

const FAQ_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
};
const HOWTO_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'HowTo',
  name: 'Så läser du in kontoutdraget i Bokix',
  step: STEPS.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: s.title, text: s.body })),
};

export default function BankPage() {
  const navigate = useNavigate();
  const enterApp = () => navigate('/', { state: { enterApp: true, authMode: 'signup' } });
  const [selected, setSelected] = useState(BANK_SOURCES[0].id);
  const active = BANK_SOURCES.find(b => b.id === selected) || null;

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'Koppla banken till bokföringen i Bokix',
    description: 'Så får du in banktransaktionerna i Bokix: exportera kontoutdraget ur internetbanken och läs in filen. Fungerar med alla svenska banker.',
    author: { '@type': 'Organization', name: 'Bokix', url: SITE_URL },
    publisher: { '@type': 'Organization', name: 'Bokix', url: SITE_URL, logo: { '@type': 'ImageObject', url: `${SITE_URL}/icon-512.png` } },
    mainEntityOfPage: `${SITE_URL}/koppla-bank`,
    image: DEFAULT_OG_IMAGE,
    datePublished: schemaDate('2026-09-09'),
  };

  return (
    <MarketingLayout>
      <PageMeta
        title="Koppla banken till bokföringen | Bokix"
        description="Läs in kontoutdraget från Nordea, Swedbank, SEB, Handelsbanken eller din bank i Bokix. Transaktionerna matchas mot fakturorna, utan dina bankuppgifter."
        path="/koppla-bank"
        type="article"
      />
      <JsonLd data={articleSchema} />
      <JsonLd data={HOWTO_SCHEMA} />
      <JsonLd data={FAQ_SCHEMA} />
      <KitStyles />
      <MockupStyles />
      <style>{PRODUCT_KIT_CSS + PICKER_CSS + BK_CSS}</style>

      <section className="pk-hero">
        <Reveal className="pk-hero-text">
          <h1 className="pk-h1-wrap"><span className="kx-h1 pk-h1">Banken i bokföringen</span></h1>
          <p className="pk-hero-lead">Ladda upp kontoutdraget från din bank. Bokix matchar betalningarna mot fakturor och kvitton.</p>
          <div className="kx-actions pk-hero-actions"><PrimaryButton onClick={enterApp}>Prova gratis i 30 dagar</PrimaryButton></div>
          <p className="lp-soon bk-soon"><i aria-hidden="true" />Direkt bankkoppling<span>Under utveckling</span></p>
        </Reveal>
        <Reveal delay={120} className="pk-show">
          <div className="pk-mkstack tone-teal"><div className="pk-mk"><FeatureMockup name="bank" /></div></div>
        </Reveal>
      </section>

      <section className="pk-section">
        <div className="pk-wrap">
          <Reveal className="pk-head"><h2 className="kx-h2 pk-h2">Var ligger exporten i din bank?</h2></Reveal>
          <PickGrid
            items={BANK_SOURCES}
            selected={selected}
            onSelect={setSelected}
            renderTile={(b) => <span className="pkr-logo bk-logo">{b.logo ? <BankLogo bank={b as BankSource & { logo: string }} maxW={84} maxH={40} /> : b.name}</span>}
            otherLabel="Annan bank"
            otherTile={<span className="pkr-logo"><Landmark size={26} /></span>}
          />
          <Reveal className="pkr-card bk-card">
            {active ? (
              <>
                <h3>Så hämtar du kontoutdraget från {active.name}</h3>
                <div className="pkr-path">{splitBankPath(active.path).map((part, i) => <React.Fragment key={part}>{i > 0 && <i>→</i>}<span>{part}</span></React.Fragment>)}</div>
                <p className="pkr-hint">Hittar du inte knappen? Sök på "exportera" i bankens hjälp.</p>
              </>
            ) : (
              <>
                <h3>Din bank står inte i listan</h3>
                <p className="pkr-hint" style={{ marginTop: 0 }}>{OTHER_BANK_HINT} Bokix läser filen från alla banker, även utländska.</p>
              </>
            )}
          </Reveal>
        </div>
      </section>

      <section className="pk-section is-alt">
        <div className="pk-wrap">
          <Reveal className="pk-head"><h2 className="kx-h2 pk-h2">Så går det till</h2></Reveal>
          <NumberedSteps steps={STEPS} />
        </div>
      </section>

      <KitSection title="Vanliga frågor">
        <KitFaq items={FAQ} />
      </KitSection>
    </MarketingLayout>
  );
}

const BK_CSS = `
.bk-soon { margin: 18px auto 0; }
.bk-logo { padding: 0 10px; }
.bk-card { margin-top: 18px; }
`;
