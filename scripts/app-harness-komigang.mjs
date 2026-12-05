// Kör: node scripts/app-harness-komigang.mjs (BASE=, WIDTH=390, EMPTY=1 för ett tomt konto)
// Kom igång-listan på startsidan.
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
if (process.env.EMPTY) { company.expenses = []; company.invoices = []; company.contacts = []; company.verifications = []; }
const id = company.company.id;
const server = { row: { id: 'r1', user_id: UID, state: { activeCompanyId: id, companies: { [id]: company } }, updated_at: newTs(), onboarding_completed: true, onboarding_skipped: false, company_name: company.company.name } };
const saved = () => server.row.state.companies[id];

const page = await ctx.newPage();
await page.addInitScript((d) => localStorage.setItem('bokix_theme_pref', d ? 'dark' : 'light'), Boolean(process.env.DARK));
await page.addInitScript((n) => { if (n) sessionStorage.setItem('bokix_demo_todos', n); }, process.env.TODOS || '');
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
const consoleErrors = [];
page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|posthog|sentry/i.test(m.text())) consoleErrors.push(m.text().slice(0, 200)); });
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

const tag = "-" + WIDTH + (process.env.EMPTY ? "-tom" : "") + (process.env.DARK ? "-dark" : "");
await page.goto(BASE + '/?app=1#dashboard');
await page.waitForTimeout(5000);
if (process.env.INTEG) {
  await page.evaluate(() => document.querySelector('.kig')?.remove());
  await page.goto(BASE + '/?app=1#settings'); await page.waitForTimeout(3500);
  await page.getByText('Kopplingar', { exact: true }).first().click(); await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('.kig')?.remove());
  await page.screenshot({ path: `test-results/kopplingar${tag}.png`, fullPage: true });
  await page.getByText('Egen koppling', { exact: true }).first().click().catch(e => console.log('klick', e.message));
  await page.waitForTimeout(800);
  await page.locator('details summary').first().click().catch(() => {});
  await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelector('.kig')?.remove());
  await page.screenshot({ path: `test-results/egen-koppling${tag}.png`, fullPage: true });
}
if (process.env.LIST) {
  for (const item of process.env.LIST.split(',')) {
    const [hash, tab] = item.split(':');
    if (process.env.NARROW) await page.evaluate(() => { for (const k of ['invoices','quotes','verifications','contacts','supplierInvoices','bank','orders','employees']) localStorage.setItem('bokix.' + k + '.prefs', JSON.stringify({ width: 'narrow', pageSize: 50 })); localStorage.setItem('bokix.pageWidth', 'narrow'); });
    await page.goto(BASE + '/?app=1#' + hash); await page.waitForTimeout(2500);
    if (tab) { await page.getByText(tab, { exact: true }).first().click().catch(() => {}); await page.waitForTimeout(1200); }
    for (const c of (process.env.CLICK || '').split('|').filter(Boolean)) { await (c.startsWith('css=') ? page.locator(c.slice(4)) : page.getByText(c, { exact: true })).first().click().catch(e => console.log('klick', c, e.message.slice(0, 80))); await page.waitForTimeout(900); }
    await page.evaluate(() => document.querySelector('.kig')?.remove());
    await page.screenshot({ path: `test-results/lista-${hash}${tab ? '-' + tab : ''}${tag}.png`, fullPage: true });
    console.log(hash, 'sidfot:', await page.locator('.list-foot').count());
  }
}
if (process.env.MAIL) {
  await page.evaluate(() => document.querySelector('.kig')?.remove());
  await page.goto(BASE + '/?app=1#settings'); await page.waitForTimeout(3500);
  await page.getByText('Kopplingar', { exact: true }).first().click(); await page.waitForTimeout(800);
  await page.evaluate(() => document.querySelector('.kig')?.remove());
  await page.locator('.settings-link-row, [role=button]').filter({ hasText: /^Egen e-postadress/ }).first().click().catch(e => console.log('klick', e.message));
  await page.waitForTimeout(800);
  const sel = page.locator('select').filter({ has: page.locator('option[value="onecom"]') }).first();
  await page.screenshot({ path: `test-results/mejl-start${tag}.png`, fullPage: true });
  console.log('alternativ:', await sel.locator('option').allTextContents());
  await sel.selectOption('onecom'); await page.waitForTimeout(300);
  await page.screenshot({ path: `test-results/mejl-onecom${tag}.png`, fullPage: true });
  await page.getByPlaceholder(/dittforetag/i).first().fill('anna@gmail.com'); await page.keyboard.press('Tab'); await page.waitForTimeout(1500);
  console.log('gmail-tips:', await page.locator('.own-sender-gmail-hint').count());
  await page.screenshot({ path: `test-results/mejl-gmailtips${tag}.png`, fullPage: true });
  await sel.selectOption('gmail'); await page.waitForTimeout(800);
  console.log('Gmail-panelen öppen:', await page.getByText(/Fortsätt med Google/).count() > 0);
  await page.screenshot({ path: `test-results/mejl-tillgmail${tag}.png`, fullPage: true });
}
if (process.env.SNOOZE) {
  await page.evaluate(() => document.querySelector('.kig')?.remove());
  console.log('helvyknapp (bara över 20):', await page.locator('.dash-todo-full-btn').count());
  if (await page.locator('.dash-todo-full-btn').count()) { await page.locator('.dash-todo-full-btn').click(); await page.waitForTimeout(600); await page.screenshot({ path: `test-results/komigang-helvy${tag}.png` }); await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
  const before = await page.locator('.dash-todo-card .dash-today-row').count();
  await page.locator('.dash-todo-card .dash-today-row').first().hover();
  await page.locator('.dash-todo-card .dash-today-row').first().locator('.dash-today-x').click({ force: true });
  await page.waitForTimeout(400);
  console.log('rader före/efter Visa senare:', before, await page.locator('.dash-todo-card .dash-today-row').count());
  await page.reload();
  await page.waitForTimeout(4000);
  console.log('tillbaka efter omladdning:', await page.locator('.dash-todo-card .dash-today-row').count(), '| påminnelse direkt:', await page.locator('.dash-todo-remind').count());
  await page.waitForTimeout(7000);
  console.log('påminnelse efter 8 s:', await page.locator('.dash-todo-remind').count());
  await page.screenshot({ path: `test-results/komigang-paminnelse${tag}.png` });
  await page.locator('.dash-todo-remind-go').click().catch(() => {});
  await page.waitForTimeout(900);
  await page.screenshot({ path: `test-results/komigang-paminnelse-klick${tag}.png` });
}
if (process.env.ONE) {
  await page.evaluate(() => document.querySelector('.kig')?.remove());
  for (let i = 0; i < 20; i++) {
    const n = await page.locator('.dash-todo-card .dash-today-row').count();
    if (n <= 1) break;
    await page.locator('.dash-todo-card .dash-today-row').last().hover();
    await page.locator('.dash-todo-card .dash-today-row').last().locator('.dash-today-x').click({ force: true }).catch(() => {});
    await page.waitForTimeout(300);
  }
  await page.evaluate(() => document.querySelector('.kig')?.remove());
  await page.waitForTimeout(600);
  await page.screenshot({ path: `test-results/komigang-en${tag}.png` });
  await page.locator('.dash-todo-toggle').click().catch(() => {});
  await page.waitForTimeout(500);
  await page.screenshot({ path: `test-results/komigang-en-min${tag}.png` });
  await page.locator('.dash-todo-toggle').click().catch(() => {});
}
console.log('Kom igång synlig:', await page.locator('.kig').isVisible().catch(() => false), '| text:', ((await page.locator('.kig-count').innerText().catch(() => '')) || ''));
await page.screenshot({ path: `test-results/komigang${tag}.png` });
if (process.env.FULL) { await page.evaluate(() => document.querySelector('.kig')?.remove()); await page.setViewportSize({ width: WIDTH, height: 1900 }); await page.waitForTimeout(800); await page.screenshot({ path: `test-results/komigang-hur${tag}.png` }); }
await page.locator('.kig-min').click().catch(() => {});
await page.waitForTimeout(500);
await page.screenshot({ path: `test-results/komigang-ihop${tag}.png` });
await page.locator('.kig-fab').click().catch(() => {});
await page.waitForTimeout(400);
await page.locator('.kig-card').first().click().catch(() => {});
await page.waitForTimeout(1200);
await page.screenshot({ path: `test-results/komigang-efter-klick${tag}.png` });
console.log('nästa steg tog mig till:', await page.locator('.main-content-inner h1').first().innerText().catch(() => '?'));
if (process.env.CLOSE) {
  await page.goto(BASE + '/?app=1#dashboard'); await page.waitForTimeout(3500);
  await page.locator('.kig-head-actions .kig-icon').last().click();
  await page.waitForTimeout(600);
  console.log('efter Stäng – panel:', await page.locator('.kig').count(), '| ångra-ruta:', await page.locator('.kig-undo').count());
  await page.screenshot({ path: `test-results/komigang-stangd${tag}.png` });
  await page.waitForTimeout(5200);
  console.log('ångra-ruta efter 5 s:', await page.locator('.kig-undo').count(), '| panel:', await page.locator('.kig').count());
}
if (process.env.STEPS) {
  // Varje steg, ett i taget: vart hamnar man?
  await page.goto(BASE + '/?app=1#dashboard'); await page.waitForTimeout(3500);
  const n = await page.locator('.kig-card').count();
  console.log('steg:', n, '| ihopfälld:', await page.locator('.kig-fab').count());
  for (let i = 0; i < n; i++) {
    await page.goto(BASE + '/?app=1#dashboard');
    await page.waitForTimeout(3500);
    const step = page.locator('.kig-card').nth(i);
    const label = (await step.locator('.kig-text b').innerText()).trim();
    await step.click();
    await page.waitForTimeout(1500);
    const where = await page.evaluate(() => {
      const main = document.querySelector('.main-content-inner');
      const h = [...(main?.querySelectorAll('h1, h2, h3') || [])].map(e => e.innerText.trim()).filter(Boolean).slice(0, 3);
      const modal = document.querySelector('[role=dialog] h1, [role=dialog] h2, .mform-title');
      return (modal ? 'formulär: ' + modal.innerText.trim() + ' | ' : '') + h.join(' › ');
    });
    console.log(`${i + 1}. ${label} → ${where}`);
  }
}
console.log('fel:', errors.length ? errors : 'inga', consoleErrors.length ? consoleErrors : '');
await browser.close();
