import { describe, it, expect } from 'vitest';
import { calcCarBenefit } from './carBenefit';

describe('bilförmån 2026', () => {
  it('Skatteverkets eget exempel: 72 045 kr per år', () => {
    const r = calcCarBenefit({ year: 2026, newCarPrice: 300000, extras: 22000, vehicleTax: 4050 });
    expect(r.parts).toEqual({ base: 17168, interest: 8967, price: 41860, tax: 4050 });
    expect(r.yearly).toBe(72045);
    expect(r.monthly).toBe(6004);
  });
  it('elbil sätts ned med 350 000 kr, högst 50 %', () => {
    expect(calcCarBenefit({ year: 2026, newCarPrice: 600000, fuel: 'el' }).reducedPrice).toBe(300000);
    expect(calcCarBenefit({ year: 2026, newCarPrice: 500000, fuel: 'el' }).reducedPrice).toBe(250000);
    expect(calcCarBenefit({ year: 2026, newCarPrice: 500000, fuel: 'laddhybrid' }).reducedPrice).toBe(360000);
  });
  it('år utan värden ger null', () => {
    expect(calcCarBenefit({ year: 2028, newCarPrice: 300000 })).toBeNull();
  });
  it('2027: prisbasbelopp 59 600 och statslåneränta 2,88 %', () => {
    // 17 284 + 322 000 × 3,016 % (9 711) + 41 860 + 4 050
    expect(calcCarBenefit({ year: 2027, newCarPrice: 300000, extras: 22000, vehicleTax: 4050 }).yearly).toBe(72905);
  });
  it('gasbil sätts ned med 100 000 kr', () => {
    expect(calcCarBenefit({ year: 2027, newCarPrice: 400000, fuel: 'gas' }).reducedPrice).toBe(300000);
  });
});
