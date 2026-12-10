import { getDebet, getKredit } from './verificationAmounts';
import {
  SALES_ACCOUNT_BY_RATE, OUTPUT_VAT_ACCOUNT_BY_RATE, INPUT_VAT_ACCOUNT, OWN_USE_RATE_BY_ACCOUNT, MARGIN_SCHEME_ACCOUNTS,
  REVERSE_PURCHASE_KINDS, REVERSE_VAT_KINDS, EXEMPT_SALES_RUTA_BY_ACCOUNT, VAT_SETTLEMENT_ACCOUNT,
} from './vatConfig';
import type { AccountCode, RateMap, ReversePurchaseKindKey, ReverseVatKindKey, RutaCode, VatRate, VatRuta } from './vatConfig';
import { hasReverseVatRows, isReverseChargePurchaseAccount, isReverseVatAccount, missingReverseChargeRows, reverseChargePurchaseInfo } from './reverseCharge';

// ── Typer ────────────────────────────────────────────────────────────────

/** En verifikationsrad. Belopp kan vara tal eller strängar (manuellt inmatade
 * rader), och äldre rader har debit/credit i stället för debet/kredit. */
export interface VatRow {
  account: AccountCode;
  debet?: number | string;
  kredit?: number | string;
  debit?: number | string;
  credit?: number | string;
}

export interface VatVerification {
  id?: string | number;
  number?: string | number;
  date: string;
  status?: string;
  rows?: VatRow[];
}

/** Faktura eller utgift, bara det valideringen läser. */
export interface VatSourceDocument {
  date: string;
  status?: string;
}

/** Summorna en period räknas fram till (oavrundade eller avrundade). */
export interface VatSums {
  underlagByRate: RateMap<number>;
  outputVatByRate: RateMap<number>;
  /** Underlag för inköp med omvänd skattskyldighet (ruta 20-24) och import (50). */
  purchaseByRuta: Record<RutaCode, number>;
  /** Försäljning utan svensk moms (ruta 35-42). */
  exemptSalesByRuta: Record<RutaCode, number>;
  /** Utgående moms per konto (kredit positivt) och ingående per konto (debet positivt). */
  vatAccounts: Record<AccountCode, number>;
  inputVatDomestic: number;
  /** Ruta 06. */
  ownUse: number;
  /** Ruta 07. */
  marginBase: number;
}

export interface VatPeriodMeta {
  periodStart?: string;
  periodEnd?: string;
  touchedVerificationIds?: Array<string | number | undefined>;
  periodVerifications?: VatVerification[];
}

/** Härledda summor och de äldre fältnamnen som vyerna och testerna läser. */
export interface VatDerived {
  reverseVatByRate: RateMap<number>;
  reverseVatTotal: number;
  importVatByRate: RateMap<number>;
  importVatTotal: number;
  reversePurchaseEu: number;
  reversePurchaseNonEu: number;
  inputVatDomestic: number;
  inputVatReverse: number;
  /** Ruta 48. */
  inputVat: number;
  outputVatTotal: number;
  /** Ruta 49. Positivt = skuld, negativt = fordran. */
  netToPay: number;
}

export type VatPeriodResult = VatPeriodMeta & VatSums & VatDerived;

export interface VatSettlementRow {
  account: AccountCode;
  debet: number;
  kredit: number;
}

export interface VatValidationError {
  type: 'unbalanced' | 'missing_vat_rate' | 'missing_reverse_vat' | 'missing_booking';
  verificationId: string | number | null | undefined;
  number?: string | number;
  message: string;
}

export interface VatValidationResult {
  errors: VatValidationError[];
  warnings: string[];
  canProceed: boolean;
}

export interface VatPeriodRange {
  periodStart: string;
  periodEnd: string;
}

// ── Uppslagstabeller ─────────────────────────────────────────────────────

const SALES_ACCOUNTS_TAXED: AccountCode[] = ([25, 12, 6] as const).map(r => SALES_ACCOUNT_BY_RATE[r]); // 3001/3002/3003 — momsfritt (3004) kräver ingen momsrad
const RATE_BY_SALES_ACCOUNT = Object.fromEntries(Object.entries(SALES_ACCOUNT_BY_RATE).map(([rate, acc]) => [acc, Number(rate)])) as Record<AccountCode, VatRate | 0>;
const RATE_BY_VAT_ACCOUNT = Object.fromEntries(Object.entries(OUTPUT_VAT_ACCOUNT_BY_RATE).map(([rate, acc]) => [acc, Number(rate)])) as Record<AccountCode, VatRate>;

