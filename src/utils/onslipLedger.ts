// Kontering av Onslip-dagsavslut (public.onslip_ledger_events, 2026-12-03).
// Servern sparar en rad per Z-rapport med försäljningen per momssats och
// betalningarna per betalsätt (api/_onslip.js). Här blir raden en
// verifikation: betalningarna i debet, försäljningen och momsen i kredit,
// öresavrundningen på 3740.
//
// Säkert (kan bokföras utan val) när alla betalsätt är kända och betalningarna
// går jämnt ut med försäljningen på kronan. Annars väljer användaren konto
// för det okända betalsättet, eller bokför för hand.

import { REVENUE_ACCOUNTS as REVENUE_BY_RATE, VAT_ACCOUNTS as VAT_BY_RATE } from '../components/AccountsData';

const REVENUE_ACCOUNTS = REVENUE_BY_RATE as Record<number, string | undefined>;
const VAT_ACCOUNTS = VAT_BY_RATE as Record<number, string | null | undefined>;

export interface OnslipVatLine { kind?: string | null; country?: string | null; rate?: unknown; gross?: unknown; net?: unknown; vat?: unknown; [key: string]: unknown }
export interface OnslipPaymentIn { method?: string; name?: string | null; amount?: unknown }
export interface OnslipSummary {
  kind?: string;
  payments?: OnslipPaymentIn[];
  change?: unknown;
  vat?: OnslipVatLine[];
  giftcards?: unknown;
  review?: string[];
  live?: boolean;
  fee?: unknown;
  net?: unknown;
  amount?: unknown;
  order?: string;
  part?: number;
  receipts?: number;
  // Shopify: utbetalning, tvist och valuta.
  gross?: unknown;
  adjustments?: unknown;
  reason?: string;
  currency?: string;
  fxRate?: number | null;
  returns?: unknown;
}
export interface OnslipItem { id?: string; report_date?: string; till_name?: string | null; source?: string; summary?: OnslipSummary | null; /** Dagens summa när raden lästes (Shopify fylls på under dagen). */ total?: unknown }
export interface OnslipPayment { method?: string; name: string | null; amount: number }
export type OnslipVat = OnslipVatLine & { rate: number };
export interface OnslipDaySummary { vat: OnslipVat[]; payments: OnslipPayment[]; sales: number; paid: number; giftcards: number; diff: number }
export interface OnslipRow { account: string; debet: number; kredit: number; ossCountry?: string | null; ossRate?: number }
export interface OnslipVerification { date?: string; description: string; source: 'onslip_ledger'; sourceId?: string; rows: OnslipRow[] }

export const ONSLIP_PAY_ACCOUNTS: Record<string, string | undefined> = {
  card: '1686', // Fordringar för kontokort och kuponger, tills inlösaren betalar ut
  cash: '1910', // Kassa
  swish: '1930', // Swish går direkt till företagskontot
  credit: '1510', // Kundfordringar (köp mot faktura)
  giftcard: '2421', // Betalt med presentkort: skulden till kunden minskar (Shopify, 2026-12-08)
};
export const GIFTCARD_ACCOUNT = '2421';
export const PAYOUT_BANK_ACCOUNT = '1930';
export const PAYOUT_FEE_ACCOUNT = '6570';
export const PAYOUT_CLEARING_ACCOUNT = '1686';

/** Shopify-utbetalning (summary.kind = 'payout'), inte ett dagsavslut. */
export const isPayoutItem = (item: OnslipItem | null | undefined): boolean => item?.summary?.kind === 'payout';
/** Förlorad Shopify-chargeback (summary.kind = 'dispute'). */
export const isDisputeItem = (item: OnslipItem | null | undefined): boolean => item?.summary?.kind === 'dispute';
export const DISPUTE_LOSS_ACCOUNT = '6351'; // Konstaterade förluster på kundfordringar

// Försäljning utan svensk moms (Shopify, 2026-12-08), summary.vat[].kind:
//   oss: EU-konsument med landets moms, 3106 och momsen på 2670 (OSS-
//        deklarationen, inte den svenska momsdeklarationen)
//   eu: EU-företag utan moms, 3108 (ruta 35)
//   export: utanför EU, 3105 (ruta 36)
export const KIND_REVENUE: Record<string, string | undefined> = { oss: '3106', eu: '3108', export: '3105' };
export const OSS_VAT_ACCOUNT = '2670';
/** Nyckeln för en momsrad: satsen, eller sort:land:sats för utlandsförsäljning. */
export const vatKey = (v: { kind?: string | null; country?: string | null; rate?: unknown } | null | undefined): string | number => (v?.kind ? `${v.kind}:${v.country || ''}:${v.rate}` : Number(v?.rate) || 0);
export const ONSLIP_ROUNDING_ACCOUNT = '3740';
const KNOWN_RATES = [25, 12, 6, 0];

