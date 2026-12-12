// Bokix gemensamma datatyper (TypeScript steg 5, 2026-12-11).
//
// Så här ser posterna ut som de sparas i företagets listor
// (user_data.state.companies.<id> och skuggkopian i company_records, se
// utils/companyTables.js). Bara typer, ingen kod: allt här försvinner vid
// bygget.
//
// Datan har vuxit i flera år och äldre poster kan ha fler eller färre fält,
// så varje typ har en öppen ände ([key: string]: unknown) och nästan alla fält
// är valfria. Funktioner i utils tar ofta en smalare typ ("det här behöver
// jag"); src/types/domain.checks.ts kontrollerar att typerna här alltid går
// att skicka till dem.
//
// Fältnamn som har funnits länge och används brett står med. Nya fält läggs
// till här när de skapas.

/** Värden som är kända, men andra strängar godtas (äldre data). */
type Known<T extends string> = T | (string & {});

// ── Verifikationer ─────────────────────────────────────────────────────────

/**
 * En rad i en verifikation. Belopp kan vara tal eller strängar (manuellt
 * inmatade rader), och äldre rader har debit/credit i stället för
 * debet/kredit (se utils/verificationAmounts.ts).
 */
export interface VerificationRow {
  account?: string;
  debet?: number | string;
  kredit?: number | string;
  debit?: number | string;
  credit?: number | string;
  description?: string;
  costCenter?: string;
  projectId?: string;
  [key: string]: unknown;
}

/** 'booked' = bokförd och låst, 'draft' = utkast. */
export type VerificationStatus = Known<'booked' | 'draft'>;

/**
 * En verifikation. `source` säger vad som skapade den ('invoice',
 * 'invoice_payment', 'expense', 'stripe_ledger', 'sie_import' …) och saknas
 * på manuella verifikationer; `sourceId` är id:t på posten den hör till.
 * Serie och nummer sätts när den sparas (utils/verificationNumbering.js).
 */
export interface Verification {
  id?: string;
  number?: string | number;
  series?: string;
  date?: string;
  description?: string;
  status?: VerificationStatus;
  source?: string;
  sourceId?: string;
  /** Stripe-händelsen, så att samma händelse bara bokförs en gång. */
  eventId?: string;
  rows?: VerificationRow[];
  attachmentUrl?: string;
  attachments?: unknown[];
  documentIds?: unknown[];
  createdAt?: string;
  [key: string]: unknown;
}

// ── Fakturor, offerter och leverantörsfakturor ─────────────────────────────

/** En rad på en faktura eller offert. Belopp kan vara strängar från formuläret. */
export interface InvoiceRow {
  id?: string;
  description?: string;
  qty?: number | string;
  unit?: string;
  unitPrice?: number | string;
  discount?: number | string;
  vatRate?: number | string;
  account?: string;
  articleNumber?: string;
  rotRutLabor?: boolean;
  [key: string]: unknown;
}

export type InvoiceType = Known<'invoice' | 'quote' | 'supplier_invoice'>;
export type InvoiceStatus = Known<'draft' | 'sent' | 'unpaid' | 'paid'>;

/**
 * En kundfaktura (type 'invoice'), offert ('quote') eller leverantörsfaktura
 * ('supplier_invoice'). En kreditfaktura har `creditFor` = id:t på fakturan
 * den krediterar.
 */
export interface Invoice {
  id?: string;
  type?: InvoiceType;
  status?: InvoiceStatus;
  invoiceNumber?: string;
  date?: string;
  dueDate?: string;
  deliveryDate?: string;
  customerId?: string;
  customerName?: string;
  customerEmail?: string;
  customerAddress?: string;
  customerOrgNr?: string;
  supplierId?: string;
  ourRef?: string;
  theirRef?: string;
  rows?: InvoiceRow[];
  amount?: number | string;
  vatAmount?: number | string;
  currency?: string;
  fxRate?: number | string;
  priceInclVat?: boolean;
  reverseCharge?: boolean | unknown;
  ocrNumber?: string;
  terms?: string | number;
  paidDate?: string;
  paidAmount?: number | string;
  paidVia?: string;
  creditFor?: string;
  creditedAmount?: number;
  projectId?: string;
  costCenter?: string;
  orderId?: string;
  orderNumber?: string | number;
  quoteId?: string;
  quoteNumber?: string | number;
  rotRutType?: string;
  rotRutStatus?: string;
  /** Texter på dokumentet (fakturan, offerten). */
  note?: string;
  otherTerms?: string;
  notIncluded?: string;
  deliveryDescription?: string;
  deliveryTerms?: string;
  /** ROT/RUT: var och när arbetet utfördes. */
  workStartDate?: string;
  workEndDate?: string;
  workLocation?: string;
  isDemo?: boolean;
  [key: string]: unknown;
}

// ── Kunder och leverantörer ────────────────────────────────────────────────

export type ContactType = Known<'customer' | 'supplier'>;

/** En kund eller leverantör i Kunder och leverantörer. */
export interface Contact {
  id?: string;
  type?: ContactType;
  /** 'se_company', 'se_private', 'eu_company' … (utils/foreignSales.ts). */
  customerType?: string;
  name?: string;
  orgNr?: string;
  vatNumber?: string;
  customerNumber?: string | number;
  supplierNumber?: string | number;
  email?: string;
  phone?: string;
  contactPerson?: string;
  address?: string;
  postalCode?: string;
  city?: string;
  country?: string;
  paymentTerms?: number | string;
  active?: boolean;
  [key: string]: unknown;
}

// ── Artiklar ───────────────────────────────────────────────────────────────

