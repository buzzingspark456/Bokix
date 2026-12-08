// Shopify (webbshop), 2026-12-06. Butiken kopplas med OAuth (authorization
// code grant) från Inställningar → Kopplingar → Shopify. Servern hämtar
// ordrarnas betalningar och återbetalningar en gång om dagen och lägger ett
// dagsavslut per dag i onslip_ledger_events (source = 'shopify'), där det
// godkänns i Bank precis som Onslip och Zettle. Inget bokförs automatiskt.
//
// Läst mot shopify.dev 2026-12-06 (API-version 2026-10):
//  - authorize: https://{shop}/admin/oauth/authorize?client_id&scope&redirect_uri&state
//  - callback: ?code&hmac&shop&state&timestamp. hmac = HMAC-SHA256 (hex) med
//    appens secret över övriga parametrar sorterade, key=value&key=value.
//  - token: POST https://{shop}/admin/oauth/access_token, form-kodat, med
//    expiring=1. Nya appar efter 2026-12-01 måste använda utgående offline-
//    nycklar: access_token gäller 1 timme, refresh_token 90 dagar och byts
//    vid varje förnyelse (grant_type=refresh_token).
//  - Utan read_all_orders syns bara de senaste 60 dagarnas ordrar.
//
// Dagen räknas på pengarna: varje lyckad betalning (SALE/CAPTURE) hamnar på
// dagen den gjordes, i butikens tidszon, och varje återbetalning (REFUND) på
// sin dag med minus. Momsen fördelas efter orderns momsrader. Det som inte
// går att fördela säkert (utlandsförsäljning, presentkort som säljs, delvis
// återbetalning av en order med flera momssatser, annan valuta) märks med
// summary.review, och då får dagen inte bokföras med "Bokför alla klara".

import crypto from 'crypto';
import { encryptSecret, decryptSecret } from './_smtp.js';

export const SHOPIFY_API_VERSION = '2026-10';
// read_shopify_payments_accounts (2026-12-08): utan den nekar Shopify
// shopifyPaymentsAccount, och utbetalningarna gick inte att hämta.
export const SHOPIFY_SCOPES = 'read_orders,read_customers,read_products,read_inventory,read_locations,read_shopify_payments_payouts,read_shopify_payments_accounts,read_shopify_payments_disputes,read_returns,read_fulfillments';

/** Behörigheter som kopplingen saknar (butiken godkände en äldre lista). */
export function missingScopes(granted) {
  if (granted == null) return [];
  const have = new Set(String(granted).split(',').map(x => x.trim()).filter(Boolean));
  // read_X ingår i write_X.
  return SHOPIFY_SCOPES.split(',').filter(sc => !have.has(sc) && !have.has(sc.replace(/^read_/, 'write_')));
}
const USER_AGENT = 'Bokix/1.0 (+https://www.bokix.se)';

const SHOP_RE = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;

/**
 * Butikens myshopify-adress ur det kunden skriver: "butik", "butik.myshopify.com",
 * "https://butik.myshopify.com/admin" eller "admin.shopify.com/store/butik".
 * null om det inte går att tolka.
 */
