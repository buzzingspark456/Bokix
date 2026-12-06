// Kör: npx vite --port 5199, sedan node scripts/app-harness-shopify.mjs
// Shopify (2026-12-06): koppla från Inställningar (start skickar till Shopify),
// sedan dagsavslut i Bank: en klar dag bokförs, en dag med utlandsförsäljning
// märks Kontrollera. /api/shopify/callback och onslip_ledger_events fejkas.
import { chromium } from '@playwright/test';
import fs from 'fs';

const BASE = 'http://localhost:5199';
const WIDTH = Number(process.env.WIDTH || 1440);
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).map(l => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map(m => [m[1], m[2].replace(/^"|"$/g, '')]));
const SUPA = env.VITE_SUPABASE_URL.replace(/\/$/, '');
const REF = new URL(SUPA).hostname.split('.')[0];
const UID = '11111111-1111-4111-8111-111111111111';
const user = { id: UID, email: 'test@example.se', aud: 'authenticated', role: 'authenticated', user_metadata: { first_name: 'Test' }, app_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UID, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 36000 })}.c2lnbmF0dXJl`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, refresh_token: 'r', user };
let tick = 0;
const newTs = () => new Date(Date.UTC(2026, 9, 10, 12, 0, 0) + (++tick) * 1000).toISOString().replace('Z', '+00:00');

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, ...(WIDTH < 600 ? { isMobile: true, hasTouch: true } : {}) });
await ctx.addCookies([{ name: 'bokix_cookie_consent', value: 'denied', url: BASE }]);
const p0 = await ctx.newPage();
await p0.goto(`${BASE}/scripts/ocr-harness.html`);
const company = await p0.evaluate(async () => {
  const { createDemoSeed } = await import('/src/utils/landingDemoData.js');
  return JSON.parse(JSON.stringify(createDemoSeed()));
});
await p0.close();
const id = company.company.id;
const server = { row: { id: 'r1', user_id: UID, state: { activeCompanyId: id, companies: { [id]: company } }, updated_at: newTs(), onboarding_completed: true, onboarding_skipped: false, company_name: company.company.name } };

const ledgerRows = [
  { id: 'd1', user_id: UID, company_id: id, source: 'shopify', onslip_key: 'shopify:b:2026-12-01', till_name: 'Bokix testbutik', report_date: '2026-12-01', total: 125, reviewed_at: null, created_at: '2026-12-02T03:00:00Z', summary: { vat: [{ rate: 25, gross: 125, net: 100, vat: 25 }], payments: [{ method: 'card', name: null, amount: 125 }], total: 125, returns: 0, receipts: 1 } },
  { id: 'd2', user_id: UID, company_id: id, source: 'shopify', onslip_key: 'shopify:b:2026-12-02', till_name: 'Bokix testbutik', report_date: '2026-12-02', total: 119, reviewed_at: null, created_at: '2026-12-03T03:00:00Z', summary: { vat: [{ rate: 19, gross: 119, net: 100, vat: 19 }], payments: [{ method: 'card', name: null, amount: 119 }], total: 119, returns: 0, receipts: 1, review: ['foreign_country', 'foreign_rate'] } },
];
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
await page.addInitScript(([key, val]) => { sessionStorage.setItem(key, val); localStorage.setItem('bokix_tour_done_v3_11111111-1111-4111-8111-111111111111', '1'); }, [`sb-${REF}-auth-token`, JSON.stringify(session)]);
const reply = (route, data, wantsObject) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(wantsObject ? data : (data == null ? [] : Array.isArray(data) ? data : [data])) });
await page.route(`${SUPA}/**`, async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const wantsObject = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
  if (url.pathname.startsWith('/auth/v1/user')) return route.fulfill({ json: user });
  if (url.pathname.startsWith('/auth/v1/token')) return route.fulfill({ json: session });
  if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: {} });
  if (url.pathname.startsWith('/storage/')) return route.fulfill({ json: [] });
  if (url.pathname.startsWith('/rest/v1/rpc/')) return route.fulfill({ json: null });
  const table = url.pathname.replace('/rest/v1/', '');
  if (table === 'user_data') {
    if (req.method() === 'GET' || req.method() === 'HEAD') return reply(route, server.row, wantsObject);
    const body = JSON.parse(req.postData() || '{}');
    Object.assign(server.row, Array.isArray(body) ? body[0] : body, { updated_at: newTs() });
    return reply(route, { updated_at: server.row.updated_at }, wantsObject);
  }
  if (table === 'onslip_ledger_events') { if (req.method() === 'GET') return reply(route, ledgerRows.filter(r => !url.search.includes('source=eq.') || url.search.includes(`source=eq.${r.source}`)), wantsObject); return reply(route, [], wantsObject); }
  if (table === 'subscriptions') return reply(route, { user_id: UID, status: 'active', current_period_end: '2030-01-01T00:00:00Z', cancel_at_period_end: false }, wantsObject);
  return reply(route, wantsObject ? null : [], wantsObject);
});
const sent = [];
let connected = false;
const calls = [];
await page.route('**/api/**', r => r.fulfill({ json: {} }));
await page.route('**/api/shopify/callback', r => {
  const b = JSON.parse(r.request().postData() || '{}');
  calls.push(b);
  if (b.action === 'start') return r.fulfill({ json: { url: BASE + '/__shopify_godkann?shop=' + encodeURIComponent(b.shop) } });
  if (b.action === 'status') return r.fulfill({ json: connected ? { connected: true, shop: 'bokix-6nstvd4h.myshopify.com', shopName: 'Bokix testbutik', devStore: true, lastSyncedAt: '2026-12-06T03:00:00Z', lastError: null } : { connected: false } });
  return r.fulfill({ json: { connected } });
});
await page.route('**/__shopify_godkann**', r => r.fulfill({ contentType: 'text/html', body: '<h1>Shopify</h1>' }));
page.on('dialog', d => d.accept());

