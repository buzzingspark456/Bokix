/**
 * Bolagsskatten för ett räkenskapsår: räknas ur samma skattemässiga
 * justeringar som Inkomstdeklaration 2 (ink2s.js), så att skatten som
 * bokförs i bokslutet och skatten i deklarationen alltid är samma.
 *
 *   resultat före skatt          (årets resultat + bokförd skatt)
 * + / − skattemässiga justeringar (INK2S utom 4.3a, som är skatten själv)
 * = skattepliktigt överskott     (INK2S 4.15)
 *   avrundat nedåt till hela hundratal kronor
 * × 20,6 %                       (IL 65 kap. 10 §)
 *
 * Skatten bokförs 8910 Skatt som belastar årets resultat mot 2512
 * Beräknad inkomstskatt. Underskott ger ingen skatt; det sparas i
 * deklarationen (4.16) och dras av nästa år (4.14a).
 *
 * Gäller aktiebolag och ekonomisk förening. Enskild firma och handelsbolag
 * beskattas hos ägarna; ideell förening och stiftelse deklarerar på INK3.
 */
import { computeInk2s, suggestInk2s, resolveInk2sValues } from './ink2s';
import { computeInk2rResultat } from './ink2rResultat';
import { previousFiscalYear, CORPORATE_TAX_RATE } from './annualReport';
import { refundInk2sAdjustments, coopDividendDeduction } from './patronageRefund';
import { detectOrgType } from './orgType';
import { isBooked, isClosingEntry } from './reportCalculations';
import { getDebet, getKredit } from './verificationAmounts';
import type { FiscalYearRef, NewRow, NewVerification, Verification } from './ledgerTypes';

/** Företagsuppgifterna bolagsskatten läser. */
type TaxCompany = Record<string, any> | null | undefined;

export { CORPORATE_TAX_RATE };
export const TAX_EXPENSE_ACCOUNT = '8910';
export const TAX_LIABILITY_ACCOUNT = '2512';

const round = (n: number): number => Math.round(n);

// Särskild löneskatt på pensionskostnader, 24,26 % (lagen 1991:687).
// Underlaget är årets pensionsförsäkringspremier (7410–7419); det redovisas
// på deklarationens huvudsida (1.4) och som pensionskostnad (4.21).
export const SLP_RATE = 0.2426;
export const SLP_EXPENSE_ACCOUNT = '7533';
export const SLP_LIABILITY_ACCOUNT = '2514';
// Periodiseringsfond: högst 25 % av överskottet före avsättningen
// (IL 30 kap. 5 §), bokförs 8811 mot 212X där X är beskattningsårets sista siffra.
export const FUND_RATE = 0.25;
export const FUND_EXPENSE_ACCOUNT = '8811';
export const fundAccountFor = (fy: Pick<FiscalYearRef, 'end'>): string => `212${String(fy.end).slice(3, 4)}`;

/** Nettot (debet − kredit) under året på konton som `match` släpper igenom.
 * Bokslutstransaktionen nollställer resultatkontona och räknas inte. */
function netInYear(verifications: Verification[] | null | undefined, fy: Pick<FiscalYearRef, 'start' | 'end'>, match: (account: string) => boolean): number {
  let sum = 0;
  for (const v of verifications || []) {
    if (!isBooked(v) || isClosingEntry(v) || !v.date || v.date < fy.start || v.date > fy.end) continue;
    for (const r of v.rows || []) if (match(String(r.account || ''))) sum += getDebet(r) - getKredit(r);
  }
  return Math.round(sum * 100) / 100;
}

/** Årets pensionsförsäkringspremier (7410–7419), underlag för särskild löneskatt. */
export const pensionCostsFor = (verifications: Verification[] | null | undefined, fy: Pick<FiscalYearRef, 'start' | 'end'>): number => round(netInYear(verifications, fy, a => /^741\d$/.test(a)));

/** Avdrag för en ekonomisk förening som inte syns på kontona: återbäring och
 * utdelning på insatser som föreslås i årsredovisningen (IL 39 kap. 23 §). */
