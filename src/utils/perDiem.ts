// Skattefritt traktamente för tjänsteresor inom Sverige (2026-11-28).
// Belopp från Skatteverket (rulesRegistry.js 'mileage': 300 kr per hel dag
// 2026). Övriga belopp är Skatteverkets andelar av maxbeloppet:
//   halv dag 50 %, natt utan betald logi 50 %,
//   fri frukost 20 %, fri lunch 35 %, fri middag 35 % (för en hel dag;
//   halva avdraget på en halv dag).
// Avresedagen räknas som hel dag om resan börjar före kl. 12, hemresedagen
// om den slutar efter kl. 19. Skattefritt bara vid övernattning minst 50 km
// från både bostaden och den vanliga arbetsplatsen. Längre resor än tre
// månader på samma ort sänks (70 % / 50 %) och räknas inte här.

export const PER_DIEM_FULL_DAY: Record<number, number> = { 2026: 300 };

export interface Trip {
  departDate?: string; departTime?: string; returnDate?: string; returnTime?: string;
  overnight?: boolean; breakfasts?: unknown; lunches?: unknown; dinners?: unknown; nightsWithoutLodging?: unknown;
}
export type PerDiemResult =
  | { ok: false; reason: 'year' | 'dates' | 'overnight'; max?: number }
  | { ok: true; fullDays: number; halfDays: number; gross: number; mealDeduction: number; night: number; total: number; max: number };

const SHARE = { breakfast: 0.2, lunch: 0.35, dinner: 0.35 };

const dayCount = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/**
 * trip: { departDate: 'YYYY-MM-DD', departTime: 'HH:MM', returnDate, returnTime,
 *         overnight: boolean, breakfasts, lunches, dinners, nightsWithoutLodging }
 * Returnerar { ok, reason?, fullDays, halfDays, gross, mealDeduction, night, total, max }.
 */
export function calcPerDiem(trip: Trip | null | undefined, year: number = Number(String(trip?.departDate || '').slice(0, 4))): PerDiemResult {
  const max = PER_DIEM_FULL_DAY[year];
  if (!max) return { ok: false, reason: 'year' };
  const { departDate, departTime = '08:00', returnDate, returnTime = '17:00' } = trip || {};
  if (!departDate || !returnDate || returnDate < departDate) return { ok: false, reason: 'dates' };
  const span = dayCount(departDate, returnDate);
  if (span === 0 || trip!.overnight === false) return { ok: false, reason: 'overnight', max };

  const departFull = departTime < '12:00';
  const returnFull = returnTime > '19:00';
  const middle = Math.max(0, span - 1);
  const fullDays = middle + (departFull ? 1 : 0) + (returnFull ? 1 : 0);
  const halfDays = (departFull ? 0 : 1) + (returnFull ? 0 : 1);
  const half = Math.round(max / 2);
  const gross = fullDays * max + halfDays * half;

  // Fri mat dras som för hela dagar (den säkra sidan: aldrig mer skattefritt än tillåtet).
  const n = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
  const mealDeduction = Math.round(n(trip!.breakfasts) * max * SHARE.breakfast + n(trip!.lunches) * max * SHARE.lunch + n(trip!.dinners) * max * SHARE.dinner);
  const night = Math.min(n(trip!.nightsWithoutLodging), span) * half;
  const total = Math.max(0, gross - mealDeduction) + night;
  return { ok: true, fullDays, halfDays, gross, mealDeduction, night, total, max };
}
