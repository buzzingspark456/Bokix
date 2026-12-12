import React from 'react';
import { Link } from 'react-router-dom';
import MarketingLayout, { Reveal } from './MarketingLayout';
import { KitStyles, KitSection, KitFaq, PrimaryButton } from './subpageKit';
import { PageMeta, JsonLd } from '../../utils/seo';
import { TONES, HeroShowcase, HowSteps, ProductShot, ReasonRow, FeatureBlock, CompareColumns, SectionHead, PRODUCT_KIT_CSS } from './productKit';
import { SplitHero, HeroVisual, Signature, SIGNATURE_CSS } from './productSignatures';
import { MockupStyles } from './LandingFeatureGrid';
import PlanCards from './PlanCards';
import InvoiceDemo from './InvoiceDemo';
import PayslipDemo from './PayslipDemo';
import PriceRanking from './PriceRanking';
import { Check } from '../icons';
import type { IconProps } from '../icons';
import type { FaqItem } from './subpageKit';
import type { HeroData, FlowStep } from './productSignatures';
import type { ShowcaseTab } from './productKit';
import { BookOpen, Mail, Landmark, FileCheck, NavUnderlagIcon, NavTaxesIcon, NavReportsIcon, NavCustomerInvoicesIcon, NavSupplierInvoicesIcon, NavQuotesIcon, NavPayrollIcon, FileText, AlarmClock, Users, Calendar, Send, Tag, Percent, Package, ClipboardList } from '../icons';

// Ikon per del i hoppraden (samma ikoner som appens meny).
type Node = React.ReactNode;

/** En del av produkten: text och en bild eller ritad mockup ("mk:namn"). */
interface ProductFeature {
  id?: string;
  kicker?: string;
  title: string;
  body: Node;
  points?: string[];
  shot: string;
  alt?: string;
  link?: { to: string; label: Node };
}

/** Produktsidans innehåll (content/marketing/featurePages.js, `product`). */
interface ProductContent {
  h1Tail?: Node;
  lead?: Node;
  hero?: HeroData & { flip?: boolean };
  heroTabs?: ShowcaseTab[];
  heroDemo?: string;
  jump?: boolean;
  how?: { title: Node; lead?: Node; steps: { title: string; body: Node; shot: string }[] };
  signature?: { type: string; kicker?: Node; title: Node; lead?: Node; alt?: boolean; steps?: FlowStep[] };
  plansFirst?: boolean;
  // amount/unit/text finns kvar i några sidor men visas inte längre (planerna visas med PlanCards).
  price?: { plan?: string; only?: string[]; noBadge?: boolean; amount?: string; unit?: string; text?: string };
  invoiceDemo?: { title: Node; lead?: Node; points?: string[] };
  reasons?: { title: string; body: Node }[];
  reasonsTitle?: Node;
  features?: ProductFeature[];
  featuresTitle?: Node;
  featuresLead?: Node;
  featuresLayout?: 'banner' | 'cards' | 'grid' | 'numbered' | string;
  compare?: { title: Node; lead?: Node; cols: string[]; rows: string[][] };
  ranking?: string[];
}

/** En produktsida (Bokföring, Lön ...). */
export interface ProductPage {
  slug: string;
  path: string;
  seoTitle: string;
  seoDescription: string;
  eyebrow?: Node;
  title?: Node;
  lead?: Node;
  product: ProductContent;
  faq: FaqItem[];
  related?: { to: string; label: Node }[];
}

const slugify = (s: unknown) => String(s || '').toLowerCase().replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Ikon efter bilden när delen inte har en egen i JUMP_ICONS.
const SHOT_ICONS: Record<string, React.ComponentType<IconProps>> = {
  underlag: NavUnderlagIcon, fak: NavCustomerInvoicesIcon, fakNy: NavCustomerInvoicesIcon, fakPdf: FileText, moms: NavTaxesIcon,
  ne: FileCheck, ink2: FileCheck, ink3: FileCheck, ink4: FileCheck, arsred: FileCheck, attgora: AlarmClock, attgoraEf: AlarmClock, attgoraIdeell: AlarmClock,
  lonKorning: NavPayrollIcon, delagare: Users, resultat: NavReportsIcon, rap: NavReportsIcon, bok: BookOpen, start: BookOpen,
};