/** En artikel i artikelregistret. type 'vara' eller 'tjanst'. */
export interface Article {
  id?: string;
  articleNumber?: string;
  description?: string;
  type?: string;
  unit?: string;
  unitPrice?: number | string;
  purchasePrice?: number | string;
  vatRate?: number | string;
  account?: string;
  supplier?: string;
  ean?: string;
  location?: string;
  [key: string]: unknown;
}

// ── Anställda ──────────────────────────────────────────────────────────────

/**
 * En anställd (Anställda och lön). Belopp och tal kan vara text från
 * formuläret; lönekörningen räknar om dem (utils/payrollCalculation.js).
 */
export interface Employee {
  id?: string;
  firstName?: string;
  lastName?: string;
  ssn?: string;
  email?: string;
  phone?: string;
  address?: string;
  postalCode?: string;
  city?: string;
  /** 'anstalld', 'tidsbegransad' … (payrollConfig EMPLOYMENT_TYPES). */
  employmentType?: string;
  startDate?: string;
  endDate?: string;
  employmentRate?: number | string;
  hoursPerWeek?: number | string;
  daysPerWeek?: number | string;
  /** 'manadslon' eller 'timlon'. */
  salaryForm?: string;
  monthlySalary?: number | string;
  hourlyRate?: number | string;
  taxForm?: string;
  secondaryIncome?: boolean;
  municipality?: string;
  taxTableMode?: string;
  taxTable?: { tabellnr?: string | number; kolumn?: number | string; year?: number | string };
  /** Hämtat via Fråga om skatteavdrag (utils/fosRequest.ts). */
  taxFetchedAt?: string;
  taxAdjustment?: { percent: number; from: string; to: string } | null;
  vacationRule?: string;
  vacationDays?: number | string;
  savedVacationDays?: number | string;
  costCenter?: string;
  projectId?: string;
  clearingNumber?: string;
  accountNumber?: string;
  iban?: string;
  bic?: string;
  active?: boolean;
  [key: string]: unknown;
}

/** En sparad post: alltid med id (nya poster får sitt id när de sparas). */
export type Saved<T> = T & { id: string };

// ── Kontoplan ──────────────────────────────────────────────────────────────

/** Ett konto i företagets kontoplan (BAS). */
export interface Account {
  code: string;
  name?: string;
  active?: boolean;
  [key: string]: unknown;
}

// ── Företaget ──────────────────────────────────────────────────────────────

/**
 * Företagets inställningar och uppgifter (fältet `company` på företaget).
 * Här ligger också företagets mindre listor: periodiseringar,
 * anläggningstillgångar, lån, lagerrörelser m.m.
 */
export interface CompanySettings {
  id?: string;
  name?: string;
  orgNr?: string;
  vatNr?: string;
  legalForm?: string;
  email?: string;
  phone?: string;
  address?: string;
  postalCode?: string;
  city?: string;
  bankgiro?: string;
  plusgiro?: string;
  iban?: string;
  bic?: string;
  fSkatt?: boolean;
  vatRegistered?: boolean;
  vatPeriod?: string;
  /** Räkenskapsårets start och slut ('MM-DD' eller datum, se utils/fiscalYear.ts). */
  fiscalYear?: unknown;
  firstFiscalYear?: { start?: string; end?: string } | null;
  lockedFiscalYears?: unknown[];
  paymentTermsDays?: number | string;
  logoUrl?: string;
  invoiceDisplayName?: string;
  /** Fakturans mall och utseende (InvoiceDocument). */
  invoiceTemplateId?: string;
  invoiceAccentColor?: string;
  invoiceLogoSize?: string;
  invoiceLogoPosition?: string;
  invoiceLogoPlate?: boolean;
  invoiceShowCompanyName?: boolean;
  invoiceFooterText?: string;
  /** false döljer bankgiro och IBAN på fakturan. */
  showPaymentDetailsOnInvoice?: boolean;
  verificationSeriesNames?: Record<string, string>;
  verificationSeriesFloor?: Record<string, number>;
  features?: Record<string, unknown> | null;
  accruals?: unknown[] | null;
  fixedAssets?: unknown[] | null;
  loans?: unknown[] | null;
  partners?: unknown[] | null;
  stockMovements?: unknown[] | null;
  isUf?: boolean;
  /** När varje rapport senast öppnades: rapport-id → ISO-tid. */
  reportLastOpened?: Record<string, string>;
  /** Rapportdiagrammens färger per roll (income/cost/profit) och beloppsenhet ('auto', 'tkr', 'kr'). */
  reportDisplay?: { colors?: Partial<Record<'income' | 'cost' | 'profit', string>>; unit?: 'auto' | 'tkr' | 'kr' };
  [key: string]: unknown;
}

/**
 * setCompanyInfo i App.jsx: ett nytt företag, eller en funktion som får det
 * senaste läget och returnerar nästa. C är den del av företaget sidan rör.
 */
export type SetCompany<C = CompanySettings> = (next: C | ((prev: C) => C)) => void;

/**
 * Ett helt företag som appen har det i minnet: inställningarna under
 * `company` och en lista per sorts post (utils/companyTables.js RECORD_KINDS).
 */
export interface CompanyData {
  company?: CompanySettings | null;
  accounts?: Account[] | null;
  verifications?: Verification[] | null;
  invoices?: Invoice[] | null;
  quotes?: Invoice[] | null;
  expenses?: unknown[] | null;
  supplierInvoices?: Invoice[] | null;
  contacts?: Contact[] | null;
  articles?: Article[] | null;
  projects?: unknown[] | null;
  timeEntries?: unknown[] | null;
  billableTimeEntries?: unknown[] | null;
  employees?: Employee[] | null;
  payrollRuns?: unknown[] | null;
  agiReports?: unknown[] | null;
  bankTransactions?: unknown[] | null;
  documents?: unknown[] | null;
  [key: string]: unknown;
}
