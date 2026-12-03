import React, { useState } from 'react';
import MarketingLayout from './MarketingLayout';
import { PageMeta } from '../../utils/seo';
import { Link } from 'react-router-dom';
import gallery from '../../content/marketing/appGallery.json';
import { OG_PAGES } from '../../content/marketing/ogImages';
import { assetUrl } from '../../utils/assetUrl';

// Bokix i bilder (2026-12-03): riktiga skärmbilder av dagens app, varje sida
// och flik i ljust och mörkt läge, plus delningsbilderna. Bilderna ritas av
// scripts/render-app-gallery.mjs med exempeldata. Sidan finns så att bildsök
// på "bokix" visar Bokix egna, aktuella bilder (filnamn och alt-text börjar
// med Bokix). Kör om skriptet när appen ändras.

const v = assetUrl;

const caption = (g) => (g.tab && g.tab !== g.page ? `${g.page}, ${g.tab}` : g.page);

function Shot({ g }) {
  const [dark, setDark] = useState(false);
  const text = caption(g);
  return (
    <figure className="bxg-shot">
      <div className="bxg-frame">
        <img
          src={v(`/bilder/bokix-${g.name}.jpg`)}
          alt={`Bokix bokföringsprogram: ${text}`}
          width="1600" height="1100" loading="lazy" decoding="async"
          className={dark ? 'is-hidden' : ''}
        />
        <img
          src={v(`/bilder/bokix-${g.name}-morkt.jpg`)}
          alt={`Bokix bokföringsprogram i mörkt läge: ${text}`}
          width="1600" height="1100" loading="lazy" decoding="async"
          className={dark ? '' : 'is-hidden'}
        />
      </div>
      <figcaption>
        <span>{text}</span>
        <button type="button" onClick={() => setDark(d => !d)} aria-pressed={dark}>{dark ? 'Ljust' : 'Mörkt'}</button>
      </figcaption>
    </figure>
  );
}

export default function AppGalleryPage() {
  const ogList = Object.entries(OG_PAGES);
  return (
    <MarketingLayout>
      <PageMeta
        title="Bokix i bilder: skärmbilder av bokföringsprogrammet"
        description="Så ser Bokix ut. Skärmbilder av varje del av bokföringsprogrammet, från kvitton och fakturor till lön, moms och bokslut, i ljust och mörkt läge."
        path="/bilder"
      />
      <main className="bxg">
        <style>{`
          .bxg { max-width: 1180px; margin: 0 auto; padding: 140px 24px 96px; }
          .bxg-head { max-width: 680px; margin: 0 auto 44px; text-align: center; }
          .bxg h1 { margin: 0; color: var(--mkt-ink); font-family: var(--font-serif, Georgia, serif); font-size: clamp(36px, 5vw, 56px); font-weight: 600; letter-spacing: -.035em; line-height: 1.08; }
          .bxg-intro { margin: 16px 0 0; color: var(--mkt-muted); font-size: 16px; line-height: 1.65; }
          .bxg-intro a { color: inherit; text-decoration: underline; text-underline-offset: 3px; }
          .bxg-section { margin-top: 56px; }
          .bxg-section > h2 { margin: 0 0 6px; color: var(--mkt-ink); font-size: 24px; font-weight: 650; letter-spacing: -.02em; }
          .bxg-section > p { margin: 0 0 22px; color: var(--mkt-muted); font-size: 14.5px; line-height: 1.55; }
          .bxg-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; }
          .bxg-grid.is-small { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
          .bxg-shot { margin: 0; }
          .bxg-frame { border: 1px solid var(--mkt-card-border); border-radius: 16px; overflow: hidden; background: var(--mkt-card-bg); }
          .bxg-frame img, .bxg-og img { display: block; width: 100%; height: auto; }
          .bxg-frame img.is-hidden { display: none; }
          .bxg-shot figcaption { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 4px 0; color: var(--mkt-ink); font-size: 14px; font-weight: 600; }
          .bxg-shot button { height: 28px; padding: 0 12px; border: 1px solid var(--mkt-card-border); border-radius: 999px; background: transparent; color: var(--mkt-muted); font: 600 12px/1 var(--font-sans, Inter, Arial, sans-serif); cursor: pointer; }
          .bxg-shot button:hover { color: var(--mkt-ink); }
          .bxg-og { margin: 0; }
          .bxg-og img { border: 1px solid var(--mkt-card-border); border-radius: 12px; }
          .bxg-og figcaption { padding: 8px 2px 0; color: var(--mkt-muted); font-size: 13px; }
          .bxg-note { margin-top: 48px; text-align: center; color: var(--mkt-muted); font-size: 14px; }
          .bxg-note a { color: #14b8a6; font-weight: 600; }
          @media (max-width: 900px) { .bxg-grid { grid-template-columns: 1fr; } .bxg-grid.is-small { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
          @media (max-width: 640px) { .bxg { padding: 118px 16px 72px; } .bxg-grid.is-small { grid-template-columns: 1fr; } }
        `}</style>

        <header className="bxg-head">
          <h1>Bokix i bilder</h1>
          <p className="bxg-intro">
            Så ser Bokix ut i dag. Varje sida och flik i bokföringsprogrammet, med exempeldata från ett påhittat företag.
            Vill du prova själv? <Link to="/priser">30 dagar gratis</Link>.
          </p>
        </header>

        <section className="bxg-section" aria-labelledby="bxg-app">
          <h2 id="bxg-app">Appen</h2>
          <p>Klicka på Mörkt för att se samma vy i mörkt läge.</p>
          <div className="bxg-grid">
            {gallery.map(g => <Shot key={g.name} g={g} />)}
          </div>
        </section>

        <section className="bxg-section" aria-labelledby="bxg-og">
          <h2 id="bxg-og">Bilder för delning</h2>
          <p>Bilderna som visas när en sida på bokix.se delas.</p>
          <div className="bxg-grid is-small">
            {ogList.map(([path, cfg]) => (
              <figure className="bxg-og" key={path}>
                <Link to={path}>
                  <img src={v(`/og/bokix-${cfg.file}.jpg`)} alt={`Bokix: ${cfg.title}`} width="1200" height="630" loading="lazy" decoding="async" />
                </Link>
                <figcaption>{cfg.eyebrow}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        <p className="bxg-note">Logotyper och färger finns på <Link to="/logotyper">Logotyper</Link>.</p>
      </main>
    </MarketingLayout>
  );
}