// Momskontona för omvänd skattskyldighet och import: vilken sats och vilken
// ruta varje utgående konto hör till, och vilka ingående konton som går till
// ruta 48 tillsammans med 2641.
const REVERSE_OUTPUT_INFO: Record<AccountCode, { vatKind: ReverseVatKindKey; rate: VatRate; ruta: RutaCode }> = {};
const REVERSE_INPUT_ACCOUNTS = new Set<AccountCode>();
for (const [vatKind, k] of Object.entries(REVERSE_VAT_KINDS) as Array<[ReverseVatKindKey, (typeof REVERSE_VAT_KINDS)[ReverseVatKindKey]]>) {
  for (const [rate, acc] of Object.entries(k.output)) {
    REVERSE_OUTPUT_INFO[acc] = { vatKind, rate: Number(rate) as VatRate, ruta: k.outputRuta[Number(rate) as VatRate] };
  }
  REVERSE_INPUT_ACCOUNTS.add(k.input);
}
const PURCHASE_RUTOR: RutaCode[] = Object.values(REVERSE_PURCHASE_KINDS).map(k => k.ruta);
const EXEMPT_SALES_RUTOR: RutaCode[] = [...new Set(Object.values(EXEMPT_SALES_RUTA_BY_ACCOUNT))];
const zeroRutor = (list: RutaCode[]): Record<RutaCode, number> => Object.fromEntries(list.map(r => [r, 0]));
const zeroRates = (): RateMap<number> => ({ 25: 0, 12: 0, 6: 0 });

function inPeriod(dateStr: string, start: string | undefined, end: string | undefined): boolean {
  return dateStr >= (start as string) && dateStr <= (end as string);
}

function isBookedVerification(v: { status?: string }): boolean {
  return (v.status || 'booked') !== 'draft';
}

/** Standard matematisk avrundning till hela kronor (inte alltid ner/upp). */
export function roundKr(v: number | null | undefined): number {
  return Math.round(v || 0);
}

/**
 * Beräknar en periods momssiffror utifrån faktiskt bokförda verifikationer —
 * inte fakturor/utgifter direkt, eftersom det är verifikationsraderna som är
 * den bokföringsmässiga sanningen (och redan har rätt konton bokförda av
 * Invoices/Expenses-flödena).
 *
 * Utöver rutorna sparas saldot per momskonto (vatAccounts). Den avrundade
 * versionen räknar rutorna ur de avrundade kontona, så att den avslutande
 * momsverifikationen alltid går ihop på kronan.
 */
