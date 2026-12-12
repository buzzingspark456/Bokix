import type { Trip } from './perDiem';
import type { Employee } from '../types/domain';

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
  id?: string;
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

/** Bilens uppgifter för bilförmånen (utils/carBenefit.ts), som de skrivs in. */
export interface CarInput { price?: number | string; extras?: number | string; tax?: number | string; fuel?: string }

/** En lönerad i lönekörningen: lönearten, antal och à-pris (text medan de skrivs). */
export interface RunPayLine {
  id: string;
  payTypeId: string;
  quantity: number | string;
  rate: number | string;
  note?: string;
  /** Utlägget raden ersätter (Underlag, Vem betalade → en anställd). */
  expenseId?: string;
  car?: CarInput;
  /** Resan för traktamentet (utils/perDiem.ts). */
  trip?: Trip;
  [key: string]: unknown;
}

/** En anställds rad i en lönekörning, som den sparas. */
export type RunRow = PayrollRunRow & {
  employeeId: string;
  employeeSnapshot: EmployeeSnapshot & Employee;
  lines?: RunPayLine[];
  hoursWorked?: number | string;
  included?: boolean;
  payslipSentAt?: string | null;
  /** Engångsskatt i procent, ifylld för hand (engångsbelopp på lönebeskedet). */
  oneTimeTaxPercent?: number | string;
  /** Vilken version av avgiftsreglerna raden räknades med (FEE_RULES_VERSION). */
  feeRules?: number;
};

/** En lönekörning (data.payrollRuns). completedSteps: 'calculated', 'booked', 'agi', 'paid' … */
export interface PayrollRun {
  id: string;
  period: string;
  payDate?: string;
  completedSteps: string[];
  rows: RunRow[];
  payslipMessage?: string;
  paidAt?: string;
  /** Hur lönen betalades: 'bank', 'card' eller 'manual'. */
  paymentMethod?: string;
  [key: string]: unknown;
}

/** Ett utlägg som ska ersättas via lönen (ett kvitto betalt av en anställd). */
export interface Outlay { id: string; paidByEmployeeId?: string; amount?: number | string; supplier?: string; date?: string; [key: string]: unknown }
