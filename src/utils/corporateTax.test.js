import { describe, it, expect } from 'vitest';
import { computeCorporateTax, buildCorporateTaxVerification, buildFundVerification, taxOnSurplus, bookedTaxFor, paysCorporateTax } from './corporateTax';
import { suggestInk2s } from './ink2s';
import { buildYearEndClosing } from './yearEnd';
import { computeAnnualReport } from './annualReport';
import { DEFAULT_ACCOUNTS } from '../components/AccountsData';

const fy = { start: '2026-01-01', end: '2026-12-31', label: '2026', key: '2026', isCalendar: true };
const v = (id, date, rows, extra = {}) => ({ id, number: id, date, status: 'booked', rows: rows.map(([account, debet, kredit]) => ({ account, debet, kredit })), ...extra });
const company = { name: 'Test AB', orgNr: '556677-8899' };

// 2026: försäljning 200 000, kostnader 60 000, varav 4 000 ej avdragsgill
// representation (6072) och 1 000 skattefri ränta (8314).
const base = [
  v('A1', '2026-02-01', [['1930', 200000, 0], ['3001', 0, 200000]]),
  v('A2', '2026-03-01', [['5010', 56000, 0], ['1930', 0, 56000]]),
  v('A3', '2026-04-01', [['6072', 4000, 0], ['1930', 0, 4000]]),
  v('A4', '2026-05-01', [['1930', 1000, 0], ['8314', 0, 1000]]),
];

describe('bolagsskatt', () => {
  it('skatten räknas på resultatet med justeringar, avrundat nedåt till hundratal', () => {
    const c = computeCorporateTax({ company, verifications: base, fy });
    // 200 000 − 60 000 + 1 000 = 141 000 före skatt; + 4 000 ej avdragsgill − 1 000 skattefri = 144 000.
    expect(c.resultBeforeTax).toBe(141000);
    expect(c.surplus).toBe(144000);
    expect(c.base).toBe(144000);
    expect(c.tax).toBe(29664); // 144 000 × 20,6 %
    expect(c.bookedTax).toBe(0);
    expect(c.toBook).toBe(29664);
    expect(c.lines.map(l => l.key)).toEqual(['4.3c', '4.5c']);
  });

  it('avrundning och underskott', () => {
    expect(taxOnSurplus(12399)).toEqual({ base: 12300, tax: 2534 });
    expect(taxOnSurplus(99)).toEqual({ base: 0, tax: 0 });
    expect(taxOnSurplus(-5000)).toEqual({ base: 0, tax: 0 });
    const loss = [v('B1', '2026-02-01', [['5010', 30000, 0], ['1930', 0, 30000]])];
    const c = computeCorporateTax({ company, verifications: loss, fy });
    expect(c.tax).toBe(0);
    expect(c.deficit).toBe(30000);
    expect(c.toBook).toBe(0);
  });

  it('efter bokföring är det klart, och samma skatt även efter låst år', () => {
    const c = computeCorporateTax({ company, verifications: base, fy });
    const ver = buildCorporateTaxVerification({ fy, amount: c.toBook });
    expect(ver.rows).toEqual([{ account: '8910', debet: 29664, kredit: 0 }, { account: '2512', debet: 0, kredit: 29664 }]);
    expect(ver.source).toBe('corporate_tax');
    expect(ver.date).toBe('2026-12-31');
    const booked = [...base, { ...ver, id: 'I1', status: 'booked' }];
    const after = computeCorporateTax({ company, verifications: booked, fy });
    expect(after.tax).toBe(29664);
    expect(after.bookedTax).toBe(29664);
    expect(after.toBook).toBe(0);
    // Låst år: bokslutstransaktionen nollställer resultatkontona men ändrar inget.
    const { verification: closing } = buildYearEndClosing({ verifications: booked, year: '2026', orgType: 'Aktiebolag (AB)' });
    const locked = [...booked, { ...closing, id: 'I2', status: 'booked' }];
    const l = computeCorporateTax({ company, verifications: locked, fy });
    expect(l).toMatchObject({ tax: 29664, bookedTax: 29664, toBook: 0, surplus: 144000 });
    expect(bookedTaxFor(locked, fy)).toBe(29664);
  });

  it('för mycket bokförd skatt återförs', () => {
    const tooMuch = [...base, v('X', '2026-12-31', [['8910', 35000, 0], ['2512', 0, 35000]])];
    const c = computeCorporateTax({ company, verifications: tooMuch, fy });
    expect(c.toBook).toBe(29664 - 35000);
    const ver = buildCorporateTaxVerification({ fy, amount: c.toBook });
    expect(ver.rows).toEqual([{ account: '8910', debet: 0, kredit: 5336 }, { account: '2512', debet: 5336, kredit: 0 }]);
  });

  it('justeringar som användaren gjort i deklarationen och förra årets underskott räknas med', () => {
    const c = computeCorporateTax({ company: { ...company, ink2s: { 2026: { '4.13': -10000 } } }, verifications: base, fy });
    expect(c.surplus).toBe(134000);
    expect(c.tax).toBe(27604);
    const withPrevLoss = [v('P1', '2025-06-01', [['5010', 50000, 0], ['1930', 0, 50000]]), ...base];
    const p = computeCorporateTax({ company, verifications: withPrevLoss, fy });
    expect(p.surplus).toBe(94000);
    expect(p.lines.find(l => l.key === '4.14a').amount).toBe(-50000);
  });

  it('säger till om 4.3a skrivits in för hand och inte stämmer', () => {
    const c = computeCorporateTax({ company: { ...company, ink2s: { 2026: { '4.3a': 1000 } } }, verifications: base, fy });
    expect(c.manual4_3aMismatch).toBe(1000);
    expect(c.tax).toBe(29664); // den inmatade 4.3a påverkar inte uträkningen
  });

  it('årsredovisningen får skatten och skatteskulden', () => {
    const c = computeCorporateTax({ company, verifications: base, fy });
    const booked = [...base, { ...buildCorporateTaxVerification({ fy, amount: c.toBook }), id: 'I1', status: 'booked' }];
    const r = computeAnnualReport({ verifications: booked, accounts: DEFAULT_ACCOUNTS, company, fy, details: { boardMembers: 'A' } });
    expect(r.yearResult).toBe(141000 - 29664);
    expect(r.income.lines.find(l => l.label === 'Skatt på årets resultat').current).toBe(-29664);
    const skatteskulder = r.balance.liabilities.flatMap(s => s.groups.flatMap(g => g.lines)).find(l => l.row === '2.49');
    expect(skatteskulder.current).toBe(29664);
    expect(Math.round(r.balance.totalAssets)).toBe(Math.round(r.balance.totalEqLiab));
  });

  it('bara aktiebolag och ekonomisk förening', () => {
    expect(paysCorporateTax('Aktiebolag (AB)')).toBe(true);
    expect(paysCorporateTax('Ekonomisk förening')).toBe(true);
    expect(paysCorporateTax('Enskild firma')).toBe(false);
    expect(paysCorporateTax('Handelsbolag / Kommanditbolag')).toBe(false);
  });
});