export function computeVatPeriod({ verifications = [], periodStart, periodEnd }: {
  verifications?: VatVerification[];
  periodStart?: string;
  periodEnd?: string;
}): VatPeriodResult {
  const underlagByRate = zeroRates();
  const outputVatByRate = zeroRates();
  // Underlag för inköp med omvänd skattskyldighet (ruta 20-24) och import (50).
  const purchaseByRuta = zeroRutor(PURCHASE_RUTOR);
  // Försäljning utan svensk moms (ruta 35-42).
  const exemptSalesByRuta = zeroRutor(EXEMPT_SALES_RUTOR);
  let ownUse = 0; // ruta 06
  let marginBase = 0; // ruta 07
  // Utgående moms per konto (kredit positivt) och ingående per konto (debet positivt).
  const vatAccounts: Record<AccountCode, number> = {};
  const addVat = (acc: AccountCode, v: number) => { vatAccounts[acc] = (vatAccounts[acc] || 0) + v; };
  let inputVatDomestic = 0;
  const touchedVerificationIds = new Set<string | number | undefined>();

  const periodVers = verifications.filter(v => isBookedVerification(v) && inPeriod(v.date, periodStart, periodEnd));

  periodVers.forEach(v => {
    (v.rows || []).forEach(row => {
      const credit = getKredit(row) - getDebet(row);
      const debit = -credit;
      let touched = true;
      if (RATE_BY_SALES_ACCOUNT[row.account] !== undefined && row.account !== SALES_ACCOUNT_BY_RATE[0]) {
        // 3004 (sats 0) är bortsorterad på raden ovan, så satsen är 25, 12 eller 6.
        underlagByRate[RATE_BY_SALES_ACCOUNT[row.account] as VatRate] += credit;
      } else if (OWN_USE_RATE_BY_ACCOUNT[row.account] !== undefined) {
        ownUse += credit;
      } else if (MARGIN_SCHEME_ACCOUNTS.includes(String(row.account))) {
        marginBase += credit;
      } else if (EXEMPT_SALES_RUTA_BY_ACCOUNT[row.account]) {
        exemptSalesByRuta[EXEMPT_SALES_RUTA_BY_ACCOUNT[row.account]] += credit;
      } else if (RATE_BY_VAT_ACCOUNT[row.account] !== undefined) {
        outputVatByRate[RATE_BY_VAT_ACCOUNT[row.account]] += credit;
      } else if (row.account === INPUT_VAT_ACCOUNT) {
        inputVatDomestic += debit;
      } else if (REVERSE_OUTPUT_INFO[row.account]) {
        addVat(row.account, credit);
      } else if (REVERSE_INPUT_ACCOUNTS.has(row.account)) {
        addVat(row.account, debit);
      } else if (isReverseChargePurchaseAccount(row.account)) {
        // Kontot är kontrollerat på raden ovan, så uppslaget ger aldrig null här.
        const info = reverseChargePurchaseInfo(row.account) as { region: ReversePurchaseKindKey; rate: number };
        purchaseByRuta[REVERSE_PURCHASE_KINDS[info.region].ruta] += debit;
      } else {
        touched = false;
      }
      if (touched) touchedVerificationIds.add(v.id);
    });
  });

  return summarize({
    periodStart, periodEnd,
    underlagByRate, outputVatByRate, purchaseByRuta, exemptSalesByRuta, vatAccounts, inputVatDomestic, ownUse, marginBase,
    touchedVerificationIds: [...touchedVerificationIds],
    periodVerifications: periodVers,
  });
}

// Härledda summor och de äldre fältnamnen (reverseVatByRate, reversePurchaseEu
// m.fl.) som vyerna och testerna redan läser.
function summarize<T extends VatSums>(calc: T): Omit<T, keyof VatDerived> & VatDerived {
  const { outputVatByRate, purchaseByRuta, vatAccounts, inputVatDomestic } = calc;
  const reverseVatByRate = zeroRates();
  const importVatByRate = zeroRates();
  let inputVatReverse = 0;
  for (const [acc, amount] of Object.entries(vatAccounts)) {
    const out = REVERSE_OUTPUT_INFO[acc];
    if (out) (out.vatKind === 'import' ? importVatByRate : reverseVatByRate)[out.rate] += amount;
    else if (REVERSE_INPUT_ACCOUNTS.has(acc)) inputVatReverse += amount;
  }
  const sum3 = (r: RateMap<number>) => r[25] + r[12] + r[6];
  const outputVatTotal = sum3(outputVatByRate);
  const reverseVatTotal = sum3(reverseVatByRate);
  const importVatTotal = sum3(importVatByRate);
  const inputVat = inputVatDomestic + inputVatReverse; // ruta 48
  // ruta 49 = ruta 10-12 + 30-32 + 60-62 minus ruta 48. Positivt = skuld, negativt = fordran.
  const netToPay = outputVatTotal + reverseVatTotal + importVatTotal - inputVat;
  return {
    ...calc,
    reverseVatByRate, reverseVatTotal, importVatByRate, importVatTotal,
    reversePurchaseEu: purchaseByRuta['21'] || 0,
    reversePurchaseNonEu: purchaseByRuta['22'] || 0,
    inputVatDomestic, inputVatReverse,
    inputVat, outputVatTotal, netToPay,
  };
}

/** Avrundade belopp — används både i Steg 2:s granskningsvy och i exporten,
 * så de siffror användaren ser aldrig skiljer sig från vad som skickas in.
 * Tål äldre sparade objekt där fält saknas (de räknas som 0). */
