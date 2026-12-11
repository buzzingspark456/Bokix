// Kontroll vid typkontrollen (npm run typecheck), ingen kod i appen: de
// gemensamma typerna i domain.ts ska alltid gå att skicka till funktionerna i
// utils, som ofta tar en smalare typ med bara de fält de läser. Säger
// typkontrollen nej här har en av dem glidit isär: rätta typen så att den
// beskriver datan som den faktiskt ser ut.
import type { Verification, Invoice, Contact, CompanySettings, CompanyData } from './domain';
import type { MatchableInvoice } from '../utils/bankImport';
import type { LearnVerification } from '../utils/bankLearning';
import type { MatchInvoice } from '../utils/bankMatching';
import type { CheckVerification, CheckInvoice } from '../utils/bookkeepingCheck';
import type { TotalsInvoice } from '../utils/contactTotals';
import type { CreditInvoice } from '../utils/creditNotes';
import type { ExportVerification } from '../utils/excelExport';
import type { FosCompany, FosContact } from '../utils/fosRequest';
import type { ImportVerification } from '../utils/importedSalesReconcile';
import type { PayrollCompany } from '../utils/payrollTypes';
import type { HistoryVerification } from '../utils/receiptHistory';
import type { RecVerification } from '../utils/reconciliation';
import type { ReportInvoice } from '../utils/reportCalculations';
import type { LedgerVerification, LedgerInvoice, LedgerContact } from '../utils/reportLedgers';
import type { RotRutInvoice, RotRutContact } from '../utils/rotRutRequest';
import type { SieVerification } from '../utils/sieAttachments';
import type { SieCompany } from '../utils/sieExport';
import type { SieTaggedVerification } from '../utils/sieImportBatches';
import type { SieOpeningVerification } from '../utils/sieOpeningReconcile';
import type { SkvVerification } from '../utils/skattekontoImport';
import type { SruCompany } from '../utils/sruExport';
import type { PayableInvoice, PaymentCompany } from '../utils/supplierPaymentFile';
import type { EskdCompany } from '../utils/vatDeclarationExport';
import type { WsVerification } from '../utils/worksheet';
import type { FeatureCompanyData } from '../utils/optionalFeatures';
import type { CompanyAddressFields } from '../utils/companyAddress';

/** Godtas bara om Wide går att skicka där Narrow väntas. */
type Accepts<Narrow, Wide extends Narrow> = [Narrow, Wide];

export type DomainChecks = [
  Accepts<MatchableInvoice, Invoice>,
  Accepts<LearnVerification, Verification>,
  Accepts<MatchInvoice, Invoice>,
  Accepts<CheckVerification, Verification>,
  Accepts<CheckInvoice, Invoice>,
  Accepts<TotalsInvoice, Invoice>,
  Accepts<CreditInvoice, Invoice>,
  Accepts<ExportVerification, Verification>,
  Accepts<FosCompany, CompanySettings>,
  Accepts<FosContact, Contact>,
  Accepts<ImportVerification, Verification>,
  Accepts<PayrollCompany, CompanySettings>,
  Accepts<HistoryVerification, Verification>,
  Accepts<RecVerification, Verification>,
  Accepts<ReportInvoice, Invoice>,
  Accepts<LedgerVerification, Verification>,
  Accepts<LedgerInvoice, Invoice>,
  Accepts<LedgerContact, Contact>,
  Accepts<RotRutInvoice, Invoice>,
  Accepts<RotRutContact, Contact>,
  Accepts<SieVerification, Verification>,
  Accepts<SieCompany, CompanySettings>,
  Accepts<SieTaggedVerification, Verification>,
  Accepts<SieOpeningVerification, Verification>,
  Accepts<SkvVerification, Verification>,
  Accepts<SruCompany, CompanySettings>,
  Accepts<PayableInvoice, Invoice>,
  Accepts<PaymentCompany, CompanySettings>,
  Accepts<EskdCompany, CompanySettings>,
  Accepts<WsVerification, Verification>,
  Accepts<FeatureCompanyData, CompanyData>,
  Accepts<CompanyAddressFields, CompanySettings>,
];

// Undantag: vatCalculation.ts VatVerification kräver datum och konto på varje
// rad (momsberäkningen slår upp kontot i tabeller). En rad utan konto träffar
// inget där och räknas inte, så det fungerar med riktig data, men typen är
// strängare än datan. Rättas när momsfilerna ändras nästa gång.
