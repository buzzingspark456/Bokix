// Kör: npx vite --port 5199, sedan node scripts/app-harness-sie-flytt.mjs [antal verifikationer per år]
// Flyttanimationen: skärmbilder medan en stor SIE-fil läses och sparas.
import { chromium } from '@playwright/test';
import fs from 'fs';

const PER_YEAR = Number(process.argv[2] || 40000);
const BASE = 'http://localhost:5199';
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

// DEMO=1: synlig Chrome, ingen tvingad visning, fönstret står kvar.
const DEMO = Boolean(process.env.DEMO);
const browser = await chromium.launch({ headless: !DEMO });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies([{ name: 'bokix_cookie_consent', value: 'denied', url: BASE }]);
const p0 = await ctx.newPage();
await p0.goto(`${BASE}/scripts/ocr-harness.html`);
const company = await p0.evaluate(async () => {
  const { createDemoSeed } = await import('/src/utils/landingDemoData.js');
  return JSON.parse(JSON.stringify(createDemoSeed()));
});
await p0.close();
// Ett företag som just flyttar hit: inga egna verifikationer, AB, kalenderår.
company.verifications = [];
company.company = { ...company.company, orgNr: '556677-8899', fiscalYear: '2026-01-01', lockedFiscalYears: {} };
const id = company.company.id;
const server = { row: { id: 'r1', user_id: UID, state: { activeCompanyId: id, companies: { [id]: company } }, updated_at: newTs(), onboarding_completed: true, onboarding_skipped: false, company_name: company.company.name } };
const saved = () => server.row.state.companies[id];

const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e).slice(0, 300)));
page.on('console', m => { if (m.type() === 'error' && !/GL Driver|OTS/.test(m.text())) errors.push('console: ' + m.text().slice(0, 300)); });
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
await page.route('**/api/**', r => r.fulfill({ json: {} }));
const fail = async (msg) => {
  await page.screenshot({ path: 'test-results/harness-sie-flytt-fel.png' });
  console.log('FEL:', msg, errors);
  await browser.close();
  process.exit(1);
};

await page.goto(BASE + '/?app=1');
await page.waitForFunction(() => document.body.innerText.includes('Att göra'), null, { timeout: 25000 }).catch(() => fail('startsidan laddade inte'));
await page.waitForTimeout(1200);
await page.evaluate(() => {
  const el = [...document.querySelectorAll('button, a, [role="button"], li, div')].reverse()
    .find(e => e.children.length <= 3 && e.innerText?.trim() === 'Inställningar');
  (el?.closest('button, a, [role="button"]') || el)?.click();
});
await page.waitForTimeout(800);
await page.getByText('Import och export', { exact: true }).first().click();
await page.waitForTimeout(600);
await page.getByText('Flytta hit bokföringen').first().click();
await page.locator('.modal-content button').filter({ hasText: /^Fortnox$/ }).first().click({ timeout: 8000 }).catch(() => {});
await page.getByText('Jag har filen, fortsätt').click({ timeout: 60000 }).catch(() => fail('ingen fortsätt-knapp'));

// Syntetisk fil: två år, PER_YEAR balanserade verifikationer per år.
const file = `test-results/sie-flytt-${PER_YEAR}.se`;
if (!fs.existsSync(file)) {
  const lines = ['#FLAGGA 0', '#FORMAT PC8', '#SIETYP 4', '#FNAMN "Flyttbolaget AB"', '#RAR 0 20260101 20261231', '#RAR -1 20250101 20251231',
    '#KONTO 1930 "Foretagskonto"', '#KONTO 3001 "Forsaljning"', '#KONTO 2611 "Utgaende moms"', '#IB 0 1930 1000.00', '#IB 0 2099 -1000.00', '#KONTO 2099 "Arets resultat"'];
  for (const y of [2025, 2026]) {
    for (let n = 1; n <= PER_YEAR; n++) {
      const d = `${y}${String(1 + (n % 12)).padStart(2, '0')}${String(1 + (n % 28)).padStart(2, '0')}`;
      lines.push(`#VER A ${n} ${d} "Kassa ${n}"`, '{', '#TRANS 1930 {} 125.00', '#TRANS 3001 {} -100.00', '#TRANS 2611 {} -25.00', '}');
    }
  }
  fs.writeFileSync(file, lines.join('\r\n') + '\r\n');
}
console.log('fil', file, Math.round(fs.statSync(file).size / 1e6), 'MB');
const cdp = await page.context().newCDPSession(page);
// Visa rutan direkt (annars först efter 0,7 s), bara för skärmbilderna.
if (!DEMO) await page.addStyleTag({ content: '.sie-move { animation-delay: 0s !important; animation-duration: 0s !important; }' });
// Långsam processor, så att animationen hinner synas på skärmbilderna.
await page.setInputFiles('#sie-import-file', file, { timeout: 120000 });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.SLOW || 40) });
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(i === 0 ? 30 : 400);
  if (await page.locator('.sie-move').count()) { await page.screenshot({ path: `test-results/sie-flytt-las-${i}.png`, timeout: 90000, animations: 'allow' }); console.log('läser', i, await page.locator('.sie-move-meta').innerText().catch(() => '')); }
}
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
await page.getByRole('button', { name: 'Förhandsgranska' }).click({ timeout: 120000 }).catch(() => fail('kom inte till förhandsgranskning'));
await page.waitForTimeout(800);
const importBtn = page.getByRole('button', { name: /^Importera \d+ verifikationer/ });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
await importBtn.click();
await page.waitForTimeout(250);
console.log('sparar syns:', await page.locator('.sie-move').count());
await page.screenshot({ path: 'test-results/sie-flytt-spara.png', timeout: 90000, animations: 'allow' });
await page.waitForTimeout(3000);
console.log('efter:', (await page.locator('.modal-content').innerText().catch(() => '')).slice(0, 120).replace(/\n+/g, ' | '));
if (errors.length) console.log('Sidfel:', errors.slice(0, 5));
if (DEMO) { console.log('Demon står kvar. Stäng Chrome när du är klar.'); await new Promise(r => browser.on('disconnected', r)); } else await browser.close();
