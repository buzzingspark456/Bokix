import { describe, it, expect } from 'vitest';
import { sharesIn, currentHoldings, checkShareRegister, ownershipShares } from './shareRegister.js';

const holdings = [
  { id: 'a', name: 'Anna', idNumber: '19800101-1234', from: 1, to: 600, date: '2024-01-10' },
  { id: 'b', name: 'Bo', idNumber: '19850202-5678', from: 601, to: 1000, date: '2024-01-10', endedAt: '2026-06-01' },
  { id: 'c', name: 'Cecilia', idNumber: '19900303-9012', from: 601, to: 1000, date: '2026-06-01' },
];

describe('aktiebok', () => {
  it('räknar aktier i ett nummerintervall', () => {
    expect(sharesIn({ from: 1, to: 600 })).toBe(600);
    expect(sharesIn({ from: 5, to: 4 })).toBe(0);
  });

  it('såld post gäller inte längre, köparens post gäller från överlåtelsen', () => {
    expect(currentHoldings(holdings, '2025-01-01').map(h => h.id)).toEqual(['a', 'b']);
    expect(currentHoldings(holdings, '2026-07-01').map(h => h.id)).toEqual(['a', 'c']);
  });

  it('inga problem när numren går ihop och summan stämmer', () => {
    const r = checkShareRegister(holdings.map(h => ({ ...h })), 1000);
    expect(r.problems).toEqual([]);
    expect(r.sum).toBe(1000);
  });

  it('hittar överlappande nummer och fel summa', () => {
    const bad = [{ id: 'x', name: 'X', from: 1, to: 500 }, { id: 'y', name: 'Y', from: 400, to: 900 }];
    const r = checkShareRegister(bad, 1000);
    expect(r.problems.map(p => p.kind)).toEqual(['overlap', 'total']);
  });

  it('ägarandelar i procent', () => {
    const o = ownershipShares([{ name: 'A', idNumber: '1', from: 1, to: 750 }, { name: 'B', idNumber: '2', from: 751, to: 1000 }]);
    expect(o).toEqual([{ name: 'A', idNumber: '1', shares: 750, percent: 75 }, { name: 'B', idNumber: '2', shares: 250, percent: 25 }]);
  });
});