// 1) Koppla från Inställningar.
await page.goto(BASE + '/?app=1#settings');
await page.waitForSelector('.app-container', { timeout: 25000 });
await page.waitForTimeout(1500);
await page.getByText('Kopplingar', { exact: true }).first().click();
await page.waitForTimeout(600);
await page.screenshot({ path: "test-results/shopify-0-lista.png", fullPage: true });
await page.locator("text=Shopify >> visible=true").last().click();
await page.waitForTimeout(600);
await page.locator('input[placeholder="minbutik.myshopify.com"]').fill('https://admin.shopify.com/store/bokix-6nstvd4h');
await page.screenshot({ path: 'test-results/shopify-1-koppla.png' });
await page.getByRole('button', { name: 'Koppla Shopify' }).click();
await page.waitForURL(/__shopify_godkann/, { timeout: 8000 });
const startCall = calls.find(c => c.action === 'start');

// 2) Kopplat: dagsavsluten i Bank.
connected = true;
await page.goto(BASE + '/?app=1#bank');
await page.waitForSelector('.list-page-header', { timeout: 25000 });
await page.waitForTimeout(2500);
await page.locator('button, [role=tab]').filter({ hasText: /^Försäljning/ }).first().click();
await page.waitForTimeout(800);
const srcTab = page.locator('.pq-sources button').filter({ hasText: /^Shopify/ });
if (await srcTab.count()) await srcTab.first().click();
await page.waitForTimeout(1000);
await page.screenshot({ path: 'test-results/shopify-2-bank.png' });
const bulk = await page.getByRole('button', { name: /Bokför alla (säkra|klara)/ }).first().innerText().catch(() => '');
await page.locator('.mc-list').getByText(/2 dec/).first().click().catch(() => {});
await page.waitForTimeout(600);
const reviewText = await page.locator('.pq-section').filter({ hasText: 'Kontrollera' }).first().innerText().catch(() => '');
await page.screenshot({ path: 'test-results/shopify-3-kontrollera.png' });
await page.getByRole('button', { name: /Bokför alla (säkra|klara)/ }).first().click();
await page.waitForTimeout(500);
const bk = page.locator('.modal-content button').filter({ hasText: /Bekräfta|Bokför/ }); if (await bk.count()) await bk.last().click();
await page.waitForTimeout(3500);
const vers = (server.row.state.companies[id].verifications || []).filter(v => v.source === 'onslip_ledger');
const rows = vers.map(v => v.description + ' | ' + v.rows.map(r => r.account + (r.debet ? ' D ' + r.debet : ' K ' + r.kredit)).join(', '));
const v1 = vers[0];
const net = (v) => { const m = {}; (v?.rows || []).forEach(r => { m[r.account] = (m[r.account] || 0) + (r.debet || 0) - (r.kredit || 0); }); return m; };
const n1 = net(v1);
const ok = startCall?.shop === 'https://admin.shopify.com/store/bokix-6nstvd4h' && /(1)|1/.test(bulk) && /utanför Sverige/.test(reviewText)
  && vers.length === 1 && /Shopify dagsavslut/.test(v1.description) && n1['1686'] === 125 && n1['3001'] === -100 && n1['2611'] === -25 && errors.length === 0;
console.log(JSON.stringify({ start: startCall, bulk, reviewText: reviewText.slice(0, 120), rows, errors }, null, 1));
console.log(ok ? 'OK' : 'FEL');
await browser.close();
process.exit(ok ? 0 : 1);
