import { supabase as client } from '../supabaseClient';
import type { SupabaseClient } from '@supabase/supabase-js';

// supabaseClient.js ger en tom ersättare utan nycklar (lokalt); här används den riktiga typen.
const supabase = client as SupabaseClient;

// Hur länge ett uppslag väntar på svar innan det ger upp — se motivering
// i requestCompanyLookup nedan. 12s är gott om tid för ett normalt svar
// (FöretagsAPI svarar typiskt inom någon sekund) men kort nog att inte
// kännas som att formuläret hänger sig.
const LOOKUP_TIMEOUT_MS = 12000;

// Samma request-mönster som emailApi.js/stripeApi.js — en tunn wrapper
// runt fetch mot backendens egen /api/company-access, aldrig mot
// data.foretagsapi.se direkt (API-nyckeln ska aldrig hamna i webbläsaren).
// action: 'lookup' delar fil med det befintliga GET/POST-företagsdelnings-
// API:et av samma skäl som allt annat där — se api/company-access.js.
//
// Kundfeedback: ett uppslag hittade företaget första gången, men ett nytt
// försök strax efter blev hängande på "Hämtar företagsuppgifter…" för alltid
// — aldrig vare sig ett resultat eller ett felmeddelande. `fetch()` har
// ANGET default-timeout: om svaret aldrig kommer (t.ex. en anslutning som
// tystnar utan ett riktigt HTTP-svar, se company-access.js:141 om Vercels
// bot-skydd som tidigare gjort precis detta mot den här endpointen) väntar
// löftet för evigt och useCompanyLookup.js:s try/catch får aldrig något att
// fånga. AbortController nedan sätter ett hårt tak så anropet ALLTID
// landar i antingen ett svar eller ett kastat fel inom LOOKUP_TIMEOUT_MS —
// aldrig i limbo.
type LookupPayload = { companies?: RegistryCompany[]; registered?: boolean; name?: string; vatNr?: string; error?: string; [key: string]: unknown };

async function requestCompanyLookup(body: Record<string, unknown>): Promise<LookupPayload> {
  const { data: { session } = { session: null } } = await supabase.auth.getSession();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch('/api/company-access', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: JSON.stringify({ action: 'lookup', ...body }),
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') {
      throw new Error('Företagsuppslaget tog för lång tid. Försök igen, eller fyll i uppgifterna manuellt.');
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }

  let payload: LookupPayload = {};
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }

  if (!response.ok) {
    const message = payload?.error || `Företagsuppslag misslyckades (${response.status})`;
    throw new Error(message);
  }
  return payload;
}

/** Slår upp exakt ETT företag på ett 10-siffrigt organisationsnummer
 * (bindestreck/mellanslag tas bort automatiskt). Returnerar null om
 * numret inte är 10 siffror eller inget företag hittades — aldrig ett
 * kastat fel för "hittades inte", bara för faktiska nätverks-/serverfel. */
/** Ett företag ur bolagsregistret, som servern skickar det (toCompanySummary i api/company-access.js). */
export interface RegistryCompany {
  name: string;
  orgNumber: string;
  legalForm: string;
  street: string;
  postalCode: string;
  city: string;
  active: boolean;
  registrationDate: string;
  fiscalYearStart: string;
  fiscalYearEnd: string;
  /** Skickas inte av servern i dag; läses ändå av registreringen (bransch). */
  sni?: { code?: string; text?: string }[];
}

export async function lookupCompanyByOrgNumber(orgNumber: unknown): Promise<RegistryCompany | null> {
  const digits = String(orgNumber || '').replace(/\D/g, '');
  if (digits.length !== 10) return null;
  const { companies } = await requestCompanyLookup({ mode: 'orgnr', query: digits });
  return companies?.[0] || null;
}

/** Fritextsökning på företagsnamn (fuzzy, FöretagsAPI:s egen matchning) —
 * returnerar upp till `limit` kandidater att välja mellan i UI:t. */
export async function searchCompaniesByName(name: unknown, limit: number = 5): Promise<RegistryCompany[]> {
  const query = String(name || '').trim();
  if (query.length < 2) return [];
  const { companies } = await requestCompanyLookup({ mode: 'name', query, limit });
  return companies || [];
}

/** Ber servern hämta företagets uppgifter från Bolagsverket och spara dem.
 * Svarar `{ synced, company, changed }`, där `company` ska läggas på
 * företaget i appen så att nästa autosparning inte skriver tillbaka det gamla. */
export async function requestRegistrySync(companyId: string, accessToken?: string | null): Promise<{ synced?: boolean; company?: Record<string, unknown>; changed?: unknown; [key: string]: unknown }> {
  const response = await fetch('/api/company-access', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
    // Inget `value`: en server utan den här grenen ska svara fel, aldrig skriva tomt.
    body: JSON.stringify({ company_id: companyId, field: 'company', registry_sync: true }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error || 'Kunde inte hämta uppgifterna från Bolagsverket just nu.');
  return payload;
}

/** Namnet i EU:s momsregister för ett momsregistreringsnummer i vilket
 * EU-land som helst ("IE3206488LH", "SE556430014201"). Returnerar
 * `{ registered, name }`; namnet är tomt när landet inte lämnar ut det.
 * Kastar om registret inte går att nå. */
export async function lookupVatName(vatId: string): Promise<{ registered: boolean; name: string }> {
  const { registered, name } = await requestCompanyLookup({ mode: 'vat', vatId });
  return { registered: Boolean(registered), name: name || '' };
}

/** Är företaget momsregistrerat? Kontrolleras mot EU:s VIES via backend
 * (se api/company-access.js, handleVatLookup). Returnerar
 * `{ registered, vatNr }`, eller null om numret inte är 10 siffror. Kastar
 * om registret inte går att nå; då ska användaren svara själv. */
export async function checkVatRegistration(orgNumber: unknown): Promise<{ registered: boolean; vatNr: string } | null> {
  const digits = String(orgNumber || '').replace(/\D/g, '');
  if (digits.length !== 10) return null;
  const { registered, vatNr } = await requestCompanyLookup({ mode: 'vat', query: digits });
  return { registered: Boolean(registered), vatNr: vatNr || `SE${digits}01` };
}
