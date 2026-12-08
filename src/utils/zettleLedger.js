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

import { REVENUE_ACCOUNTS, VAT_ACCOUNTS } from '../components/AccountsData';

export const ZETTLE_BALANCE_ACCOUNT = '1686';
export const ZETTLE_CASH_ACCOUNT = '1910';
export const ZETTLE_FEE_ACCOUNT = '6570';
export const ZETTLE_BANK_ACCOUNT = '1930';
export const VAT_RATES = [25, 12, 6, 0];
// Sålda presentkort (Zettles products[].type = 'GIFTCARD', sparat som
// giftcard_amount sedan 2026-12-08) är en skuld till kunden, inte försäljning:
// beloppet går på 2421 utan moms. När kortet används betalas köpet med
// betalsättet GIFTCARD, som tar ner 2421 igen.
export const ZETTLE_GIFTCARD_ACCOUNT = '2421';

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const zettleDate = (item) => String(item?.created_at_zettle || '').slice(0, 10);
/** Den del av köpet som är sålda presentkort (kr). */
export const zettleGiftcard = (item) => round2(item?.giftcard_amount);
/** Försäljningen med moms: köpet utan sålda presentkort. */
const saleGross = (item) => round2((Number(item?.amount) || 0) - zettleGiftcard(item));

/** Köp (sale), återbetalning (refund), delad betalning (split), dagens
 * avgifter (fee) eller utbetalning till banken (payout). */
export function zettleCategory(item) {
  if (item.kind === 'fee') return 'fee';
  if (item.kind === 'payout') return 'payout';
  if (item.is_refund) return 'refund';
  if (item.payment_type === 'SPLIT') return 'split';
  return 'sale';
}

/** Momssatsen närmast vat_amount/amount. Zettle skickar momsbeloppet, så det
 * här är en beräkning, men bara ett startvärde som användaren kan ändra. */
