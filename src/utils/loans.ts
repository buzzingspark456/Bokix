// Lån (2026-11-28): ett register över företagets lån med ränta och
// amortering, och månadens betalning bokförd med ett klick:
//   debet räntekonto (8410) = ränta, debet lånekonto (2350) = amortering,
//   kredit bankkonto (1930) = summan.
// Räntan räknas på kvarvarande skuld × årsränta / 12. Bankens verkliga ränta
// kan skilja några kronor; verifikationen går att ändra innan den bokförs.
// När lånet tas emot bokförs debet 1930, kredit 2350.
import { lockedPeriodFor } from './fiscalYear';
import type { FiscalYearLock } from './fiscalYear';
import type { Verification, NewRow, NewVerification } from './ledgerTypes';

/** Ett lån. Belopp kan vara strängar från formuläret. */
export interface Loan {
  id?: string | number;
  lender?: string;
  principal?: unknown;
  monthlyAmortization?: unknown;
  interestRate?: unknown;
  startDate?: string;
  paymentDay?: unknown;
  closedAt?: unknown;
  loanAccount?: string;
  interestAccount?: string;
  bankAccount?: string;
  [key: string]: unknown;
}
export interface LoanRow { month: string; date: string; interest: number; amortization: number; total: number; remaining: number }

const round2 = (n: unknown): number => Math.round((Number(n) || 0) * 100) / 100;
const pad = (n: number): string => String(n).padStart(2, '0');
const addMonths = (ym: string, k: number): string => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`; };
const lastDay = (ym: string): number => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const paymentDate = (ym: string, day: unknown): string => `${ym}-${pad(Math.min(Math.max(1, Number(day) || 25), lastDay(ym)))}`;

export const LOAN_DEFAULTS = { loanAccount: '2350', interestAccount: '8410', bankAccount: '1930', paymentDay: 25 };

/** Betalplan från månaden efter starten tills skulden är betald (högst 50 år). */
export function loanSchedule(loan: Loan | null | undefined): LoanRow[] {
  const principal = round2(loan?.principal);
  const amort = round2(loan?.monthlyAmortization);
  const rate = (Number(loan?.interestRate) || 0) / 100;
  if (!loan?.startDate || !(principal > 0)) return [];
  const rows: LoanRow[] = [];
  let remaining = principal;
  let month = addMonths(loan.startDate.slice(0, 7), 1);
  for (let i = 0; i < 600 && remaining > 0.004; i++) {
    const interest = round2(remaining * rate / 12);
    const amortization = amort > 0 ? round2(Math.min(amort, remaining)) : 0;
    remaining = round2(remaining - amortization);
    rows.push({ month, date: paymentDate(month, loan.paymentDay), interest, amortization, total: round2(interest + amortization), remaining });
    if (!(amort > 0) && i >= 11) break; // amorteringsfritt: visa ett år
    month = addMonths(month, 1);
  }
  return rows;
}

/** Bokförda lånebetalningar: Set med `${lånId}_${månad}`. */
function bookedSet(verifications: Verification[] | null | undefined): Set<string> {
  return new Set((verifications || []).filter(v => v.source === 'loan_payment' && v.sourceId).map(v => v.sourceId!.replace(/^loan_/, '')));
}

/** Kvarvarande skuld efter de betalningar som bokförts. */
export function loanBalance(loan: Loan, verifications: Verification[] | null | undefined): number {
  const booked = bookedSet(verifications);
  const paid = loanSchedule(loan).filter(r => booked.has(`${loan.id}_${r.month}`)).reduce((s, r) => s + r.amortization, 0);
  return round2(round2(loan?.principal) - paid);
}

/** Betalningar som borde vara bokförda till och med `untilMonth`, utom låsta år. */
export function pendingLoanPayments(loans: Loan[] | null | undefined, verifications: Verification[] | null | undefined, untilMonth: string, lockedFiscalYears: Record<string, FiscalYearLock> | null = null): { items: Array<{ loan: Loan; row: LoanRow }>; blockedByLock: number; total: number } {
  const booked = bookedSet(verifications);
  const out: Array<{ loan: Loan; row: LoanRow }> = [];
  let blockedByLock = 0;
  (loans || []).filter(l => !l.closedAt).forEach(loan => {
    loanSchedule(loan).filter(r => r.month <= untilMonth).forEach(r => {
      if (booked.has(`${loan.id}_${r.month}`)) return;
      if (lockedFiscalYears && lockedPeriodFor(r.date, lockedFiscalYears)) { blockedByLock += 1; return; }
      out.push({ loan, row: r });
    });
  });
  return { items: out.sort((a, b) => a.row.date.localeCompare(b.row.date)), blockedByLock, total: round2(out.reduce((s, i) => s + i.row.total, 0)) };
}

export function buildLoanPaymentVerification(loan: Loan, row: LoanRow): NewVerification {
  const c = { ...LOAN_DEFAULTS, ...loan };
  const rows: NewRow[] = [];
  if (row.interest > 0) rows.push({ account: c.interestAccount, debet: row.interest, kredit: 0 });
  if (row.amortization > 0) rows.push({ account: c.loanAccount, debet: row.amortization, kredit: 0 });
  rows.push({ account: c.bankAccount, debet: 0, kredit: row.total });
  return { date: row.date, description: `Lån ${loan.lender || ''} ${row.month}: ränta och amortering`.replace(/\s+/g, ' ').trim(), source: 'loan_payment', sourceId: `loan_${loan.id}_${row.month}`, rows };
}

export function buildLoanReceiptVerification(loan: Loan): NewVerification {
  const c = { ...LOAN_DEFAULTS, ...loan };
  const amount = round2(loan.principal);
  return { date: loan.startDate as string, description: `Lån från ${loan.lender || 'långivare'}`, source: 'loan_receipt', sourceId: `loan_receipt_${loan.id}`, rows: [{ account: c.bankAccount, debet: amount, kredit: 0 }, { account: c.loanAccount, debet: 0, kredit: amount }] };
}
