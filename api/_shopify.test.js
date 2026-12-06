import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'crypto';
import {
  normalizeShop, verifyQueryHmac, verifyWebhookHmac, createState, verifyState, authorizeUrl,
  orderRateSplit, buildShopifyDays, localDate, accessTokenFor, tokenColumns, readCookie,
} from './_shopify.js';
import { buildOnslipVerification, isBalanced, isSafeOnslipItem } from '../src/utils/onslipLedger.js';

beforeEach(() => {
  process.env.SHOPIFY_API_KEY = 'nyckel';
  process.env.SHOPIFY_API_SECRET = 'hush';
  process.env.EMAIL_SECRET_KEY = 'test-hemlighet';
});

const money = (amount, currencyCode = 'SEK') => ({ shopMoney: { amount: String(amount), currencyCode } });
let n = 0;
function order({ total, tax = [], country = 'SE', tx = [], test = false, giftCard = false }) {
  n += 1;
  return {
    id: `gid://shopify/Order/${n}`,
    test,
    shippingAddress: { countryCodeV2: country },
    totalPriceSet: money(total),
    taxLines: tax.map(([rate, amount]) => ({ rate, priceSet: money(amount) })),
    lineItems: { pageInfo: { hasNextPage: false }, nodes: [{ isGiftCard: giftCard }] },
    transactions: tx.map(([kind, amount, at, gateway = 'shopify_payments', status = 'SUCCESS']) => ({ kind, status, gateway, formattedGateway: gateway, processedAt: at, test, amountSet: money(amount) })),
  };
}
const asItem = (day) => ({ id: 'x', source: 'shopify', report_date: day.date, summary: day.summary });

describe('butikens adress', () => {
  it('tolkar det kunden skriver', () => {
    expect(normalizeShop('bokix-6nstvd4h')).toBe('bokix-6nstvd4h.myshopify.com');
    expect(normalizeShop('https://admin.shopify.com/store/bokix-6nstvd4h')).toBe('bokix-6nstvd4h.myshopify.com');
    expect(normalizeShop('Butik.myshopify.com/admin')).toBe('butik.myshopify.com');
    expect(normalizeShop('evil.com')).toBeNull();
    expect(normalizeShop('butik.myshopify.com.evil.com')).toBeNull();
    expect(normalizeShop('')).toBeNull();
  });
});

describe('hmac och state', () => {
  it('Shopifys eget exempel (secret "hush") godkänns, ändrad parameter nekas', () => {
    const q = { code: '0907a61c0c8d55e99db179b68161bc00', shop: 'some-shop.myshopify.com', state: '0.6784241404160823', timestamp: '1337178173', hmac: '700e2dadb827fcc8609e9d5ce208b2e9cdaab9df07390d2cbca10d7c328fc4bf' };
    expect(verifyQueryHmac(q)).toBe(true);
    expect(verifyQueryHmac({ ...q, shop: 'annan.myshopify.com' })).toBe(false);
    expect(verifyQueryHmac({ ...q, hmac: undefined })).toBe(false);
  });

  it('värden med = och % (host) godkänns som Shopify räknar dem, i adressens form', async () => {
    const crypto = await import('node:crypto');
    const raw = 'code=abc&host=YWRtaW4uc2hvcGlmeS5jb20vc3RvcmUveA%3D%3D&shop=x.myshopify.com&state=e30.sig&timestamp=1';
    const hmac = crypto.createHmac('sha256', 'hush').update(raw).digest('hex');
    const q = { code: 'abc', host: 'YWRtaW4uc2hvcGlmeS5jb20vc3RvcmUveA==', shop: 'x.myshopify.com', state: 'e30.sig', timestamp: '1', hmac };
    expect(verifyQueryHmac(q)).toBe(true);
    expect(verifyQueryHmac(q, 'hush', `/api/shopify/callback?${raw}&hmac=${hmac}`)).toBe(true);
    expect(verifyQueryHmac({ ...q, host: 'annat' })).toBe(false);
    expect(verifyQueryHmac(q, 'fel')).toBe(false);
  });

  it('webhookens hmac är base64 över råa kroppen', () => {
    const body = '{"shop_domain":"a.myshopify.com"}';
    const sig = crypto.createHmac('sha256', 'hush').update(body).digest('base64');
    expect(verifyWebhookHmac(body, sig)).toBe(true);
    expect(verifyWebhookHmac(`${body} `, sig)).toBe(false);
  });

  it('state håller ihop, ändrad eller gammal nekas', () => {
    const s = createState({ user_id: 'u1', company_id: 'c1', shop: 'a.myshopify.com' });
    expect(verifyState(s)).toMatchObject({ user_id: 'u1', company_id: 'c1', shop: 'a.myshopify.com' });
    const [json, sig] = s.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(json, 'base64url')), company_id: 'c2' })).toString('base64url');
    expect(verifyState(`${forged}.${sig}`)).toBeNull();
    expect(verifyState(s, -1)).toBeNull();
  });

  it('authorize-adressen har rätt parametrar och cookien läses', () => {
    const u = new URL(authorizeUrl('a.myshopify.com', 'st'));
    expect(u.origin + u.pathname).toBe('https://a.myshopify.com/admin/oauth/authorize');
    expect(u.searchParams.get('client_id')).toBe('nyckel');
    expect(u.searchParams.get('scope')).toContain('read_orders');
    expect(u.searchParams.get('state')).toBe('st');
    expect(readCookie('a=1; bokix_shopify_oauth_state=x%2Ey', 'bokix_shopify_oauth_state')).toBe('x.y');
  });
});