export function normalizeShop(input) {
  let s = String(input || '').trim().toLowerCase();
  if (!s) return null;
  const store = /admin\.shopify\.com\/store\/([a-z0-9][a-z0-9-]*)/.exec(s);
  if (store) s = store[1];
  s = s.replace(/^https?:\/\//, '').replace(/[/?#].*$/, '');
  if (!s.includes('.')) s = `${s}.myshopify.com`;
  return SHOP_RE.test(s) && s.length <= 120 ? s : null;
}

export const isShop = (shop) => typeof shop === 'string' && SHOP_RE.test(shop) && shop.length <= 120;

const apiSecret = () => process.env.SHOPIFY_API_SECRET || '';
const apiKey = () => process.env.SHOPIFY_API_KEY || '';
export const shopifyConfigured = () => Boolean(apiKey() && apiSecret());

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Shopifys hmac på callback och installationsadressen (hex, sorterade parametrar). */
// Shopify räknar hmac över parametrarna som de står i adressen (sorterade,
// hmac och signature borttagna). Vi provar tre skrivsätt: råa från adressen,
// avkodade och omkodade med URLSearchParams (så gör Shopifys eget bibliotek).
// Alla kräver hemligheten, så att godta vilket som helst sänker inte skyddet.
// Rättat 2026-12-06 efter första riktiga försöket (värden med = och %).
export function verifyQueryHmac(query, secret = apiSecret(), rawUrl = '') {
  if (!secret || !query || typeof query.hmac !== 'string') return false;
  const keys = Object.keys(query).filter(k => k !== 'hmac' && k !== 'signature').sort();
  const val = (k) => (Array.isArray(query[k]) ? query[k].join(',') : String(query[k] ?? ''));
  const messages = [
    keys.map(k => `${k}=${val(k)}`).join('&'),
    new URLSearchParams(keys.map(k => [k, val(k)])).toString(),
  ];
  const qs = String(rawUrl || '').split('?')[1]?.split('#')[0];
  if (qs) {
    messages.push(qs.split('&').filter(p => p && !/^(hmac|signature)=/.test(p)).sort().join('&'));
  }
  return messages.some(m => safeEqual(crypto.createHmac('sha256', secret).update(m).digest('hex'), query.hmac));
}

/** Ser hemligheten ut som en Shopify-hemlighet? Visar inget av den. */
export const secretLooksRight = () => /^shpss_[0-9a-f]{32}$/.test(apiSecret().trim());

/** Webhookens X-Shopify-Hmac-Sha256: base64 av HMAC-SHA256 över råa kroppen. */
export function verifyWebhookHmac(rawBody, header, secret = apiSecret()) {
  if (!secret || !header) return false;
  const digest = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
  return safeEqual(digest, header);
}

// ── Signerad state (CSRF + vems företag) ──
// Nyckeln härleds ur appens secret, så ingen ny miljövariabel behövs.
const stateKey = () => crypto.createHmac('sha256', apiSecret()).update('bokix-shopify-state').digest();

export function createState(payload) {
  if (!apiSecret()) throw new Error('SHOPIFY_API_SECRET saknas.');
  const json = Buffer.from(JSON.stringify({ ...payload, nonce: crypto.randomBytes(12).toString('hex'), ts: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', stateKey()).update(json).digest('base64url');
  return `${json}.${sig}`;
}

export function verifyState(state, maxAgeMs = 10 * 60 * 1000) {
  if (!apiSecret() || typeof state !== 'string' || !state.includes('.')) return null;
  const [json, sig] = state.split('.');
  const expected = crypto.createHmac('sha256', stateKey()).update(json || '').digest('base64url');
  if (!sig || !safeEqual(sig, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(json, 'base64url').toString('utf8'));
    if (!payload?.ts || Date.now() - payload.ts > maxAgeMs || payload.ts > Date.now() + 60000) return null;
    return payload;
  } catch {
    return null;
  }
}

export const SHOPIFY_STATE_COOKIE = 'bokix_shopify_oauth_state';
export const stateCookie = (value) => `${SHOPIFY_STATE_COOKIE}=${encodeURIComponent(value)}; HttpOnly; Secure; Path=/api/shopify; Max-Age=600; SameSite=Lax`;
export const clearStateCookie = () => `${SHOPIFY_STATE_COOKIE}=; HttpOnly; Secure; Path=/api/shopify; Max-Age=0; SameSite=Lax`;

export function readCookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch { return null; }
    }
  }
  return null;
}

export const redirectUri = () => process.env.SHOPIFY_REDIRECT_URI || 'https://app.bokix.se/api/shopify/callback';

export function authorizeUrl(shop, state) {
  const url = new URL(`https://${shop}/admin/oauth/authorize`);
  url.searchParams.set('client_id', apiKey());
  url.searchParams.set('scope', SHOPIFY_SCOPES);
  url.searchParams.set('redirect_uri', redirectUri());
  url.searchParams.set('state', state);
  return url.toString();
}

async function tokenRequest(shop, fields) {
  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': USER_AGENT },
    body: new URLSearchParams({ client_id: apiKey(), client_secret: apiSecret(), ...fields }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    const err = new Error(`Shopify svarade ${res.status}${data?.error ? `: ${data.error}` : ''}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/** Nycklarna som de sparas i shopify_connections (krypterade). */
export function tokenColumns(data, now = Date.now()) {
  return {
    access_token: encryptSecret(String(data.access_token)),
    refresh_token: data.refresh_token ? encryptSecret(String(data.refresh_token)) : null,
    expires_at: data.expires_in ? new Date(now + Number(data.expires_in) * 1000).toISOString() : null,
    refresh_expires_at: data.refresh_token_expires_in ? new Date(now + Number(data.refresh_token_expires_in) * 1000).toISOString() : null,
    scope: data.scope ? String(data.scope).slice(0, 1000) : null,
  };
}

export const exchangeCode = (shop, code) => tokenRequest(shop, { code: String(code), expiring: '1' });

/**
 * En giltig access_token för kopplingen. Förnyas när den har mindre än två
 * minuter kvar; den nya nyckeln och refresh_token sparas direkt, eftersom
 * Shopify byter refresh_token vid varje förnyelse.
 */
export async function accessTokenFor(admin, conn, now = Date.now()) {
  const expires = conn.expires_at ? Date.parse(conn.expires_at) : null;
  if (!expires || expires - now > 120000) return decryptSecret(conn.access_token);
  if (!conn.refresh_token) {
    const err = new Error('Shopify-nyckeln har gått ut. Koppla butiken igen.');
    err.status = 401;
    throw err;
  }
  const data = await tokenRequest(conn.shop, { grant_type: 'refresh_token', refresh_token: decryptSecret(conn.refresh_token) });
  const cols = tokenColumns(data, now);
  const { error } = await admin.from('shopify_connections').update(cols).eq('user_id', conn.user_id).eq('company_id', conn.company_id);
  if (error) throw error;
  Object.assign(conn, cols);
  return String(data.access_token);
}

/** GraphQL mot butikens Admin API. Väntar och försöker igen när Shopify stryper. */
export async function shopifyGraphql(shop, token, query, variables = {}, { retries = 3 } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    const res = await fetch(`https://${shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Shopify-Access-Token': token, 'User-Agent': USER_AGENT },
      body: JSON.stringify({ query, variables }),
    });
    // eslint-disable-next-line no-await-in-loop
    const body = await res.json().catch(() => ({}));
    const throttled = res.status === 429 || (body?.errors || []).some(e => e?.extensions?.code === 'THROTTLED');
    if (throttled && attempt < retries) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    if (!res.ok || body?.errors?.length) {
      const err = new Error(`Shopify svarade ${res.status}${body?.errors?.[0]?.message ? `: ${String(body.errors[0].message).slice(0, 200)}` : ''}`);
      err.status = res.status;
      throw err;
    }
    return body.data;
  }
}

export const SHOP_QUERY = 'query { shop { name currencyCode ianaTimezone plan { partnerDevelopment } } }';

export const ORDERS_QUERY = `query Orders($q: String!, $after: String) {
  orders(first: 25, after: $after, query: $q) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name test processedAt taxesIncluded
      shippingAddress { countryCodeV2 }
      billingAddress { countryCodeV2 }
      totalPriceSet { shopMoney { amount currencyCode } }
      taxLines { rate priceSet { shopMoney { amount } } }
      lineItems(first: 50) { pageInfo { hasNextPage } nodes { id isGiftCard sku quantity currentQuantity name variant { id } discountedTotalSet { shopMoney { amount } } priceAfterAllDiscountsBeforeTaxesSet { shopMoney { amount } } taxLines { priceSet { shopMoney { amount } } } } }
      refunds(first: 20) { createdAt refundLineItems(first: 50) { nodes { quantity restockType lineItem { id sku variant { id } } } } }
      transactions(first: 50) { kind status gateway formattedGateway processedAt test amountSet { shopMoney { amount currencyCode } } }
    }
  }
}`;

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

/** Datumet i butikens tidszon. */
export function localDate(iso, timeZone = 'Europe/Stockholm') {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  }
}

const SWEDISH_RATES = [25, 12, 6];
// EU:s momsområde utom Sverige (Åland, Kanarieöarna m.fl. ligger utanför men
// har egna landskoder eller syns inte här).
export const EU_COUNTRIES = new Set(['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SI', 'SK']);

/** 'se' | 'eu' | 'export' ur landskoden (okänt land räknas som Sverige). */
export function shopifyRegion(country) {
  const c = String(country || '').toUpperCase();
  if (!c || c === 'SE') return 'se';
  return EU_COUNTRIES.has(c) ? 'eu' : 'export';
}

/**
 * Vilken momshink en del av ordern hamnar i (2026-12-08):
 *   Sverige, eller EU-kund med svensk sats (under OSS-gränsen): svensk moms.
 *   EU-kund med utländsk sats: OSS (3106, momsen på 2670), inte i den svenska
 *     momsdeklarationen.
 *   EU-kund utan moms: momsfri EU-försäljning (3108, ruta 35), kontrolleras.
 *   Kund utanför EU utan moms: export (3105, ruta 36).
 * → { key, rate, kind?, country?, review? }
 */
