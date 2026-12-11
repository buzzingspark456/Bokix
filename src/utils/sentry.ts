// Felspårning i webbläsaren med Sentry (användarens beslut 2026-10-24).
// Bara i produktionsbygget, lokalt gör filen ingenting. Laddas först vid
// det första felet (eget paket), så vanliga besök aldrig hämtar den.
//
// Ingen prestandamätning, ingen skärminspelning, inga cookies, headers,
// frågeparametrar eller kroppar, ingen användare. Personnummer/org.nr,
// e-postadresser och långa nummer tas bort ur texterna innan något skickas.
// Felen kommer från errorReporting.js (samma ställe som /api/client-error),
// så Sentrys egna globala felfångare är avstängda för att inte dubbla.

// VITE_SENTRY_DSN i Vercel går före Bokix eget projekt (sentryScrub.js).
import { BOKIX_SENTRY_DSN, SENTRY_DATA_COLLECTION, scrubEvent, scrubBreadcrumb } from './sentryScrub.js';

const DSN = import.meta.env.VITE_SENTRY_DSN || BOKIX_SENTRY_DSN;
const ENABLED = Boolean(import.meta.env.PROD && DSN);

type SentryModule = typeof import('@sentry/browser');

let sentry: SentryModule | null = null;
let loading: Promise<void> | null = null;
const queue: Array<[Error, string]> = [];

export function initSentry(): Promise<void> | null {
  if (!ENABLED || loading) return loading;
  loading = import('@sentry/browser')
    .then((Sentry) => {
      Sentry.init({
        dsn: DSN,
        environment: 'production',
        tracesSampleRate: 0,
        dataCollection: SENTRY_DATA_COLLECTION,
        integrations: (defaults) => defaults.filter(i => i.name !== 'GlobalHandlers'),
        beforeSend: scrubEvent,
        beforeBreadcrumb: scrubBreadcrumb,
      });
      sentry = Sentry;
      for (const [error, source] of queue.splice(0)) Sentry.captureException(error, { tags: { source } });
    })
    .catch(() => { /* Sentry gick inte att ladda (blockerare): appen fungerar ändå */ });
  return loading;
}

export function captureToSentry(error: unknown, source: string = 'global'): void {
  if (!ENABLED) return;
  try {
    const err = error instanceof Error ? error : new Error(String((error as { message?: unknown } | null | undefined)?.message || error || 'Okänt fel'));
    if (sentry) sentry.captureException(err, { tags: { source } });
    else {
      if (queue.length < 5) queue.push([err, source]);
      // Första felet laddar Sentry; kön skickas när den är klar.
      initSentry();
    }
  } catch {
    // Rapporteringen får aldrig själv orsaka ett fel.
  }
}