export function ink2sAdjustmentsFor(company: TaxCompany, verifications: Verification[] | null | undefined, year: FiscalYearRef): Record<string, number> {
  // `as never[]`: JS-filen har [] som standardvärde, så TS tror att listan alltid är tom.
  const out: Record<string, number> = { ...refundInk2sAdjustments({ refunds: company?.patronageRefunds, verifications: verifications as never[], fy: year }) };
  if (detectOrgType(company?.orgNr) === 'Ekonomisk förening') {
    const div = coopDividendDeduction({ dividend: company?.annualReports?.[year.key]?.dividend, ...(company?.coopDividend?.[year.key] || {}) });
    if (div.deductible > 0) out['4.4b'] = (out['4.4b'] || 0) + div.deductible;
  }
  return out;
}

/** Förra årets underskott (4.16), som blir årets 4.14a, om förra året
 * deklarerades i Bokix. */
export function previousUnderskottFor(company: TaxCompany, verifications: Verification[] | null | undefined, fy: FiscalYearRef): number {
  const prev = previousFiscalYear(fy, company);
  const hasPrev = (verifications || []).some(v => (v.date as string) >= prev.start && (v.date as string) <= prev.end);
  if (!hasPrev) return 0;
  const prevResult = computeInk2rResultat(verifications as Verification[], { start: prev.start, end: prev.end }).total;
  const prevSuggest = suggestInk2s({ verifications, fy: prev, adjustments: ink2sAdjustmentsFor(company, verifications, prev) }).suggestions;
  return computeInk2s(resolveInk2sValues(company?.ink2s?.[prev.key], prevSuggest), prevResult).underskott;
}

/** INK2S för året: förslagen ur bokföringen och det användaren ändrat. */
export function ink2sFor(company: TaxCompany, verifications: Verification[] | null | undefined, fy: FiscalYearRef) {
  const previousUnderskott = previousUnderskottFor(company, verifications, fy);
  const suggestion = suggestInk2s({ verifications, fy, previousUnderskott, adjustments: ink2sAdjustmentsFor(company, verifications, fy) });
  const values = resolveInk2sValues(company?.ink2s?.[fy.key], suggestion.suggestions);
  const result = computeInk2rResultat(verifications as Verification[], { start: fy.start, end: fy.end }).total;
  return { suggestion, values, result, ink2s: computeInk2s(values, result), previousUnderskott };
}

/** Bokförd skatt på årets resultat (8910–8980) under året. Bokslutet
 * nollställer kontona och räknas därför inte. */
export function bookedTaxFor(verifications: Verification[] | null | undefined, fy: Pick<FiscalYearRef, 'start' | 'end'>): number {
  return netInYear(verifications, fy, a => /^89[1-8]\d$/.test(a));
}

/** Skatten på ett skattepliktigt överskott: avrundat nedåt till hela
 * hundratal kronor, gånger skattesatsen, i hela kronor. */
export function taxOnSurplus(surplus: number): { base: number; tax: number } {
  if (!(surplus > 0)) return { base: 0, tax: 0 };
  const base = Math.floor(surplus / 100) * 100;
  return { base, tax: round(base * CORPORATE_TAX_RATE) };
}

/**
 * Hela uträkningen för året. `toBook` är det som ska bokföras för att den
 * bokförda skatten ska stämma (negativt = för mycket bokfört, återförs).
 */
