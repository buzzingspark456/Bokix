import { describe, it, expect } from 'vitest';
import { generateInk2rSru } from './sruExport';
import { computeInk2s, ink2sSruRows } from './ink2s';
import { skvRowsFromBokix } from './skvBlankett';
import { pensionCostsFor } from './corporateTax';

// Fältkoderna är kontrollerade mot Skatteverkets fältnamnstabeller
// INK2_SKV2002-34-01-26-04 och INK2S_SKV2002-34-01-26-04 (paketet 2026P4):
// 7132 = 1.4, 8026 = 4.20, 8022 = 4.21, 8040/8041 och 8044/8045 med värdet X.
const company = { orgNr: '556677-8899', name: 'Test AB', postalCode: '90330', city: 'Umeå' };
const ink2s = computeInk2s({}, 100000);

describe('INK2: övriga uppgifter och frågorna om konsult och revision', () => {
  it('SRU-raderna i INK2S', () => {
    const rows = ink2sSruRows(ink2s, { info: { '4.20': 50000, '4.21': 20000 }, answers: { consultant: false, audited: true } });
    expect(rows).toEqual(expect.arrayContaining([['8026', 50000], ['8022', 20000], ['8041', 'X'], ['8044', 'X']]));
    expect(rows.find(r => r[0] === '8040' || r[0] === '8045')).toBeUndefined();
    // Obesvarade frågor skrivs inte.
    expect(ink2sSruRows(ink2s).some(([c]) => ['8040', '8041', '8044', '8045'].includes(c))).toBe(false);
  });

  it('1.4 hamnar på huvudblanketten', () => {
    const { blankettSru } = generateInk2rSru(company, { rows: [] }, [], { start: '2026-01-01', end: '2026-12-31' }, new Date('2027-03-01T10:00:00'), ink2s, { slpBase: 20000, answers: { consultant: true } });
    const main = blankettSru.split('#BLANKETTSLUT')[0];
    expect(main).toContain('#BLANKETT INK2-2026P4');
    expect(main).toContain('#UPPGIFT 7132 20000');
    expect(main).toContain('#UPPGIFT 7104 100000');
    expect(blankettSru).toContain('#UPPGIFT 8040 X');
  });

  it('Skatteverkets blankett får 1.4, 4.20 och 4.21', () => {
    const rows = skvRowsFromBokix({ ink2r: { rows: [] }, resultRows: [], ink2s, extra: { slpBase: 20000, info: { '4.20': 5000, '4.21': 20000 } } });
    expect(rows).toEqual(expect.arrayContaining([{ row: '1.4', value: 20000 }, { row: '4.20', value: 5000 }, { row: '4.21', value: 20000 }]));
  });

  it('pensionskostnaderna läses ur 7410–7419', () => {
    const v = (date, rows) => ({ date, status: 'booked', rows: rows.map(([account, debet, kredit]) => ({ account, debet, kredit })) });
    const fy = { start: '2026-01-01', end: '2026-12-31' };
    expect(pensionCostsFor([v('2026-03-01', [['7412', 12000, 0], ['1930', 0, 12000]]), v('2026-04-01', [['7410', 3000, 0], ['7420', 999, 0], ['1930', 0, 3999]])], fy)).toBe(15000);
  });
});
