// Tidigare räkenskapsår som har bokföring men aldrig stängts. Skatt och
// bokslut arbetar bara med innevarande år, så ett år som lagts in för hand i
// efterhand (kund 2026-12-08: föreningen ville ha 2025 som jämförelse) gick
// inte att stänga. SIE-importens sista steg kunde redan stänga importerade
// år; det här ger samma möjlighet för år som bokförts direkt i Bokix.
import { activeFiscalYear } from './fiscalYear';
import { previousFiscalYear } from './annualReport';
import { isBooked, isClosingEntry } from './reportCalculations';
import { closableImportedYears } from './sieImportYears';
import type { ArCompany } from './annualReport';
import type { FiscalYearRef } from './ledgerTypes';

export interface ClosableYear { start: string; end: string; label: string }

type EarlierYearsCompany = NonNullable<ArCompany> & {
  orgNr?: string | null;
  partners?: unknown;
  lockedFiscalYears?: Record<string, unknown> | null;
  fiscalYear?: unknown;
};

/**
 * Avslutade, olåsta år före innevarande räkenskapsår som har minst en bokförd
 * verifikation och ingen bokslutsverifikation, äldst först:
 * [{ start, end, label }]. Tom lista för ett handels-/kommanditbolag utan
 * delägare (samma regel som SIE-importen).
 */
export function unclosedEarlierYears(
  company: EarlierYearsCompany | null | undefined,
  verifications: Array<{ date?: string | null; status?: string; source?: string } | null | undefined> = [],
  now: Date = new Date(),
): ClosableYear[] {
  const current = activeFiscalYear(company, now);
  const booked = verifications.filter((v): v is { date: string; status?: string; source?: string } =>
    !!(isBooked(v) && v?.date && v.date < current.start));
  if (booked.length === 0) return [];
  const oldest = booked.reduce((min, v) => (v.date < min ? v.date : min), booked[0].date);
  const years: FiscalYearRef[] = [];
  let fy = previousFiscalYear(current, company);
  // Högst tjugo år bakåt, så en felaktig datumrad (år 1900) inte ger en lång loop.
  for (let i = 0; i < 20 && fy.end >= oldest; i++) {
    const inYear = booked.filter(v => v.date >= fy.start && v.date <= fy.end);
    if (inYear.length > 0 && !inYear.some(isClosingEntry)) years.push(fy);
    fy = previousFiscalYear(fy, company);
  }
  return closableImportedYears(years, company, now);
}