export function roundedVatPeriod(calc: Partial<VatPeriodResult>): VatPeriodResult {
  const roundMap = <M extends Record<string, number>>(m: M | undefined): M =>
    Object.fromEntries(Object.entries(m || {}).map(([k, v]) => [k, roundKr(v)])) as M;
  // Varje momskonto avrundas för sig och rutorna räknas ur de avrundade
  // kontona, precis som på deklarationen. Då går den avslutande
  // momsverifikationen alltid ihop på kronan.
  return summarize({
    ...calc,
    underlagByRate: roundMap(calc.underlagByRate || zeroRates()),
    outputVatByRate: roundMap(calc.outputVatByRate || zeroRates()),
    purchaseByRuta: roundMap(calc.purchaseByRuta || zeroRutor(PURCHASE_RUTOR)),
    exemptSalesByRuta: roundMap(calc.exemptSalesByRuta || zeroRutor(EXEMPT_SALES_RUTOR)),
    ownUse: roundKr(calc.ownUse || 0),
    marginBase: roundKr(calc.marginBase || 0),
    vatAccounts: roundMap(calc.vatAccounts),
    inputVatDomestic: roundKr(calc.inputVatDomestic ?? calc.inputVat),
  });
}

/** Det vatRutaValue läser. Fälten som saknas i äldre objekt räknas som 0. */
export type VatRutaData = Pick<VatPeriodResult, 'underlagByRate' | 'outputVatByRate' | 'inputVat' | 'netToPay'> & Partial<VatPeriodResult>;

/** Värdet för en ruta i VAT_RUTOR, ur ett (avrundat eller oavrundat) resultat. */
export function vatRutaValue(ruta: VatRuta, data: VatRutaData): number | null {
  switch (ruta.kind) {
    case 'salesTotal': return data.underlagByRate[25] + data.underlagByRate[12] + data.underlagByRate[6];
    case 'output': return data.outputVatByRate[ruta.rate as VatRate];
    case 'purchase': return (data.purchaseByRuta || {})[ruta.ruta] || 0;
    case 'reverseOutput': return (data.reverseVatByRate || ({} as Partial<RateMap<number>>))[ruta.rate as VatRate] || 0;
    case 'importOutput': return (data.importVatByRate || ({} as Partial<RateMap<number>>))[ruta.rate as VatRate] || 0;
    case 'exemptSales': return (data.exemptSalesByRuta || {})[ruta.ruta] || 0;
    case 'ownUse': return data.ownUse || 0;
    case 'margin': return data.marginBase || 0;
    case 'input': return data.inputVat;
    case 'net': return data.netToPay;
    default: return null;
  }
}

/**
 * Raderna i den verifikation som avslutar momsperioden: varje momskonto
 * nollställs mot 2650 Redovisningskonto för moms. Samma lista visas i Steg 3
 * och bokförs av App.jsx, så det användaren ser är det som bokförs.
 * Tar ett avrundat resultat (roundedVatPeriod).
 */
export function vatSettlementRows(rounded: Partial<VatPeriodResult> & { netToPay: number }): VatSettlementRow[] {
  const rows: VatSettlementRow[] = [];
  ([25, 12, 6] as const).forEach(rate => {
    const amount = rounded.outputVatByRate?.[rate];
    if (amount) rows.push({ account: OUTPUT_VAT_ACCOUNT_BY_RATE[rate], debet: amount, kredit: 0 });
  });
  // Utgående moms på omvänd skattskyldighet och import, konto för konto.
  const accounts = rounded.vatAccounts || {};
  Object.keys(REVERSE_OUTPUT_INFO).forEach(acc => {
    if (accounts[acc]) rows.push({ account: acc, debet: accounts[acc], kredit: 0 });
  });
  if (rounded.inputVatDomestic) rows.push({ account: INPUT_VAT_ACCOUNT, debet: 0, kredit: rounded.inputVatDomestic });
  [...REVERSE_INPUT_ACCOUNTS].forEach(acc => {
    if (accounts[acc]) rows.push({ account: acc, debet: 0, kredit: accounts[acc] });
  });
  if (rounded.netToPay > 0) rows.push({ account: VAT_SETTLEMENT_ACCOUNT, debet: 0, kredit: rounded.netToPay });
  else if (rounded.netToPay < 0) rows.push({ account: VAT_SETTLEMENT_ACCOUNT, debet: -rounded.netToPay, kredit: 0 });
  // Negativa belopp (t.ex. en period med bara returer) vänds till andra sidan.
  return rows.map(r => (r.debet < 0 || r.kredit < 0 ? { account: r.account, debet: Math.max(-r.kredit, 0) + Math.max(r.debet, 0), kredit: Math.max(-r.debet, 0) + Math.max(r.kredit, 0) } : r));
}

