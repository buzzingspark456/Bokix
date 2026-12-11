// ── Sida 37: cookiesamtycke för Google Analytics (Consent Mode v2) ──
// index.html sätter redan gtag('consent','default',{...alla 'denied'})
// innan mätscriptet konfigureras — den här filen är den enda platsen som
// får ändra det efteråt, och bara som en direkt reaktion på ett explicit
// val i CookieBanner.jsx, aldrig automatiskt.
import { ensurePosthogInit } from './posthog';

export const CONSENT_COOKIE_NAME: string = 'bokix_cookie_consent';

export type ConsentStatus = 'granted' | 'denied';

// gtag (index.html) och clarity (public/consent-init.js) sätts av egna skript.
type TrackerWindow = Window & { gtag?: (...args: unknown[]) => void; clarity?: (...args: unknown[]) => void };
const CONSENT_COOKIE_MAX_AGE_DAYS = 365; // ~12 månader, enligt spec

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
  return match ? decodeURIComponent(match[2]) : null;
}

function writeCookie(name: string, value: string, maxAgeDays: number): void {
  const maxAgeSeconds = maxAgeDays * 24 * 60 * 60;
  // SameSite=Lax + Secure: skickas inte över okrypterad http, men fungerar
  // fortfarande på localhost under utveckling (webbläsare undantar
  // "secure" för localhost). Ingen tredjepartskontext här (bara vår egen
  // första part), så Lax räcker.
  document.cookie = `${name}=${encodeURIComponent(value)}; max-age=${maxAgeSeconds}; path=/; SameSite=Lax; Secure`;
}

/** 'granted' | 'denied' | null (inget val gjort än — bannern ska visas). */
export function getStoredConsent(): ConsentStatus | null {
  const value = readCookie(CONSENT_COOKIE_NAME);
  return value === 'granted' || value === 'denied' ? value : null;
}

export function storeConsent(status: ConsentStatus): void {
  writeCookie(CONSENT_COOKIE_NAME, status, CONSENT_COOKIE_MAX_AGE_DAYS);
}

/** Uppdaterar Googles samtyckessignal. Sedan 2026-11-28 mäter Bokix sina
 * egna Google Ads-annonser (vilka klick som blev konton), så "Acceptera alla"
 * ger även ad_storage och ad_user_data. ad_personalization förblir 'denied':
 * ingen retargeting och inga anpassade annonser. */
export function updateGtagConsent(granted: boolean): void {
  const w = window as TrackerWindow;
  if (typeof w.gtag !== 'function') return;
  w.gtag('consent', 'update', {
    analytics_storage: granted ? 'granted' : 'denied',
    ad_storage: granted ? 'granted' : 'denied',
    ad_user_data: granted ? 'granted' : 'denied',
  });
}

/** Samma sak för Microsoft Clarity (consentv2, se public/consent-init.js:s
 * kommentar för varför just den API-versionen). ad_Storage hålls 'denied'
 * av samma "ingen annonsintegration"-skäl som updateGtagConsent ovan. */
export function updateClarityConsent(granted: boolean): void {
  const w = window as TrackerWindow;
  if (typeof w.clarity !== 'function') return;
  w.clarity('consentv2', {
    ad_Storage: 'denied',
    analytics_Storage: granted ? 'granted' : 'denied',
  });
}

/** Samma sak för PostHog (utils/posthog.js). ensurePosthogInit(granted)
 * initierar PostHog vid behov — om besökaren svarar i bannern innan den
 * fördröjda uppstarten (schedulePosthogInit, main.jsx) annars hunnit
 * ske, med RÄTT startläge direkt (ingen kort "denied trots granted"-
 * lucka). Redan igång sedan tidigare? Samma anrop är då en no-op, och
 * opt_in/opt_out_capturing() nedan sätter det nya valet direkt istället. */
export function updatePosthogConsent(granted: boolean): void {
  const initializing = ensurePosthogInit(granted);
  if (!initializing) return; // ingen VITE_POSTHOG_KEY satt i den här miljön
  initializing.then((posthog: { opt_in_capturing(): void; opt_out_capturing(): void }) => {
    if (granted) posthog.opt_in_capturing();
    else posthog.opt_out_capturing();
  });
}
