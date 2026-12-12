// ── Bilförmån (Skatteverket, kontrollerat 2026-11-16) ─────────────────────
// Källa: Skatteverket "Bilförmånsberäkning" (arbetsgivare) och Belopp och
// procent 2026. Gäller bilar som tagits i trafik från 1 juli 2021.
//
//  Förmånsvärde per år =
//      0,29 × prisbasbeloppet
//    + nybilspriset × (70 % av statslåneräntan 30 nov året före + 1 %)
//      (statslåneräntan räknas som lägst 0,5 %)
//    + 13 % av nybilspriset
//    + bilens årliga fordonsskatt
//  Nybilspriset inkluderar extrautrustning. Miljöbilar: el- och vätgasbilar
//  sätts ned med 350 000 kr, laddhybrider med 140 000 kr, gasbilar med
//  100 000 kr (Skatteverket, inget slutdatum per 2026-12-05), dock högst 50 %
//  av nybilspriset. Elhybrider sätts inte ned.
//
// Skatteverkets exempel 2026: 322 000 kr, fordonsskatt 4 050 kr ger
// 17 168 + 8 967 + 41 860 + 4 050 = 72 045 kr per år.
export interface CarBenefitYear {
  priceBaseAmount: number;
  /** Statslåneräntan 30 november året före, i procent. */
  governmentRate: number;
}

export const CAR_BENEFIT_YEARS: Record<number, CarBenefitYear> = {
  2026: { priceBaseAmount: 59200, governmentRate: 2.55 },
  // Prisbasbelopp 2027 och statslåneräntan 30 november 2026 (2,88 %).
  2027: { priceBaseAmount: 59600, governmentRate: 2.88 },
};
const REDUCTION: Record<string, number> = { el: 350000, laddhybrid: 140000, gas: 100000 };

export interface CarBenefitInput {
  year: number | string;
  newCarPrice?: number | string;
  extras?: number | string;
  vehicleTax?: number | string;
  /** 'el', 'laddhybrid', 'gas' eller något annat (ingen nedsättning). */
  fuel?: string;
}

export interface CarBenefitResult {
  yearly: number;
  monthly: number;
  parts: { base: number; interest: number; price: number; tax: number };
  reducedPrice: number;
}

/** Förmånsvärdet per år och månad, eller null om året saknas i tabellen
 * (då ska Skatteverkets egen beräkning användas). */
export function calcCarBenefit({ year, newCarPrice, extras = 0, vehicleTax = 0, fuel = 'annat' }: CarBenefitInput): CarBenefitResult | null {
  const y = CAR_BENEFIT_YEARS[year as number];
  if (!y) return null;
  const price = Math.max(0, (Number(newCarPrice) || 0) + (Number(extras) || 0));
  if (!price) return null;
  const cut = REDUCTION[fuel] ? Math.min(REDUCTION[fuel], price * 0.5) : 0;
  const reducedPrice = price - cut;
  const rate = Math.max(0.5, y.governmentRate) * 0.7 + 1;
  const parts = {
    base: Math.floor(0.29 * y.priceBaseAmount),
    interest: Math.floor(reducedPrice * rate / 100),
    price: Math.floor(reducedPrice * 0.13),
    tax: Math.floor(Number(vehicleTax) || 0),
  };
  const yearly = parts.base + parts.interest + parts.price + parts.tax;
  return { yearly, monthly: Math.round(yearly / 12), parts, reducedPrice };
}