export function vatBucket(rate, region, country) {
  const c = String(country || '').toUpperCase() || null;
  if (region === 'eu') {
    if (rate === 0) return { key: 'eu:0', rate: 0, kind: 'eu', review: 'eu_untaxed' };
    if (!SWEDISH_RATES.includes(rate)) return { key: `oss:${c}:${rate}`, rate, kind: 'oss', country: c };
  }
  if (region === 'export') {
    if (rate === 0) return { key: 'export:0', rate: 0, kind: 'export' };
    return { key: String(rate), rate, review: 'export_vat' };
  }
  return { key: String(rate), rate, ...(rate !== 0 && !SWEDISH_RATES.includes(rate) ? { review: 'foreign_rate' } : {}) };
}

/**
 * Orderns totalbelopp fördelat per momssats, ur orderns momsrader:
 * brutto = moms × (1 + sats) / sats. Det som blir över utan moms hamnar på
 * 0 %. Öresskillnader från avrundningen läggs på den största satsen.
 * → { parts: [{ rate, gross, vat }], reasons: [] }
 */
export function orderRateSplit(order) {
  const total = round2(order?.totalPriceSet?.shopMoney?.amount);
  const reasons = [];
  // Sålda presentkort (2026-12-08): skuld på 2421 utan moms, inte försäljning.
  const giftcard = round2((order?.lineItems?.nodes || [])
    .filter(l => l?.isGiftCard)
    .reduce((sum, l) => sum + (Number(l?.discountedTotalSet?.shopMoney?.amount) || 0), 0));
  const byRate = new Map();
  for (const line of order?.taxLines || []) {
    const rate = Math.round(Number(line?.rate) * 10000) / 100; // 0.25 → 25
    const tax = Number(line?.priceSet?.shopMoney?.amount) || 0;
    if (!rate || !tax) continue;
    byRate.set(rate, (byRate.get(rate) || 0) + tax);
  }
  const parts = [...byRate].map(([rate, tax]) => ({ rate, vat: round2(tax), gross: round2(tax * (1 + rate / 100) / (rate / 100)) }));
  if (giftcard) parts.push({ rate: 'giftcard', vat: 0, gross: giftcard });
  const rest = round2(total - parts.reduce((s, p) => s + p.gross, 0));
  const taxed = parts.filter(p => p.rate !== 'giftcard');
  if (taxed.length && Math.abs(rest) < 0.5) {
    const biggest = taxed.reduce((a, b) => (b.gross > a.gross ? b : a));
    biggest.gross = round2(biggest.gross + rest);
  } else if (rest !== 0) {
    parts.push({ rate: 0, vat: 0, gross: rest });
    if (rest > 0) reasons.push('untaxed');
  }
  return { parts, total, reasons };
}

/** Betalsättet som Bokix känner det: card (Shopify Payments, 1686) eller annat med namn. */
export function shopifyPayMethod(tx, { devStore = false } = {}) {
  const gateway = String(tx?.gateway || '').toLowerCase();
  if (gateway === 'shopify_payments') return { method: 'card', name: null };
  if (devStore && gateway === 'bogus') return { method: 'card', name: null };
  // Betalning med presentkort tar ner skulden på 2421 (onslipLedger.js).
  if (gateway === 'gift_card') return { method: 'giftcard', name: 'Presentkort' };
  if (gateway === 'manual') return { method: 'other', name: 'Manuell betalning' };
  return { method: 'other', name: String(tx?.formattedGateway || tx?.gateway || 'Okänt betalsätt').slice(0, 60) };
}

export const REVIEW_TEXT = {
  foreign_rate: 'Utländsk momssats på en order till Sverige: kontrollera momsinställningen i Shopify.',
  eu_untaxed: 'Försäljning utan moms till EU: gäller bara företag med momsregistreringsnummer, och ska med i periodisk sammanställning.',
  export_vat: 'Svensk moms på en order till ett land utanför EU: export ska vara utan moms.',
  untaxed: 'Del av försäljningen saknar moms: kontrollera vad det är.',
  gift_card_sold: 'Presentkort har sålts: det är en skuld (2421), inte försäljning med moms.',
  partial_mixed: 'Delvis betalning eller återbetalning av en order med flera momssatser: kontrollera fördelningen.',
  currency: 'Butiken säljer i en annan valuta än kronor och kursen kunde inte hämtas.',
  many_lines: 'Order med fler än 50 rader: kontrollera att inget presentkort ingår.',
};

/**
 * Ordrarna → ett dagsavslut per dag, i samma summary-form som Onslip
 * (src/utils/onslipLedger.js) plus review: [koder] och orders: antal.
 * Bara dagar från och med `fromDate` till och med `toDate` (ÅÅÅÅ-MM-DD).
 */
function addItem(day, item, sign, rate = 1) {
  const key = `${item.variant || ''}|${item.sku || ''}`;
  const cur = day.items.get(key) || { sku: item.sku || null, variant: item.variant || null, name: item.name || null, qty: 0 };
  const qty = Number(item.qty) || 0;
  cur.qty += sign * qty;
  // Intäkt utan moms efter alla rabatter, i kronor (marginalen i lagret).
  if (item.unitNet != null) cur.net = round2((cur.net || 0) + sign * qty * item.unitNet * (rate || 1));
  day.items.set(key, cur);
}

/**
 * Pris per styck utan moms efter alla rabatter, i butikens valuta. Shopify
 * ger det för de styck som inte återbetalats; är allt återbetalat räknas det
 * från radens pris minus radens moms (utan rabatter på hela ordern).
 */
export function lineUnitNet(line, taxesIncluded = false) {
  const current = Number(line?.currentQuantity);
  const after = line?.priceAfterAllDiscountsBeforeTaxesSet?.shopMoney?.amount;
  if (current > 0 && after != null) return Number(after) / current;
  const qty = Number(line?.quantity) || 0;
  const total = line?.discountedTotalSet?.shopMoney?.amount;
  if (!qty || total == null) return null;
  const tax = taxesIncluded ? (line.taxLines || []).reduce((s, t) => s + (Number(t?.priceSet?.shopMoney?.amount) || 0), 0) : 0;
  return (Number(total) - tax) / qty;
}

