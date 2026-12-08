import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'crypto';
import {
  normalizeShop, missingScopes, verifyQueryHmac, verifyWebhookHmac, createState, verifyState, authorizeUrl,
  orderRateSplit, buildShopifyDays, localDate, accessTokenFor, tokenColumns, readCookie,
  remainingSummary, saveShopifyDays, payoutSummary, lineUnitNet,
} from './_shopify.js';
import { buildOnslipVerification, isBalanced, isSafeOnslipItem } from '../src/utils/onslipLedger.js';

beforeEach(() => {
  process.env.SHOPIFY_API_KEY = 'nyckel';
  process.env.SHOPIFY_API_SECRET = 'hush';
  process.env.EMAIL_SECRET_KEY = 'test-hemlighet';
});

const money = (amount, currencyCode = 'SEK') => ({ shopMoney: { amount: String(amount), currencyCode } });
let n = 0;
function order({ total, tax = [], country = 'SE', tx = [], test = false, giftCard = false, currency = null }) {
  n += 1;
  return {
    id: `gid://shopify/Order/${n}`,
    test,
    shippingAddress: { countryCodeV2: country },
    totalPriceSet: currency ? { shopMoney: { amount: String(total), currencyCode: currency } } : money(total),
    taxLines: tax.map(([rate, amount]) => ({ rate, priceSet: money(amount) })),
    lineItems: { pageInfo: { hasNextPage: false }, nodes: giftCard ? [{ isGiftCard: true, discountedTotalSet: money(giftCard === true ? total : giftCard) }] : [{ isGiftCard: false }] },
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

  it('OSS: EU-konsument med landets moms bokas på 3106 och 2670, säkert', () => {
    const [de] = buildShopifyDays([order({ total: 119, tax: [[0.19, 19]], country: 'DE', tx: [['SALE', 119, '2026-12-01T10:00:00Z']] })]);
    expect(de.summary.review).toBeUndefined();
    expect(de.summary.vat).toEqual([{ rate: 19, gross: 119, net: 100, vat: 19, kind: 'oss', country: 'DE' }]);
    expect(isSafeOnslipItem(asItem(de))).toBe(true);
    const v = buildOnslipVerification(asItem(de));
    expect(v.rows).toEqual(expect.arrayContaining([{ account: '3106', debet: 0, kredit: 100, ossCountry: 'DE', ossRate: 19 }, { account: '2670', debet: 0, kredit: 19, ossCountry: 'DE', ossRate: 19 }]));
    expect(isBalanced(v)).toBe(true);
  });

  it('EU-kund med svensk moms (under OSS-gränsen) är vanlig svensk försäljning', () => {
    const [fi] = buildShopifyDays([order({ total: 125, tax: [[0.25, 25]], country: 'FI', tx: [['SALE', 125, '2026-12-01T10:00:00Z']] })]);
    expect(fi.summary.vat).toEqual([{ rate: 25, gross: 125, net: 100, vat: 25 }]);
    expect(isSafeOnslipItem(asItem(fi))).toBe(true);
  });

  it('export utan moms på 3105 är säkert; momsfritt till EU kontrolleras och bokas på 3108', () => {
    const [no] = buildShopifyDays([order({ total: 300, country: 'NO', tx: [['SALE', 300, '2026-12-01T10:00:00Z']] })]);
    expect(no.summary.review).toBeUndefined();
    expect(buildOnslipVerification(asItem(no)).rows).toContainEqual({ account: '3105', debet: 0, kredit: 300 });
    expect(isSafeOnslipItem(asItem(no))).toBe(true);
    const [dk] = buildShopifyDays([order({ total: 400, country: 'DK', tx: [['SALE', 400, '2026-12-01T10:00:00Z']] })]);
    expect(dk.summary.review).toEqual(['eu_untaxed']);
    expect(buildOnslipVerification(asItem(dk)).rows).toContainEqual({ account: '3108', debet: 0, kredit: 400 });
    const [us] = buildShopifyDays([order({ total: 125, tax: [[0.25, 25]], country: 'US', tx: [['SALE', 125, '2026-12-01T10:00:00Z']] })]);
    expect(us.summary.review).toEqual(['export_vat']);
  });

  it('butik i euro räknas om med Riksbankens kurs, utan kurs kontrolleras dagen', () => {
    const o = order({ total: 10, tax: [[0.25, 2]], currency: 'EUR', tx: [['SALE', 10, '2026-12-01T10:00:00Z']] });
    const [d] = buildShopifyDays([o], { fx: (c, date) => (c === 'EUR' && date === '2026-12-01' ? 11 : 0) });
    expect(d.summary.vat).toEqual([{ rate: 25, gross: 110, net: 88, vat: 22 }]);
    expect(d.summary.payments[0].amount).toBe(110);
    expect(d.summary.fxRate).toBe(11);
    expect(d.summary.review).toBeUndefined();
    const [x] = buildShopifyDays([o]);
    expect(x.summary.review).toEqual(['currency']);
  });

  it('delvis återbetalning med flera satser märks för kontroll', () => {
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

// 2026-12-08: presentkort på 2421, dagen fylls på under dagen, tillägg
// efter bokförd dag, utbetalningar.
describe('presentkort', () => {
  it('ett sålt presentkort blir skuld på 2421 och resten försäljning med moms', () => {
    const [d] = buildShopifyDays([order({ total: 625, tax: [[0.25, 25]], giftCard: 500, tx: [['SALE', 625, '2026-12-01T10:00:00Z']] })]);
    expect(d.summary.review).toBeUndefined();
    expect(d.summary.giftcards).toBe(500);
    expect(d.summary.vat).toEqual([{ rate: 25, gross: 125, net: 100, vat: 25 }]);
    const v = buildOnslipVerification(asItem(d));
    expect(v.rows).toContainEqual({ account: '2421', debet: 0, kredit: 500 });
    expect(v.rows).toContainEqual({ account: '1686', debet: 625, kredit: 0 });
    expect(isBalanced(v)).toBe(true);
    expect(isSafeOnslipItem(asItem(d))).toBe(true);
  });

  it('betalning med presentkort tar ner 2421', () => {
    const [d] = buildShopifyDays([order({ total: 125, tax: [[0.25, 25]], tx: [['SALE', 125, '2026-12-01T10:00:00Z', 'gift_card']] })]);
    const v = buildOnslipVerification(asItem(d));
    expect(v.rows).toContainEqual({ account: '2421', debet: 125, kredit: 0 });
    expect(isSafeOnslipItem(asItem(d))).toBe(true);
  });
});

describe('dagen fylls på', () => {
  const full = { vat: [{ rate: 25, gross: 250, net: 200, vat: 50 }], payments: [{ method: 'card', name: null, amount: 250 }], total: 250, returns: 0, receipts: 2 };
  it('det som kommit efter den bokförda delen blir ett tillägg', () => {
    const booked = { vat: [{ rate: 25, gross: 125, net: 100, vat: 25 }], payments: [{ method: 'card', name: null, amount: 125 }], total: 125, returns: 0, receipts: 1 };
    const rest = remainingSummary(full, [booked]);
    expect(rest).toMatchObject({ vat: [{ rate: 25, gross: 125, net: 100, vat: 25 }], payments: [{ method: 'card', amount: 125 }], total: 125, receipts: 1, part: 2 });
    expect(remainingSummary(full, [full])).toBeNull();
  });

  function fakeAdmin(rows) {
    const calls = [];
    const q = (table) => {
      const st = { filters: [], op: 'select' };
      const api = {
        select: () => api, eq: (k, v) => { st.filters.push([k, v]); return api; }, in: () => api,
        is: (k, v) => { st.filters.push([k, v]); return api; },
        update: (v) => { st.op = 'update'; st.payload = v; return api; },
        delete: () => { st.op = 'delete'; return api; },
        upsert: (v) => { st.op = 'upsert'; st.payload = v; return api; },
        then: (resolve) => {
          calls.push({ table, ...st });
          if (st.op === 'select') return resolve({ data: rows, error: null });
          if (st.op === 'upsert') { st.payload.forEach(r => rows.push({ id: `n${rows.length}`, ...r, reviewed_at: null })); return resolve({ data: st.payload.map(() => ({ id: 'x' })), error: null }); }
          if (st.op === 'update') { const id = st.filters.find(f => f[0] === 'id')?.[1]; const r = rows.find(x => x.id === id && !x.reviewed_at); if (r) Object.assign(r, st.payload); return resolve({ error: null }); }
          return resolve({ error: null });
        },
      };
      return api;
    };
    return { admin: { from: q }, calls, rows };
  }
  const conn = { user_id: 'u1', company_id: 'c1', shop: 'a.myshopify.com', shop_name: 'Butiken' };

  it('dagens rad märks live och uppdateras när fler ordrar kommer', async () => {
    const { admin, rows } = fakeAdmin([]);
    const half = { date: '2026-12-08', summary: { ...full, vat: [{ rate: 25, gross: 125, net: 100, vat: 25 }], payments: [{ method: 'card', name: null, amount: 125 }], total: 125, receipts: 1 } };
    expect(await saveShopifyDays(admin, conn, [half], { today: '2026-12-08' })).toBe(1);
    expect(rows[0].summary.live).toBe(true);
    expect(isSafeOnslipItem({ source: 'shopify', summary: rows[0].summary })).toBe(false);
    expect(await saveShopifyDays(admin, conn, [{ date: '2026-12-08', summary: full }], { today: '2026-12-09' })).toBe(0);
    expect(rows).toHaveLength(1);
    expect(rows[0].summary.total).toBe(250);
    expect(rows[0].summary.live).toBeUndefined();
  });

  it('bokförd dag ändras aldrig, skillnaden blir en ny rad', async () => {
    const booked = { id: 'b', onslip_key: 'shopify:a.myshopify.com:2026-12-07', report_date: '2026-12-07', reviewed_at: '2026-12-08T08:00:00Z',
      summary: { vat: [{ rate: 25, gross: 125, net: 100, vat: 25 }], payments: [{ method: 'card', name: null, amount: 125 }], total: 125, receipts: 1 } };
    const { admin, rows } = fakeAdmin([booked]);
    expect(await saveShopifyDays(admin, conn, [{ date: '2026-12-07', summary: full }])).toBe(1);
    expect(rows[0].summary.total).toBe(125);
    expect(rows[1].onslip_key).toBe('shopify:a.myshopify.com:2026-12-07:2');
    expect(rows[1].summary.total).toBe(125);
    const v = buildOnslipVerification({ ...rows[1], source: 'shopify' });
    expect(v.description).toContain('tillägg 1');
    expect(isBalanced(v)).toBe(true);
  });
});

describe('utbetalningar', () => {
  const m = (a) => ({ amount: String(a) });
  const zero = { chargesGross: m(0), chargesFee: m(0), refundsFeeGross: m(0), refundsFee: m(0), adjustmentsGross: m(0), adjustmentsFee: m(0), reservedFundsGross: m(0), reservedFundsFee: m(0), retriedPayoutsGross: m(0), retriedPayoutsFee: m(0), advanceGross: m(0), advanceFees: m(0) };
  it('banken och avgiften mot 1686', () => {
    const s = payoutSummary({ id: 'gid://shopify/ShopifyPaymentsPayout/9', status: 'PAID', transactionType: 'DEPOSIT', net: { amount: '970.00', currencyCode: 'SEK' }, summary: { ...zero, chargesGross: m(1000), chargesFee: m(30) } });
    expect(s).toMatchObject({ kind: 'payout', net: 970, fee: 30, gross: 1000 });
    expect(s.review).toBeUndefined();
    const item = { id: 'p', source: 'shopify', report_date: '2026-12-05', summary: s };
    expect(isSafeOnslipItem(item)).toBe(true);
    const v = buildOnslipVerification(item);
    expect(v.rows).toEqual([
      { account: '1930', debet: 970, kredit: 0 },
      { account: '6570', debet: 30, kredit: 0 },
      { account: '1686', debet: 0, kredit: 1000 },
    ]);
  });
  it('justeringar ligger kvar på 1686; förskott och uttag kontrolleras för hand', () => {
    const adj = payoutSummary({ id: 'y', status: 'PAID', net: { amount: '400', currencyCode: 'SEK' }, summary: { ...zero, chargesGross: m(500), adjustmentsGross: m(-100) } });
    expect(adj.review).toBeUndefined();
    expect(adj.adjustments).toBe(-100);
    const adv = payoutSummary({ id: 'z', status: 'PAID', net: { amount: '900', currencyCode: 'SEK' }, summary: { ...zero, advanceGross: m(900) } });
    expect(adv.review).toEqual(['payout_other']);
    const s = payoutSummary({ id: 'x', status: 'PAID', transactionType: 'WITHDRAWAL', net: { amount: '50', currencyCode: 'SEK' }, summary: { ...zero, adjustmentsGross: m(-50) } });
    expect(s.review).toEqual(['payout_withdrawal']);
    expect(s.net).toBe(-50);
    expect(isSafeOnslipItem({ summary: s })).toBe(false);
  });
});

describe('produkter till artiklar', () => {
  it('en artikel per variant, pris utan moms, inköpspris och streckkod', async () => {
    const { productToArticles } = await import('./_shopify.js');
    const list = productToArticles({ title: 'Mössa', variants: { nodes: [
      { id: 'gid://shopify/ProductVariant/11', title: 'Röd', sku: 'MOS-R', barcode: '735', price: '250.00', taxable: true, inventoryItem: { unitCost: { amount: '80' } } },
      { id: 'gid://shopify/ProductVariant/12', title: 'Default Title', sku: '', barcode: '', price: '100.00', taxable: false },
    ] } }, { taxesIncluded: true });
    expect(list[0]).toMatchObject({ articleNumber: 'MOS-R', description: 'Mössa – Röd', unitPrice: 200, purchasePrice: 80, vatRate: 25, account: '3001', ean: '735', shopifyVariantId: '11', type: 'vara' });
    expect(list[1]).toMatchObject({ articleNumber: '', description: 'Mössa', unitPrice: 100, purchasePrice: '', vatRate: 0, account: '3004', shopifyVariantId: '12' });
    expect(productToArticles({ title: 'X', variants: { nodes: [{ id: '1', title: 'Default Title', price: '125', taxable: true }] } }, { taxesIncluded: false })[0].unitPrice).toBe(125);
  });
});

describe('missingScopes', () => {
  it('visar behörigheter butiken saknar, write_ räcker för read_', () => {
    expect(missingScopes(null)).toEqual([]);
    const all = 'read_orders,read_customers,write_products,read_inventory,read_locations,read_shopify_payments_payouts,read_shopify_payments_disputes,read_returns,read_fulfillments';
    expect(missingScopes(all)).toEqual(['read_shopify_payments_accounts']);
    expect(missingScopes(all + ',read_shopify_payments_accounts')).toEqual([]);
  });
});

describe('chargebacks och kurser', () => {
  it('förlorad chargeback: 6351 mot 1686, alltid för hand', async () => {
    const { disputeSummary } = await import('./_shopify.js');
    const { buildOnslipVerification: build, isSafeOnslipItem: safe, isBalanced: bal } = await import('../src/utils/onslipLedger.js');
    const summary = disputeSummary({ id: 'gid://shopify/ShopifyPaymentsDispute/7', status: 'LOST', amount: { amount: '250.00', currencyCode: 'SEK' }, reasonDetails: { reason: 'FRAUDULENT' }, order: { name: '#1001' } });
    expect(summary).toMatchObject({ kind: 'dispute', amount: 250, status: 'LOST', reason: 'FRAUDULENT', order: '#1001' });
    const item = { id: 'd', source: 'shopify', report_date: '2026-12-05', summary };
    expect(safe(item)).toBe(false);
    const v = build(item);
    expect(v.rows).toEqual([{ account: '6351', debet: 250, kredit: 0 }, { account: '1686', debet: 0, kredit: 250 }]);
    expect(bal(v)).toBe(true);
  });

  it('kursen för en helgdag är närmast föregående bankdags', async () => {
    const { makeFx, fetchRiksbankRates } = await import('./_shopify.js');
    const fetchImpl = async (url) => ({ ok: true, json: async () => (url.includes('SEKEURPMI') ? [{ date: '2026-12-04', value: 11.5 }] : []) });
    const rates = await fetchRiksbankRates('EUR', '2026-11-24', '2026-12-06', { fetchImpl });
    const fx = makeFx(new Map([['EUR', rates]]));
    expect(fx('EUR', '2026-12-06')).toBe(11.5);
    expect(fx('EUR', '2026-12-03')).toBe(0);
    expect(fx('USD', '2026-12-06')).toBe(0);
  });
});

describe('sålda artiklar och tillägg (2026-12-08)', () => {
  it('artiklar per dag, returer tillbaka i lager', async () => {
    const o = order({ total: 250, tax: [[0.25, 50]], tx: [['SALE', 250, '2026-12-01T10:00:00Z'], ['REFUND', 125, '2026-12-03T10:00:00Z']] });
    o.lineItems.nodes = [{ isGiftCard: false, sku: 'MOS-R', quantity: 2, name: 'Mössa', variant: { id: 'gid://shopify/ProductVariant/11' } }];
    o.refunds = [{ createdAt: '2026-12-03T10:00:00Z', refundLineItems: { nodes: [{ quantity: 1, restockType: 'RETURN', lineItem: { sku: 'MOS-R', variant: { id: 'gid://shopify/ProductVariant/11' } } }] } }];
    const [d1, d3] = buildShopifyDays([o]);
    expect(d1.summary.items).toEqual([{ sku: 'MOS-R', variant: '11', name: 'Mössa', qty: 2 }]);
    expect(d3.summary.items).toEqual([{ sku: 'MOS-R', variant: '11', name: null, qty: -1 }]);
  });

  it('intäkt utan moms per artikel, returen drar av samma styckpris', () => {
    const o = order({ total: 250, tax: [[0.25, 50]], tx: [['SALE', 250, '2026-12-01T10:00:00Z'], ['REFUND', 125, '2026-12-03T10:00:00Z']] });
    o.lineItems.nodes = [{ id: 'L1', isGiftCard: false, sku: 'MOS-R', quantity: 2, currentQuantity: 1, name: 'Mössa', variant: { id: 'gid://shopify/ProductVariant/11' }, priceAfterAllDiscountsBeforeTaxesSet: { shopMoney: { amount: '100' } } }];
    o.refunds = [{ createdAt: '2026-12-03T10:00:00Z', refundLineItems: { nodes: [{ quantity: 1, restockType: 'RETURN', lineItem: { id: 'L1', sku: 'MOS-R', variant: { id: 'gid://shopify/ProductVariant/11' } } }] } }];
    const [d1, d3] = buildShopifyDays([o]);
    expect(d1.summary.items[0].net).toBe(200);
    expect(d3.summary.items[0].net).toBe(-100);
  });
  it('tillägget behåller OSS, export och artiklar', async () => {
    const { remainingSummary } = await import('./_shopify.js');
    const full = { vat: [{ rate: 19, gross: 238, vat: 38, net: 200, kind: 'oss', country: 'DE' }, { rate: 0, gross: 300, vat: 0, net: 300, kind: 'export' }], payments: [{ method: 'card', amount: 538 }], items: [{ sku: 'A', variant: '1', qty: 3 }], receipts: 2 };
    const booked = [{ vat: [{ rate: 19, gross: 119, vat: 19, net: 100, kind: 'oss', country: 'DE' }], payments: [{ method: 'card', amount: 119 }], items: [{ sku: 'A', variant: '1', qty: 1 }], receipts: 1 }];
    const r = remainingSummary(full, booked);
    expect(r.vat).toEqual([{ rate: 19, gross: 119, vat: 19, net: 100, kind: 'oss', country: 'DE' }, { rate: 0, gross: 300, vat: 0, net: 300, kind: 'export' }]);
    expect(r.items).toEqual([{ sku: 'A', variant: '1', qty: 2 }]);
  });
});

describe('lineUnitNet', () => {
  it('använder priset efter alla rabatter för de styck som finns kvar', () => {
    expect(lineUnitNet({ quantity: 3, currentQuantity: 2, priceAfterAllDiscountsBeforeTaxesSet: { shopMoney: { amount: '160.00' } } })).toBe(80)
  })
  it('allt återbetalat: radens pris minus moms när priserna är inkl. moms', () => {
    expect(lineUnitNet({ quantity: 2, currentQuantity: 0, discountedTotalSet: { shopMoney: { amount: '250' } }, taxLines: [{ priceSet: { shopMoney: { amount: '50' } } }] }, true)).toBe(100)
  })
})
