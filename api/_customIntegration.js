// Egen koppling (2026-12-05): nyckeln och formatet för det kundens eget
// system skickar till /api/integration. Se supabase/migrations/
// 20261205_egen_koppling.sql och api/integration.js.
//
// Ett dagsavslut:
//   {
//     "id": "2026-12-05-kassa1",          unikt per dag och kassa (dubbletter hoppas över)
//     "date": "2026-12-05",
//     "system": "Min kassa",              valfritt, visas i Bank
//     "sales": [{ "rate": 25, "amount": 1250 }],          försäljning inkl. moms per momssats
//     "payments": [{ "method": "card", "amount": 1250 }], card, cash, swish, credit eller annat
//     "receipts": 14                      valfritt, antal kvitton
//   }
// Flera dagar på en gång: { "days": [ ... ] }, högst 100.
import crypto from 'crypto';

export const KEY_PREFIX = 'bx_live_';
export const MAX_DAYS = 100;
const RATES = [25, 12, 6, 0];
const METHODS = ['card', 'cash', 'swish', 'credit'];

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

export function generateKey() {
  return KEY_PREFIX + crypto.randomBytes(24).toString('base64url');
}

export function hashKey(key) {
  return crypto.createHash('sha256').update(String(key || '')).digest('hex');
}

/** Visningsbar början på nyckeln, så att kunden känner igen den. */
export const keyPrefixOf = (key) => String(key || '').slice(0, KEY_PREFIX.length + 4);

export const looksLikeKey = (key) => /^bx_live_[A-Za-z0-9_-]{20,64}$/.test(String(key || ''));

/**
 * Ett dagsavslut från kundens system → { error } eller { day } med samma
 * summary-form som Onslip (src/utils/onslipLedger.js).
 */
export function normalizeDay(input, { today = new Date() } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Varje dag ska vara ett objekt.' };
  const id = String(input.id ?? '').trim();
  if (!/^[A-Za-z0-9._:-]{1,80}$/.test(id)) return { error: 'id saknas eller innehåller otillåtna tecken (a–z, 0–9, . _ : -, högst 80).' };
  const date = String(input.date || '').trim();
  // Ett riktigt datum: 2026-02-31 tolkas annars som 3 mars (2026-12-06).
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return { error: `${id}: date ska vara ÅÅÅÅ-MM-DD.` };
  const ms = Date.parse(date);
  if (ms > today.getTime() + 2 * 86400000) return { error: `${id}: date ligger i framtiden.` };
  if (ms < today.getTime() - 400 * 86400000) return { error: `${id}: date är äldre än ett år.` };
  if (!Array.isArray(input.sales) || !input.sales.length || input.sales.length > 8) return { error: `${id}: sales ska vara en lista med 1–8 momssatser.` };
  if (!Array.isArray(input.payments) || !input.payments.length || input.payments.length > 20) return { error: `${id}: payments ska vara en lista med 1–20 betalsätt.` };

  const byRate = new Map();
  for (const s of input.sales) {
    const rate = Number(s?.rate);
    const amount = Number(s?.amount);
    if (!RATES.includes(rate)) return { error: `${id}: momssatsen ${s?.rate} finns inte (25, 12, 6 eller 0).` };
    if (!Number.isFinite(amount) || Math.abs(amount) > 1e8) return { error: `${id}: beloppet för ${rate} % är ogiltigt.` };
    byRate.set(rate, round2((byRate.get(rate) || 0) + amount));
  }
  const vat = [...byRate].map(([rate, gross]) => {
    const net = round2(gross / (1 + rate / 100));
    return { rate, gross, net, vat: round2(gross - net) };
  });

  const payments = [];
  for (const p of input.payments) {
    const amount = Number(p?.amount);
    if (!Number.isFinite(amount) || Math.abs(amount) > 1e8) return { error: `${id}: ett betalbelopp är ogiltigt.` };
    const raw = String(p?.method || '').trim().toLowerCase();
    const method = METHODS.includes(raw) ? raw : 'other';
    const name = String(p?.name || (method === 'other' ? p?.method : '') || '').trim().slice(0, 60) || null;
    payments.push({ method, name, amount: round2(amount) });
  }

  const system = String(input.system || '').trim().slice(0, 60) || null;
  const receipts = Number.isInteger(input.receipts) && input.receipts >= 0 ? input.receipts : null;
  const total = round2(vat.reduce((s, v) => s + v.gross, 0));
  return {
    day: {
      id,
      date,
      system,
      total,
      summary: { vat, payments, total, ...(receipts != null ? { receipts } : {}) },
    },
  };
}

/** Kroppen i ett anrop: en dag eller { days: [...] }. */
export function normalizeBody(body, opts) {
  const list = Array.isArray(body?.days) ? body.days : body && typeof body === 'object' ? [body] : [];
  if (!list.length) return { error: 'Skicka ett dagsavslut eller { "days": [...] }.' };
  if (list.length > MAX_DAYS) return { error: `Högst ${MAX_DAYS} dagar per anrop.` };
  const days = [];
  for (const item of list) {
    const r = normalizeDay(item, opts);
    if (r.error) return { error: r.error };
    days.push(r.day);
  }
  return { days };
}
