import { getDebet, getKredit } from './verificationAmounts';
import { round2 } from './fixedAssets';

export interface RecRow { account?: string; debet?: unknown; kredit?: unknown; debit?: unknown; credit?: unknown }
export interface RecVerification { status?: string; date?: string; rows?: RecRow[] | null }
export interface BankTransaction { status?: string; accountId?: string | null; date?: string; amount?: unknown }
export interface Reconciliation { ledgerAccount?: string; date?: string; createdAt?: string; difference?: unknown }
export interface BankReconciliation {
  statementBalance: number;
  ledgerBalance: number;
  pendingCount: number;
  pendingNet: number;
  expectedBalance: number;
  difference: number;
  reconciled: boolean;
}
export interface CashReconciliation { countedAmount: number; ledgerBalance: number; difference: number; reconciled: boolean }

/**
 * Avstämning av bank och kassa.
 *
 * Kontoutdragets saldo ska stämma med saldot på bokföringskontot (1930 för
 * huvudkontot, 1910 för kassan). Skillnaden förklaras av det som redan
 * ligger på kontoutdraget men ännu inte bokförts, alltså importerade
 * banktransaktioner med status "Ej hanterad":
 *
 *   förväntat saldo i bokföringen = bokfört saldo + ej hanterade transaktioner
 *   oförklarad differens          = kontoutdragets saldo − förväntat saldo
 *
 * Är den oförklarade differensen 0 är kontot avstämt. Annars saknas något:
 * en bokning utan motsvarighet på kontoutdraget, en felaktigt bokad summa
 * eller en transaktion som inte importerats.
 *
 * Kassan har inget kontoutdrag — där räknar man kontanterna och jämför
 * direkt mot bokfört saldo.
 */

/** Saldot på ett konto (debet − kredit) till och med ett datum. */
export function ledgerBalance(verifications: RecVerification[] | null | undefined, account: string, date: string): number {
  return round2((verifications || []).reduce((sum, v) => {
    if ((v.status || 'booked') === 'draft' || !v.date || v.date > date) return sum;
    return sum + (v.rows || []).reduce((s, r) => (r.account === account ? s + getDebet(r) - getKredit(r) : s), 0);
  }, 0));
}

/** Importerade transaktioner på det här bankkontot som ännu inte hanterats,
 * till och med datumet. `accountId` saknas på transaktioner från huvudkontot. */
export function unhandledTransactions<T extends BankTransaction>(bankTransactions: T[] | null | undefined, accountId: string | null | undefined, date: string): T[] {
  return (bankTransactions || []).filter(t =>
    t.status === 'unmatched'
    && (t.accountId || 'default') === (accountId || 'default')
    && (!t.date || t.date <= date));
}

export function reconcileBank({ verifications, bankTransactions, ledgerAccount, accountId, statementBalance, date }: {
  verifications?: RecVerification[] | null;
  bankTransactions?: BankTransaction[] | null;
  ledgerAccount: string;
  accountId?: string | null;
  statementBalance: unknown;
  date: string;
}): BankReconciliation {
  const booked = ledgerBalance(verifications, ledgerAccount, date);
  const pending = unhandledTransactions(bankTransactions, accountId, date);
  const pendingNet = round2(pending.reduce((s, t) => s + (Number(t.amount) || 0), 0));
  const statement = round2(Number(statementBalance) || 0);
  const difference = round2(statement - (booked + pendingNet));
  return {
    statementBalance: statement,
    ledgerBalance: booked,
    pendingCount: pending.length,
    pendingNet,
    expectedBalance: round2(booked + pendingNet),
    difference,
    reconciled: Math.abs(difference) < 0.005,
  };
}

export function reconcileCash({ verifications, ledgerAccount = '1910', countedAmount, date }: {
  verifications?: RecVerification[] | null;
  ledgerAccount?: string;
  countedAmount: unknown;
  date: string;
}): CashReconciliation {
  const booked = ledgerBalance(verifications, ledgerAccount, date);
  const counted = round2(Number(countedAmount) || 0);
  const difference = round2(counted - booked);
  return { countedAmount: counted, ledgerBalance: booked, difference, reconciled: Math.abs(difference) < 0.005 };
}

/** Senaste sparade avstämning per bokföringskonto. */
export function latestReconciliations<T extends Reconciliation>(reconciliations: T[] | null | undefined): Map<string | undefined, T> {
  const byAccount = new Map<string | undefined, T>();
  (reconciliations || []).forEach(r => {
    const current = byAccount.get(r.ledgerAccount);
    if (!current || String(r.date) > String(current.date) || (r.date === current.date && String(r.createdAt) > String(current.createdAt))) {
      byAccount.set(r.ledgerAccount, r);
    }
  });
  return byAccount;
}

/** Är det avstämt per (minst) ett visst datum, utan differens? Används av
 * årsbokslutets första steg. */
export function isReconciledThrough(reconciliations: Reconciliation[] | null | undefined, date: string): boolean {
  return (reconciliations || []).some(r => r.date! >= date && Math.abs(Number(r.difference) || 0) < 0.005);
}