describe('momsen per order', () => {
  it('en sats: hela beloppet på 25 %', () => {
    expect(orderRateSplit(order({ total: 125, tax: [[0.25, 25]] })).parts).toEqual([{ rate: 25, vat: 25, gross: 125 }]);
  });
  it('två satser och öresavrundning', () => {
    // 100 kr bok (6 %) + 199 kr tröja (25 %) + frakt 49 kr (25 %)
    const s = orderRateSplit(order({ total: 348, tax: [[0.06, 5.66], [0.25, 49.6]] }));
    expect(s.parts.reduce((a, p) => a + p.gross, 0)).toBeCloseTo(348, 2);
    expect(s.parts.find(p => p.rate === 6).vat).toBe(5.66);
    expect(s.reasons).toEqual([]);
  });
  it('del utan moms märks', () => {
    expect(orderRateSplit(order({ total: 225, tax: [[0.25, 25]] })).reasons).toContain('untaxed');
  });
});

describe('dagsavslut', () => {
  it('betalning och full återbetalning dagen efter, båda går jämnt ut', () => {
    const days = buildShopifyDays([order({ total: 125, tax: [[0.25, 25]], tx: [['SALE', 125, '2026-12-01T10:00:00Z'], ['REFUND', 125, '2026-12-02T09:00:00Z']] })]);
    expect(days.map(d => d.date)).toEqual(['2026-12-01', '2026-12-02']);
    expect(days[0].summary.vat).toEqual([{ rate: 25, gross: 125, net: 100, vat: 25 }]);
    expect(days[0].summary.payments).toEqual([{ method: 'card', name: null, amount: 125 }]);
    expect(days[1].summary.vat).toEqual([{ rate: 25, gross: -125, net: -100, vat: -25 }]);
    expect(days[1].summary.returns).toBe(125);
    for (const d of days) {
      expect(isSafeOnslipItem(asItem(d))).toBe(true);
      expect(isBalanced(buildOnslipVerification(asItem(d)))).toBe(true);
    }
  });

  it('svensk tid: 23.30 UTC räknas till nästa dag', () => {
    expect(localDate('2026-12-01T23:30:00Z')).toBe('2026-12-02');
    const days = buildShopifyDays([order({ total: 50, tax: [[0.25, 10]], tx: [['SALE', 50, '2026-12-01T23:30:00Z']] })]);
    expect(days[0].date).toBe('2026-12-02');
  });

  it('flera ordrar samma dag summeras, misslyckade och auktoriseringar räknas inte', () => {
    const days = buildShopifyDays([
      order({ total: 125, tax: [[0.25, 25]], tx: [['AUTHORIZATION', 125, '2026-12-01T08:00:00Z'], ['CAPTURE', 125, '2026-12-01T10:00:00Z']] }),
      order({ total: 106, tax: [[0.06, 6]], tx: [['SALE', 106, '2026-12-01T11:00:00Z', 'shopify_payments', 'FAILURE']] }),
      order({ total: 106, tax: [[0.06, 6]], tx: [['SALE', 106, '2026-12-01T12:00:00Z']] }),
    ]);
    expect(days).toHaveLength(1);
    expect(days[0].summary.receipts).toBe(2);
    expect(days[0].total).toBe(231);
    expect(isBalanced(buildOnslipVerification(asItem(days[0])))).toBe(true);
  });

  it('Klarna och presentkort blir betalsätt att välja konto för', () => {
    const days = buildShopifyDays([order({ total: 200, tax: [[0.25, 40]], tx: [['SALE', 150, '2026-12-01T10:00:00Z', 'klarna'], ['SALE', 50, '2026-12-01T10:00:00Z', 'gift_card']] })]);
    expect(days[0].summary.payments.map(p => p.name)).toEqual(['klarna', 'Presentkort']);
    expect(isSafeOnslipItem(asItem(days[0]))).toBe(false);
    expect(isBalanced(buildOnslipVerification(asItem(days[0]), { payAccounts: { other: '1680' } }))).toBe(true);
  });

  it('utlandsförsäljning, sålda presentkort och delvis återbetalning med flera satser märks för kontroll', () => {
    const [de] = buildShopifyDays([order({ total: 119, tax: [[0.19, 19]], country: 'DE', tx: [['SALE', 119, '2026-12-01T10:00:00Z']] })]);
    expect(de.summary.review).toEqual(expect.arrayContaining(['foreign_country', 'foreign_rate']));
    expect(isSafeOnslipItem(asItem(de))).toBe(false);
    const [gc] = buildShopifyDays([order({ total: 500, giftCard: true, tx: [['SALE', 500, '2026-12-01T10:00:00Z']] })]);
    expect(gc.summary.review).toContain('gift_card_sold');
    const days = buildShopifyDays([order({ total: 348, tax: [[0.06, 5.66], [0.25, 49.6]], tx: [['SALE', 348, '2026-12-01T10:00:00Z'], ['REFUND', 100, '2026-12-03T10:00:00Z']] })]);
    expect(days[0].summary.review).toBeUndefined();
    expect(days[1].summary.review).toContain('partial_mixed');
  });

  it('testordrar räknas bara i utvecklingsbutiker, och bara dagar inom fönstret', () => {
    const o = order({ total: 125, tax: [[0.25, 25]], test: true, tx: [['SALE', 125, '2026-12-01T10:00:00Z', 'bogus']] });
    expect(buildShopifyDays([o])).toHaveLength(0);
    const [d] = buildShopifyDays([o], { devStore: true });
    expect(d.summary.payments[0].method).toBe('card');
    expect(buildShopifyDays([o], { devStore: true, fromDate: '2026-12-02' })).toHaveLength(0);
  });
});

describe('nyckeln förnyas', () => {
  it('förnyar när den snart går ut och sparar det nya paret', async () => {
    const now = Date.parse('2026-12-06T12:00:00Z');
    const conn = { user_id: 'u1', company_id: 'c1', shop: 'a.myshopify.com', ...tokenColumns({ access_token: 'gammal', refresh_token: 'r1', expires_in: 60 }, now) };
    const saved = [];
    const admin = { from: () => ({ update: (v) => ({ eq: () => ({ eq: async () => { saved.push(v); return { error: null }; } }) }) }) };
    const fetchMock = vi.fn(async (_url, opts) => {
      expect(String(opts.body)).toContain('grant_type=refresh_token');
      expect(String(opts.body)).toContain('refresh_token=r1');
      return { ok: true, status: 200, json: async () => ({ access_token: 'ny', refresh_token: 'r2', expires_in: 3600, refresh_token_expires_in: 7776000 }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    expect(await accessTokenFor(admin, conn, now)).toBe('ny');
    expect(saved).toHaveLength(1);
    expect(saved[0].access_token).not.toContain('ny');
    // Nästa gång används den nya utan att fråga Shopify.
    expect(await accessTokenFor(admin, conn, now)).toBe('ny');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
