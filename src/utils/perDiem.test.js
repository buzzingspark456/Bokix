import { describe, it, expect } from 'vitest';
import { calcPerDiem } from './perDiem.js';

describe('skattefritt traktamente inrikes 2026', () => {
  it('avresa före 12 och hemkomst efter 19: två hela dagar', () => {
    const r = calcPerDiem({ departDate: '2026-03-02', departTime: '07:30', returnDate: '2026-03-03', returnTime: '20:00' });
    expect(r).toMatchObject({ ok: true, fullDays: 2, halfDays: 0, total: 600 });
  });

  it('avresa efter 12 och hemkomst före 19: två halva dagar plus dagarna emellan', () => {
    const r = calcPerDiem({ departDate: '2026-03-02', departTime: '14:00', returnDate: '2026-03-05', returnTime: '16:00' });
    expect(r).toMatchObject({ fullDays: 2, halfDays: 2, gross: 2 * 300 + 2 * 150, total: 900 });
  });

  it('fri frukost och lunch dras av (20 % och 35 %)', () => {
    const r = calcPerDiem({ departDate: '2026-03-02', departTime: '07:00', returnDate: '2026-03-04', returnTime: '21:00', breakfasts: 2, lunches: 1 });
    expect(r.mealDeduction).toBe(2 * 60 + 105);
    expect(r.total).toBe(900 - 225);
  });

  it('nätter utan betald logi ger halvt maxbelopp per natt', () => {
    const r = calcPerDiem({ departDate: '2026-03-02', departTime: '07:00', returnDate: '2026-03-03', returnTime: '21:00', nightsWithoutLodging: 1 });
    expect(r.night).toBe(150);
    expect(r.total).toBe(750);
  });

  it('ingen övernattning eller okänt år ger inget skattefritt traktamente', () => {
    expect(calcPerDiem({ departDate: '2026-03-02', returnDate: '2026-03-02' }).reason).toBe('overnight');
    expect(calcPerDiem({ departDate: '2026-03-02', returnDate: '2026-03-03', overnight: false }).reason).toBe('overnight');
    expect(calcPerDiem({ departDate: '2031-03-02', returnDate: '2031-03-03' }).reason).toBe('year');
  });
});
