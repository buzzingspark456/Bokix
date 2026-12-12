// Kontering av Zettle-rader (public.zettle_ledger_events). Cronen hämtar köp,
// återbetalningar, dagens avgifter och utbetalningar; här blir de förslag.
//
// Köpen samlas till ett dagsavslut per dag: en verifikation med försäljningen
// per momssats, kortpengarna som fordran på Zettle (1686), kontanterna i
// kassan (1910) och dagens avgift (6570 mot 1686) om den finns. Utbetalningen
// till banken är en egen rad (1930 mot 1686). Återbetalningar och köp med
// delad betalning hanteras för hand.
//
// Betalsätten (Zettles payments[].type): IZETTLE_CARD och IZETTLE_CARD_ONLINE
// går via Zettle (1686), IZETTLE_CASH är kontanter (1910). Swish, Klarna,
// PayPal, presentkort, tillgodokvitton och Zettle-faktura betalas INTE ut av
// Zettle, så de får ett föreslaget konto som användaren godkänner
// (2026-12-06: förut letade koden efter 'CASH', så kontanter och allt annat
// bokades på 1686).

import { REVENUE_ACCOUNTS as REVENUE_BY_RATE, VAT_ACCOUNTS as VAT_BY_RATE } from '../components/AccountsData';

const REVENUE_ACCOUNTS = REVENUE_BY_RATE as Record<number, string | undefined>;
const VAT_ACCOUNTS = VAT_BY_RATE as Record<number, string | null | undefined>;

export interface ZettlePayment { type?: string | null; amount?: unknown }
export interface ZettleItem {
  id?: string;
  kind?: string;
  is_refund?: boolean;
  payment_type?: string | null;
  payments?: ZettlePayment[] | null;
  amount?: unknown;
  vat_amount?: unknown;
  giftcard_amount?: unknown;
  created_at_zettle?: string | null;
  purchase_number?: string | number;
  currency?: string;
}
export type ZettleCategory = 'fee' | 'payout' | 'refund' | 'split' | 'sale';
export type ZettlePayKind = 'card' | 'cash' | 'other';
export interface ZettlePart { type: string; amount: number }
export interface ZettleDayEntry { key: string; kind: 'zettle_day'; date: string; sales: ZettleItem[]; fees: ZettleItem[]; uncertain?: number }
export interface ZettleLooseEntry { key: string; kind: 'zettle_payout' | 'zettle_fee' | 'zettle_manual'; date: string; item: ZettleItem; uncertain?: number }
export type ZettleEntry = ZettleDayEntry | ZettleLooseEntry;
export interface ZettleRateRow { rate: number; gross: number; net: number; vat: number; count: number }
export interface ZettleOtherPay { type: string; amount: number; count: number; account: string }
export interface ZettleDaySummary { rates: ZettleRateRow[]; card: number; cash: number; other: ZettleOtherPay[]; fee: number; total: number; giftcards: number; toBank: number }
export interface ZettleRow { account: string; debet: number; kredit: number }
export interface ZettleVerification { date: string; description: string; source: 'zettle_ledger'; sourceId?: string; rows: ZettleRow[] }

export const ZETTLE_BALANCE_ACCOUNT = '1686';
export const ZETTLE_CASH_ACCOUNT = '1910';
export const ZETTLE_FEE_ACCOUNT = '6570';
export const ZETTLE_BANK_ACCOUNT = '1930';
export const VAT_RATES: number[] = [25, 12, 6, 0];
// Sålda presentkort (Zettles products[].type = 'GIFTCARD', sparat som
// giftcard_amount sedan 2026-12-08) är en skuld till kunden, inte försäljning:
// beloppet går på 2421 utan moms. När kortet används betalas köpet med
// betalsättet GIFTCARD, som tar ner 2421 igen.
export const ZETTLE_GIFTCARD_ACCOUNT = '2421';

const round2 = (v: unknown): number => Math.round((Number(v) || 0) * 100) / 100;
export const zettleDate = (item: ZettleItem | null | undefined): string => String(item?.created_at_zettle || '').slice(0, 10);
/** Den del av köpet som är sålda presentkort (kr). */
export const zettleGiftcard = (item: ZettleItem | null | undefined): number => round2(item?.giftcard_amount);
/** Försäljningen med moms: köpet utan sålda presentkort. */
const saleGross = (item: ZettleItem | null | undefined): number => round2((Number(item?.amount) || 0) - zettleGiftcard(item));

