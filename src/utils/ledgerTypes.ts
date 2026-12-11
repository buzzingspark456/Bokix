// Gemensamma bokföringstyper (2026-12-10). Bara typer, ingen kod: allt här
// försvinner vid bygget. Belopp på en rad kan vara tal eller strängar
// (manuellt inmatade rader), och äldre rader har debit/credit i stället för
// debet/kredit (se verificationAmounts.js).

// Verifikationen och dess rader bor sedan steg 5 i src/types/domain.ts; de
// gamla namnen finns kvar här så att befintliga importer fungerar.
import type { Verification, VerificationRow } from '../types/domain';

export type { Verification };
export type LedgerRow = VerificationRow;

/** En ny verifikationsrad som appen skapar själv (alltid tal). */
export interface NewRow {
  account: string;
  debet: number;
  kredit: number;
}

/** En verifikation som appen bokar (innan den fått id och nummer). */
export interface NewVerification {
  date: string;
  description: string;
  source: string;
  sourceId: string;
  rows: NewRow[];
}

/** Ett räkenskapsår. key och label är t.ex. '2026' eller '2025/2026'. */
export interface FiscalYearRef {
  start: string;
  end: string;
  key: string;
  label: string;
  isCalendar?: boolean;
}

/** En period: ett kalenderår ('2026') eller { start, end } (fiscalYear.js). */
export type Period = string | number | { start: string; end: string };
