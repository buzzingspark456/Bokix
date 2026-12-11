// Vad som fylls i på en ny leverantörsfaktura när underlaget läses av.
// Samma princip som kvittona (receiptScan.js): bara det som stod på
// fakturan fylls i. Det som bara gissats lämnas tomt, så att användaren
// fyller i det själv i stället för att det bokförs fel. Kontot tas från
// hur samma leverantör bokförts förut, aldrig från en gissning.

type ScanContact = { id?: unknown; type?: string; active?: boolean; orgNr?: string | null; name?: string | null; [key: string]: unknown };
type PrevInvoice = { type?: string; supplierId?: unknown; status?: string; date?: string | null; costAccount?: string; rows?: Array<{ account?: string; netAmount?: unknown }> };

const digits = (v: unknown): string => String(v || '').replace(/\D/g, '');
const normName = (v: unknown): string => String(v || '').toLowerCase()
  .replace(/\b(aktiebolag|ab|hb|kb|ek\.?\s*för\.?|ekonomisk förening)\b/g, '')
  .replace(/[^a-z0-9åäö]/g, '');

/** Leverantören i kontaktlistan som fakturan kommer från, eller null. */
export function matchSupplier<C extends ScanContact>(contacts: C[] | null | undefined, { orgNr, name }: { orgNr?: unknown; name?: unknown }): C | null {
  const suppliers = (contacts || []).filter(c => c.type === 'supplier' && c.active !== false);
  const org = digits(orgNr);
  if (org.length === 10) {
    const hit = suppliers.find(c => digits(c.orgNr).slice(-10) === org);
    if (hit) return hit;
  }
  const n = normName(name);
  if (n.length >= 3) {
    const exact = suppliers.find(c => normName(c.name) === n);
    if (exact) return exact;
    const prefix = suppliers.filter(c => { const cn = normName(c.name); return cn.length >= 3 && (cn.startsWith(n) || n.startsWith(cn)); });
    if (prefix.length === 1) return prefix[0];
  }
  return null;
}

/** Kontot leverantören bokfördes på senast (största raden), eller ''. */
export function lastAccountFor(previousInvoices: PrevInvoice[] | null | undefined, supplierId: unknown): string {
  if (!supplierId) return '';
  const last = (previousInvoices || [])
    .filter(e => e.type === 'supplier_invoice' && e.supplierId === supplierId && e.status !== 'draft')
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0];
  if (!last) return '';
  const rows = (last.rows || []).filter(r => r.account);
  if (!rows.length) return last.costAccount || '';
  return rows.reduce((a, b) => (Number(b.netAmount) || 0) > (Number(a.netAmount) || 0) ? b : a).account as string;
}

/**
 * scan: svaret från analyzeReceipt. Returnerar vad som ska fyllas i och
 * en lista med fältnamn (filled) för meddelandet till användaren.
 */
export interface SupplierInvoiceFill {
  supplierId: unknown;
  newSupplier: { name: string; orgNr: string } | null;
  invoiceNumber: string;
  date: string;
  dueDate: string;
  ocrNumber: string;
  statedTotal: number | null;
  row: { account: string; netAmount: number; vatRate: number } | null;
  bankgiro: string;
  plusgiro: string;
  filled: string[];
  notes: string[];
}

// Svaret från analyzeReceipt (ocrReceipt.js), bara det som läses här.
type ReceiptScan = {
  parsed?: Record<string, any> | null;
  details?: Record<string, any> | null;
  supplierName?: string | null;
  amountSek?: number;
  netAmount?: number | null;
} | null | undefined;