/** Köp (sale), återbetalning (refund), delad betalning (split), dagens
 * avgifter (fee) eller utbetalning till banken (payout). */
export function zettleCategory(item: ZettleItem): ZettleCategory {
  if (item.kind === 'fee') return 'fee';
  if (item.kind === 'payout') return 'payout';
  if (item.is_refund) return 'refund';
  if (item.payment_type === 'SPLIT') return 'split';
  return 'sale';
}

/** Momssatsen närmast vat_amount/amount. Zettle skickar momsbeloppet, så det
 * här är en beräkning, men bara ett startvärde som användaren kan ändra. */
export function guessVatRate(item: ZettleItem): number {
  // Återbetalningar har negativa belopp: satsen räknas på beloppen utan tecken.
  const gross = Math.abs(saleGross(item));
  if (gross <= 0) return 25;
  const ratio = Math.abs(Number(item.vat_amount) || 0) / gross;
  let best = 25;
  let bestDiff = Infinity;
  for (const r of VAT_RATES) {
    const diff = Math.abs(ratio - r / (100 + r));
    if (diff < bestDiff) { bestDiff = diff; best = r; }
  }
  return best;
}

/** Stämmer Zettles moms på kronan med 25, 12 eller 6 % är förslaget säkert.
 * 0 kr moms räknas inte som säkert: det kan betyda att momsen saknas i Zettle. */
export function isCertainZettleVat(item: ZettleItem): boolean {
  if (!inDay(item)) return false;
  const gross = saleGross(item);
  const vat = Number(item.vat_amount) || 0;
  // Bara presentkort i köpet: ingen moms att gissa.
  if (zettleGiftcard(item) !== 0 && Math.abs(gross) < 0.005 && Math.abs(vat) < 0.005) return true;
  // Försäljning positiv, återbetalning negativ, momsen med samma tecken.
  if (!gross || !vat || Math.sign(gross) !== Math.sign(vat)) return false;
  const rate = guessVatRate(item);
  return rate > 0 && Math.abs(Math.abs(vat) - (Math.abs(gross) * rate) / (100 + rate)) <= 1;
}

/**
 * Betalningarna i ett köp: [{ type, amount }]. Köp med flera betalsätt har
 * dem sparade per betalsätt (payments, 2026-12-08); äldre sådana rader har
 * bara 'SPLIT' och ger null (bokförs för hand).
 */
export function zettlePaymentParts(item: ZettleItem | null | undefined): ZettlePart[] | null {
  const amount = round2(item?.amount);
  if (String(item?.payment_type || '').toUpperCase() === 'SPLIT') {
    const list: ZettlePayment[] = Array.isArray(item?.payments) ? item!.payments! : [];
    const sum = round2(list.reduce((s: number, p) => s + (Number(p?.amount) || 0), 0));
    if (!list.length || Math.abs(sum - amount) > 0.01) return null;
    return list.map((p: ZettlePayment) => ({ type: String(p.type || '').toUpperCase(), amount: round2(p.amount) }));
  }
  return [{ type: String(item?.payment_type || '').toUpperCase(), amount }];
}

/** Hör köpet till dagsavslutet? Försäljning, återbetalning (negativ) och
 * köp med flera betalsätt där fördelningen är känd. */
function inDay(item: ZettleItem): boolean {
  const cat = zettleCategory(item);
  if (cat === 'sale') return true;
  if (cat === 'refund') return Number(item.amount) < 0;
  if (cat === 'split') return zettlePaymentParts(item) !== null;
  return false;
}
export const isZettleDayItem = (item: ZettleItem): boolean => inDay(item);

const CARD_TYPES = ['IZETTLE_CARD', 'IZETTLE_CARD_ONLINE', 'CARD'];
const CASH_TYPES = ['IZETTLE_CASH', 'CASH'];
/** Föreslaget konto för betalsätt som inte går via Zettle. Bara förslag. */
export const ZETTLE_OTHER_PAY_ACCOUNTS: Record<string, string | undefined> = {
  SWISH: '1930', VIPPS: '1930', MOBILE_PAY: '1930',
  GIFTCARD: '2421', STORE_CREDIT: '2421',
  IZETTLE_INVOICE: '1510',
  KLARNA: '1680', PAYPAL: '1680',
};
export const ZETTLE_OTHER_PAY_FALLBACK = '1680';