/**
 * Steg 1 — valideringskontroll. Blockerande fel måste åtgärdas innan
 * användaren kan gå vidare; varningar är bara till för dubbelkoll.
 */
export function validateVatPeriod({ verifications = [], invoices = [], expenses = [], periodStart, periodEnd }: {
  verifications?: VatVerification[];
  invoices?: VatSourceDocument[];
  expenses?: VatSourceDocument[];
  periodStart?: string;
  periodEnd?: string;
}): VatValidationResult {
  const errors: VatValidationError[] = [];
  const warnings: string[] = [];

  const periodVers = verifications.filter(v => inPeriod(v.date, periodStart, periodEnd));

  // Obalanserade verifikationer inom perioden
  periodVers.forEach(v => {
    const debet = (v.rows || []).reduce((s, r) => s + (getDebet(r) || 0), 0);
    const kredit = (v.rows || []).reduce((s, r) => s + (getKredit(r) || 0), 0);
    if (Math.abs(debet - kredit) > 0.01) {
      errors.push({ type: 'unbalanced', verificationId: v.id, message: `Verifikation ${v.number || v.id} är obalanserad (differens ${(debet - kredit).toFixed(2)} kr).` });
    }
  });

  // Försäljningsrad utan matchande momsrad i samma verifikation
  periodVers.filter(isBookedVerification).forEach(v => {
    const rows = v.rows || [];
    const salesRows = rows.filter(r => SALES_ACCOUNTS_TAXED.includes(r.account) && getKredit(r) > 0);
    salesRows.forEach(sr => {
      // Bara 3001-3003 kommer hit (SALES_ACCOUNTS_TAXED), så satsen är 25, 12 eller 6.
      const rate = RATE_BY_SALES_ACCOUNT[sr.account] as VatRate;
      const expectedVatAccount = OUTPUT_VAT_ACCOUNT_BY_RATE[rate];
      const hasVatRow = rows.some(r => r.account === expectedVatAccount);
      if (!hasVatRow) {
        // Säg vad som är fel och vad man gör: momsen saknas helt, eller den är
        // bokförd på ett momskonto med en annan sats än försäljningskontot.
        const otherVat = rows.find(r => RATE_BY_VAT_ACCOUNT[r.account] != null && r.account !== expectedVatAccount);
        const num = v.number || v.id;
        const message = otherVat
          ? `${num}: försäljningen på ${sr.account} är för ${rate} % moms, men momsen är bokförd på ${otherVat.account} (${RATE_BY_VAT_ACCOUNT[otherVat.account]} %). Ändra så att försäljning och moms har samma sats.`
          : `${num}: försäljningen på ${sr.account} (${rate} % moms) har ingen moms bokförd. Lägg till momsen på ${expectedVatAccount}, eller byt till 3004 om försäljningen är momsfri.`;
        errors.push({ type: 'missing_vat_rate', verificationId: v.id, number: num, message });
      }
    });
  });

  // Inköp med omvänd skattskyldighet måste ha sina momsrader, annars hamnar
  // underlaget i ruta 20-24 eller 50 utan moms i ruta 30-32/60-62 och ruta 48,
  // och deklarationen blir fel.
  periodVers.filter(isBookedVerification).forEach(v => {
    const rows = v.rows || [];
    const purchase = rows.find(r => isReverseChargePurchaseAccount(r.account) && getDebet(r) > 0);
    if (purchase && !hasReverseVatRows(rows)) {
      const need: VatSettlementRow[] = missingReverseChargeRows(rows);
      const amount = need.length > 0 ? need[0].debet.toFixed(2) : '';
      const accounts = need.length > 0 ? `konto ${need[0].account} i debet och ${need[1].account} i kredit` : 'ingående och utgående moms';
      // Kontot är kontrollerat i find ovan, så uppslaget ger aldrig null här.
      const info = reverseChargePurchaseInfo(purchase.account) as { region: ReversePurchaseKindKey; rate: number };
      const kind = REVERSE_PURCHASE_KINDS[info.region];
      errors.push({ type: 'missing_reverse_vat', verificationId: v.id, message: `Verifikation ${v.number || v.id} bokför ${kind.label.toLowerCase()} (konto ${purchase.account}) men saknar momsraderna för omvänd skattskyldighet (${accounts}${amount ? `, ${amount} kr` : ''}). Lägg till dem så att ruta ${kind.ruta} och ruta 48 blir rätt.` });
    }
  });

  // Kontering saknas helt för perioden — det finns fakturor/utgifter daterade i
  // perioden, men ingen enda verifikation som rör moms- eller försäljningskonton
  const hasSourceDocsInPeriod = [...invoices, ...expenses].some(d => inPeriod(d.date, periodStart, periodEnd) && (d.status || 'booked') !== 'draft');
  const hasAnyVatTouchingVerification = periodVers.some(v => isBookedVerification(v) && (v.rows || []).some(r =>
    SALES_ACCOUNTS_TAXED.includes(r.account) || OWN_USE_RATE_BY_ACCOUNT[r.account] !== undefined || MARGIN_SCHEME_ACCOUNTS.includes(String(r.account)) || Object.values(OUTPUT_VAT_ACCOUNT_BY_RATE).includes(r.account) || r.account === INPUT_VAT_ACCOUNT
    || isReverseChargePurchaseAccount(r.account) || isReverseVatAccount(r.account) || EXEMPT_SALES_RUTA_BY_ACCOUNT[r.account]
  ));
  if (hasSourceDocsInPeriod && !hasAnyVatTouchingVerification) {
    errors.push({ type: 'missing_booking', verificationId: null, message: 'Det finns fakturor eller utgifter daterade inom perioden, men ingen bokförd verifikation som rör moms för perioden. Bokför dem innan momsdeklarationen kan fortsätta.' });
  }

  return { errors, warnings, canProceed: errors.length === 0 };
}

