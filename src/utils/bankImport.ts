// Bank – CSV/Excel-import (Bank.jsx): ren tolknings-/normaliserings-/
// matchningslogik, inga React-imports — testbar för sig (se
// bankImport.test.js). Importeras BARA via en dynamisk `import()` från
// Bank.jsx (aldrig statiskt från App.jsx eller huvudbunten), eftersom den
// här filen statiskt importerar `papaparse`/`xlsx` — två tunga bibliotek
// som annars skulle bunta in i varje sidas huvudladdning, samma
// bundle-medvetenhet som redan finns (App.jsx självt lazy-laddas, se
// AppRouter.jsx).
//
// Grundproblemet: svenska bankers export är INTE standardiserad —
// avgränsare (kommatecken/semikolon), teckenkodning (UTF-8/Windows-1252),
// kolumnnamn, en signerad beloppskolumn ELLER separata uttag/insättning,
// datumformat. Den här filen GISSAR och NORMALISERAR, men litar aldrig
// blint på gissningen — Bank.jsx visar alltid den föreslagna
// kolumnmappningen för bekräftelse/rättelse innan något importeras.
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { invoiceCustomerRemaining } from './rotRutConfig';

export type Cell = unknown;
export type RawRow = Record<string, Cell>;
export interface BankTable { headers: string[]; rows: RawRow[] }
export interface ColumnMapping {
  date: string;
  description: string;
  amountMode: 'single' | 'split';
  amountColumn: string;
  debitColumn: string;
  creditColumn: string;
  balanceColumn: string;
  referenceColumn: string;
  invertSign: boolean;
}
export interface NormalizedRow { date: string; description: string; amount: number; balance?: number; reference?: string; rawRow: RawRow; accountId?: string | null }
export interface RowError { rowIndex: number; raw: RawRow; reason: string }
export interface BankTransactionRecord {
  id: string;
  importBatchId: string;
  accountId?: string;
  date: string;
  description: string;
  amount: number;
  balance?: number;
  reference?: string;
  rawRow: RawRow;
  status: 'unmatched';
  createdAt: string;
}
export interface MatchBankRow { amount: number; date?: string; description?: string; reference?: string }
export interface MatchableInvoice { id?: string; status?: string; dueDate?: string; customerId?: string; invoiceNumber?: unknown; [key: string]: unknown }
export interface MatchableExpense { id?: string; type?: string; status?: string; paidByOwnerPrivately?: boolean; amount?: number; dueDate?: string; ocrNumber?: string }