/** 'card' (via Zettle), 'cash' eller 'other'. Saknas typen (äldre rader) räknas kort. */
export function zettlePayKind(item: ZettleItem | null | undefined): ZettlePayKind {
  return zettleTypeKind(item?.payment_type);
}
function zettleTypeKind(paymentType: unknown): ZettlePayKind {
  const type = String(paymentType || '').toUpperCase();
  if (!type || CARD_TYPES.includes(type)) return 'card';
  if (CASH_TYPES.includes(type)) return 'cash';
  return 'other';
}
export const zettlePayAccount = (item: ZettleItem): string => {
  const kind = zettlePayKind(item);
  if (kind === 'cash') return ZETTLE_CASH_ACCOUNT;
  if (kind === 'card') return ZETTLE_BALANCE_ACCOUNT;
  return ZETTLE_OTHER_PAY_ACCOUNTS[String(item.payment_type).toUpperCase()] || ZETTLE_OTHER_PAY_FALLBACK;
};

/**
 * Raderna som poster att ta ställning till, nyast först:
 *   { key, kind: 'zettle_day', date, sales, fees, uncertain }
 *   { key, kind: 'zettle_payout' | 'zettle_fee' | 'zettle_manual', date, item }
 * En avgift samma dag som ett dagsavslut ingår i dagsavslutet.
 */
export function groupZettleQueue(items: ZettleItem[] = []): ZettleEntry[] {
  const days = new Map<string, ZettleDayEntry>();
  const loose: Array<{ item: ZettleItem; cat: ZettleCategory; date: string }> = [];
  for (const item of items) {
    const cat = zettleCategory(item);
    const date = zettleDate(item);
    if (inDay(item)) {
      if (!days.has(date)) days.set(date, { key: `zday:${date}`, kind: 'zettle_day', date, sales: [], fees: [] });
      days.get(date)!.sales.push(item);
    } else {
      loose.push({ item, cat, date });
    }
  }
  const out: ZettleEntry[] = [...days.values()];
  for (const { item, cat, date } of loose) {
    if (cat === 'fee' && days.has(date)) { days.get(date)!.fees.push(item); continue; }
    out.push({
      key: `z:${item.id}`,
      kind: cat === 'payout' ? 'zettle_payout' : cat === 'fee' ? 'zettle_fee' : 'zettle_manual',
      date, item,
    });
  }
  for (const entry of out) {
    // Osäker moms eller ett betalsätt utanför Zettle: användaren tar ställning.
    if (entry.kind === 'zettle_day') entry.uncertain = entry.sales.filter(s => !isCertainZettleVat(s) || (zettlePaymentParts(s) || []).some(p => zettleTypeKind(p.type) === 'other')).length;
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind));
}

/** Säker = kan bokföras utan att användaren väljer något. */
export const isSafeZettleEntry = (entry: ZettleEntry): boolean => entry.kind === 'zettle_payout' || entry.kind === 'zettle_fee' || (entry.kind === 'zettle_day' && entry.uncertain === 0);

/** Antal poster i kön (dagsavslut räknas som en). */
export const zettleQueueCount = (items: ZettleItem[] = []): number => groupZettleQueue(items).length;

/**
 * Sammanställningen för ett dagsavslut. `rates` = { [itemId]: momssats } för
 * köp där användaren valt sats; annars Zettles. Belopp i kronor med ören.
 */
export function summarizeZettleDay(entry: { sales: ZettleItem[]; fees: ZettleItem[] }, rates: Record<string, number> = {}): ZettleDaySummary {
  const byRate = new Map<number, ZettleRateRow>();
  let card = 0;
  let cash = 0;
  let giftcards = 0;
  const other = new Map<string, ZettleOtherPay>();
  for (const sale of entry.sales) {
    const paidTotal = round2(sale.amount);
    const giftcard = zettleGiftcard(sale);
    giftcards = round2(giftcards + giftcard);
    const gross = round2(paidTotal - giftcard);
    const rate = rates[sale.id as string] ?? guessVatRate(sale);
    const vat = rate > 0
      ? (isCertainZettleVat(sale) && guessVatRate(sale) === rate ? round2(sale.vat_amount) : round2(gross - gross / (1 + rate / 100)))
      : 0;
    if (gross !== 0 || !giftcard) {
      const row = byRate.get(rate) || { rate, gross: 0, net: 0, vat: 0, count: 0 };
      row.gross = round2(row.gross + gross);
      row.vat = round2(row.vat + vat);
      row.net = round2(row.gross - row.vat);
      row.count += 1;
      byRate.set(rate, row);
    }
    for (const part of zettlePaymentParts(sale) || [{ type: sale.payment_type as string, amount: paidTotal }]) {
      const kind = zettleTypeKind(part.type);
      if (kind === 'cash') cash = round2(cash + part.amount);
      else if (kind === 'card') card = round2(card + part.amount);
      else {
        const type = String(part.type).toUpperCase();
        const o = other.get(type) || { type, amount: 0, count: 0, account: ZETTLE_OTHER_PAY_ACCOUNTS[type] || ZETTLE_OTHER_PAY_FALLBACK };
        o.amount = round2(o.amount + part.amount);
        o.count += 1;
        other.set(type, o);
      }
    }
  }
  const fee = round2(entry.fees.reduce((s, f) => s + (Number(f.amount) || 0), 0));
  const otherList = [...other.values()];
  const total = round2(card + cash + otherList.reduce((t, o) => t + o.amount, 0));
  return {
    rates: [...byRate.values()].sort((a, b) => b.rate - a.rate),
    card, cash, other: otherList, fee, total, giftcards,
    // Det Zettle betalar ut för dagen: kortförsäljningen minus avgiften.
    toBank: round2(card - fee),
  };
}