export function guessVatRate(item) {
  const gross = saleGross(item);
  if (gross <= 0) return 25;
  const ratio = (Number(item.vat_amount) || 0) / gross;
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
export function isCertainZettleVat(item) {
  if (zettleCategory(item) !== 'sale') return false;
  const gross = saleGross(item);
  const vat = Number(item.vat_amount) || 0;
  // Bara presentkort i köpet: ingen moms att gissa.
  if (zettleGiftcard(item) > 0 && Math.abs(gross) < 0.005 && Math.abs(vat) < 0.005) return true;
  if (gross <= 0 || vat <= 0) return false;
  const rate = guessVatRate(item);
  return rate > 0 && Math.abs(vat - (gross * rate) / (100 + rate)) <= 1;
}

const CARD_TYPES = ['IZETTLE_CARD', 'IZETTLE_CARD_ONLINE', 'CARD'];
const CASH_TYPES = ['IZETTLE_CASH', 'CASH'];
/** Föreslaget konto för betalsätt som inte går via Zettle. Bara förslag. */
export const ZETTLE_OTHER_PAY_ACCOUNTS = {
  SWISH: '1930', VIPPS: '1930', MOBILE_PAY: '1930',
  GIFTCARD: '2421', STORE_CREDIT: '2421',
  IZETTLE_INVOICE: '1510',
  KLARNA: '1680', PAYPAL: '1680',
};
export const ZETTLE_OTHER_PAY_FALLBACK = '1680';

/** 'card' (via Zettle), 'cash' eller 'other'. Saknas typen (äldre rader) räknas kort. */
export function zettlePayKind(item) {
  const type = String(item?.payment_type || '').toUpperCase();
  if (!type || CARD_TYPES.includes(type)) return 'card';
  if (CASH_TYPES.includes(type)) return 'cash';
  return 'other';
}
export const zettlePayAccount = (item) => {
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
export function groupZettleQueue(items = []) {
  const days = new Map();
  const loose = [];
  for (const item of items) {
    const cat = zettleCategory(item);
    const date = zettleDate(item);
    if (cat === 'sale') {
      if (!days.has(date)) days.set(date, { key: `zday:${date}`, kind: 'zettle_day', date, sales: [], fees: [] });
      days.get(date).sales.push(item);
    } else {
      loose.push({ item, cat, date });
    }
  }
  const out = [...days.values()];
  for (const { item, cat, date } of loose) {
    if (cat === 'fee' && days.has(date)) { days.get(date).fees.push(item); continue; }
    out.push({
      key: `z:${item.id}`,
      kind: cat === 'payout' ? 'zettle_payout' : cat === 'fee' ? 'zettle_fee' : 'zettle_manual',
      date, item,
    });
  }
  for (const entry of out) {
    // Osäker moms eller ett betalsätt utanför Zettle: användaren tar ställning.
    if (entry.kind === 'zettle_day') entry.uncertain = entry.sales.filter(s => !isCertainZettleVat(s) || zettlePayKind(s) === 'other').length;
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.kind.localeCompare(b.kind));
}

/** Säker = kan bokföras utan att användaren väljer något. */
export const isSafeZettleEntry = (entry) => entry.kind === 'zettle_payout' || entry.kind === 'zettle_fee' || (entry.kind === 'zettle_day' && entry.uncertain === 0);

/** Antal poster i kön (dagsavslut räknas som en). */
export const zettleQueueCount = (items = []) => groupZettleQueue(items).length;

/**
 * Sammanställningen för ett dagsavslut. `rates` = { [itemId]: momssats } för
 * köp där användaren valt sats; annars Zettles. Belopp i kronor med ören.
 */
export function summarizeZettleDay(entry, rates = {}) {
  const byRate = new Map();
  let card = 0;
  let cash = 0;
  let giftcards = 0;
  const other = new Map();
  for (const sale of entry.sales) {
    const paidTotal = round2(sale.amount);
    const giftcard = zettleGiftcard(sale);
    giftcards = round2(giftcards + giftcard);
    const gross = round2(paidTotal - giftcard);
    const rate = rates[sale.id] ?? guessVatRate(sale);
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
    const kind = zettlePayKind(sale);
    if (kind === 'cash') cash = round2(cash + paidTotal);
    else if (kind === 'card') card = round2(card + paidTotal);
    else {
      const type = String(sale.payment_type).toUpperCase();
      const o = other.get(type) || { type, amount: 0, count: 0, account: zettlePayAccount(sale) };
      o.amount = round2(o.amount + paidTotal);
      o.count += 1;
      other.set(type, o);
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
export function buildZettleDayVerification(entry, { rates = {}, accounts = {}, payAccounts = {} } = {}) {
  const sum = summarizeZettleDay(entry, rates);
  const rows = [];
  if (sum.card > 0) rows.push({ account: ZETTLE_BALANCE_ACCOUNT, debet: sum.card, kredit: 0 });
  if (sum.cash > 0) rows.push({ account: ZETTLE_CASH_ACCOUNT, debet: sum.cash, kredit: 0 });
  for (const o of sum.other) {
    if (o.amount) rows.push({ account: payAccounts[o.type] || o.account, debet: o.amount > 0 ? o.amount : 0, kredit: o.amount < 0 ? -o.amount : 0 });
  }
  for (const r of sum.rates) {
    rows.push({ account: accounts[r.rate] || REVENUE_ACCOUNTS[r.rate], debet: 0, kredit: r.net });
    if (r.vat > 0 && VAT_ACCOUNTS[r.rate]) rows.push({ account: VAT_ACCOUNTS[r.rate], debet: 0, kredit: r.vat });
  }
  if (sum.giftcards > 0) rows.push({ account: ZETTLE_GIFTCARD_ACCOUNT, debet: 0, kredit: sum.giftcards });
  if (sum.fee > 0) {
    rows.push({ account: ZETTLE_FEE_ACCOUNT, debet: sum.fee, kredit: 0 });
    rows.push({ account: ZETTLE_BALANCE_ACCOUNT, debet: 0, kredit: sum.fee });
  }
  return {
    date: entry.date,
    description: `Zettle dagsavslut ${entry.date} (${entry.sales.length} köp)`,
    source: 'zettle_ledger',
    sourceId: entry.key,
    rows,
  };
}

/** Avgift utan försäljning samma dag, eller utbetalning till banken. */
export function buildZettleFinanceVerification(item, { bankAccount = ZETTLE_BANK_ACCOUNT, feeAccount = ZETTLE_FEE_ACCOUNT } = {}) {
  const amount = round2(item.amount);
  const isFee = zettleCategory(item) === 'fee';
  const date = zettleDate(item);
  return {
    date,
    description: isFee ? `Zettle-avgifter ${date}` : 'Zettle-utbetalning till bankkontot',
    source: 'zettle_ledger',
    sourceId: item.id,
    rows: [
      { account: isFee ? feeAccount : bankAccount, debet: amount, kredit: 0 },
      { account: ZETTLE_BALANCE_ACCOUNT, debet: 0, kredit: amount },
    ],
  };
}

/** Alla Zettle-rader som en post består av (för reviewed_at). */
export const zettleEntryItems = (entry) => (entry.kind === 'zettle_day' ? [...entry.sales, ...entry.fees] : [entry.item]);