// ── Teckenkodning (bara CSV — .xlsx har sin egen inbyggda kodning) ──────
// De flesta banker exporterar UTF-8 numera, men Windows-1252 (Excel-export
// från äldre internetbanker) förekommer fortfarande. En Windows-1252-fil
// avkodad som UTF-8 ger giltig text MEN å/ä/ö blir Unicode replacement-
// tecken (U+FFFD) — det är signalen vi letar efter, inte en fullständig
// BOM-detektering (bankexporter har typiskt ingen BOM, till skillnad från
// csvRegister.js:s EGEN export som medvetet lägger till en).
export function decodeBankCsvText(arrayBuffer: BufferSource): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(arrayBuffer);
  if (utf8.includes('�')) {
    try {
      return new TextDecoder('windows-1252').decode(arrayBuffer);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

// ── Delimiter-tolerant CSV-parsning ──────────────────────────────────────
// papaparse auto-detekterar avgränsare när `delimiter` utelämnas — täcker
// både kommatecken- och semikolon-exporter utan att vi behöver gissa själva.
export function parseDelimited(text: string | null | undefined): BankTable & { errors: unknown[] } {
  const result = Papa.parse<Cell[]>((text || '').trim(), { header: false, skipEmptyLines: true });
  return { ...tableFromGrid(result.data || []), errors: result.errors || [] };
}

// ── Rubrikraden behöver inte vara första raden ──────────────────────────
// Flera banker lägger kontouppgifter överst i exporten innan själva
// tabellen börjar. Handelsbankens Excel-fil börjar till exempel med
// kontonamn, clearingnummer och period, och rubrikerna (Reskontradatum,
// Transaktionsdatum, Text, Belopp, Saldo) kommer först några rader ner.
// Rubrikraden är den första raden där minst två celler ser ut som
// kända kolumnnamn: ett datum och ett belopp eller en beskrivning.
function headerScore(cells: string[]): number {
  const norm = cells.map(normalizeHeader);
  const has = (key: keyof typeof HEADER_DICTIONARY) => norm.some(h => h && HEADER_DICTIONARY[key].some(c => h === c || h.includes(c)));
  const date = has('date');
  const money = has('amount') || has('debit') || has('credit');
  return date && (money || has('description')) ? 2 : 0;
}

export function findHeaderRow(grid: Cell[][]): number {
  const limit = Math.min(grid.length, 40);
  for (let i = 0; i < limit; i++) {
    const cells = (grid[i] || []).map(c => (c ?? '').toString());
    if (cells.filter(c => c.trim()).length >= 2 && headerScore(cells) >= 2) return i;
  }
  return 0;
}

/** Rader som listor (från CSV eller Excel) till {headers, rows}. Tomma och
 * dubblerade rubriker får egna namn så att ingen kolumn skriver över en
 * annan, och helt tomma rader efter tabellen hoppas över. */
export function tableFromGrid(grid: unknown[] | null | undefined): BankTable {
  const rowsIn = (grid || []).filter((r): r is Cell[] => Array.isArray(r));
  if (!rowsIn.length) return { headers: [], rows: [] };
  const at = findHeaderRow(rowsIn);
  const seen = new Map<string, number>();
  const headers = (rowsIn[at] || []).map((raw, i) => {
    let h = (raw ?? '').toString().trim() || `Kolumn ${i + 1}`;
    const n = seen.get(h) || 0;
    seen.set(h, n + 1);
    if (n) h = `${h} (${n + 1})`;
    return h;
  });
  const rows: RawRow[] = [];
  for (const r of rowsIn.slice(at + 1)) {
    if (!r.some(c => (c ?? '').toString().trim() !== '')) continue;
    const obj: RawRow = {};
    headers.forEach((h, i) => { obj[h] = r[i] ?? ''; });
    rows.push(obj);
  }
  return { headers, rows };
}

// ── Filinläsning (CSV eller Excel) → samma {headers, rows}-form oavsett ──
export async function parseBankFile(file: { arrayBuffer(): Promise<ArrayBuffer>; name?: string }): Promise<BankTable & { errors: unknown[] }> {
  const buf = await file.arrayBuffer();
  const name = (file.name || '').toLowerCase();
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    // raw:true gäller bara text-/HTML-baserade filer (många bankers .xls):
    // cellerna lämnas som text så att svenska decimaler ("-249,00") inte
    // tolkas med amerikansk tusentalsavgränsare (-24 900). parseAmount tar
    // hand om texten. Riktiga .xlsx-celler med tal och datum påverkas inte.
    const workbook = XLSX.read(buf, { type: 'array', cellDates: true, raw: true });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    // defval:'' så saknade celler blir tom sträng, inte `undefined` (skulle
    // annars tysta bort kolumner helt på rader där just den cellen är tom).
    // raw:false formaterar datum/tal enligt cellens eget format istället
    // för Excels interna serienummer.
    // header:1 ger raderna som listor, så att rubrikraden kan hittas även
    // när banken lagt kontouppgifter överst (tableFromGrid).
    // raw:true: datumceller kommer som Date (cellDates) och belopp som tal,
    // i stället för cellens visningsformat ("9/3/26" går inte att tolka).
    const grid: unknown[] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true, blankrows: false });
    return { ...tableFromGrid(grid), errors: [] };
  }
  const text = decodeBankCsvText(buf);
  return parseDelimited(text);
}

