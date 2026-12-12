// Kontering av Stripe-saldotransaktioner (public.stripe_ledger_events) i
// Granskning. Pengarna ligger på Stripe-saldot tills Stripe betalar ut dem,
// så saldot bokförs på ett eget konto, 1686 Fordringar för kontokort och
// kuponger (BAS 2026), och utbetalningen flyttar det till 1930:
//
//   kortbetalning av faktura  1686 D / 1510 K  (App.jsx, när webhooken kommer)
//   Stripes avgift            6570 D / 1686 K  (säker, beloppet kommer från Stripe)
//   annan försäljning         1686 D / 30xx K + moms K  (momssats väljs av användaren)
//   återbetalning             30xx D + moms D / 1686 K  (momssats väljs av användaren)
//   utbetalning till banken   1930 D / 1686 K  (säker)
//   chargeback (tvist)        6351 D + avgift 6570 D / 1686 K; vunnen tvist
//                             tillbaka: 1686 D / 6351 K (2026-12-08)
//
// Stripes kortavgifter är momsfria finansiella tjänster, ingen omvänd moms.

export interface StripeItem {
  id?: string;
  type?: string;
  currency?: string;
  amount?: unknown;
  fee?: unknown;
  description?: string | null;
  matched_invoice_id?: string | null;
  platform_fee_amount?: unknown;
  created_at_stripe?: string | null;
}
export type StripeCategory = 'platform_fee' | 'invoice_fee' | 'invoice_paid' | 'sale' | 'refund' | 'payout' | 'dispute' | 'fee' | 'manual';
export interface StripeChoice { feeAccount?: string; bankAccount?: string; lossAccount?: string; account?: string; vatRate?: unknown; vatAccount?: string | null }
export interface StripeRow { account: string; debet: number; kredit: number }
export interface StripeVerification { date: string; source: 'stripe_ledger'; sourceId?: string; description: string; rows: StripeRow[] }

export const STRIPE_BALANCE_ACCOUNT = '1686';
export const STRIPE_FEE_ACCOUNT = '6570';
export const BANK_ACCOUNT = '1930';
export const STRIPE_DISPUTE_ACCOUNT = '6351'; // Konstaterade förluster på kundfordringar

/** Stripe bokför en tvist som en justering med texten "Chargeback ..." eller "dispute". */
const isDisputeAdjustment = (item: StripeItem | null | undefined): boolean => item?.type === 'adjustment' && /chargeback|dispute/i.test(String(item.description || ''));

const round2 = (v: unknown): number => Math.round((Number(v) || 0) * 100) / 100;

/**
 * Vilket kortläge en rad visas som. 'safe' betyder att allt i konteringen
 * kommer direkt från Stripe och kan bokföras utan att användaren väljer något.
 */
export function categorizeStripeItem(item: StripeItem | null | undefined): StripeCategory {
  if (!item || item.currency !== 'sek') return 'manual';
  const amount = Number(item.amount) || 0;
  const fee = Number(item.fee) || 0;
  // Äldre rader från tiden med destination charges (före direct charges).
  if (item.type === 'transfer' && item.matched_invoice_id && Number(item.platform_fee_amount) > 0) return 'platform_fee';
  if (item.type === 'charge' || item.type === 'payment') {
    if (item.matched_invoice_id) return fee > 0 ? 'invoice_fee' : 'invoice_paid';
    return amount > 0 ? 'sale' : 'manual';
  }
  if (item.type === 'refund' || item.type === 'payment_refund') return amount < 0 ? 'refund' : 'manual';
  if (item.type === 'payout') return amount < 0 ? 'payout' : 'manual';
  if (isDisputeAdjustment(item) && amount !== 0) return 'dispute';
  if (item.type === 'stripe_fee' || item.type === 'tax_fee') return amount < 0 ? 'fee' : 'manual';
  return 'manual';
}

// 'fee' (fristående avgifter för t.ex. Billing eller Radar) är inte säker:
// de kan ha moms med omvänd skattskyldighet, så användaren kontrollerar mot
// Stripes faktura. Själva kortavgiften (invoice_fee, och avgiften på en
// försäljning) är momsfri.
export const SAFE_STRIPE_CATEGORIES = new Set<StripeCategory>(['platform_fee', 'invoice_fee', 'invoice_paid', 'payout']);

export function isSafeStripeItem(item: StripeItem | null | undefined): boolean {
  return SAFE_STRIPE_CATEGORIES.has(categorizeStripeItem(item));
}

function splitVat(gross: number, vatRate: number): { net: number; vat: number } {
  const net = vatRate > 0 ? round2(gross / (1 + vatRate / 100)) : gross;
  return { net, vat: round2(gross - net) };
}

