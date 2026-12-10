// Säkra matchningar mellan bankrader och obetalda fakturor, så att Bank kan
// förvälja rätt faktura och stämma av alla säkra på en gång. Egen fil (inte
// bankImport.js) eftersom den filen drar in papaparse och xlsx.
//
// "Säker" betyder att bara EN obetald faktura har det beloppet (±1 kr), eller
// att fakturanumret/OCR-numret står i bankraden. Två fakturor på samma
// belopp utan nummer i texten lämnas åt användaren.
import { invoiceCustomerRemaining } from './rotRutConfig';
import type { Verification } from './ledgerTypes';

/** En rad från banken. Positivt belopp är en inbetalning. */
export interface BankRow {
  id?: unknown;
  amount: number;
  date?: string;
  description?: string;
  reference?: string;
  text?: string;
  counterpart?: string;
  status?: string;
  matchedType?: string;
  matchedId?: unknown;
  [key: string]: unknown;
}
export interface MatchInvoice { id?: unknown; status?: string; ocrNumber?: unknown; invoiceNumber?: unknown; currency?: string; [key: string]: unknown }
export interface MatchExpense {
  id?: unknown;
  type?: string;
  status?: string;
  paidByOwnerPrivately?: unknown;
  paidBy?: string;
  amount?: unknown;
  ocrNumber?: unknown;
  invoiceNumber?: unknown;
  date?: string;
  supplier?: string;
  description?: string;
  costAccount?: unknown;
  [key: string]: unknown;
}
type Candidate = { inv: { id?: unknown }; amount: number; number: unknown; alt: unknown; foreign?: boolean };
export interface MatchHit { id: unknown; sure: boolean; reason: 'number' | 'amount' }
type MatchSources = { invoices?: MatchInvoice[] | null; expenses?: MatchExpense[] | null };

const AMOUNT_TOLERANCE = 1;

const textOf = (row: BankRow): string => `${row.description || ''} ${row.reference || ''}`;
const digitsOnly = (s: unknown): string => String(s || '').replace(/\D/g, '');

// Fakturanumret som eget tal i texten (inte "12" inuti "2026-12-01").
function mentions(text: string, number: unknown): boolean {
  const n = digitsOnly(number);
  if (n.length < 3) return false;
  return new RegExp(`(^|\\D)${n}(\\D|$)`).test(text);
}

function customerInvoices(invoices: MatchInvoice[] | null | undefined): Candidate[] {
  return (invoices || [])
    .filter(inv => inv.status !== 'paid' && inv.status !== 'draft')
    .map(inv => ({ inv, amount: invoiceCustomerRemaining(inv), number: inv.ocrNumber || inv.invoiceNumber, alt: inv.invoiceNumber, foreign: (inv.currency || 'SEK') !== 'SEK' }))
    .filter(c => c.amount > 0);
}

function supplierInvoices(expenses: MatchExpense[] | null | undefined): Candidate[] {
  return (expenses || [])
    .filter(e => e.type === 'supplier_invoice' && e.status !== 'paid' && !e.paidByOwnerPrivately)
    .map(inv => ({ inv, amount: Number(inv.amount) || 0, number: inv.ocrNumber, alt: inv.invoiceNumber }))
    .filter(c => c.amount > 0);
}

function pick(row: BankRow, candidates: Candidate[]): MatchHit | null {
  const amount = Math.abs(row.amount);
  const sameAmount = candidates.filter(c => Math.abs(c.amount - amount) <= AMOUNT_TOLERANCE);
  if (!sameAmount.length) return null;
  const text = textOf(row);
  const byNumber = sameAmount.filter(c => mentions(text, c.number) || mentions(text, c.alt));
  // En faktura i annan valuta har sitt belopp i den valutan, inte i kronor
  // som banken: aldrig säker, bara ett förslag.
  if (byNumber.length === 1) return { id: byNumber[0]!.inv.id, sure: !byNumber[0]!.foreign, reason: 'number' };
  if (sameAmount.length === 1) return { id: sameAmount[0]!.inv.id, sure: !sameAmount[0]!.foreign, reason: 'amount' };
  return { id: sameAmount[0]!.inv.id, sure: false, reason: 'amount' };
}

