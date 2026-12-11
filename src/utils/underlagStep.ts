import { hasUnderlag } from './reportLedgers';
import { getDebet } from './verificationAmounts';
import type { LedgerVerification } from './reportLedgers';

export interface UnderlagItem {
  supplier?: string | null;
  type?: unknown;
  costAccount?: string | null;
  date?: string | null;
  filedAs?: unknown;
  amount?: unknown;
  ocrDraft?: unknown;
  [key: string]: unknown;
}

export type UnderlagStep = 'read' | 'fill' | 'ready' | 'account';
// Underlag och Granska är ett flöde (2026-11-20):
//  - Underlag: dokumentet läses av och fylls i (leverantör och belopp).
//  - Granska: bara kontot återstår, med förslag ur tidigare konteringar.
// Ett underlag syns därför bara på ett ställe åt gången.

/** Förslag ur tidigare konteringar: samma leverantör, samma konto förra
 * gången. Säkert bara om ALLA tidigare poster från leverantören fick samma konto. */
export function suggestAccount(item: UnderlagItem, allExpenses: UnderlagItem[]): { account: string | null | undefined; confident: boolean } {
  const name = (item.supplier || '').trim().toLowerCase();
  if (!name) return { account: null, confident: false };
  const matches = allExpenses.filter(e =>
    e.costAccount && e.type === item.type && (e.supplier || '').trim().toLowerCase() === name
  );
  if (matches.length === 0) return { account: null, confident: false };
  const distinct = [...new Set(matches.map(m => m.costAccount))];
  if (distinct.length === 1) return { account: distinct[0], confident: true };
  const latest = [...matches].sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  return { account: latest.costAccount, confident: false };
}

/** Sparat som dokument eller kopplat till en verifikation (2026-11-27): ett
 * underlag som inte ska bokföras. Räknas aldrig som något att göra. */
export function isFiled(e: UnderlagItem | null | undefined): boolean {
  return Boolean(e?.filedAs);
}

/** Saknar leverantör eller belopp: hanteras i Underlag, inte i Granska. */
export function needsUnderlagWork(e: UnderlagItem | null | undefined): boolean {
  return !e?.costAccount && !isFiled(e) && (!String(e?.supplier || '').trim() || !Number(e?.amount));
}

/** Nästa steg för ett obokfört underlag:
 *  'read'    ingen avläsning än
 *  'fill'    avläst men leverantör eller belopp är inte sparat
 *  'ready'   säkert kontoförslag, klart att bokföra
 *  'account' konto behöver väljas */
export function underlagStep(e: UnderlagItem | null | undefined, allExpenses: UnderlagItem[] = []): UnderlagStep | null {
  if (e?.costAccount || isFiled(e)) return null;
  if (needsUnderlagWork(e)) return e?.ocrDraft ? 'fill' : 'read';
  // e finns här: utan e ger needsUnderlagWork true ovan.
  return suggestAccount(e as UnderlagItem, allExpenses).confident ? 'ready' : 'account';
}

/** Saknar underlag (2026-11-20): bokförda verifikationer utan kvitto eller
 * faktura, nyast först. `since` (ÅÅÅÅ-MM-DD) begränsar till ett datum och framåt. */
export function missingUnderlag<V extends LedgerVerification>(verifications: V[] | null | undefined = [], since: string = ''): Array<{ v: V; amount: number }> {
  return (verifications || [])
    .filter(v => (v.status || 'booked') !== 'draft' && v.date && !hasUnderlag(v) && (!since || String(v.date).slice(0, 10) >= since))
    .map(v => ({ v, amount: Math.round((v.rows || []).reduce((s, r) => s + getDebet(r), 0) * 100) / 100 }))
    .sort((a, b) => String(b.v.date).localeCompare(String(a.v.date)) || String(b.v.number || '').localeCompare(String(a.v.number || ''), 'sv', { numeric: true }));
}