const JUMP_ICONS: Record<string, React.ComponentType<IconProps>> = {
  verifikation: BookOpen, underlag: NavUnderlagIcon, mejl: Mail, bank: Landmark, moms: NavTaxesIcon, bokslut: FileCheck, rapporter: NavReportsIcon,
  'ny-faktura': NavCustomerInvoicesIcon, fakturan: FileText, uppfoljning: AlarmClock, offerter: NavQuotesIcon, kunder: Users, leverantorer: NavSupplierInvoicesIcon,
  artiklar: Tag, order: ClipboardList, lager: Package, prissattning: Percent,
  anstallda: Users, lonekorning: NavPayrollIcon, agi: Send, semester: Calendar,
};

// Produktsida för en bolagsform eller funktion (2026-11-07). Innehållet ligger
// i `page.product` (orgTypes.js / featurePages.js); bilderna är riktiga
// skärmbilder ur appen. Varje sida väljer själv hjälte (hero/heroTabs),
// mittparti (signature), och om skäl, år och jämförelse ska visas, så att
// sidorna inte ser likadana ut.

export default function ProductOrgPage({ page, schemas, enterApp, others, subject, more }: {
  page: ProductPage;
  schemas: (object | null | false | undefined)[];
  enterApp: () => void;
  /** Andra bolagsformer att länka till. */
  others?: { path: string; short: string }[] | null;
  /** Skickas av sidorna men används inte längre. */
  subject?: string;
  /** "Mer i Bokix" visas inte längre (2026-11-30). */
  more?: Node;
}) {
  // Delarna får id (för hoppraden) av sin etikett om de saknar ett eget.
  const p: ProductContent = { ...page.product, features: (page.product.features || []).map(f => ({ ...f, id: f.id || slugify(f.kicker || f.title) })) };
  if (!page.product.features) delete p.features;
  // Skälen på den gröna ytan (användaren 2026-11-30: finare färg); efter delarna på sidor med hopprad.
  const reasonsBlock = (p.reasons && (
        <section className="pk-section">
          <div className="pk-wrap pk-reasons-panel">
            <SectionHead title={p.reasonsTitle} />
            <ReasonRow items={p.reasons} />
          </div>
        </section>
      ));
  return (
    <MarketingLayout>
      <PageMeta title={page.seoTitle} description={page.seoDescription} path={page.path} />
      {schemas.filter(Boolean).map((s, i) => <JsonLd key={i} data={s} />)}
      <KitStyles />
      <MockupStyles />
      <style>{PRODUCT_KIT_CSS + SIGNATURE_CSS}</style>

      {/* Hjälten skiljer sig mellan sidorna: appen med flikar (heroTabs),
          eller text bredvid en bild, telefon, lönebesked eller lista (hero). */}
      {p.hero ? (
        <SplitHero eyebrow={page.eyebrow || page.title} title={p.h1Tail || page.lead} lead={p.lead || page.lead}
          flip={p.hero.flip}
          actions={<PrimaryButton onClick={enterApp}>Prova gratis i 30 dagar</PrimaryButton>}
          visual={<HeroVisual hero={p.hero} />} />
      ) : (
        <section className={"pk-hero" + (p.heroTabs ? "" : " is-text")}>
          <Reveal className="pk-hero-text">
            {/* Ingen text över rubriken (användaren 2026-11-29); sökordet står i sidtiteln. */}
            <h1 className="pk-h1-wrap">
              <span className="kx-h1 pk-h1">{p.h1Tail || page.lead}</span>
            </h1>
            <p className="pk-hero-lead">{p.lead || page.lead}</p>
            <div className="kx-actions pk-hero-actions">
              <PrimaryButton onClick={enterApp}>Prova gratis i 30 dagar</PrimaryButton>
            </div>
          </Reveal>
          {/* Delarna bredvid varandra; ett klick skrollar ner till delen (användaren 2026-11-30). */}
          {p.jump && <JumpRow features={p.features!} />}
          {p.heroDemo === "payslip" && (
            <Reveal delay={120} className="pk-demo tone-green pk-hero-demo"><PayslipDemo /></Reveal>
          )}
          {p.heroTabs && (
            <Reveal delay={120}>
              <HeroShowcase tabs={p.heroTabs} />
            </Reveal>
          )}
        </section>
      )}
      {p.hero && p.jump && <div className="pk-jump-wrap"><JumpRow features={p.features!} /></div>}

      {/* Så fungerar det, steg för steg med animation (2026-11-30). */}
      {p.how && (
        <section className="pk-section">
          <div className="pk-wrap">
            <SectionHead title={p.how.title} lead={p.how.lead} />
            <HowSteps steps={p.how.steps} />
          </div>
        </section>
      )}

      {p.signature && (
        <section className={'pk-section' + (p.signature.alt === false ? '' : ' is-alt')}>
          <div className="pk-wrap">
            <SectionHead kicker={p.signature.kicker} title={p.signature.title} lead={p.signature.lead} />
            <Signature sig={p.signature} />
          </div>
        </section>
      )}

      {/* Priserna först (billigt-sidan, 2026-11-30). */}
      {p.plansFirst && p.price && (
        <section className="pk-section is-alt">
          <div className="pk-wrap"><PlanCards featured={p.price.plan || 'solo'} only={p.price.only} badge={!p.price.noBadge} /></div>
        </section>
      )}

      {/* Så ser en faktura ut: ifylld, som PDF och skickad (2026-11-30). */}
      {p.invoiceDemo && (
        <section className="pk-section">
          <div className="pk-wrap">
            <SectionHead title={p.invoiceDemo.title} lead={p.invoiceDemo.lead} />
            <Reveal className="pk-demo tone-teal"><InvoiceDemo /></Reveal>
            {p.invoiceDemo.points?.length! > 0 && (
              <ul className="pk-demo-points">{p.invoiceDemo.points!.map(pt => <li key={pt}><Check size={14} aria-hidden="true" />{pt}</li>)}</ul>
            )}
          </div>
        </section>
      )}

      {!p.jump && reasonsBlock}

      {p.features && (
        <section className="pk-section">
          <div className="pk-wrap">
            <SectionHead title={p.featuresTitle} lead={p.featuresLead} />
            {p.featuresLayout === 'banner' ? (
              <div className="pk-banners">
                {p.features.map((f, i) => (
                  <Reveal key={f.title} className={'pk-banner tone-' + TONES[i % TONES.length] + (i % 2 ? ' is-flip' : '')} id={f.id}>
                    <div className="pk-banner-text">
                      <h3 className="pk-h3">{f.title}</h3>
                      <p className="pk-body">{f.body}</p>
                      {f.points?.length! > 0 && <ul className="pk-points">{f.points!.map(pt => <li key={pt}><Check size={17} aria-hidden="true" />{pt}</li>)}</ul>}
                    </div>
                    <div className="pk-banner-shot"><ProductShot name={f.shot} alt={f.title} /></div>
                  </Reveal>
                ))}
              </div>
            ) : p.featuresLayout === 'cards' ? (
              <div className="pk-cards">
                {p.features.map((f, i) => (
                  <Reveal key={f.title} delay={(i % 2) * 90} className="pk-card" id={f.id}>
                    <div className={'pk-card-shot tone-' + TONES[i % TONES.length]}><ProductShot name={f.shot} alt={f.title} /></div>
                    <div className="pk-card-text">
                      <span className="pk-card-num">{i + 1}</span>
                      <h3 className="pk-h3">{f.title}</h3>
                      <p className="pk-body">{f.body}</p>
                      {f.points?.length! > 0 && <ul className="pk-points">{f.points!.map(pt => <li key={pt}><Check size={17} aria-hidden="true" />{pt}</li>)}</ul>}
                    </div>
                  </Reveal>
                ))}
              </div>
            ) : p.featuresLayout === 'grid' ? (
              <div className={'pk-fgrid' + (p.features.length % 3 === 0 ? ' is-three' : '')}>
                {p.features.map((f, i) => (
                  <Reveal key={f.title} delay={i * 60} className="pk-fgrid-item">
                    <ProductShot name={f.shot} alt={f.title} />
                    <h3>{f.title}</h3>
                    <p>{f.body}</p>
                  </Reveal>
                ))}
              </div>
            ) : (
              <div className="pk-features">
                {p.features.map((f, i) => <FeatureBlock key={f.title} {...f} flip={i % 2 === 1} tone={TONES[i % TONES.length]} step={p.featuresLayout === 'numbered' ? i + 1 : undefined} />)}
              </div>
            )}
          </div>
        </section>
      )}

      {p.jump && reasonsBlock}

      {p.compare && (
        <section className="pk-section">
          <div className="pk-wrap">
            <SectionHead title={p.compare.title} lead={p.compare.lead} />
            <Reveal><CompareColumns cols={p.compare.cols} rows={p.compare.rows} /></Reveal>
          </div>
        </section>
      )}

      {/* Vad samma innehåll kostar hos andra, under skillnaderna (2026-11-30). */}
      {p.ranking && (
        <section className="pk-section">
          <div className="pk-wrap"><PriceRanking vendors={p.ranking} /></div>
        </section>
      )}

      {/* Alla planer som kort (användaren 2026-11-30), inte en "Från 129 kr"-ruta. */}
      {p.price && !p.plansFirst && (
        <section className="pk-section is-alt">
          <div className="pk-wrap">
            <PlanCards featured={p.price.plan || (page.slug === 'lager' ? 'trade' : 'solo')} only={p.price.only} badge={!p.price.noBadge} />
          </div>
        </section>
      )}

      <KitSection title="Vanliga frågor">
        <KitFaq items={page.faq} />
        {page.related?.length! > 0 && (
          <div className="pk-links">
            {page.related!.map(r => <Link key={r.to} to={r.to}>{r.label}</Link>)}
          </div>
        )}
      </KitSection>

      {others?.length! > 0 && (
        <KitSection title="Andra bolagsformer" lead="Bokix fungerar för de vanligaste bolagsformerna i Sverige." alt>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            {others!.map(o => (
              <Link key={o.path} to={o.path} className="kx-btn kx-btn-ghost lp-btn-secondary">Bokföringsprogram för {o.short.toLowerCase()}</Link>
            ))}
          </div>
        </KitSection>
      )}

      {/* "Mer i Bokix" visas inte längre (användaren 2026-11-30). */}

      {/* Ingen avslutande uppmaning: priskorten har knapparna (användaren 2026-11-30). */}
    </MarketingLayout>
  );
}

/** Delarna som ikonbrickor; ett klick skrollar ner till delen (2026-11-30). */
function JumpRow({ features }: { features: ProductFeature[] }) {
  return (
      <Reveal delay={80} className="pk-jump">
        {features.filter(f => f.id).map(f => (
          <a key={f.id} href={'#' + f.id} onClick={(e) => { const el = document.getElementById(f.id!); if (el) { e.preventDefault(); el.scrollIntoView({ behavior: 'smooth', block: 'start' }); history.replaceState(null, '', '#' + f.id); } }}>
            <span className="pk-jump-ico" aria-hidden="true">{React.createElement(JUMP_ICONS[f.id!] || SHOT_ICONS[String(f.shot || '').replace(/^mk:/, '')] || BookOpen, { size: 24 })}</span>
            <span className="pk-jump-label">{f.kicker}</span>
          </a>
        ))}
      </Reveal>
  );
}
