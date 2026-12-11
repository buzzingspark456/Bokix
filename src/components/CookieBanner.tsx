import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CookieFilled } from './icons';
import BokixWordmark from './shared/BokixWordmark';
import { isAppHost } from '../utils/appHost';
import { getStoredConsent, storeConsent, updateGtagConsent, updateClarityConsent, updatePosthogConsent } from '../utils/consent';

// ── Sida 37: cookiebanner ──────────────────────────────────────────────
// Visas vid första besöket på webbplatsen (inget sparat val ännu) och går att
// öppna igen när som helst via "Cookieinställningar" i sidfoten
// (MarketingLayout.jsx), som skickar det globala eventet nedan. Monterad en
// gång i AppRouter.jsx, utanför <Routes>.
//
// Inne i appen (app.bokix.se, ?app=1 eller när appen är öppen) visas den inte
// av sig själv (2026-12-06, grundaren: den ska inte ligga i själva sidan).
// Där används bara nödvändiga cookies för inloggningen, och utan ett val är
// statistiken avstängd (consent-init.js).
const inApp = () => typeof window !== 'undefined'
  && (isAppHost() || /[?&]app=1\b/.test(window.location.search) || Boolean(document.querySelector('.app-container')));

export default function CookieBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (getStoredConsent() === null && !inApp()) setVisible(true);
    const reopen = () => setVisible(true);
    window.addEventListener('bokix-open-cookie-prefs', reopen);
    return () => window.removeEventListener('bokix-open-cookie-prefs', reopen);
  }, []);

  // Loggar man in medan raden syns försvinner den när appen öppnas.
  useEffect(() => {
    if (!visible) return undefined;
    const id = setInterval(() => { if (document.querySelector('.app-container')) setVisible(false); }, 1000);
    return () => clearInterval(id);
  }, [visible]);

  const choose = (granted: boolean) => {
    updateGtagConsent(granted);
    updateClarityConsent(granted);
    updatePosthogConsent(granted);
    storeConsent(granted ? 'granted' : 'denied');
    setVisible(false);
  };

  // Raden sitter mot botten. Ritades den direkt och typsnittet laddades in
  // efteråt, blev texten högre och raden hoppade: CLS över Googles gräns på
  // långsam mobil. Därför ritas den först när typsnitten är hämtade (högst
  // 2,5 s). Ett element som dyker upp räknas inte som layoutskift.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!visible || ready) return;
    let done = false;
    const show = () => { if (!done) { done = true; setReady(true); } };
    // Google Fonts-länken laddas asynkront (font-swap.js). Titta var 100:e ms
    // tills Inter finns registrerat och vikterna raden använder är hämtade.
    const SPECS = ['400 13px Inter', '600 13px Inter'];
    const f = document.fonts;
    const poll = () => {
      if (done) return;
      if (!f?.check) return show();
      const hasInter = [...f].some((x) => x.family.replace(/["']/g, '') === 'Inter');
      if (hasInter) {
        SPECS.forEach((s) => f.load(s, 'Åäö').catch(() => {}));
        if (SPECS.every((s) => f.check(s, 'Åäö'))) return show();
      }
      setTimeout(poll, 100);
    };
    poll();
    const t = setTimeout(show, 2500);
    return () => { done = true; clearTimeout(t); };
  }, [visible, ready]);

  if (!visible || !ready) return null;

  // En smal rad nere till vänster (2026-12-06): Bokix-loggan, en kort mening
  // och två lika gröna knappar. Inget är förvalt och knapparna väger lika, så valet är ärligt.
  return (
    <div className="ck" role="dialog" aria-label="Cookies">
      <span className="ck-brand"><BokixWordmark height={15} /></span>
      <span className="ck-ico" aria-hidden="true"><CookieFilled size={15} color="#c98a2b" /></span>
      <p className="ck-text">Vi använder cookies. <Link to="/cookies">Läs mer</Link></p>
      <div className="ck-actions">
        <button type="button" onClick={() => choose(false)}>Bara nödvändiga</button>
        <button type="button" onClick={() => choose(true)}>Acceptera</button>
      </div>
    </div>
  );
}
