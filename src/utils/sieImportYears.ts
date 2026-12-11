// Flytt i ett steg (SieImportModal.jsx): flera SIE-filer på en gång, en per
// år. Filerna sorteras äldst först så att varje års ingående balans räknas
// mot året före (sieOpeningReconcile.js), och avslutade år kan stängas direkt
// efter importen (App.jsx handleCloseImportedYears).
import { activeFiscalYear, periodLabel } from './fiscalYear';
import { detectOrgType } from './orgType';
import { isTradingPartnershipType } from './yearEnd';
import { validatePartners } from './partners';
import type { Partner } from './partners';

/** Ett räkenskapsår ur en SIE-fil (#RAR <index> <start> <slut>). */
export interface SieFiscalYear { index: number; start: string; end: string; [key: string]: unknown }

export interface ClosableYear { start: string; end: string; label: string }

/** Filens eget räkenskapsår (#RAR 0), eller null. */
export function fileFiscalYear(parsed: { fiscalYears?: SieFiscalYear[] | null } | null | undefined): SieFiscalYear | null {
  return (parsed?.fiscalYears || []).find(fy => fy.index === 0) || null;
}

/** Äldst räkenskapsår först; filer utan #RAR sist. */
export function sortFilesByYear<F extends { parsed?: { fiscalYears?: SieFiscalYear[] | null } | null }>(files: F[]): F[] {
  return [...files].sort((a, b) => {
    const x = fileFiscalYear(a.parsed)?.start || '9999';
    const y = fileFiscalYear(b.parsed)?.start || '9999';
    return x.localeCompare(y);
  });
}

/**
 * De importerade år som är avslutade och inte redan låsta, äldst först:
 * [{ start, end, label }]. Tom lista för ett handels-/kommanditbolag utan
 * delägare, där bokslutet måste fördela resultatet (görs under Skatt och bokslut).
 */
export function closableImportedYears(
  fiscalYears: Array<{ start: string; end: string } | null | undefined>,
  company: {
    orgNr?: string | null;
    partners?: Partner[] | null;
    lockedFiscalYears?: Record<string, unknown> | null;
    firstFiscalYear?: { start?: string; end?: string } | null;
    fiscalYear?: unknown;
  } | null | undefined,
  now: Date = new Date(),
): ClosableYear[] {
  const orgType = detectOrgType(company?.orgNr);
  if (isTradingPartnershipType(orgType) && validatePartners(company?.partners).length > 0) return [];
  const current = activeFiscalYear(company, now);
  const locked: Record<string, unknown> = company?.lockedFiscalYears || {};
  const seen = new Set<string>();
  return fiscalYears
    .filter((fy): fy is { start: string; end: string } => Boolean(fy))
    .filter(fy => fy.end && fy.end < current.start)
    .map(fy => ({ start: fy.start, end: fy.end, label: periodLabel({ start: fy.start, end: fy.end }) }))
    .filter(fy => !locked[fy.label] && !seen.has(fy.label) && seen.add(fy.label))
    .sort((a, b) => a.start.localeCompare(b.start));
}