// ── Kolumnmappning: gissa, men lita aldrig blint ─────────────────────────
// Både svenska OCH engelska kolumnnamn. Svenska banker exporterar inte alltid
// på svenska: samma bank kan ge "Bokföringsdag" i det svenska gränssnittet och
// "booking_date" i det engelska, och de nyare app-bankerna (samt varje
// utländskt konto ett svenskt bolag råkar ha) exporterar i praktiken alltid
// engelska rubriker. Matchningen är dessutom substrängbaserad (se `pick`
// nedan), så "booking_date" fångas redan av "date" — posterna här är de som
// INTE gör det: ord som saknar sin svenska motsvarighet helt.
//
// Ordningen i varje lista är prioritetsordning: den första posten som
// förekommer i filen vinner. Därför står de mest specifika först — "bokfört
// saldo" före "saldo", "transaction date" före "date" — annars kan en bredare
// term råka fånga fel kolumn i en fil som har båda.
const HEADER_DICTIONARY: Record<'date' | 'description' | 'amount' | 'debit' | 'credit' | 'balance' | 'reference', string[]> = {
  date: [
    'bokföringsdag', 'reskontradatum', 'transaktionsdag', 'transaktionsdatum', 'valutadag', 'datum', 'bokfört',
    'booking date', 'booking_date', 'transaction date', 'transaction_date',
    'value date', 'value_date', 'posting date', 'posted', 'date',
  ],
  description: [
    'text', 'beskrivning', 'specifikation', 'meddelande', 'transaktion', 'rubrik', 'motpart',
    'description', 'narrative', 'details', 'payee', 'merchant', 'counterparty', 'memo', 'title',
  ],
  amount: ['belopp', 'summa', 'transaktionsbelopp', 'amount', 'value', 'transaction amount'],
  debit: ['uttag', 'debet', 'debit', 'withdrawal', 'money out', 'paid out', 'outflow'],
  credit: ['insättning', 'kredit', 'credit', 'deposit', 'money in', 'paid in', 'inflow'],
  balance: ['bokfört saldo', 'saldo', 'balance after', 'balance_after', 'running balance', 'closing balance', 'balance'],
  reference: ['referens', 'ocr', 'meddelande till mottagaren', 'reference', 'message', 'note', 'notes'],
};

