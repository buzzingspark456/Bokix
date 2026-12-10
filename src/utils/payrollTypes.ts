// Gemensamma typer för lönekörningen (2026-12-10). Bara typer, ingen kod:
// allt här försvinner vid bygget. Fälten följer det payrollCalculation.js
// (computeEmployeePayroll, summarizePayrollRun) faktiskt returnerar; bara
// de fält som TypeScript-filerna läser är med, resten släpps igenom.

/** En rad i lönespecifikationen (lön, förmån, skattefri ersättning, nettoavdrag ...). */
export interface PayLine {
  kind?: string;
  payTypeId?: string;
  account?: string;
  amount: number;
  [key: string]: unknown;
}

/** Anställdas uppgifter som de sparades i lönekörningen. */
export interface EmployeeSnapshot {
  firstName?: string;
  lastName?: string;
  ssn?: string;
  salaryForm?: string;
  [key: string]: unknown;
}

/** En rad i lönekörningen (en anställd). */
export interface PayrollRunRow {
  employeeId?: string;
  employeeSnapshot?: EmployeeSnapshot;
  /** Äldre körningar: nettoavdraget som en ren siffra. */
  netDeduction?: number | string;
  [key: string]: unknown;
}

/** Det computeEmployeePayroll räknar fram för en anställd (hela kronor). */
export interface ComputedPayroll {
  gross: number;
  taxableIncome?: number;
  tax: number;
  net: number;
  employerFee: number;
  taxFree?: number;
  benefits?: number;
  payLines?: PayLine[];
  fTax?: boolean;
  iban?: string;
  bic?: string;
  [key: string]: unknown;
}

export interface ComputedRow {
  row: PayrollRunRow;
  computed: ComputedPayroll;
}

/** Summan av en lönekörning (summarizePayrollRun). */
export interface PayrollTotals {
  gross: number;
  tax: number;
  net: number;
  employerFee: number;
  taxFree?: number;
  vacationProvision?: number;
  vacationFee?: number;
  vacationUsed?: number;
  vacationUsedFee?: number;
  [key: string]: unknown;
}

/** Företagsuppgifterna lönefilerna läser. */
export interface PayrollCompany {
  name?: string;
  orgNr?: string;
  phone?: string;
  email?: string;
  iban?: string;
  bic?: string;
  [key: string]: unknown;
}

/** En bokföringsrad som lönekoden skapar. */
export interface PayrollBookingRow {
  account: string;
  description?: string;
  debet: number;
  kredit: number;
}