const round2 = (v: unknown): number => Math.round((Number(v) || 0) * 100) / 100;

/** Betalningarna med kontanterna minskade med växeln (Onslip räknar det
 * kunden lämnade, växeln står för sig). */
export function onslipPayments(item: OnslipItem | null | undefined): OnslipPayment[] {
  const s: OnslipSummary = item?.summary || {};
  const change = round2(s.change);
  let changeLeft = change;
  return (s.payments || []).map(p => {
    let amount = round2(p.amount);
    if (p.method === 'cash' && changeLeft > 0) {
      const take = Math.min(changeLeft, amount);
      amount = round2(amount - take);
      changeLeft = round2(changeLeft - take);
    }
    return { method: p.method, name: p.name || null, amount };
  }).filter(p => p.amount !== 0);
}

/** Betalsättets nyckel: Shopify ger Klarna, PayPal m.fl. samma method
 * ('other') med olika namn, så kontot väljs per namn. */
export const payKey = (p: { method?: string; name?: string | null }): string => `${p.method}|${p.name || ''}`;

/** Betalsätt som saknar ett självklart konto (presentkort, eget betalsätt m.m.). */
export const unknownOnslipPayments = (item: OnslipItem | null | undefined): OnslipPayment[] => onslipPayments(item).filter(p => !ONSLIP_PAY_ACCOUNTS[p.method as string]);

export function summarizeOnslipDay(item: OnslipItem | null | undefined): OnslipDaySummary {
  const vat: OnslipVat[] = (item?.summary?.vat || []).map(v => ({ ...v, rate: Number(v.rate) || 0 }));
  // Sålda presentkort (Shopify) räknas med i det som ska betalas, utan moms.
  const giftcards = round2(item?.summary?.giftcards);
  const sales = round2(vat.reduce((s, v) => s + (Number(v.gross) || 0), 0) + giftcards);
  const payments = onslipPayments(item);
  const paid = round2(payments.reduce((s, p) => s + p.amount, 0));
  return { vat, payments, sales, paid, giftcards, diff: round2(paid - sales) };
}

/** Säkert: kända momssatser, kända betalsätt, och det går jämnt ut på kronan. */
export function isSafeOnslipItem(item: OnslipItem | null | undefined): boolean {
  // Shopify (2026-12-06): dagar med utlandsförsäljning, sålda presentkort
  // m.m. är märkta summary.review och kontrolleras alltid för hand.
  if (item?.summary?.review?.length) return false;
  // Dagen pågår (Shopify, dagens datum): fler ordrar kan komma.
  if (item?.summary?.live) return false;
  if (isPayoutItem(item)) return (item!.summary!.fee as number) >= 0 && (item!.summary!.net as number) > 0;
  if (isDisputeItem(item)) return false; // en kundförlust godkänns alltid för hand
  const sum = summarizeOnslipDay(item);
  if ((!sum.vat.length && !sum.giftcards) || !sum.payments.length) return false;
  if (sum.vat.some(v => v.kind !== 'oss' && !KNOWN_RATES.includes(v.rate))) return false;
  if (unknownOnslipPayments(item).length) return false;
  return Math.abs(sum.diff) < 1;
}

/** Förlorad chargeback: kundförlust 6351 mot 1686, där beloppet låg kvar. */
export function buildDisputeVerification(item: OnslipItem, { lossAccount = DISPUTE_LOSS_ACCOUNT }: { lossAccount?: string } = {}): OnslipVerification {
  const s: OnslipSummary = item.summary || {};
  const amount = round2(Math.abs(s.amount as number));
  return {
    date: item.report_date,
    description: `Shopify chargeback${s.order ? ` ${s.order}` : ''} förlorad ${item.report_date}`,
    source: 'onslip_ledger' as const,
    sourceId: item.id,
    rows: amount ? [
      { account: lossAccount || DISPUTE_LOSS_ACCOUNT, debet: amount, kredit: 0 },
      { account: PAYOUT_CLEARING_ACCOUNT, debet: 0, kredit: amount },
    ] : [],
  };
}

/** Utbetalningen till banken: 1930 och avgiften 6570 mot 1686. */
export function buildPayoutVerification(item: OnslipItem, { bankAccount = PAYOUT_BANK_ACCOUNT, feeAccount = PAYOUT_FEE_ACCOUNT }: { bankAccount?: string; feeAccount?: string } = {}): OnslipVerification {
  const s: OnslipSummary = item.summary || {};
  const net = round2(s.net);
  const fee = round2(s.fee);
  const gross = round2(net + fee);
  const rows: OnslipRow[] = [];
  if (net > 0) rows.push({ account: bankAccount, debet: net, kredit: 0 });
  if (net < 0) rows.push({ account: bankAccount, debet: 0, kredit: -net });
  if (fee > 0) rows.push({ account: feeAccount, debet: fee, kredit: 0 });
  if (gross > 0) rows.push({ account: PAYOUT_CLEARING_ACCOUNT, debet: 0, kredit: gross });
  if (gross < 0) rows.push({ account: PAYOUT_CLEARING_ACCOUNT, debet: -gross, kredit: 0 });
  return {
    date: item.report_date,
    description: `Shopify-utbetalning till bankkontot ${item.report_date}`,
    source: 'onslip_ledger' as const,
    sourceId: item.id,
    rows,
  };
}

