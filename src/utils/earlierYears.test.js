import { describe, it, expect } from 'vitest';
import { unclosedEarlierYears } from './earlierYears';

const now = new Date('2026-12-08T12:00:00');
const company = { orgNr: '702001-5314', fiscalYear: '2026-01-01' };
const ver = (date, extra = {}) => ({ id: date, date, status: 'booked', rows: [{ account: '1930', debit: 100 }, { account: '3010', credit: 100 }], ...extra });

describe('unclosedEarlierYears', () => {
  it('inget före innevarande år ger tom lista', () => {
    expect(unclosedEarlierYears(company, [ver('2026-03-01')], now)).toEqual([]);
  });

  it('2025 inlagt i efterhand föreslås', () => {
    const years = unclosedEarlierYears(company, [ver('2025-04-01'), ver('2026-02-01')], now);
    expect(years.map(y => y.label)).toEqual(['2025']);
    expect(years[0]).toMatchObject({ start: '2025-01-01', end: '2025-12-31' });
  });

  it('flera år, äldst först, och tomma år hoppas över', () => {
    const years = unclosedEarlierYears(company, [ver('2023-05-01'), ver('2025-04-01')], now);
    expect(years.map(y => y.label)).toEqual(['2023', '2025']);
  });

  it('låst år eller år med bokslutsverifikation föreslås inte', () => {
    const locked = { ...company, lockedFiscalYears: { 2024: { lockedAt: 'x' } } };
    const closed = ver('2025-12-31', { id: 'c', source: 'year_end_close' });
    expect(unclosedEarlierYears(locked, [ver('2024-02-01'), ver('2025-02-01'), closed], now)).toEqual([]);
  });

  it('utkast räknas inte', () => {
    expect(unclosedEarlierYears(company, [ver('2025-04-01', { status: 'draft' })], now)).toEqual([]);
  });
});