/** Verifikationen för ett dagsavslut. `accounts` = { [momssats]: intäktskonto },
 * `payAccounts` = { [betalsätt]: konto } för betalsätt utanför Zettle. */
export function buildZettleDayVerification(entry: ZettleDayEntry, { rates = {}, accounts = {}, payAccounts = {} }: { rates?: Record<string, number>; accounts?: Record<number, string | undefined>; payAccounts?: Record<string, string | undefined> } = {}): ZettleVerification {
  const sum = summarizeZettleDay(entry, rates);
  const rows: ZettleRow[] = [];
  // Belopp med tecken: positivt i debet, negativt i kredit (återbetalningar).
  const debit = (account: string, amount: number) => { const a = round2(amount); if (a > 0) rows.push({ account, debet: a, kredit: 0 }); else if (a < 0) rows.push({ account, debet: 0, kredit: -a }); };
  debit(ZETTLE_BALANCE_ACCOUNT, sum.card);
  debit(ZETTLE_CASH_ACCOUNT, sum.cash);
  for (const o of sum.other) debit(payAccounts[o.type] || o.account, o.amount);
  for (const r of sum.rates) {
    debit((accounts[r.rate] || REVENUE_ACCOUNTS[r.rate]) as string, -r.net);
    if (VAT_ACCOUNTS[r.rate]) debit(VAT_ACCOUNTS[r.rate] as string, -r.vat);
  }
  debit(ZETTLE_GIFTCARD_ACCOUNT, -sum.giftcards);
  if (sum.fee > 0) {
    rows.push({ account: ZETTLE_FEE_ACCOUNT, debet: sum.fee, kredit: 0 });
    rows.push({ account: ZETTLE_BALANCE_ACCOUNT, debet: 0, kredit: sum.fee });
  }
  return {
    date: entry.date,
    description: `Zettle dagsavslut ${entry.date} (${entry.sales.length} köp${entry.sales.some(s => zettleCategory(s) === 'refund') ? ', med återbetalning' : ''})`,
    source: 'zettle_ledger' as const,
    sourceId: entry.key,
    rows,
  };
}

/** Avgift utan försäljning samma dag, eller utbetalning till banken. */
export function buildZettleFinanceVerification(item: ZettleItem, { bankAccount = ZETTLE_BANK_ACCOUNT, feeAccount = ZETTLE_FEE_ACCOUNT }: { bankAccount?: string; feeAccount?: string } = {}): ZettleVerification {
  const amount = round2(item.amount);
  const isFee = zettleCategory(item) === 'fee';
  const date = zettleDate(item);
  return {
    date,
    description: isFee ? `Zettle-avgifter ${date}` : 'Zettle-utbetalning till bankkontot',
    source: 'zettle_ledger' as const,
    sourceId: item.id,
    rows: [
      { account: isFee ? feeAccount : bankAccount, debet: amount, kredit: 0 },
      { account: ZETTLE_BALANCE_ACCOUNT, debet: 0, kredit: amount },
    ],
  };
}

/** Alla Zettle-rader som en post består av (för reviewed_at). */
export const zettleEntryItems = (entry: ZettleEntry): ZettleItem[] => (entry.kind === 'zettle_day' ? [...entry.sales, ...entry.fees] : [entry.item]);
