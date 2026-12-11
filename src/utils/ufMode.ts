// UF-konton (Ung Företagsamhet). Registreringen stängdes 2026-11-09 och
// appens UF-läge (begränsad meny, fakturatak, spärrsida, /uf) togs bort
// 2026-12-11. Kvar är det befintliga UF-konton behöver tills de stängts:
// flaggan på företaget (inget organisationsnummer, ingen bolagsskatt) och
// gratisperioden, som betalspärren vid inloggning och Inställningar →
// Prenumeration räknar med. Servern (api/_auth.js) och databasen
// (public.has_paid_access) har samma regel; avslut och sjuårsarkiv i
// utils/ufClose.js och api/_ufAccount.js.

/** Hur länge ett UF-konto är gratis, i månader, räknat från registreringen. */
export const UF_FREE_MONTHS = 3;

interface UfCompany { isUf?: unknown; [key: string]: unknown }
export interface UfFreePeriod { known: boolean; endsAt: Date | null; daysLeft: number | null; expired: boolean }

/** Är det här ett UF-företag? */
export function isUfCompany(company: UfCompany | null | undefined): boolean {
  return Boolean(company && company.isUf);
}

/**
 * Gratisperioden: när tar den slut och hur många dagar är kvar?
 *
 * `startedAt` är registreringstidpunkten (user_metadata.uf_started_at,
 * speglad på företaget som company.ufStartedAt). Saknas den — ett konto
 * skapat innan UF-läget fanns, eller metadata som inte kom med — räknas
 * perioden som pågående utan slutdatum i stället för utgången. Att låsa
 * ute någon på grund av ett saknat fält vore fel väg att fela.
 *
 * Slutdatumet räknas i hela månader från startdagen (samma dag i månaden
 * N månader senare), inte 90 dagar: "tre månader gratis" ska betyda det
 * en människa menar med tre månader.
 */
export function ufFreePeriod(startedAt: string | number | Date | null | undefined, now: Date = new Date()): UfFreePeriod {
  const start = startedAt ? new Date(startedAt) : null;
  if (!start || Number.isNaN(start.getTime())) {
    return { known: false, endsAt: null, daysLeft: null, expired: false };
  }
  const endsAt = new Date(start.getTime());
  endsAt.setMonth(endsAt.getMonth() + UF_FREE_MONTHS);
  // Dagar kvar räknas mellan kalenderdagar, inte i millisekunder: annars
  // visas "0 dagar kvar" redan under sista dygnet.
  const startOfDay = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const daysLeft = Math.round((startOfDay(endsAt) - startOfDay(now)) / 86400000);
  return { known: true, endsAt, daysLeft, expired: daysLeft < 0 };
}
