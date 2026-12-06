// Kör: node scripts/app-harness-levfaktura.mjs (BASE=, WIDTH=390, DARK=1)
// Ny leverantörsfaktura: fakturan till vänster, uppgifterna till höger.
import { chromium } from '@playwright/test';
import fs from 'fs';

const BASE = process.env.BASE || 'http://localhost:5199';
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
const logs = [];
const ctx = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, ...(WIDTH < 600 ? { isMobile: true, hasTouch: true } : {}) });
await ctx.addCookies([{ name: 'bokix_cookie_consent', value: 'denied', url: BASE }]);
const p0 = await ctx.newPage();
await p0.goto(`${process.env.SEED_BASE || BASE}/scripts/ocr-harness.html`);
const company = await p0.evaluate(async () => {
  const { createDemoSeed } = await import('/src/utils/landingDemoData.js');
  return JSON.parse(JSON.stringify(createDemoSeed()));
});
await p0.close();
const now = Date.now();
const img = BASE + "/scripts/guide-assets/exempelkvitto.png";
const id = company.company.id;
const server = { row: { id: 'r1', user_id: UID, state: { activeCompanyId: id, companies: { [id]: company } }, updated_at: newTs(), onboarding_completed: true, onboarding_skipped: false, company_name: company.company.name } };
const saved = () => server.row.state.companies[id];

const page = await ctx.newPage();
await page.addInitScript((d) => localStorage.setItem('bokix_theme_pref', d ? 'dark' : 'light'), Boolean(process.env.DARK));
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
const consoleErrors = [];
page.on('console', async m => { if (process.env.DBG && /same key/.test(m.text())) console.log('NYCKEL', JSON.stringify(await Promise.all(m.args().map(a => a.jsonValue().catch(() => '?')))).slice(0, 600)); if (m.type() === 'error' && !/Failed to load resource|favicon|posthog|sentry/i.test(m.text())) consoleErrors.push(m.text().slice(0, 200)); });
page.on('requestfailed', r => { if (process.env.DBG) console.log('MISSLYCKAD', r.url().slice(0, 120), r.failure()?.errorText); });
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
  if (table === 'subscriptions') return reply(route, { user_id: UID, company_id: '', plan: process.env.PLAN || null, status: 'active', current_period_end: '2030-01-01T00:00:00Z', cancel_at_period_end: false }, wantsObject);
  return reply(route, wantsObject ? null : [], wantsObject);
});
await page.route("**/api/**", r => r.fulfill({ json: {} }));
// En leverantörsfaktura som avläsningen svarar med (SCAN=1), för ifyllningen.
const INVOICE_TEXT = ['Kontorsbolaget Norr AB', 'Org.nr 556036-0793', 'Faktura', 'Fakturanummer: 4711', 'Fakturadatum: 2026-11-02', 'Förfallodatum: 2026-12-02', 'Bankgiro: 5050-1055', 'OCR: 47110000', 'Kontorsstolar 2 st', 'Summa exkl. moms 1 000,00', 'Moms 25 % 250,00', 'Att betala 1 250,00 kr'].join(String.fromCharCode(10));
if (process.env.SCAN) await page.route('**/api/ocr-vision', r => r.fulfill({ json: { text: INVOICE_TEXT, lines: [] } }));