/**
 * Verifikationen för en rad, eller null om det inte finns något att bokföra
 * (t.ex. en fakturabetalning utan avgift, som redan bokförts via fakturan).
 * `choice` = { account, vatRate, vatAccount } för försäljning/återbetalning,
 * och { feeAccount, bankAccount } om användaren bytt avgifts- eller bankkonto.
 */
export function buildStripeVerification(item: StripeItem, choice: StripeChoice = {}): StripeVerification | null {
  const category = categorizeStripeItem(item);
  const date = String(item.created_at_stripe || '').split('T')[0];
  const base = { date, source: 'stripe_ledger' as const, sourceId: item.id };
  const fee = round2(item.fee);
  const amount = round2(item.amount);
  const feeAccount = choice.feeAccount || STRIPE_FEE_ACCOUNT;
  const bankAccount = choice.bankAccount || BANK_ACCOUNT;
  // En negativ avgift är en avgift Stripe betalat tillbaka.
  const feeRows: StripeRow[] = fee > 0
    ? [{ account: feeAccount, debet: fee, kredit: 0 }, { account: STRIPE_BALANCE_ACCOUNT, debet: 0, kredit: fee }]
    : fee < 0
      ? [{ account: STRIPE_BALANCE_ACCOUNT, debet: -fee, kredit: 0 }, { account: feeAccount, debet: 0, kredit: -fee }]
      : [];

  switch (category) {
    case 'platform_fee': {
      const platformFee = round2(item.platform_fee_amount);
      return {
        ...base,
        description: `Stripe plattformsavgift${item.matched_invoice_id ? ` faktura ${item.matched_invoice_id}` : ''}`,
        rows: [{ account: feeAccount, debet: platformFee, kredit: 0 }, { account: bankAccount, debet: 0, kredit: platformFee }],
      };
    }
    case 'invoice_fee':
      return { ...base, description: `Stripe-avgift kortbetalning${item.matched_invoice_id ? ` faktura ${item.matched_invoice_id}` : ''}`, rows: feeRows };
    case 'payout': {
      const out = Math.abs(amount);
      return {
        ...base,
        description: 'Stripe-utbetalning till bankkontot',
        rows: [{ account: bankAccount, debet: out, kredit: 0 }, { account: STRIPE_BALANCE_ACCOUNT, debet: 0, kredit: out }],
      };
    }
    case 'fee': {
      const out = Math.abs(amount);
      return {
        ...base,
        description: `Stripe-avgift${item.description ? ` ${item.description}` : ''}`,
        rows: [{ account: feeAccount, debet: out, kredit: 0 }, { account: STRIPE_BALANCE_ACCOUNT, debet: 0, kredit: out }],
      };
    }
    case 'dispute': {
      // Pengarna dras från saldot när tvisten öppnas: bokas som kundförlust
      // direkt. Vinner företaget kommer en positiv justering som tar tillbaka den.
      const lossAccount = choice.lossAccount || STRIPE_DISPUTE_ACCOUNT;
      const out = Math.abs(amount);
      const rows: StripeRow[] = amount < 0
        ? [{ account: lossAccount, debet: out, kredit: 0 }, { account: STRIPE_BALANCE_ACCOUNT, debet: 0, kredit: out }]
        : [{ account: STRIPE_BALANCE_ACCOUNT, debet: out, kredit: 0 }, { account: lossAccount, debet: 0, kredit: out }];
      return {
        ...base,
        description: amount < 0 ? 'Stripe chargeback (tvist), kundförlust' : 'Stripe chargeback vunnen, tillbaka',
        rows: [...rows, ...feeRows],
      };
    }
    case 'sale':
    case 'refund': {
      if (!choice.account) return null;
      const gross = Math.abs(amount);
      const vatRate = Number(choice.vatRate) || 0;
      const { net, vat } = splitVat(gross, vatRate);
      const isSale = category === 'sale';
      const rows: StripeRow[] = isSale
        ? [{ account: STRIPE_BALANCE_ACCOUNT, debet: gross, kredit: 0 }, { account: choice.account as string, debet: 0, kredit: net }]
        : [{ account: choice.account as string, debet: net, kredit: 0 }, { account: STRIPE_BALANCE_ACCOUNT, debet: 0, kredit: gross }];
      if (vat > 0 && choice.vatAccount) rows.push(isSale ? { account: choice.vatAccount, debet: 0, kredit: vat } : { account: choice.vatAccount, debet: vat, kredit: 0 });
      return {
        ...base,
        description: `${isSale ? 'Stripe-försäljning' : 'Stripe-återbetalning'}${item.description ? ` ${item.description}` : ''}`,
        rows: [...rows, ...feeRows],
      };
    }
    default:
      return null;
  }
}