// Understreck och bindestreck blir mellanslag: "booking_date",
// "booking-date" och "Booking Date" är samma kolumn för alla praktiska
// syften, och ordlistan ovan ska inte behöva lista varje skrivsätt.
function normalizeHeader(h: unknown): string {
  return (h ?? '').toString().trim().toLowerCase().replace(/[.:]/g, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

export function fingerprintHeaders(headers: unknown[] | null | undefined): string {
  return (headers || []).map(normalizeHeader).filter(Boolean).join('|');
}

export function guessColumnMapping(headers: string[] | null | undefined): ColumnMapping {
  const norm = (headers || []).map(normalizeHeader);
  const pick = (candidates: string[]): string => {
    for (const cand of candidates) {
      const idx = norm.findIndex(h => h === cand || h.includes(cand));
      if (idx !== -1) return headers![idx];
    }
    return '';
  };
  const amountColumn = pick(HEADER_DICTIONARY.amount);
  const debitColumn = pick(HEADER_DICTIONARY.debit);
  const creditColumn = pick(HEADER_DICTIONARY.credit);
  return {
    date: pick(HEADER_DICTIONARY.date),
    description: pick(HEADER_DICTIONARY.description),
    // 'single' = en signerad beloppskolumn, 'split' = separata
    // uttag/insättning-kolumner (båda positiva tal).
    amountMode: amountColumn ? 'single' : (debitColumn || creditColumn ? 'split' : 'single'),
    amountColumn,
    debitColumn,
    creditColumn,
    balanceColumn: pick(HEADER_DICTIONARY.balance),
    referenceColumn: pick(HEADER_DICTIONARY.reference),
    // Manuell brytare i UI:t för banker med omvänd teckenkonvention
    // (t.ex. uttag som positiva tal i en enda kolumn) — vi kan inte gissa
    // detta tillförlitligt, användaren ser det i förhandsgranskningen.
    invertSign: false,
  };
}

// ── Belopp- och datumnormalisering ───────────────────────────────────────
export function parseAmount(raw: unknown): number {
  if (raw === null || raw === undefined || raw === '') return 0;
  if (typeof raw === 'number') return raw;
  let s = String(raw).trim().replace(/\s/g, '').replace(/kr$/i, '');
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    // Båda förekommer: den SISTA är decimaltecknet, resten tusentals-
    // avgränsare (täcker både "1.234,56" och "1,234.56").
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    s = s.replace(',', '.');
  }
  const n = parseFloat(s);
  return Number.isNaN(n) ? 0 : n;
}

export function parseFlexibleDate(raw: unknown): string {
  if (!raw) return '';
  // Lokal tid, inte toISOString: en Excel-dag kl. 00:00 svensk tid är
  // dagen innan i UTC och hade annars hamnat ett dygn fel.
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${raw.getFullYear()}-${p(raw.getMonth() + 1)}-${p(raw.getDate())}`;
  }
  const s = String(raw).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{4})\/(\d{2})\/(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  // DD/MM/YYYY eller DD.MM.YYYY — svensk/europeisk dagordning antas när
  // formatet inte redan är ISO (svenska banker exporterar i praktiken
  // nästan alltid YYYY-MM-DD, det här är bara en fallback).
  m = /^(\d{2})[/.-](\d{2})[/.-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return '';
}

// ── Normalisering: rå tolkade rader → bankTransactions-formade rader ────
export function normalizeRows(rawRows: RawRow[] | null | undefined, mapping: ColumnMapping): { rows: NormalizedRow[]; errors: RowError[] } {
  const rows: NormalizedRow[] = [];
  const errors: RowError[] = [];
  (rawRows || []).forEach((row, i) => {
    const date = parseFlexibleDate(row[mapping.date]);
    const description = (row[mapping.description] ?? '').toString().trim();
    let amount: number;
    if (mapping.amountMode === 'split') {
      const debit = parseAmount(row[mapping.debitColumn]);
      const credit = parseAmount(row[mapping.creditColumn]);
      amount = credit - Math.abs(debit);
    } else {
      amount = parseAmount(row[mapping.amountColumn]);
    }
    if (mapping.invertSign) amount = -amount;
    amount = Math.round(amount * 100) / 100;

    if (!date) { errors.push({ rowIndex: i, raw: row, reason: 'Kunde inte tolka datum' }); return; }

    // Flaggar en rad utan NÅGON beloppskälla (kolumnen lämnad omappad,
    // eller den mappade cellen faktiskt tom) — oavsett läge. Bugfix: det
    // gamla villkoret kollade bara detta i 'single'-läge, så en rad i
    // 'split'-läge med både uttag/insättning omappade eller tomma fick
    // amount=0 (0-0) och importerades TYST som en riktig transaktion på
    // 0 kr istället för att flaggas — ingen kastad fel, ingen synlig
    // varning i förhandsgranskningen. En riktigt tolkad, meningsfull
    // rad som råkar bli exakt 0 kr (t.ex. fel kolumn mappad mot text)
    // slinker fortfarande igenom här, men fångas då istället visuellt i
    // förhandsgranskningssteget (alla rader visas innan commit).
    const amountSources = mapping.amountMode === 'split'
      ? [row[mapping.debitColumn], row[mapping.creditColumn]]
      : [row[mapping.amountColumn]];
    const hasAmountInput = amountSources.some(v => String(v ?? '').trim() !== '');
    if (!hasAmountInput) {
      errors.push({ rowIndex: i, raw: row, reason: 'Kunde inte tolka belopp' });
      return;
    }

    rows.push({
      date,
      description,
      amount,
      balance: mapping.balanceColumn ? parseAmount(row[mapping.balanceColumn]) : undefined,
      reference: mapping.referenceColumn ? ((row[mapping.referenceColumn] ?? '').toString().trim() || undefined) : undefined,
      rawRow: row,
    });
  });
  return { rows, errors };
}

// ── Dedup: gör omimport av en överlappande period säker/idempotent ──────
// `accountId` MÅSTE vara med i nyckeln (flera bankkonton, kundönskemål) —
// annars skulle samma datum/belopp/beskrivning på TVÅ olika konton (fullt
// normalt: en kund som betalar samma summa till både företagskontot och en
// separat sparbuffert samma dag) tolkas som en dubblett och tyst hoppas
// över på det andra kontot.
function rowKey(r: { date?: string; amount?: number; description?: string }, accountId: string | null | undefined): string { return `${accountId || 'default'}|${r.date}|${r.amount}|${r.description}`; }

export function dedupeAgainstExisting<R extends { date?: string; amount?: number; description?: string }>(newRows: R[] | null | undefined, existingBankTransactions: Array<{ accountId?: string | null; date?: string; amount?: number; description?: string }> | null | undefined, accountId: string | null | undefined): { toImport: R[]; alreadyImported: R[] } {
  // Jämför bara mot transaktioner på SAMMA konto — en transaktion på ett
  // annat konto ska aldrig kunna blockera en riktig import här.
  const relevant = (existingBankTransactions || []).filter(t => (t.accountId || 'default') === (accountId || 'default'));
  const seen = new Set(relevant.map(t => rowKey(t, t.accountId)));
  const toImport: R[] = [];
  const alreadyImported: R[] = [];
  (newRows || []).forEach(r => {
    const key = rowKey(r, accountId);
    if (seen.has(key)) { alreadyImported.push(r); return; }
    seen.add(key); // skydd mot dubbletter INOM samma fil också
    toImport.push(r);
  });
  return { toImport, alreadyImported };
}

export function buildBankTransactionRecords(rows: NormalizedRow[] | null | undefined, importBatchId: string, accountId?: string | null): BankTransactionRecord[] {
  const createdAt = new Date().toISOString();
  return (rows || []).map((r, i) => ({
    id: `btx_${Date.now()}_${i}`,
    importBatchId,
    // Odefinierad `accountId` (feature aldrig använd) betyder "det
    // syntetiserade default-kontot" — se ACCOUNT-hanteringen i Bank.jsx.
    // Sparas bara explicit när det FAKTISKT är ett riktigt, namngivet
    // konto, så gamla/enkla företag aldrig får ett onödigt fält.
    ...(accountId && accountId !== 'default' ? { accountId } : {}),
    date: r.date,
    description: r.description,
    amount: r.amount,
    balance: r.balance,
    reference: r.reference,
    rawRow: r.rawRow,
    status: 'unmatched' as const,
    createdAt,
  }));
}

// ── Matchningsförslag mot obetalda fakturor ──────────────────────────────
// Poängbaserad "bästa gissning" — visas alltid som ett FÖRSLAG att
// bekräfta i Bank.jsx, aldrig auto-bokat utan klick.
const AMOUNT_TOLERANCE = 1; // kr, avrundningsmarginal

// Det kunden har kvar att betala: med radrabatt och minus ROT/RUT-avdraget
// (som Skatteverket betalar). Samma funktion som Bank.jsx:s kandidatlista,
// så att förslaget och listan aldrig räknar olika.
export function invoiceRemaining(inv: unknown): number {
  return invoiceCustomerRemaining(inv);
}

function daysBetween(a: string | undefined, b: string | undefined): number {
  if (!a || !b) return 30;
  return Math.abs((new Date(a).getTime() - new Date(b).getTime()) / 86400000);
}

// Kundfakturor saknar ett dedikerat OCR-/betalningsreferensfält (bara
// fritextfält som ourRef/theirRef) — matchningen här är därför svagare
// (belopp + datumnärhet + kundnamn-i-text) än för leverantörsfakturor.
export function suggestInvoiceMatch<I extends MatchableInvoice>(bankRow: MatchBankRow | null | undefined, invoices: I[] | null | undefined, contacts: Array<{ id?: string; name?: string }> | null | undefined): I | null {
  if (!bankRow || bankRow.amount <= 0) return null;
  let best = null;
  let bestScore = -Infinity;
  (invoices || []).forEach(inv => {
    if (inv.status === 'paid' || inv.status === 'draft') return;
    const remaining = invoiceRemaining(inv);
    if (remaining <= 0) return;
    const amountDiff = Math.abs(remaining - bankRow.amount);
    if (amountDiff > AMOUNT_TOLERANCE) return;
    let score = 100 - amountDiff - Math.min(30, daysBetween(bankRow.date, inv.dueDate));
    const customer = (contacts || []).find(c => c.id === inv.customerId);
    const firstName = customer?.name?.trim().split(' ')[0]?.toLowerCase();
    if (firstName && bankRow.description?.toLowerCase().includes(firstName)) score += 20;
    if (inv.invoiceNumber && bankRow.description?.includes(String(inv.invoiceNumber))) score += 30;
    if (score > bestScore) { bestScore = score; best = inv; }
  });
  return best;
}

// Leverantörsfakturor HAR ett riktigt OCR-/betalningsreferensfält
// (ocrNumber) — starkaste matchningssignalen när den finns i bankradens
// referens/text. `paidByOwnerPrivately`-fakturor utesluts (ingen riktig
// utgående banktransaktion att matcha mot — skulden ligger redan mot 2018).
export function suggestSupplierInvoiceMatch<E extends MatchableExpense>(bankRow: MatchBankRow | null | undefined, expenses: E[] | null | undefined): E | null {
  if (!bankRow || bankRow.amount >= 0) return null;
  const outAmount = Math.abs(bankRow.amount);
  let best = null;
  let bestScore = -Infinity;
  (expenses || []).forEach(inv => {
    if (inv.type !== 'supplier_invoice' || inv.status === 'paid' || inv.paidByOwnerPrivately) return;
    const amountDiff = Math.abs((inv.amount || 0) - outAmount);
    if (amountDiff > AMOUNT_TOLERANCE) return;
    let score = 100 - amountDiff - Math.min(30, daysBetween(bankRow.date, inv.dueDate));
    if (inv.ocrNumber && bankRow.reference?.includes(inv.ocrNumber)) score += 50;
    else if (inv.ocrNumber && bankRow.description?.includes(inv.ocrNumber)) score += 40;
    if (score > bestScore) { bestScore = score; best = inv; }
  });
  return best;
}
