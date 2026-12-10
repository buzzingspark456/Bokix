// Kreditfakturor som reglerar sitt original. En skickad kreditfaktura
// (`creditFor` = originalets fakturanummer) drar av sitt belopp från det som
// är kvar att betala på originalet (`creditedAmount`). Är originalet helt
// krediterat räknas både det och kreditfakturan som reglerade: status 'paid'
// med `paidVia: 'credit'`, så att de inte står kvar som obetalda på Hem, i
// Att göra, i fakturalistan eller i bankmatchningen.
//
// Räknas fram ur fakturalistan varje gång (App.jsx läser fakturorna genom
// applyCreditNotes), aldrig bara sparat: tas kreditfakturan bort eller ändras
// beloppet följer originalet med, och gamla krediteringar rättas utan någon
// datamigrering. Riktiga betalningar ligger kvar i `paidAmount`.
import { invoiceCustomerDue } from './rotRutConfig';

/** En faktura eller kreditfaktura (creditFor = numret på fakturan den krediterar). */
export interface CreditInvoice {
  id?: unknown;
  type?: string;
  status?: string;
  creditFor?: unknown;
  invoiceNumber?: unknown;
  paidVia?: string;
  paidDate?: string;
  paidAmount?: unknown;
  creditedAmount?: number;
  date?: string;
  [key: string]: unknown;
}

const cache = new WeakMap<object, unknown>();
const isCreditNote = (i: CreditInvoice | null | undefined): boolean => Boolean(i?.creditFor) && i!.type !== 'quote';
const settledByCredit = (i: CreditInvoice): boolean => i.status === 'paid' && i.paidVia === 'credit';

function settle<T extends CreditInvoice>(inv: T, settled: boolean, date?: string): T {
  if (settled && (inv.status === 'sent' || inv.status === 'unpaid')) {
    return { ...inv, status: 'paid', paidVia: 'credit', paidDate: date || inv.paidDate };
  }
  if (!settled && settledByCredit(inv)) {
    return { ...inv, status: 'sent', paidVia: undefined, paidDate: undefined };
  }
  return inv;
}

export function applyCreditNotes<T extends CreditInvoice, L extends T[] | null | undefined>(invoices: L): L {
  if (!Array.isArray(invoices)) return invoices;
  if (cache.has(invoices)) return cache.get(invoices) as L;

  const notesByNumber = new Map<string, T[]>();
  for (const inv of invoices) {
    if (!isCreditNote(inv) || inv.status === 'draft') continue;
    const key = String(inv.creditFor);
    if (!notesByNumber.has(key)) notesByNumber.set(key, []);
    notesByNumber.get(key)!.push(inv);
  }

  const replaced = new Map<unknown, T>();
  for (const orig of invoices) {
    if (isCreditNote(orig) || orig.type === 'quote' || orig.status === 'draft') continue;
    const notes = notesByNumber.get(String(orig.invoiceNumber)) || [];
    const open = Math.max(0, invoiceCustomerDue(orig) - (Number(orig.paidAmount) || 0));
    const credit = notes.reduce((sum, n) => sum + Math.max(0, -invoiceCustomerDue(n)), 0);
    const applied = Math.round(Math.min(credit, open) * 100) / 100;
    const lastDate = notes.reduce((max, n) => (n.date && n.date > max ? n.date : max), '');

    let next: T = (orig.creditedAmount || 0) === applied ? orig : { ...orig, creditedAmount: applied || undefined };
    next = settle(next, applied > 0 && open - applied <= 0.5, lastDate);
    if (next !== orig) replaced.set(orig.id, next);

    // Kreditfakturorna är reglerade när originalet rymmer hela krediten. Var
    // originalet redan betalt är krediten en skuld till kunden och står kvar.
    const notesSettled = credit > 0 && credit <= open + 0.5;
    for (const n of notes) {
      const nn = settle(n, notesSettled, n.date);
      if (nn !== n) replaced.set(n.id, nn);
    }
  }
  // Kreditfakturor vars original inte längre finns eller inte rymmer dem
  // ska inte stå kvar som reglerade.
  for (const inv of invoices) {
    if (isCreditNote(inv) && settledByCredit(inv) && !replaced.has(inv.id)) {
      const orig = invoices.find(o => !isCreditNote(o) && String(o.invoiceNumber) === String(inv.creditFor));
      if (!orig || inv.status === 'draft') replaced.set(inv.id, settle(inv, false));
    }
  }

  const result = (replaced.size ? invoices.map(i => replaced.get(i.id) || i) : invoices) as L;
  cache.set(invoices, result);
  return result;
}