export function computeCorporateTax({ company, verifications = [], fy }: { company: TaxCompany; verifications?: Verification[]; fy: FiscalYearRef }) {
  const { values, result, ink2s, suggestion } = ink2sFor(company, verifications, fy);
  const bookedTax = bookedTaxFor(verifications, fy);
  // Särskild löneskatt som inte är bokförd än dras av före skatten, så att
  // skatten blir rätt även när båda bokförs med samma klick.
  const slpBase = pensionCostsFor(verifications, fy);
  const slpBooked = round(netInYear(verifications, fy, a => a === '7530' || a === SLP_EXPENSE_ACCOUNT));
  const slpTax = slpBase > 0 ? round(slpBase * SLP_RATE) : 0;
  const slp = { base: slpBase, rate: SLP_RATE, tax: slpTax, booked: slpBooked, toBook: slpTax - slpBooked };
  const resultBeforeTax = result + bookedTax - slp.toBook;
  // Skatten själv (4.3a) räknas inte: den är det som ska räknas ut.
  const adjustments = ink2s.adjustments - (Number((values as Record<string, unknown>)['4.3a']) || 0);
  const surplus = round(resultBeforeTax + adjustments);
  const { base, tax } = taxOnSurplus(surplus);
  // Periodiseringsfond: det som redan satts av i år (8811) och hur mycket
  // mer som får sättas av.
  const fundBooked = round(netInYear(verifications, fy, a => a === FUND_EXPENSE_ACCOUNT));
  const fundMax = Math.max(0, Math.floor((surplus + fundBooked) * FUND_RATE));
  const fund = { booked: fundBooked, max: fundMax, available: Math.max(0, fundMax - fundBooked), account: fundAccountFor(fy) };
  // Varje justering som påverkar, för att visa hur skatten räknats.
  const lines = ink2s.rows
    .filter((r: { key: string; contribution: number }) => r.key !== '4.3a' && Math.abs(r.contribution) >= 0.5)
    .map((r: { key: string; row: string; label: string; contribution: number }) => ({ key: r.key, row: r.row, label: r.label, amount: round(r.contribution) }));
  // Deklarationens 4.3a ska vara den bokförda skatten. Har användaren
  // skrivit in något annat stämmer inte deklarationen med bokföringen.
  const saved4_3a = company?.ink2s?.[fy.key]?.['4.3a'];
  const manual4_3a = saved4_3a !== undefined && saved4_3a !== null && saved4_3a !== '' ? Number(saved4_3a) || 0 : null;
  return {
    resultBeforeTax: round(resultBeforeTax),
    bookedTax: round(bookedTax),
    lines,
    surplus,
    deficit: surplus < 0 ? -surplus : 0,
    base,
    rate: CORPORATE_TAX_RATE,
    tax,
    toBook: tax - round(bookedTax),
    slp,
    fund,
    done: Math.abs(tax - round(bookedTax)) < 1 && Math.abs(slp.toBook) < 1,
    manual4_3aMismatch: manual4_3a !== null && manual4_3a !== round(bookedTax) ? manual4_3a : null,
    fundsAtStart: suggestion.fundsAtStart,
  };
}

/** Verifikationen som bokför skillnaden mellan uträknad och bokförd skatt. */
export function buildCorporateTaxVerification({ fy, amount, slpAmount = 0, date }: {
  fy: Pick<FiscalYearRef, 'key' | 'label' | 'end'>;
  amount: number;
  slpAmount?: number;
  date?: string | null;
}): NewVerification | null {
  const a = round(amount);
  const s = round(slpAmount);
  if (!a && !s) return null;
  const pair = (expense: string, liability: string, value: number): NewRow[] => (value > 0
    ? [{ account: expense, debet: value, kredit: 0 }, { account: liability, debet: 0, kredit: value }]
    : value < 0 ? [{ account: expense, debet: 0, kredit: -value }, { account: liability, debet: -value, kredit: 0 }] : []);
  return {
    date: date || fy.end,
    description: a < 0 || s < 0 ? `Rättelse av bokförd skatt ${fy.label}` : s && !a ? `Särskild löneskatt på pensionskostnader ${fy.label}` : `Skatt på årets resultat ${fy.label}`,
    source: 'corporate_tax',
    sourceId: `corptax_${fy.key}_${Date.now()}`,
    rows: [...pair(SLP_EXPENSE_ACCOUNT, SLP_LIABILITY_ACCOUNT, s), ...pair(TAX_EXPENSE_ACCOUNT, TAX_LIABILITY_ACCOUNT, a)],
  };
}

/** Avsättning till periodiseringsfond (8811 mot 212X). */
export function buildFundVerification({ fy, amount, date }: {
  fy: Pick<FiscalYearRef, 'key' | 'label' | 'end'>;
  amount: number;
  date?: string | null;
}): NewVerification | null {
  const a = round(amount);
  if (!(a > 0)) return null;
  return {
    date: date || fy.end,
    description: `Avsättning till periodiseringsfond ${fy.label}`,
    source: 'tax_allocation',
    sourceId: `fund_${fy.key}_${Date.now()}`,
    rows: [
      { account: FUND_EXPENSE_ACCOUNT, debet: a, kredit: 0 },
      { account: fundAccountFor(fy), debet: 0, kredit: a },
    ],
  };
}

/** Bolagsformer som betalar bolagsskatt och får skattesteget i bokslutet. */
export function paysCorporateTax(orgType: string | null | undefined): boolean {
  return orgType === 'Aktiebolag (AB)' || orgType === 'Ekonomisk förening';
}
