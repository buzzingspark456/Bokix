import { describe, it, expect } from 'vitest';
import { ossQuarter, quarterOf, buildOssReport, ossQuarters, hasOssSales, toEur, fetchEcbSekRate } from './ossReport';

const ver = (date, rows, status) => ({ id: date, date, rows, ...(status ? { status } : {}) });
const de = (net, vat) => [
  { account: '1686', debet: net + vat, kredit: 0 },
  { account: '3106', debet: 0, kredit: net, ossCountry: 'DE', ossRate: 19 },
  { account: '2670', debet: 0, kredit: vat, ossCountry: 'DE', ossRate: 19 },
];

describe('OSS-sammanställning', () => {
  it('kvartal och sista dag att lämna', () => {
    expect(ossQuarter(2026, 4)).toMatchObject({ code: '2026-Q4', start: '2026-10-01', end: '2026-12-31', deadline: '2027-01-31' });
    expect(ossQuarter(2026, 1)).toMatchObject({ end: '2026-03-31', deadline: '2026-04-30' });
    expect(quarterOf('2026-08-15').code).toBe('2026-Q3');
  });

  it('per land och sats, utkast och andra kvartal räknas inte', () => {
    const vs = [
      ver('2026-10-05', de(100, 19)),
      ver('2026-11-05', de(200, 38)),
      ver('2026-11-06', [{ account: '3106', debet: 0, kredit: 80, ossCountry: 'FR', ossRate: 20 }, { account: '2670', debet: 0, kredit: 16, ossCountry: 'FR', ossRate: 20 }]),
      ver('2026-11-07', de(999, 1), 'draft'),
      ver('2026-07-01', de(50, 9.5)),
    ];
    const r = buildOssReport(vs, ossQuarter(2026, 4));
    expect(r.rows).toEqual([{ country: 'DE', rate: 19, net: 300, vat: 57 }, { country: 'FR', rate: 20, net: 80, vat: 16 }]);
    expect(r.net).toBe(380);
    expect(ossQuarters(vs).map(q => q.code)).toEqual(['2026-Q4', '2026-Q3']);
    expect(hasOssSales(vs)).toBe(true);
    expect(hasOssSales([ver('2026-10-01', [{ account: '3001', kredit: 100 }])])).toBe(false);
  });

  it('återbetalning minskar', () => {
    const refund = [{ account: '3106', debet: 50, kredit: 0, ossCountry: 'DE', ossRate: 19 }, { account: '2670', debet: 9.5, kredit: 0, ossCountry: 'DE', ossRate: 19 }];
    const r = buildOssReport([ver('2026-10-05', de(100, 19)), ver('2026-10-06', refund)], ossQuarter(2026, 4));
    expect(r.rows[0]).toMatchObject({ net: 50, vat: 9.5 });
  });

  it('euro med ECB:s kurs sista dagen, annars nästa publicerade', async () => {
    expect(toEur(1133.1, 11.331)).toBe(100);
    const csv = 'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE\nEXR.D.SEK.EUR.SP00.A,D,SEK,EUR,SP00,A,2027-01-04,11.2\n';
    const o = await fetchEcbSekRate('2026-12-31', { fetchImpl: async () => ({ ok: true, text: async () => csv }) });
    expect(o).toEqual({ date: '2027-01-04', value: 11.2 });
  });
});