export function buildShopifyDays(orders, { timeZone = 'Europe/Stockholm', devStore = false, fromDate, toDate, fx = null } = {}) {
  const days = new Map();
  const dayOf = (date) => {
    if (!days.has(date)) days.set(date, { vat: new Map(), payments: new Map(), orders: new Set(), returns: 0, giftcards: 0, review: new Set(), currency: null, rate: null, items: new Map() });
    return days.get(date);
  };
  for (const order of orders || []) {
    if (!order || (order.test && !devStore)) continue;
    const split = orderRateSplit(order);
    if (!split.total) continue;
    const country = order.shippingAddress?.countryCodeV2 || order.billingAddress?.countryCodeV2 || null;
    const region = shopifyRegion(country);
    // Utan moms till utlandet är väntat, inte något att kontrollera.
    const orderReasons = split.reasons.filter(r => !(r === 'untaxed' && region !== 'se'));
    if (order.lineItems?.pageInfo?.hasNextPage) orderReasons.push('many_lines');
    const orderCurrency = String(order.totalPriceSet?.shopMoney?.currencyCode || 'SEK').toUpperCase();
    const buckets = split.parts.map(p => (p.rate === 'giftcard' ? null : vatBucket(p.rate, region, country)));
    // Lagret (2026-12-08): sålda artiklar räknas den dag ordern först betalades,
    // returer som läggs tillbaka i lager den dag återbetalningen gjordes.
    const soldItems = (order.lineItems?.nodes || []).filter(l => !l?.isGiftCard && Number(l?.quantity) > 0 && (l.sku || l.variant?.id))
      .map(l => ({ id: l.id || null, sku: l.sku || null, variant: l.variant?.id ? String(l.variant.id).split('/').pop() : null, name: l.name ? String(l.name).slice(0, 80) : null, qty: Number(l.quantity), unitNet: lineUnitNet(l, !!order.taxesIncluded) }));
    const unitNetOf = new Map(soldItems.filter(i => i.id).map(i => [i.id, i.unitNet]));
    let itemsPlaced = false;
    let itemsRate = 1;
    buckets.forEach(b => { if (b?.review) orderReasons.push(b.review); });

    for (const tx of order.transactions || []) {
      const kind = String(tx?.kind || '').toUpperCase();
      if (String(tx?.status || '').toUpperCase() !== 'SUCCESS') continue;
      if (!['SALE', 'CAPTURE', 'REFUND'].includes(kind)) continue;
      if (tx.test && !devStore) continue;
      const date = localDate(tx.processedAt, timeZone);
      if (!date || (fromDate && date < fromDate) || (toDate && date > toDate)) continue;
      // Butik i annan valuta: allt räknas om till kronor med Riksbankens
      // kurs för dagen (fx(valuta, datum)). Saknas kursen kontrolleras dagen.
      let rate = 1;
      if (orderCurrency !== 'SEK') {
        rate = typeof fx === 'function' ? Number(fx(orderCurrency, date)) || 0 : 0;
      }
      const sign = kind === 'REFUND' ? -1 : 1;
      const original = sign * Math.abs(Number(tx.amountSet?.shopMoney?.amount) || 0);
      const amount = round2(original * (rate || 1));
      if (!amount) continue;
      const day = dayOf(date);
      if (orderCurrency !== 'SEK') {
        day.currency = orderCurrency;
        if (rate) day.rate = rate; else day.review.add('currency');
      }
      day.orders.add(order.id);
      orderReasons.forEach(r => day.review.add(r));
      if (kind === 'REFUND') day.returns = round2(day.returns + Math.abs(amount));
      // Andelen av ordern i butikens valuta, beloppen sedan i kronor.
      if (!itemsPlaced && kind !== 'REFUND') { itemsRate = rate || 1; soldItems.forEach(i => addItem(day, i, 1, itemsRate)); itemsPlaced = true; }
      const share = original / split.total;
      const k = rate || 1;
      if (split.parts.length > 1 && Math.abs(Math.abs(share) - 1) > 0.001) day.review.add('partial_mixed');
      split.parts.forEach((p, i) => {
        if (p.rate === 'giftcard') { day.giftcards += p.gross * share * k; return; }
        const b = buckets[i];
        const cur = day.vat.get(b.key) || { gross: 0, vat: 0, rate: b.rate, kind: b.kind || null, country: b.country || null };
        cur.gross += p.gross * share * k;
        cur.vat += p.vat * share * k;
        day.vat.set(b.key, cur);
      });
      const pm = shopifyPayMethod(tx, { devStore });
      const key = `${pm.method}|${pm.name || ''}`;
      const cur = day.payments.get(key) || { ...pm, amount: 0 };
      cur.amount = round2(cur.amount + amount);
      day.payments.set(key, cur);
    }
    for (const refund of order.refunds || []) {
      const rDate = localDate(refund?.createdAt, timeZone);
      if (!rDate || (fromDate && rDate < fromDate) || (toDate && rDate > toDate) || !days.has(rDate)) continue;
      for (const n of refund.refundLineItems?.nodes || []) {
        if (String(n?.restockType || '').toUpperCase() === 'NO_RESTOCK') continue;
        const li = n?.lineItem || {};
        if (!li.sku && !li.variant?.id) continue;
        addItem(days.get(rDate), { sku: li.sku || null, variant: li.variant?.id ? String(li.variant.id).split('/').pop() : null, qty: Number(n.quantity) || 0, unitNet: li.id && unitNetOf.has(li.id) ? unitNetOf.get(li.id) : null }, -1, itemsRate);
      }
    }
  }

  const out = [];
  for (const [date, d] of [...days].sort((a, b) => a[0].localeCompare(b[0]))) {
    const payments = [...d.payments.values()].filter(p => p.amount !== 0);
    const paid = round2(payments.reduce((s, p) => s + p.amount, 0));
    let vat = [...d.vat.values()].map(v => {
      const gross = round2(v.gross);
      const tax = round2(v.vat);
      return { rate: v.rate, gross, net: round2(gross - tax), vat: tax, ...(v.kind ? { kind: v.kind } : {}), ...(v.country ? { country: v.country } : {}) };
    }).filter(v => v.gross !== 0 || v.vat !== 0)
      .sort((a, b) => (a.kind ? 1 : 0) - (b.kind ? 1 : 0) || b.rate - a.rate);
    // Försäljningen ska gå jämnt ut med betalningarna: öresrester från
    // fördelningen läggs på den största satsen (bruttot, inte momsen).
    const giftcards = round2(d.giftcards);
    const diff = round2(paid - giftcards - vat.reduce((s, v) => s + v.gross, 0));
    if (vat.length && diff !== 0 && Math.abs(diff) < 1) {
      const big = vat.reduce((a, b) => (Math.abs(b.gross) > Math.abs(a.gross) ? b : a));
      big.gross = round2(big.gross + diff);
      big.net = round2(big.gross - big.vat);
      vat = [...vat];
    }
    if (!payments.length && !vat.length && !giftcards) continue;
    const total = round2(vat.reduce((s, v) => s + v.gross, 0) + giftcards);
    out.push({
      date,
      total,
      summary: {
        vat,
        payments,
        total,
        ...(giftcards ? { giftcards } : {}),
        returns: d.returns,
        receipts: d.orders.size,
        ...([...d.items.values()].some(i => i.qty) ? { items: [...d.items.values()].filter(i => i.qty) } : {}),
        ...(d.currency ? { currency: d.currency, ...(d.rate ? { fxRate: d.rate } : {}) } : {}),
        ...(d.review.size ? { review: [...d.review].sort() } : {}),
      },
    });
  }
  return out;
}