/** Bästa förslaget för en rad: { id, type: 'invoice'|'supplier_invoice', sure } eller null. */
export function suggestMatch(row: BankRow | null | undefined, { invoices, expenses }: MatchSources): (MatchHit & { type: 'invoice' | 'supplier_invoice' }) | null {
  if (!row || !row.amount) return null;
  const isInflow = row.amount > 0;
  const hit = pick(row, isInflow ? customerInvoices(invoices) : supplierInvoices(expenses));
  return hit ? { ...hit, type: isInflow ? 'invoice' : 'supplier_invoice' } : null;
}

/** Alla säkra matchningar bland ohanterade rader. En faktura matchas aldrig
 * mot två rader: blir samma faktura säker för flera rader tas ingen av dem. */
export function findSureMatches(rows: BankRow[] | null | undefined, { invoices, expenses }: MatchSources) {
  const hits = (rows || [])
    .filter(r => r.status === 'unmatched')
    .map(row => ({ row, match: suggestMatch(row, { invoices, expenses }) }))
    .filter(h => h.match?.sure);
  const count = new Map<unknown, number>();
  hits.forEach(h => count.set(h.match!.id, (count.get(h.match!.id) || 0) + 1));
  return hits.filter(h => count.get(h.match!.id) === 1);
}

// ── Kvitton ──────────────────────────────────────────────────────────────
// Ett kvitto bokförs mot bankkontot (1930), så kortköpet på kontoutdraget är
// redan med i bokföringen när kvittot är bokfört. Bankraden ska då kopplas
// till kvittot, inte bokföras en gång till. Kortköp dras oftast 0–3 dagar
// efter köpet; sju dagar åt båda hållen täcker helger och utlandsköp.
const RECEIPT_DAYS = 7;
const dayDiff = (a: string, b: string): number => Math.abs((Date.parse(a) - Date.parse(b)) / 86400000);

/**
 * Kvitton som kan höra till en utgående bankrad: samma belopp (±1 kr),
 * datum inom en vecka, inte redan kopplade till en annan bankrad. Närmast i
 * datum först. Svarar [{ id, supplier, amount, date, booked }].
 */
export function receiptCandidates(row: BankRow | null | undefined, expenses: MatchExpense[] | null | undefined, bankTransactions: BankRow[] | null = []) {
  // Ett kvitto som ägaren betalat privat finns inte på företagets konto.
  if (!row || !(row.amount < 0) || !row.date) return [];
  const amount = Math.abs(row.amount);
  const taken = new Set((bankTransactions || [])
    .filter(t => t.id !== row.id && t.matchedType === 'receipt' && t.matchedId)
    .map(t => t.matchedId));
  return (expenses || [])
    .filter(e => e.type !== 'supplier_invoice' && e.paidBy !== 'owner' && e.paidBy !== 'employee' && !taken.has(e.id) && e.date
      && Math.abs((Number(e.amount) || 0) - amount) <= AMOUNT_TOLERANCE
      && dayDiff(e.date, row.date!) <= RECEIPT_DAYS)
    .sort((a, b) => dayDiff(a.date!, row.date!) - dayDiff(b.date!, row.date!))
    .map(e => ({ id: e.id, supplier: e.supplier || e.description || '', amount: Number(e.amount) || 0, date: e.date as string, booked: Boolean(e.costAccount) }));
}

// Utbetalningar från försäljningskopplingarna (Shopify, Stripe, Zettle,
// Onslip, 2026-12-08). Utbetalningen bokförs redan i Försäljning (1930 mot
// 1686); kommer samma insättning sedan på kontoutdraget ska raden kopplas
// till den verifikationen, inte bokföras en gång till.
const PAYOUT_SOURCES = new Set(['onslip_ledger', 'zettle_ledger', 'stripe_ledger']);
const PAYOUT_DAYS = 7;

/**
 * Bokförda utbetalningar som en bankrad kan höra till: samma belopp på
 * bankkontot (±1 kr), datum inom en vecka, inte redan kopplade till en annan
 * rad. Närmast i datum först. → [{ id, description, date, amount, exact }]
 */
