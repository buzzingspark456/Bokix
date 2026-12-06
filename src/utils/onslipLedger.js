// Kontering av Onslip-dagsavslut (public.onslip_ledger_events, 2026-12-03).
// Servern sparar en rad per Z-rapport med försäljningen per momssats och
// betalningarna per betalsätt (api/_onslip.js). Här blir raden en
// verifikation: betalningarna i debet, försäljningen och momsen i kredit,
// öresavrundningen på 3740.
//
// Säkert (kan bokföras utan val) när alla betalsätt är kända och betalningarna
// går jämnt ut med försäljningen på kronan. Annars väljer användaren konto
// för det okända betalsättet, eller bokför för hand.

import { REVENUE_ACCOUNTS, VAT_ACCOUNTS } from '../components/AccountsData';

export const ONSLIP_PAY_ACCOUNTS = {
  card: '1686', // Fordringar för kontokort och kuponger, tills inlösaren betalar ut
  cash: '1910', // Kassa
  swish: '1930', // Swish går direkt till företagskontot
  credit: '1510', // Kundfordringar (köp mot faktura)
};
export const ONSLIP_ROUNDING_ACCOUNT = '3740';
const KNOWN_RATES = [25, 12, 6, 0];

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

/** Betalningarna med kontanterna minskade med växeln (Onslip räknar det
 * kunden lämnade, växeln står för sig). */
export function onslipPayments(item) {
  const s = item?.summary || {};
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

/** Betalsätt som saknar ett självklart konto (presentkort, eget betalsätt m.m.). */
export const unknownOnslipPayments = (item) => onslipPayments(item).filter(p => !ONSLIP_PAY_ACCOUNTS[p.method]);

export function summarizeOnslipDay(item) {
  const vat = (item?.summary?.vat || []).map(v => ({ ...v, rate: Number(v.rate) || 0 }));
  const sales = round2(vat.reduce((s, v) => s + (Number(v.gross) || 0), 0));
  const payments = onslipPayments(item);
  const paid = round2(payments.reduce((s, p) => s + p.amount, 0));
  return { vat, payments, sales, paid, diff: round2(paid - sales) };
}

/** Säkert: kända momssatser, kända betalsätt, och det går jämnt ut på kronan. */
export function isSafeOnslipItem(item) {
  // Shopify (2026-12-06): dagar med utlandsförsäljning, sålda presentkort
  // m.m. är märkta summary.review och kontrolleras alltid för hand.
  if (item?.summary?.review?.length) return false;
  const sum = summarizeOnslipDay(item);
  if (!sum.vat.length || !sum.payments.length) return false;
  if (sum.vat.some(v => !KNOWN_RATES.includes(v.rate))) return false;
  if (unknownOnslipPayments(item).length) return false;
  return Math.abs(sum.diff) < 1;
}

/**
 * Verifikationen. `payAccounts` = { [method]: konto } för betalsätt utan
 * standardkonto, `revenue` = { [momssats]: intäktskonto }.
 */
export function buildOnslipVerification(item, { payAccounts = {}, revenue = {} } = {}) {
  const sum = summarizeOnslipDay(item);
  const rows = [];
  const debit = new Map();
  for (const p of sum.payments) {
    const account = payAccounts[p.method] || ONSLIP_PAY_ACCOUNTS[p.method];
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
    const revenueAccount = revenue[v.rate] || REVENUE_ACCOUNTS[v.rate] || REVENUE_ACCOUNTS[0];
    if (net > 0) rows.push({ account: revenueAccount, debet: 0, kredit: net });
    else if (net < 0) rows.push({ account: revenueAccount, debet: -net, kredit: 0 });
    if (tax && VAT_ACCOUNTS[v.rate]) rows.push(tax > 0 ? { account: VAT_ACCOUNTS[v.rate], debet: 0, kredit: tax } : { account: VAT_ACCOUNTS[v.rate], debet: -tax, kredit: 0 });
  }
  // Öresavrundning: det som återstår för att verifikationen ska gå jämnt ut.
  const d = round2(rows.reduce((s, r) => s + r.debet - r.kredit, 0));
  if (d !== 0 && Math.abs(d) < 1) rows.push(d > 0 ? { account: ONSLIP_ROUNDING_ACCOUNT, debet: 0, kredit: d } : { account: ONSLIP_ROUNDING_ACCOUNT, debet: -d, kredit: 0 });
  const till = item.till_name ? ` ${item.till_name}` : '';
  // Egen koppling (source = 'custom'): systemets namn i stället för Onslip.
  const label = item.source === 'custom' ? `${item.till_name || 'Egen koppling'} dagsavslut`
    : item.source === 'shopify' ? `Shopify dagsavslut${till}`
      : `Onslip dagsavslut${till}`;
  return {
    date: item.report_date,
    description: `${label} ${item.report_date}${item.summary?.receipts ? ` (${item.summary.receipts} ${item.source === 'shopify' ? 'order' : 'kvitton'})` : ''}`,
    source: 'onslip_ledger',
    sourceId: item.id,
    rows,
  };
}

/** Går verifikationen jämnt ut? (annars får den inte bokföras) */
export function isBalanced(verification) {
  const d = round2((verification?.rows || []).reduce((s, r) => s + (Number(r.debet) || 0) - (Number(r.kredit) || 0), 0));
  return verification?.rows?.length > 0 && d === 0;
}
