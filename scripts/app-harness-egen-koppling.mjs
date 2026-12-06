// Kör: npx vite --port 5199, sedan node scripts/app-harness-egen-koppling.mjs
// Egna kopplingar (2026-12-06): skapa två, stäng av en, ny nyckel, ta bort.
// /api/integration fejkas med samma svar som servern. Bilder: test-results/egen-koppling-*.png.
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
  if (table === 'subscriptions') return reply(route, { user_id: UID, status: 'active', current_period_end: '2030-01-01T00:00:00Z', cancel_at_period_end: false }, wantsObject);
  return reply(route, wantsObject ? null : [], wantsObject);
});
const sent = [];
await page.route('**/api/**', r => r.fulfill({ json: {} }));
// Samma svar som api/integration.js.
let rows = []; let n = 0;
const list = () => ({ connected: rows.some(r => r.active), integrations: rows.map(r => ({ id: r.id, name: r.name, description: r.description, active: r.active, keyPrefix: r.key.slice(0, 12), createdAt: r.createdAt, lastUsedAt: r.lastUsedAt })) });
await page.route('**/api/integration', r => {
  const b = JSON.parse(r.request().postData() || '{}');
  const newKey = () => `bx_live_${'k'.repeat(20)}${++n}`;
  const row = rows.find(x => x.id === b.id);
  if (b.action === 'create') { const it = { id: `00000000-0000-4000-8000-00000000000${n + 1}`, name: b.name, description: b.description || null, active: true, key: newKey(), createdAt: new Date().toISOString(), lastUsedAt: rows.length ? null : '2026-12-05T18:02:00Z' }; rows.push(it); return r.fulfill({ json: { ...list(), key: it.key, keyFor: it.id } }); }
  if (b.action === 'update') { if (!row) return r.fulfill({ status: 404, json: { error: 'Kopplingen finns inte.' } }); if ('name' in b) row.name = b.name; if ('description' in b) row.description = b.description; if ('active' in b) row.active = b.active; return r.fulfill({ json: list() }); }
  if (b.action === 'regenerate') { row.key = newKey(); return r.fulfill({ json: { ...list(), key: row.key, keyFor: row.id } }); }
  if (b.action === 'revoke') { rows = rows.filter(x => x.id !== b.id); return r.fulfill({ json: list() }); }
  return r.fulfill({ json: list() });
});
page.on('dialog', d => d.accept());
const shot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: `test-results/egen-koppling-${name}${WIDTH < 600 ? '-telefon' : ''}.png` }); };

await page.goto(BASE + '/?app=1#settings');
await page.waitForSelector('.app-container', { timeout: 25000 });
await page.waitForTimeout(1500);
await page.getByText('Kopplingar', { exact: true }).first().click();
await page.waitForTimeout(600);
await page.locator('text="Egen koppling" >> visible=true').last().click();
await page.waitForTimeout(600);
await shot('1-tom');
const create = async (name, desc) => {
  await page.getByRole('button', { name: /Ny koppling/ }).first().click();
  await page.locator('.modal-content input').first().fill(name);
  if (desc) await page.locator('.modal-content textarea').fill(desc);
  await shot(`ruta-${name}`);
  await page.getByRole('button', { name: 'Skapa koppling' }).click();
  await page.waitForTimeout(600);
};
// Tomt namn ger ett felmeddelande.
await page.getByRole('button', { name: /Ny koppling/ }).first().click();
await page.getByRole('button', { name: 'Skapa koppling' }).click();
const nameError = await page.locator('.modal-content [role=alert]').innerText().catch(() => '');
await page.locator('.modal-content button', { hasText: 'Avbryt' }).click();
await create('Butikskassan', 'Z-rapport varje kväll');
await shot('2-forsta');
await create('Webbshopen');
await page.locator('[role=switch][aria-label*="Butikskassan"]').click();
await page.waitForTimeout(500);
await shot('3-tva-en-av');
await page.locator('.cik-row', { hasText: 'Webbshopen' }).getByRole('button', { name: /Ny nyckel/ }).click();
await page.waitForTimeout(500);
await shot('4-ny-nyckel');
await page.locator('.cik-row', { hasText: 'Webbshopen' }).getByRole('button', { name: /Ändra/ }).click();
await page.locator('.modal-content input').first().fill('Webbshop (Shopify)');
await page.getByRole('button', { name: 'Spara' }).click();
await page.waitForTimeout(500);
await page.locator('.cik-row', { hasText: 'Butikskassan' }).getByRole('button', { name: /Ta bort/ }).click();
await page.waitForTimeout(500);
await page.locator('summary', { hasText: 'Visa hur systemet skickar data' }).click();
await shot('5-slut');
const text = await page.evaluate(() => document.body.innerText);
const ok = /Skriv ett namn/.test(nameError) && rows.length === 1 && rows[0].name === 'Webbshop (Shopify)' && /Nyckel för Webbshop/.test(text) && !/Butikskassan/.test(text) && errors.length === 0;
console.log(JSON.stringify({ nameError, rows: rows.map(r => ({ name: r.name, active: r.active })), errors }));
console.log(ok ? 'OK' : 'FEL');
await browser.close();
process.exit(ok ? 0 : 1);