/**
 * Verifikationen. `payAccounts` = { [payKey eller method]: konto } för
 * betalsätt utan standardkonto, `revenue` = { [momssats]: intäktskonto }.
 */
export function buildOnslipVerification(item: OnslipItem, { payAccounts = {}, revenue = {} }: { payAccounts?: Record<string, string | undefined>; revenue?: Record<string, string | undefined> } = {}): OnslipVerification {
  if (isPayoutItem(item)) return buildPayoutVerification(item);
  if (isDisputeItem(item)) return buildDisputeVerification(item, { lossAccount: revenue.loss });
  const sum = summarizeOnslipDay(item);
  const rows: OnslipRow[] = [];
  const debit = new Map<string, number>();
  for (const p of sum.payments) {
    const account = payAccounts[payKey(p)] || payAccounts[p.method as string] || ONSLIP_PAY_ACCOUNTS[p.method as string];
    if (!account) continue;
    debit.set(account, round2((debit.get(account) || 0) + p.amount));
  }
  for (const [account, amount] of debit) {
    if (amount > 0) rows.push({ account, debet: amount, kredit: 0 });
    else if (amount < 0) rows.push({ account, debet: 0, kredit: -amount });
  }
  for (const v of sum.vat) {
    const net = round2(v.net);
    const tax = round2(v.vat);
    const revenueAccount = (revenue[vatKey(v)] || KIND_REVENUE[v.kind as string] || REVENUE_ACCOUNTS[v.rate] || REVENUE_ACCOUNTS[0]) as string;
    // OSS-raderna bär land och sats till OSS-sammanställningen (utils/ossReport.js).
    const oss = v.kind === 'oss' ? { ossCountry: v.country || null, ossRate: v.rate } : {};
    if (net > 0) rows.push({ account: revenueAccount, debet: 0, kredit: net, ...oss });
    else if (net < 0) rows.push({ account: revenueAccount, debet: -net, kredit: 0, ...oss });
    const vatAccount = v.kind === 'oss' ? OSS_VAT_ACCOUNT : v.kind ? null : VAT_ACCOUNTS[v.rate];
    if (tax && vatAccount) rows.push(tax > 0 ? { account: vatAccount, debet: 0, kredit: tax, ...oss } : { account: vatAccount, debet: -tax, kredit: 0, ...oss });
  }
  if (sum.giftcards > 0) rows.push({ account: GIFTCARD_ACCOUNT, debet: 0, kredit: sum.giftcards });
  else if (sum.giftcards < 0) rows.push({ account: GIFTCARD_ACCOUNT, debet: -sum.giftcards, kredit: 0 });
  // Öresavrundning: det som återstår för att verifikationen ska gå jämnt ut.
  const d = round2(rows.reduce((s, r) => s + r.debet - r.kredit, 0));
  if (d !== 0 && Math.abs(d) < 1) rows.push(d > 0 ? { account: ONSLIP_ROUNDING_ACCOUNT, debet: 0, kredit: d } : { account: ONSLIP_ROUNDING_ACCOUNT, debet: -d, kredit: 0 });
  const till = item.till_name ? ` ${item.till_name}` : '';
  // Egen koppling (source = 'custom'): systemets namn i stället för Onslip.
  const label = item.source === 'custom' ? `${item.till_name || 'Egen koppling'} dagsavslut`
    : item.source === 'shopify' ? `Shopify dagsavslut${till}${(item.summary?.part as number) > 1 ? ` tillägg ${item.summary!.part! - 1}` : ''}`
      : `Onslip dagsavslut${till}`;
  return {
    date: item.report_date,
    description: `${label} ${item.report_date}${item.summary?.receipts ? ` (${item.summary.receipts} ${item.source === 'shopify' ? 'order' : 'kvitton'})` : ''}`,
    source: 'onslip_ledger' as const,
    sourceId: item.id,
    rows,
  };
}

/** Går verifikationen jämnt ut? (annars får den inte bokföras) */
export function isBalanced(verification: { rows?: Array<{ debet?: unknown; kredit?: unknown }> | null } | null | undefined): boolean {
  const d = round2((verification?.rows || []).reduce((s, r) => s + (Number(r.debet) || 0) - (Number(r.kredit) || 0), 0));
  return (verification?.rows?.length ?? 0) > 0 && d === 0;
}
