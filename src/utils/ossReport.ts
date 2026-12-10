// OSS-sammanställning (2026-12-08): försäljning till konsumenter i andra
// EU-länder med deras moms, bokad på 3106 och 2670 (Shopify-dagsavslut,
// src/utils/onslipLedger.js). Raderna bär landet och satsen (ossCountry,
// ossRate), så sammanställningen kan göras per land och sats och kvartal.
//
// OSS-deklarationen lämnas varje kvartal hos Skatteverket, senast sista dagen
// i månaden efter kvartalet, med beloppen i euro. Omräkningen görs med ECB:s
// kurs den sista dagen i kvartalet (finns ingen den dagen: nästa publicerade).

import type { Verification } from './ledgerTypes';

export interface OssQuarter { code: string; year: number; q: number; start: string; end: string; deadline: string }
export interface OssRow { country: string; rate: number; net: number; vat: number }

export const OSS_SALES_ACCOUNT = '3106';
export const OSS_VAT_ACCOUNT = '2670';

const round2 = (v: unknown): number => Math.round((Number(v) || 0) * 100) / 100;
const pad = (n: number): string => String(n).padStart(2, '0');

/** Kvartalet: { code: '2026-Q4', start, end, deadline }. */
export function ossQuarter(year: number, q: number): OssQuarter {
  const startMonth = (q - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const lastDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();
  const dlYear = q === 4 ? year + 1 : year;
  const dlMonth = q === 4 ? 1 : endMonth + 1;
  const dlDay = new Date(Date.UTC(dlYear, dlMonth, 0)).getUTCDate();
  return {
    code: `${year}-Q${q}`, year, q,
    start: `${year}-${pad(startMonth)}-01`,
    end: `${year}-${pad(endMonth)}-${pad(lastDay)}`,
    deadline: `${dlYear}-${pad(dlMonth)}-${pad(dlDay)}`,
  };
}

export const quarterOf = (date: unknown): OssQuarter | null => {
  const [y, m] = String(date || '').split('-').map(Number);
  return y && m ? ossQuarter(y, Math.floor((m - 1) / 3) + 1) : null;
};

// Samma regel som momsdeklarationen (vatCalculation.js): allt utom utkast.
const isBooked = (v: Verification | null | undefined): v is Verification => Boolean(v) && (v!.status || 'booked') !== 'draft';

/** Har företaget någon OSS-försäljning alls? */
export const hasOssSales = (verifications: Verification[] = []): boolean => verifications.some(v => isBooked(v) && (v.rows || []).some(r => r.ossCountry && (r.account === OSS_SALES_ACCOUNT || r.account === OSS_VAT_ACCOUNT)));

/** Kvartal med OSS-försäljning, nyast först. */
export function ossQuarters(verifications: Verification[] = []): OssQuarter[] {
  const codes = new Map<string, OssQuarter>();
  for (const v of verifications) {
    if (!isBooked(v) || !(v.rows || []).some(r => r.ossCountry)) continue;
    const q = quarterOf(v.date);
    if (q) codes.set(q.code, q);
  }
  return [...codes.values()].sort((a, b) => b.code.localeCompare(a.code));
}

/**
 * Försäljning och moms per land och sats för kvartalet, i kronor.
 * → { rows: [{ country, rate, net, vat }], net, vat }
 */
export function buildOssReport(verifications: Verification[] = [], quarter: Pick<OssQuarter, 'start' | 'end'> | null | undefined): { rows: OssRow[]; net: number; vat: number } {
  const map = new Map<string, OssRow>();
  for (const v of verifications) {
    if (!isBooked(v) || !quarter || (v.date as string) < quarter.start || (v.date as string) > quarter.end) continue;
    for (const r of v.rows || []) {
      if (!r.ossCountry) continue;
      const key = `${r.ossCountry as string}|${r.ossRate as string}`;
      const cur = map.get(key) || { country: r.ossCountry as string, rate: Number(r.ossRate) || 0, net: 0, vat: 0 };
      const credit = (Number(r.kredit) || 0) - (Number(r.debet) || 0);
      if (r.account === OSS_SALES_ACCOUNT) cur.net += credit;
      else if (r.account === OSS_VAT_ACCOUNT) cur.vat += credit;
      map.set(key, cur);
    }
  }
  const rows = [...map.values()].map(r => ({ ...r, net: round2(r.net), vat: round2(r.vat) }))
    .filter(r => r.net !== 0 || r.vat !== 0)
    .sort((a, b) => a.country.localeCompare(b.country) || b.rate - a.rate);
  return { rows, net: round2(rows.reduce((s, r) => s + r.net, 0)), vat: round2(rows.reduce((s, r) => s + r.vat, 0)) };
}

/** Kronor till euro med ECB:s kurs (SEK per euro). */
export const toEur = (sek: number, rate: number): number | null => (rate > 0 ? round2(sek / rate) : null);

/** ECB:s kurs för sista dagen i kvartalet, eller nästa publicerade. */
type FetchLike = (url: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
export async function fetchEcbSekRate(endDate: string, { fetchImpl = fetch }: { fetchImpl?: FetchLike } = {}): Promise<{ date: string; value: number } | null> {
  const end = new Date(`${endDate}T12:00:00Z`);
  const until = new Date(end.getTime() + 8 * 86400000).toISOString().slice(0, 10);
  const res = await fetchImpl(`https://data-api.ecb.europa.eu/service/data/EXR/D.SEK.EUR.SP00.A?startPeriod=${endDate}&endPeriod=${until}&format=csvdata`);
  if (!res.ok) throw new Error(`ECB svarade ${res.status}`);
  const lines = String(await res.text()).trim().split(/\r?\n/);
  const head = (lines.shift() || '').split(',');
  const di = head.indexOf('TIME_PERIOD');
  const vi = head.indexOf('OBS_VALUE');
  if (di < 0 || vi < 0) throw new Error('Oväntat svar från ECB');
  const obs = lines.map(l => l.split(',')).map(c => ({ date: c[di] as string, value: Number(c[vi]) })).filter(o => o.date >= endDate && o.value > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  return obs[0] || null;
}