export const sealToken = (v) => encryptSecret(String(v));
export const openToken = (v) => decryptSecret(v);

/** Hämtar ordrar som ändrats sedan `sinceIso` (alla sidor, högst `maxPages`). */
export async function fetchOrdersSince(shop, token, sinceIso, { maxPages = 40 } = {}) {
  const orders = [];
  let after = null;
  for (let page = 0; page < maxPages; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const data = await shopifyGraphql(shop, token, ORDERS_QUERY, { q: `updated_at:>'${sinceIso}'`, after });
    const conn = data?.orders;
    orders.push(...(conn?.nodes || []));
    if (!conn?.pageInfo?.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }
  return orders;
}

// ── Dagsavslut som fylls på under dagen (2026-12-08) ──
// Ordrar ska synas så fort de betalats, inte dagen efter. Dagens dag hämtas
// därför direkt (webhook orders/paid och refunds/create, api/shopify/webhooks.js)
// och raden uppdateras så länge den inte är bokförd. Är dagen redan bokförd
// och mer kommer in (en sen order, en återbetalning) blir skillnaden en egen
// rad, "tillägg", så att det bokförda aldrig ändras och inget räknas två gånger.

const sumBy = (list, keyOf) => {
  const m = new Map();
  for (const x of list || []) {
    const k = keyOf(x);
    m.set(k, [...(m.get(k) || []), x]);
  }
  return m;
};

/**
 * Det som återstår av dagens `full` sammanställning när `booked` (redan
 * bokförda delar av samma dag) dragits av. null när inget återstår.
 */
export function remainingSummary(full, booked = []) {
  if (!booked.length) return full;
  // Nyckel per sats och sort (OSS per land, EU-företag, export), så att ett
  // tillägg behåller kontona (2026-12-08).
  const vKey = (v) => (v.kind ? `${v.kind}:${v.country || ''}:${v.rate}` : String(v.rate));
  const vatMap = new Map();
  for (const v of full.vat || []) vatMap.set(vKey(v), { rate: v.rate, kind: v.kind || null, country: v.country || null, gross: v.gross, vat: v.vat });
  for (const b of booked) {
    for (const v of b.vat || []) {
      const cur = vatMap.get(vKey(v)) || { rate: v.rate, kind: v.kind || null, country: v.country || null, gross: 0, vat: 0 };
      cur.gross -= Number(v.gross) || 0;
      cur.vat -= Number(v.vat) || 0;
      vatMap.set(vKey(v), cur);
    }
  }
  const vat = [...vatMap.values()]
    .map(v => ({ rate: v.rate, gross: round2(v.gross), vat: round2(v.vat), net: round2(round2(v.gross) - round2(v.vat)), ...(v.kind ? { kind: v.kind } : {}), ...(v.country ? { country: v.country } : {}) }))
    .filter(v => v.gross !== 0 || v.vat !== 0);
  const payKey = (p) => `${p.method}|${p.name || ''}`;
  const payMap = new Map();
  for (const p of full.payments || []) payMap.set(payKey(p), { method: p.method, name: p.name || null, amount: Number(p.amount) || 0 });
  for (const b of booked) {
    for (const p of b.payments || []) {
      const cur = payMap.get(payKey(p)) || { method: p.method, name: p.name || null, amount: 0 };
      cur.amount -= Number(p.amount) || 0;
      payMap.set(payKey(p), cur);
    }
  }
  const payments = [...payMap.values()].map(p => ({ ...p, amount: round2(p.amount) })).filter(p => p.amount !== 0);
  const bookedSum = (field) => booked.reduce((s, b) => s + (Number(b[field]) || 0), 0);
  const giftcards = round2((Number(full.giftcards) || 0) - bookedSum('giftcards'));
  // Sålda artiklar (lagret): det som inte redan fanns på de bokförda raderna.
  const itemKey = (i) => `${i.variant || ''}|${i.sku || ''}`;
  const itemMap = new Map();
  for (const i of full.items || []) itemMap.set(itemKey(i), { ...i });
  for (const b of booked) {
    for (const i of b.items || []) {
      const cur = itemMap.get(itemKey(i)) || { ...i, qty: 0 };
      cur.qty -= Number(i.qty) || 0;
      if (i.net != null) cur.net = round2((Number(cur.net) || 0) - Number(i.net));
      itemMap.set(itemKey(i), cur);
    }
  }
  const items = [...itemMap.values()].filter(i => i.qty !== 0);
  if (!vat.length && !payments.length && !giftcards) return null;
  const total = round2(vat.reduce((s, v) => s + v.gross, 0) + giftcards);
  return {
    vat,
    payments,
    total,
    ...(giftcards ? { giftcards } : {}),
    returns: Math.max(0, round2((Number(full.returns) || 0) - bookedSum('returns'))),
    receipts: Math.max(0, (Number(full.receipts) || 0) - bookedSum('receipts')),
    ...(items.length ? { items } : {}),
    ...(full.currency ? { currency: full.currency, ...(full.fxRate ? { fxRate: full.fxRate } : {}) } : {}),
    ...(full.review?.length ? { review: full.review } : {}),
    part: booked.length + 1,
  };
}

/**
 * Sparar dagarna: ny rad, uppdaterad obokförd rad, eller en tilläggsrad när
 * dagen redan är bokförd. `today` (ÅÅÅÅ-MM-DD i butikens tidszon) märks
 * live: dagen pågår och bokförs inte med "Bokför alla klara".
 * Returnerar antalet nya rader.
 */
export async function saveShopifyDays(admin, conn, list, { today = null } = {}) {
  if (!list.length) return 0;
  const prefix = `shopify:${conn.shop}:`;
  const dates = list.map(d => d.date);
  const { data: existing, error } = await admin.from('onslip_ledger_events')
    .select('id, onslip_key, report_date, reviewed_at, summary')
    .eq('user_id', conn.user_id).eq('company_id', conn.company_id).eq('source', 'shopify')
    .in('report_date', dates);
  if (error) throw error;
  const byDate = sumBy((existing || []).filter(r => String(r.onslip_key || '').startsWith(prefix)), r => String(r.report_date).slice(0, 10));
  let inserted = 0;
  for (const d of list) {
    const rows = byDate.get(d.date) || [];
    const booked = rows.filter(r => r.reviewed_at && r.summary?.kind !== 'payout');
    const open = rows.find(r => !r.reviewed_at && r.summary?.kind !== 'payout');
    const rest = remainingSummary(d.summary, booked.map(r => r.summary || {}));
    if (rest && d.date === today) rest.live = true;
    if (!rest) {
      if (open) {
        // eslint-disable-next-line no-await-in-loop
        await admin.from('onslip_ledger_events').delete().eq('id', open.id).is('reviewed_at', null);
      }
      continue;
    }
    if (open) {
      if (JSON.stringify(open.summary) === JSON.stringify(rest)) continue;
      // eslint-disable-next-line no-await-in-loop
      const { error: upErr } = await admin.from('onslip_ledger_events')
        .update({ summary: rest, total: rest.total, till_name: conn.shop_name || conn.shop })
        .eq('id', open.id).is('reviewed_at', null);
      if (upErr) throw upErr;
      continue;
    }
    const key = booked.length ? `${prefix}${d.date}:${booked.length + 1}` : `${prefix}${d.date}`;
    // eslint-disable-next-line no-await-in-loop
    const { data, error: insErr } = await admin.from('onslip_ledger_events')
      .upsert([{
        user_id: conn.user_id,
        company_id: conn.company_id,
        source: 'shopify',
        onslip_key: key,
        till_name: conn.shop_name || conn.shop,
        report_date: d.date,
        total: rest.total,
        summary: rest,
      }], { onConflict: 'user_id,company_id,onslip_key', ignoreDuplicates: true })
      .select('id');
    if (insErr) throw insErr;
    if (data?.length) { inserted += data.length; continue; }
    // En annan hämtning (två webhooks samtidigt) hann skapa raden: lägg in
    // det här, nyare, läget i den så länge den inte är bokförd.
    // eslint-disable-next-line no-await-in-loop
    const { error: raceErr } = await admin.from('onslip_ledger_events')
      .update({ summary: rest, total: rest.total })
      .eq('user_id', conn.user_id).eq('company_id', conn.company_id).eq('onslip_key', key).is('reviewed_at', null);
    if (raceErr) throw raceErr;
  }
  return inserted;
}

// ── Utbetalningar från Shopify Payments (2026-12-08) ──
// Kortpengarna ligger på 1686 tills Shopify betalar ut. Utbetalningen blir
// 1930 (det som kom till banken) och 6570 (Shopifys avgifter) mot 1686.
// Läst mot shopify.dev 2026-12-08: shopifyPaymentsAccount.payouts, summary.

export const PAYOUTS_QUERY = `query Payouts($q: String!, $after: String) {
  shopifyPaymentsAccount {
    payouts(first: 25, after: $after, query: $q, sortKey: ISSUED_AT, reverse: true) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id issuedAt status transactionType
        net { amount currencyCode }
        summary {
          chargesGross { amount } chargesFee { amount }
          refundsFeeGross { amount } refundsFee { amount }
          adjustmentsGross { amount } adjustmentsFee { amount }
          reservedFundsGross { amount } reservedFundsFee { amount }
          retriedPayoutsGross { amount } retriedPayoutsFee { amount }
          advanceGross { amount } advanceFees { amount }
        }
      }
    }
  }
}`;

const amt = (m) => round2(m?.amount);

/**
 * En utbetalning → summary för onslip_ledger_events (kind 'payout').
 * Avgifterna är summan av alla avgiftsfält. Säker bara när det är en vanlig
 * utbetalning: betald, i kronor, och inget annat än försäljning, återbetalning
 * och deras avgifter (inga justeringar, reserverade pengar eller förskott).
 */
export function payoutSummary(payout) {
  const s = payout?.summary || {};
  const sign = String(payout?.transactionType || 'DEPOSIT').toUpperCase() === 'WITHDRAWAL' ? -1 : 1;
  const net = round2(sign * Math.abs(amt(payout?.net)));
  const fee = round2(['chargesFee', 'refundsFee', 'adjustmentsFee', 'reservedFundsFee', 'retriedPayoutsFee', 'advanceFees']
    .reduce((sum, k) => sum + Math.abs(amt(s[k])), 0));
  // 1686 krediteras med nettot plus avgifterna, så chargebacks, reserverade
  // pengar och nya försök går jämnt ut över tid. Förskott (Shopify Capital)
  // är ett lån och kontrolleras.
  const other = amt(s.advanceGross) !== 0;
  const adjustments = round2(amt(s.adjustmentsGross) + amt(s.reservedFundsGross));
  const currency = payout?.net?.currencyCode || 'SEK';
  const review = [];
  if (other) review.push('payout_other');
  if (currency !== 'SEK') review.push('currency');
  if (sign < 0) review.push('payout_withdrawal');
  return {
    kind: 'payout',
    payoutId: String(payout?.id || ''),
    net,
    fee,
    gross: round2(net + fee),
    charges: amt(s.chargesGross),
    refunds: amt(s.refundsFeeGross),
    ...(adjustments ? { adjustments } : {}),
    currency,
    ...(review.length ? { review } : {}),
  };
}

/** Betalda utbetalningar de senaste `days` dagarna, som rader att spara. */
export async function fetchShopifyPayouts(shop, token, { days = 30, now = Date.now(), timeZone = 'Europe/Stockholm' } = {}) {
  const since = new Date(now - days * 86400000).toISOString().slice(0, 10);
  const out = [];
  let after = null;
  for (let page = 0; page < 8; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const data = await shopifyGraphql(shop, token, PAYOUTS_QUERY, { q: `issued_at:>='${since}'`, after });
    const conn = data?.shopifyPaymentsAccount?.payouts;
    if (!conn) break; // Butiken har inte Shopify Payments.
    for (const p of conn.nodes || []) {
      if (String(p.status || '').toUpperCase() !== 'PAID') continue;
      const date = localDate(p.issuedAt, timeZone);
      if (date) out.push({ date, summary: payoutSummary(p) });
    }
    if (!conn.pageInfo?.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }
  return out;
}

async function savePayouts(admin, conn, payouts) {
  if (!payouts.length) return 0;
  const rows = payouts.filter(p => p.summary.payoutId).map(p => ({
    user_id: conn.user_id,
    company_id: conn.company_id,
    source: 'shopify',
    onslip_key: `shopify:${conn.shop}:payout:${p.summary.payoutId.split('/').pop()}`,
    till_name: conn.shop_name || conn.shop,
    report_date: p.date,
    total: p.summary.net,
    summary: p.summary,
  }));
  const { data, error } = await admin.from('onslip_ledger_events')
    .upsert(rows, { onConflict: 'user_id,company_id,onslip_key', ignoreDuplicates: true })
    .select('id');
  if (error) throw error;
  return data?.length || 0;
}

// ── Valutakurser (2026-12-08) ──
// Riksbankens öppna API (SWEA), ingen nyckel: SEK per en enhet, bara
// bankdagar. En dag utan kurs (helg) får närmast föregående bankdags kurs.

/** Kurserna för en valuta mellan två datum → Map(datum → kurs). */
export async function fetchRiksbankRates(currency, fromDate, toDate, { fetchImpl = fetch } = {}) {
  const code = String(currency || '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(code) || code === 'SEK') return new Map();
  const res = await fetchImpl(`https://api.riksbank.se/swea/v1/Observations/SEK${code}PMI/${fromDate}/${toDate}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`Riksbanken svarade ${res.status}`);
  const rows = await res.json();
  return new Map((Array.isArray(rows) ? rows : []).filter(r => r?.date && Number(r.value) > 0).map(r => [r.date, Number(r.value)]));
}

/** fx(valuta, datum) ur hämtade kurser: dagens eller närmast före (högst 7 dagar). */
export function makeFx(ratesByCurrency) {
  return (currency, date) => {
    const map = ratesByCurrency.get(String(currency || '').toUpperCase());
    if (!map || !date) return 0;
    const d = new Date(`${date}T12:00:00Z`);
    for (let i = 0; i < 8; i++) {
      const key = new Date(d.getTime() - i * 86400000).toISOString().slice(0, 10);
      if (map.has(key)) return map.get(key);
    }
    return 0;
  };
}

async function fxForOrders(orders, fromDate, toDate) {
  const currencies = new Set((orders || []).map(o => String(o?.totalPriceSet?.shopMoney?.currencyCode || 'SEK').toUpperCase()).filter(c => c !== 'SEK'));
  if (!currencies.size) return null;
  const start = new Date(new Date(`${fromDate}T12:00:00Z`).getTime() - 10 * 86400000).toISOString().slice(0, 10);
  const byCurrency = new Map();
  for (const c of currencies) {
    try {
      // eslint-disable-next-line no-await-in-loop
      byCurrency.set(c, await fetchRiksbankRates(c, start, toDate));
    } catch (err) {
      console.warn('Riksbankens kurser:', err?.message || err);
    }
  }
  return makeFx(byCurrency);
}

// ── Chargebacks (2026-12-08) ──
// Shopify drar det omtvistade beloppet ur saldot, så utbetalningen blir
// mindre och beloppet ligger kvar på 1686. Vinner butiken kommer pengarna
// tillbaka i en senare utbetalning och 1686 går jämnt ut av sig själv.
// Förlorar den (LOST, eller ACCEPTED: butiken gav upp) blir det en
// kundförlust: 6351 mot 1686. Avgiften ingår i utbetalningens avgifter.
export const DISPUTES_QUERY = `query Disputes($after: String) {
  shopifyPaymentsAccount {
    disputes(first: 50, after: $after, reverse: true) {
      pageInfo { hasNextPage endCursor }
      nodes { id status type initiatedAt finalizedOn amount { amount currencyCode } reasonDetails { reason } order { name } }
    }
  }
}`;

export function disputeSummary(d) {
  return {
    kind: 'dispute',
    disputeId: String(d?.id || ''),
    amount: round2(Math.abs(Number(d?.amount?.amount) || 0)),
    currency: String(d?.amount?.currencyCode || 'SEK').toUpperCase(),
    status: String(d?.status || '').toUpperCase(),
    reason: d?.reasonDetails?.reason ? String(d.reasonDetails.reason).toUpperCase() : null,
    order: d?.order?.name || null,
  };
}

/** Förlorade chargebacks avgjorda de senaste `days` dagarna. */
export async function fetchShopifyDisputes(shop, token, { days = 60, now = Date.now(), timeZone = 'Europe/Stockholm', maxPages = 4 } = {}) {
  const since = new Date(now - days * 86400000).toISOString().slice(0, 10);
  const out = [];
  let after = null;
  for (let page = 0; page < maxPages; page++) {
    // eslint-disable-next-line no-await-in-loop
    const data = await shopifyGraphql(shop, token, DISPUTES_QUERY, { after });
    const conn = data?.shopifyPaymentsAccount?.disputes;
    if (!conn) break;
    for (const d of conn.nodes || []) {
      const status = String(d?.status || '').toUpperCase();
      if (!['LOST', 'ACCEPTED'].includes(status) || !d.finalizedOn) continue;
      const date = localDate(d.finalizedOn, timeZone);
      if (!date || date < since) continue;
      out.push({ date, summary: disputeSummary(d) });
    }
    if (!conn.pageInfo?.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }
  return out;
}

async function saveDisputes(admin, conn, disputes) {
  const rows = disputes.filter(d => d.summary.disputeId && d.summary.amount > 0).map(d => ({
    user_id: conn.user_id,
    company_id: conn.company_id,
    source: 'shopify',
    onslip_key: `shopify:${conn.shop}:dispute:${d.summary.disputeId.split('/').pop()}`,
    till_name: conn.shop_name || conn.shop,
    report_date: d.date,
    total: -d.summary.amount,
    summary: d.summary,
  }));
  if (!rows.length) return 0;
  const { data, error } = await admin.from('onslip_ledger_events')
    .upsert(rows, { onConflict: 'user_id,company_id,onslip_key', ignoreDuplicates: true })
    .select('id');
  if (error) throw error;
  return data?.length || 0;
}

// ── Webhooks (2026-12-08) ──
export const WEBHOOK_TOPICS = ['ORDERS_PAID', 'REFUNDS_CREATE', 'APP_UNINSTALLED'];
export const webhookUri = () => process.env.SHOPIFY_WEBHOOK_URI || 'https://app.bokix.se/api/shopify/webhooks';
const WEBHOOK_MUTATION = `mutation Hook($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
  webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) { webhookSubscription { id } userErrors { field message } }
}`;

/**
 * Ber butiken skicka orders/paid, refunds/create och app/uninstalled till
 * Bokix. En prenumeration som redan finns räknas som klar. true när alla finns.
 */
export async function registerShopifyWebhooks(shop, token) {
  let ok = true;
  for (const topic of WEBHOOK_TOPICS) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const data = await shopifyGraphql(shop, token, WEBHOOK_MUTATION, { topic, sub: { uri: webhookUri(), format: 'JSON' } });
      const errs = data?.webhookSubscriptionCreate?.userErrors || [];
      if (errs.length && !errs.some(e => /taken|already/i.test(e?.message || ''))) ok = false;
    } catch {
      ok = false;
    }
  }
  return ok;
}

/**
 * Hämtar och sparar dagsavsluten för en koppling, `days` bakåt till och med
 * i dag. Utbetalningar hämtas när `payouts` är sant (cron och knappen
 * Hämta nu, inte varje webhook). Returnerar antalet nya rader.
 */
export async function syncShopifyConnection(admin, conn, { days = 14, now = Date.now(), payouts = true } = {}) {
  try {
    const token = await accessTokenFor(admin, conn, now);
    const timeZone = conn.timezone || 'Europe/Stockholm';
    const today = localDate(new Date(now).toISOString(), timeZone);
    const fromDate = localDate(new Date(now - days * 86400000).toISOString(), timeZone);
    // Två dagar extra bakåt, så att ordrar som ändrats strax före gränsen kommer med.
    const since = new Date(now - (days + 2) * 86400000).toISOString();
    const orders = await fetchOrdersSince(conn.shop, token, since);
    const fx = await fxForOrders(orders, fromDate, today);
    const list = buildShopifyDays(orders, { timeZone, devStore: Boolean(conn.dev_store), fromDate, toDate: today, fx });
    let inserted = await saveShopifyDays(admin, conn, list, { today });
    const update = { last_synced_at: new Date(now).toISOString(), last_error: null };
    if (payouts) {
      try {
        inserted += await savePayouts(admin, conn, await fetchShopifyPayouts(conn.shop, token, { days: Math.max(days, 30), now, timeZone }));
      } catch (err) {
        // Saknad behörighet eller ingen Shopify Payments: ordrarna fungerar ändå.
        console.warn('Shopify-utbetalningar:', err?.message || err);
      }
      try {
        inserted += await saveDisputes(admin, conn, await fetchShopifyDisputes(conn.shop, token, { now, timeZone }));
      } catch (err) {
        console.warn('Shopify-chargebacks:', err?.message || err);
      }
    }
    if (!conn.webhooks_at) {
      if (await registerShopifyWebhooks(conn.shop, token)) update.webhooks_at = new Date(now).toISOString();
    }
    const { error: upErr } = await admin.from('shopify_connections').update(update)
      .eq('user_id', conn.user_id).eq('company_id', conn.company_id);
    // Kolumnen webhooks_at saknas (migrationen inte körd): spara resten.
    if (upErr && update.webhooks_at) {
      delete update.webhooks_at;
      await admin.from('shopify_connections').update(update).eq('user_id', conn.user_id).eq('company_id', conn.company_id);
    }
    return inserted;
  } catch (err) {
    await admin.from('shopify_connections')
      .update({ last_error: String(err.message || err).slice(0, 300) })
      .eq('user_id', conn.user_id).eq('company_id', conn.company_id);
    throw err;
  }
}

// ── Produkter till Artiklar (2026-12-08) ──
// Envägs, Shopify → Bokix: varje variant blir en artikel. Matchas på SKU
// (artikelnummer) eller, utan SKU, på variantens id (shopifyVariantId).
// Shopify sparar priser med eller utan moms beroende på butikens
// inställning (shop.taxesIncluded); Bokix artiklar har pris utan moms.

export const PRODUCTS_QUERY = (withCost = true) => `query Products($after: String) {
  shop { taxesIncluded }
  products(first: 50, after: $after, query: "status:active") {
    pageInfo { hasNextPage endCursor }
    nodes {
      id title
      variants(first: 100) {
        nodes { id title sku barcode price taxable${withCost ? ' inventoryItem { unitCost { amount } }' : ''} }
      }
    }
  }
}`;

/** En Shopify-produkt → artiklar (en per variant) i Bokix form. */
export function productToArticles(product, { taxesIncluded = true, vatRate = 25 } = {}) {
  const out = [];
  for (const v of product?.variants?.nodes || []) {
    const rate = v?.taxable === false ? 0 : vatRate;
    const price = Number(v?.price) || 0;
    const net = taxesIncluded && rate ? price / (1 + rate / 100) : price;
    const variantTitle = String(v?.title || '').trim();
    const description = [String(product?.title || '').trim(), variantTitle && variantTitle !== 'Default Title' ? variantTitle : '']
      .filter(Boolean).join(' – ').slice(0, 200);
    if (!description) continue;
    const cost = v?.inventoryItem?.unitCost?.amount;
    out.push({
      type: 'vara',
      articleNumber: String(v?.sku || '').trim().slice(0, 60),
      description,
      unitPrice: Math.round(net * 100) / 100,
      purchasePrice: cost != null && cost !== '' ? Math.round(Number(cost) * 100) / 100 : '',
      unit: 'st',
      vatRate: rate,
      account: rate ? '3001' : '3004',
      ean: String(v?.barcode || '').trim().slice(0, 40),
      shopifyVariantId: String(v?.id || '').split('/').pop(),
    });
  }
  return out;
}

/** Alla aktiva produkter som artiklar (högst `maxPages` × 50 produkter). */
export async function fetchShopifyArticles(shop, token, { maxPages = 40 } = {}) {
  let withCost = true;
  const articles = [];
  let after = null;
  let taxesIncluded = true;
  let truncated = false;
  for (let page = 0; page < maxPages; page += 1) {
    let data;
    try {
      // eslint-disable-next-line no-await-in-loop
      data = await shopifyGraphql(shop, token, PRODUCTS_QUERY(withCost), { after });
    } catch (err) {
      // Inköpspriset kräver behörigheten att se produktkostnader; utan den hämtas resten.
      if (!withCost || page > 0) throw err;
      withCost = false;
      // eslint-disable-next-line no-await-in-loop
      data = await shopifyGraphql(shop, token, PRODUCTS_QUERY(false), { after });
    }
    if (page === 0) taxesIncluded = data?.shop?.taxesIncluded !== false;
    for (const p of data?.products?.nodes || []) articles.push(...productToArticles(p, { taxesIncluded }));
    if (!data?.products?.pageInfo?.hasNextPage) break;
    after = data.products.pageInfo.endCursor;
    if (page === maxPages - 1) truncated = true;
  }
  return { articles, taxesIncluded, truncated };
}