export interface PayoutCandidate { id: unknown; description: string; date: string; amount: number; exact: boolean }
export function payoutCandidates(row: BankRow | null | undefined, verifications: Verification[] | null = [], bankTransactions: BankRow[] | null = [], ledgerAccount: unknown = '1930'): PayoutCandidate[] {
  if (!row || !row.amount || !row.date) return [];
  const taken = new Set((bankTransactions || [])
    .filter(t => t.id !== row.id && t.matchedType === 'verification' && t.matchedId)
    .map(t => t.matchedId));
  const out: PayoutCandidate[] = [];
  for (const v of verifications || []) {
    if (!v || !PAYOUT_SOURCES.has(v.source as string) || taken.has(v.id) || !v.date || (v.status || 'booked') === 'draft') continue;
    if (dayDiff(v.date, row.date) > PAYOUT_DAYS) continue;
    const onBank = (v.rows || []).filter(r => String(r.account) === String(ledgerAccount))
      .reduce((s, r) => s + (Number(r.debet) || 0) - (Number(r.kredit) || 0), 0);
    if (!onBank || Math.abs(onBank - row.amount) > AMOUNT_TOLERANCE) continue;
    out.push({ id: v.id, description: v.description || '', date: v.date, amount: Math.round(onBank * 100) / 100, exact: Math.abs(onBank - row.amount) < 0.005 });
  }
  return out.sort((a, b) => dayDiff(a.date, row.date!) - dayDiff(b.date, row.date!));
}

/** Rader som säkert hör till en bokförd utbetalning: exakt belopp och bara en kandidat. */
export function findSurePayoutMatches(bankTransactions: BankRow[] | null = [], verifications: Verification[] | null = [], ledgerAccountOf: (row: BankRow) => unknown = () => '1930'): Array<{ row: BankRow; verificationId: unknown }> {
  const out: Array<{ row: BankRow; verificationId: unknown }> = [];
  const used = new Set<unknown>();
  for (const row of bankTransactions || []) {
    if ((row.status || 'unmatched') !== 'unmatched') continue;
    const c = payoutCandidates(row, verifications, bankTransactions, ledgerAccountOf(row)).filter(x => x.exact && !used.has(x.id));
    if (c.length === 1) { used.add(c[0]!.id); out.push({ row, verificationId: c[0]!.id }); }
  }
  return out;
}

/**
 * Banktransaktioner att matcha ett underlag mot (Underlag → Matcha mot
 * transaktion). Utgående rader som inte är hanterade. Samma belopp (±1 kr)
 * och datum inom en vecka är "Möjlig match" och står först; resten sorteras
 * på hur nära datum och belopp ligger. `query` söker i text och belopp.
 * Svarar [{ row, exact, days }].
 */
export function bankRowsForReceipt({ amount, date }: { amount?: unknown; date?: string | null }, bankTransactions: Array<BankRow | null | undefined> | null = [], query: unknown = ''): Array<{ row: BankRow; exact: boolean; days: number }> {
  const want = Math.abs(Number(amount) || 0);
  const q = String(query || '').trim().toLowerCase();
  return (bankTransactions || [])
    .filter((t): t is BankRow => Boolean(t) && t!.amount < 0 && (t!.status || 'unmatched') === 'unmatched')
    .filter(t => !q || [t.description, t.text, t.counterpart, t.reference, String(Math.abs(t.amount))].some(v => String(v || '').toLowerCase().includes(q)))
    .map(t => {
      const days = date && t.date ? Math.round(dayDiff(t.date, date)) : 999;
      const exact = want > 0 && Math.abs(Math.abs(t.amount) - want) <= AMOUNT_TOLERANCE;
      return { row: t, exact: exact && days <= RECEIPT_DAYS, days, off: Math.abs(Math.abs(t.amount) - want) };
    })
    .sort((a, b) => (Number(b.exact) - Number(a.exact)) || (a.days - b.days) || (a.off - b.off))
    .map(({ row, exact, days }) => ({ row, exact, days }));
}