/** Jämför med föregående period av samma längd och varnar (blockerar aldrig)
 * vid stor avvikelse — kan vara helt korrekt, men värt att dubbelkolla. */
export function compareToPreviousPeriod(currentCalc: Pick<VatSums, 'underlagByRate'>, previousCalc: Pick<VatSums, 'underlagByRate'>): string[] {
  const warnings: string[] = [];
  const currentTotal = currentCalc.underlagByRate[25] + currentCalc.underlagByRate[12] + currentCalc.underlagByRate[6];
  const prevTotal = previousCalc.underlagByRate[25] + previousCalc.underlagByRate[12] + previousCalc.underlagByRate[6];
  if (prevTotal > 0 && currentTotal > prevTotal * 2) {
    warnings.push(`Momspliktig försäljning är mer än dubbelt så hög som föregående period (${roundKr(currentTotal)} kr mot ${roundKr(prevTotal)} kr). Kan vara korrekt, men värt att dubbelkolla.`);
  } else if (prevTotal > 0 && currentTotal < prevTotal * 0.2) {
    warnings.push(`Momspliktig försäljning är betydligt lägre än föregående period (${roundKr(currentTotal)} kr mot ${roundKr(prevTotal)} kr). Kan vara korrekt, men värt att dubbelkolla.`);
  }
  return warnings;
}

/** Given a period key like "2026-Q2", returns [start, end] as YYYY-MM-DD. */
export function quarterToRange(year: number, quarter: number): [string, string] {
  const startMonth = (quarter - 1) * 3;
  const start = new Date(Date.UTC(year, startMonth, 1));
  const end = new Date(Date.UTC(year, startMonth + 3, 0));
  return [start.toISOString().split('T')[0], end.toISOString().split('T')[0]];
}

/** Föregående period av samma längd (kvartal antas — 3 månader bakåt). */
export function previousQuarterRange(year: number, quarter: number): [string, string] {
  if (quarter === 1) return quarterToRange(year - 1, 4);
  return quarterToRange(year, quarter - 1);
}

/**
 * Om `date` faller inom en period som redan är momsbokförd (Steg 3 i
 * momsdeklarationsflödet), returneras den perioden — annars null. Används
 * för att varna om ändringar i redan inlämnade perioder (Sida 11).
 * vatPeriods: { [periodKey]: { periodStart, periodEnd, bookedAt, ... } }
 */
export function findLockedVatPeriod<P extends VatPeriodRange>(date: string | null | undefined, vatPeriods: Record<string, P> | null | undefined): P | null {
  if (!date || !vatPeriods) return null;
  return Object.values(vatPeriods).find(p => date >= p.periodStart && date <= p.periodEnd) || null;
}