const tag = "-" + WIDTH + (process.env.DARK ? "-dark" : "");
const shot = async (name) => { await page.waitForTimeout(900); await page.screenshot({ path: `test-results/levfaktura-${name}${tag}.png` }); };
await page.goto(BASE + '/?app=1#supplier_invoices');
await page.waitForTimeout(5000);
await page.locator('button', { hasText: /Ny leverantörsfaktura|Registrera|Lägg till|Ny faktura/ }).first().click();
await page.waitForTimeout(1500);
await shot('tom');
const scroll = await page.evaluate(() => { const el = document.scrollingElement; return el.scrollWidth > el.clientWidth + 2; });
console.log('sidan skrollar i sidled:', scroll);
await page.locator('.sif input[type=file]').setInputFiles('scripts/guide-assets/exempelkvitto.png');
await page.waitForTimeout(1500);
await shot('bild');
if (process.env.SCAN) {
  await page.waitForTimeout(2500);
  console.log('avläsning:', await page.locator('.sif-form [role=status]').first().innerText().catch(() => 'ingen rad'));
  console.log('fält:', JSON.stringify({ nr: await page.locator('.sif-row3 input').first().inputValue(), total: await page.locator('.sif-stated input').inputValue().catch(() => ''), ocr: await page.locator('input[inputmode=numeric]').first().inputValue().catch(() => '') }));
  await shot('avlast');
  if (process.env.ROWTEST) {
    // Ny rad får resten av totalen (som i Fortnox).
    await page.locator('.sup-row').first().locator('input[inputmode=decimal]').fill('800');
    await page.locator('.sif-add').click(); await page.waitForTimeout(400);
    console.log('ny rad:', await page.locator('.sup-row').nth(1).locator('input[inputmode=decimal]').inputValue());
    await shot('restrad');
  }
}
if (fs.existsSync('test-results/faktura-test.pdf')) {
  await page.locator('.sif input[type=file]').setInputFiles('test-results/faktura-test.pdf');
  await page.waitForTimeout(2500);
  await shot('pdf');
  for (let i = 0; i < 5; i++) await page.locator('.sif [aria-label="Zooma in"]').first().click().catch(() => {});
  await shot('pdf-zoom');
}
await page.locator('.sif-more summary').click().catch(() => {});
await page.waitForTimeout(500);
await page.locator(".sif-form").evaluate(el => el.scrollTo(0, 99999)).catch(() => {});
console.log("formuläret går att skrolla till slutet:", await page.locator(".sif-more-body textarea").isVisible().catch(() => false));
await shot('fler-val');
if (process.env.SUBMIT) {
  // Fyll i och registrera: leverantör, nummer, konto, belopp.
  const sup = () => (saved().expenses || []).filter(e => e.type === 'supplier_invoice'); const before = sup().length; console.log('nycklar:', Object.keys(saved()).filter(k => /suppl|invoice/i.test(k)).join(','));
  await page.locator('.sif-form').evaluate(el => el.scrollTo(0, 0));
  const sel = page.locator('.sif-card select').first();
  const opts = await sel.locator('option').evaluateAll(o => o.map(x => x.value).filter(v => v && v !== '__new__'));
  await sel.selectOption(opts[0]);
  await page.locator('.sif-row3 input').first().fill('F-2026-118');
  const acct = page.locator('.sup-acct input').first();
  await acct.click(); await acct.fill('5410'); await page.waitForTimeout(500);
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  await page.locator('.sup-row input[inputmode], .sup-row .qr-cell input').nth(2).fill('396');
  await page.waitForTimeout(300);
  console.log('summa på sidan:', (await page.locator('.sif-sum .is-total b').innerText()));
  await page.locator('button', { hasText: /^\s*Registrera faktura/ }).first().click();
  await page.waitForTimeout(2500);
  const after = sup(); const vers = saved().verifications || [];
  const last = after[after.length - 1];
  console.log('registrerad:', after.length - before, last ? JSON.stringify({ supplier: last.supplier, nr: last.invoiceNumber, amount: last.amount, rows: last.rows?.map(r => r.account + ':' + r.netAmount) }) : '');
  console.log('verifikation:', JSON.stringify((vers.find(v => (v.description||'').includes('F-2026-118'))||{}).rows?.map(r => JSON.stringify(r)) || 'ingen'));
  console.log('formuläret stängt:', (await page.locator('.sif').count()) === 0);
}
console.log('fel:', errors.length ? errors : 'inga', consoleErrors.length ? consoleErrors : '');
await browser.close();
