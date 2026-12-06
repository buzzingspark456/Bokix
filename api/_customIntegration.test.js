import { describe, it, expect } from 'vitest';
import { generateKey, hashKey, looksLikeKey, keyPrefixOf, normalizeDay, normalizeBody } from './_customIntegration.js';

const today = new Date('2026-12-05T12:00:00Z');

describe('egen koppling', () => {
  it('nyckeln har rätt form och hashas stabilt', () => {
    const k = generateKey();
    expect(looksLikeKey(k)).toBe(true);
    expect(hashKey(k)).toBe(hashKey(k));
    expect(hashKey(k)).not.toBe(hashKey(generateKey()));
    expect(keyPrefixOf(k)).toHaveLength(12);
  });

  it('ett dagsavslut blir samma form som Onslip', () => {
    const r = normalizeDay({ id: 'd1', date: '2026-12-04', system: 'Min kassa', sales: [{ rate: 25, amount: 1250 }, { rate: 12, amount: 112 }], payments: [{ method: 'card', amount: 1000 }, { method: 'Presentkort', amount: 362 }], receipts: 9 }, { today });
    expect(r.error).toBeUndefined();
    expect(r.day.total).toBe(1362);
    expect(r.day.summary.vat).toEqual([{ rate: 25, gross: 1250, net: 1000, vat: 250 }, { rate: 12, gross: 112, net: 100, vat: 12 }]);
    expect(r.day.summary.payments[1]).toEqual({ method: 'other', name: 'Presentkort', amount: 362 });
    expect(r.day.summary.receipts).toBe(9);
  });

  it('säger ifrån om fel momssats, datum och id', () => {
    expect(normalizeDay({ id: 'd1', date: '2026-12-04', sales: [{ rate: 20, amount: 1 }], payments: [{ method: 'cash', amount: 1 }] }, { today }).error).toMatch(/momssatsen/);
    expect(normalizeDay({ id: 'd1', date: '2027-02-01', sales: [{ rate: 25, amount: 1 }], payments: [{ method: 'cash', amount: 1 }] }, { today }).error).toMatch(/framtiden/);
    expect(normalizeDay({ id: 'd 1', date: '2026-12-04', sales: [{ rate: 25, amount: 1 }], payments: [{ method: 'cash', amount: 1 }] }, { today }).error).toMatch(/id/);
  });

  it('flera dagar och tak', () => {
    const day = { id: 'a', date: '2026-12-04', sales: [{ rate: 25, amount: 100 }], payments: [{ method: 'swish', amount: 100 }] };
    expect(normalizeBody({ days: [day, { ...day, id: 'b' }] }, { today }).days).toHaveLength(2);
    expect(normalizeBody({ days: Array.from({ length: 101 }, (_, i) => ({ ...day, id: `x${i}` })) }, { today }).error).toMatch(/Högst/);
    expect(normalizeBody(null, { today }).error).toBeTruthy();
  });
});

describe('datum som inte finns (2026-12-06)', () => {
  it('2026-02-31 avvisas', () => {
    expect(normalizeDay({ id: 'a', date: '2026-02-31', sales: [{ rate: 25, amount: 100 }], payments: [{ method: 'card', amount: 100 }] }, { today: new Date('2026-03-05T12:00:00Z') }).error).toMatch(/ÅÅÅÅ-MM-DD/);
  });
  it('2026-02-28 går igenom', () => {
    expect(normalizeDay({ id: 'a', date: '2026-02-28', sales: [{ rate: 25, amount: 100 }], payments: [{ method: 'card', amount: 100 }] }, { today: new Date('2026-03-05T12:00:00Z') }).day.date).toBe('2026-02-28');
  });
});