export function planSupplierInvoiceFill(scan: ReceiptScan, { contacts = [], previousInvoices = [] }: { contacts?: ScanContact[]; previousInvoices?: PrevInvoice[] } = {}): SupplierInvoiceFill {
  const empty: SupplierInvoiceFill = { supplierId: null, newSupplier: null, invoiceNumber: '', date: '', dueDate: '', ocrNumber: '', statedTotal: null, row: null, bankgiro: '', plusgiro: '', filled: [], notes: [] };
  const parsed = scan?.parsed;
  if (!parsed || parsed.notReceipt) return { ...empty, notes: ['unreadable'] };
  const details = (scan as NonNullable<ReceiptScan>).details || {};
  const out: SupplierInvoiceFill = { ...empty, filled: [], notes: [] };

  const orgNr = details.orgNr && !details.orgNrGuessed ? details.orgNr : '';
  const s = scan as NonNullable<ReceiptScan>;
  const supplier = matchSupplier(contacts, { orgNr, name: s.supplierName });
  if (supplier) { out.supplierId = supplier.id; out.filled.push('supplier'); }
  else if (s.supplierName) out.newSupplier = { name: String(s.supplierName).trim(), orgNr };

  if (parsed.receiptNumber && parsed.receiptNumberKind === 'faktura' && !parsed.receiptNumberGuessed) {
    out.invoiceNumber = String(parsed.receiptNumber).trim();
    out.filled.push('invoiceNumber');
  }
  if (parsed.date && !parsed.dateGuessed) { out.date = parsed.date; out.filled.push('date'); }
  if (details.dueDate && (!out.date || details.dueDate >= out.date)) { out.dueDate = details.dueDate; out.filled.push('dueDate'); }
  if (details.ocrNumber && !details.ocrNumberGuessed) { out.ocrNumber = digits(details.ocrNumber); out.filled.push('ocrNumber'); }
  if (details.bankgiro && !details.bankgiroGuessed) out.bankgiro = details.bankgiro;
  if (details.plusgiro && !details.plusgiroGuessed) out.plusgiro = details.plusgiro;

  // Beloppet: bara i kronor. En utländsk faktura räknas om av användaren.
  if (parsed.currency) {
    out.notes.push('foreignCurrency');
  } else if ((s.amountSek as number) > 0 && !parsed.amountGuessed) {
    out.statedTotal = Math.round((s.amountSek as number) * 100) / 100;
    out.filled.push('total');
    // En konteringsrad när momsen är säker: en momssats, avläst och
    // kontrollerad mot beloppet. Flera momssatser eller osäker moms lämnar
    // raderna åt användaren, men totalen finns för kontrollen.
    const vatKnown = !parsed.vatRates && !parsed.vatRateGuessed && parsed.vatRate != null && !parsed.vatMismatch;
    if (parsed.reverseCharge) {
      out.notes.push('reverseCharge');
    } else if (vatKnown) {
      const rate = Number(parsed.vatRate);
      const net = s.netAmount != null ? s.netAmount : Math.round((s.amountSek as number) / (1 + rate / 100) * 100) / 100;
      // Kontot: samma som förra fakturan från leverantören, annars avläsningens
      // förslag när det är säkert (inte en gissning), 2026-12-06.
      const scannedAccount = parsed.accountCode && !parsed.accountGuessed ? String(parsed.accountCode) : '';
      out.row = { account: lastAccountFor(previousInvoices, out.supplierId) || scannedAccount, netAmount: net, vatRate: rate };
      out.filled.push('row');
    } else {
      out.notes.push('vatUnclear');
    }
  }
  return out;
}

// Ny konteringsrad får det som är kvar av fakturans totalbelopp (inkl. moms),
// som i Fortnox: raderna går jämnt ut mot totalen (2026-12-06). Momssatsen
// följer förra raden. Returnerar null när inget är kvar eller totalen saknas.
export function remainderForNewRow(rows: Array<{ netAmount?: unknown; vatRate?: unknown }> | null | undefined, statedTotal: unknown, { reverseCharge = false }: { reverseCharge?: boolean } = {}): { netAmount: number; vatRate: number } | null {
  const num = (v: unknown) => { const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const total = num(statedTotal);
  if (!(total > 0)) return null;
  const gross = (rows || []).reduce((s, r) => s + num(r.netAmount) * (reverseCharge ? 1 : 1 + (Number(r.vatRate) || 0) / 100), 0);
  const left = Math.round((total - gross) * 100) / 100;
  if (!(left > 0.005)) return null;
  const vatRate = reverseCharge ? 0 : (Number(rows?.[rows.length - 1]?.vatRate) || 25);
  const net = Math.round(left / (1 + vatRate / 100) * 100) / 100;
  return { netAmount: net, vatRate };
}