describe('INK2S-förslag efter låst år', () => {
  it('bokslutstransaktionen nollställer inte skatt, ej avdragsgillt och skattefritt', () => {
    const withTax = [...base, v('T', '2026-12-31', [['8910', 29664, 0], ['2512', 0, 29664]])];
    const { verification: closing } = buildYearEndClosing({ verifications: withTax, year: '2026', orgType: 'Aktiebolag (AB)' });
    const locked = [...withTax, { ...closing, id: 'C', status: 'booked' }];
    const s = suggestInk2s({ verifications: locked, fy }).suggestions;
    expect(s).toMatchObject({ '4.3a': 29664, '4.3c': 4000, '4.5c': 1000 });
  });
});

describe('särskild löneskatt och periodiseringsfond', () => {
  const pension = [...base, v('P', '2026-06-01', [['7412', 20000, 0], ['1930', 0, 20000]])];

  it('särskild löneskatt räknas på pensionspremierna och dras av före skatten', () => {
    const c = computeCorporateTax({ company, verifications: pension, fy });
    expect(c.slp).toMatchObject({ base: 20000, tax: 4852, booked: 0, toBook: 4852 });
    // 141 000 − 20 000 pension − 4 852 SLP = 116 148 före skatt; + 4 000 − 1 000 = 119 148.
    expect(c.surplus).toBe(119148);
    expect(c.tax).toBe(24535); // 119 100 × 20,6 % = 24 534,6
    const ver = buildCorporateTaxVerification({ fy, amount: c.toBook, slpAmount: c.slp.toBook });
    expect(ver.rows).toEqual([
      { account: '7533', debet: 4852, kredit: 0 }, { account: '2514', debet: 0, kredit: 4852 },
      { account: '8910', debet: 24535, kredit: 0 }, { account: '2512', debet: 0, kredit: 24535 },
    ]);
    const after = computeCorporateTax({ company, verifications: [...pension, { ...ver, id: 'I1', status: 'booked' }], fy });
    expect(after).toMatchObject({ tax: 24535, toBook: 0, done: true });
    expect(after.slp.toBook).toBe(0);
  });

  it('periodiseringsfond: högst 25 %, sänker skatten när den bokförts', () => {
    const c = computeCorporateTax({ company, verifications: base, fy });
    expect(c.fund).toMatchObject({ booked: 0, max: 36000, available: 36000, account: '2126' });
    const fv = buildFundVerification({ fy, amount: c.fund.available });
    expect(fv.rows).toEqual([{ account: '8811', debet: 36000, kredit: 0 }, { account: '2126', debet: 0, kredit: 36000 }]);
    const after = computeCorporateTax({ company, verifications: [...base, { ...fv, id: 'F', status: 'booked' }], fy });
    expect(after.surplus).toBe(108000);
    expect(after.tax).toBe(22248);
    expect(after.fund).toMatchObject({ booked: 36000, max: 36000, available: 0 });
  });
});
