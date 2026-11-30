#!/usr/bin/env node
// Bloggens bilder ur appen (public/blog/app/<namn>.jpg och <namn>-mork.jpg).
// Sedan 2026-11-30: riktiga skärmbilder av dagens app (inte startsidans gamla
// demo), med exempeldata från landingDemoData.js. Supabase och /api mockas
// som i app-harness-alla-sidor.mjs, så inget går mot någon databas. Vyn läggs
// i ett appfönster med titelrad på en lugn bakgrund, i ljust och mörkt läge.
//
// Kör med en dev-server igång: npx vite --port 5199, sedan
// node scripts/render-blog-shots.mjs [namn]
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:5199';
const OUT_DIR = 'public/blog/app';
fs.mkdirSync(OUT_DIR, { recursive: true });

// Samma lista som BLOG_SHOTS i src/content/marketing/blogShots.js.
// hash = sidan i appen, tab = fliken att klicka (början av texten).
const SHOTS = [
  { name: 'startsida', hash: 'dashboard' },
  { name: 'stripe', hash: 'review', tab: 'Stripe' },
  { name: 'moms', hash: 'taxes', tab: 'Översikt' },
  { name: 'kvitton', hash: 'expenses' },
];

const only = process.argv[2];
const VIEW_W = 1440;
const VIEW_H = 900;
const WIN_W = 1440;
const BAR_H = 40;
const PAD = 80;
const OUT_W = WIN_W + PAD * 2;
const OUT_H = Math.round(VIEW_H * WIN_W / VIEW_W) + BAR_H + PAD * 2;

const THEMES = {
  light: { bar: '#eceee9', dot: '#c9ccc5', bg: 'linear-gradient(160deg, #eef3ee 0%, #f6f7f4 55%, #eef1ec 100%)', border: 'rgba(20,40,28,0.10)', shadow: '0 40px 80px -36px rgba(20,40,28,0.35), 0 8px 24px -12px rgba(20,40,28,0.18)' },
  dark: { bar: '#1d2320', dot: '#3a413d', bg: 'linear-gradient(160deg, #142019 0%, #0f1412 55%, #121815 100%)', border: 'rgba(255,255,255,0.10)', shadow: '0 40px 80px -36px rgba(0,0,0,0.8), 0 8px 24px -12px rgba(0,0,0,0.5)' },
};

const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).map(l => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map(m => [m[1], m[2].replace(/^"|"$/g, '')]));
const SUPA = env.VITE_SUPABASE_URL.replace(/\/$/, '');
const REF = new URL(SUPA).hostname.split('.')[0];
const UID = '11111111-1111-4111-8111-111111111111';
const user = { id: UID, email: 'anna@dittforetag.se', aud: 'authenticated', role: 'authenticated', user_metadata: { first_name: 'Anna' }, app_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UID, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 36000 })}.c2lnbmF0dXJl`;
const session = { access_token: jwt, token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, refresh_token: 'r', user };

const browser = await chromium.launch();
const seedPage = await browser.newPage();
await seedPage.goto(`${BASE}/scripts/ocr-harness.html`);
const company = await seedPage.evaluate(async () => {
  const { createDemoSeed } = await import('/src/utils/landingDemoData.js');
  return JSON.parse(JSON.stringify(createDemoSeed()));
});
await seedPage.close();
const cid = company.company.id;
// Fler underlag som väntar, så att Underlag-bilden visar en riktig lista.
const img = `${BASE}/scripts/guide-assets/exempelkvitto.png`;
const day = (d) => { const x = new Date(); x.setDate(x.getDate() - d); return x.toISOString().slice(0, 10); };
for (const [i, supplier, amount, type] of [[1, 'Kontorsbutiken', 712, 'receipt'], [2, 'Kaffebaren', 80, 'receipt'], [3, 'Telia Sverige AB', 499, 'supplier_invoice'], [4, 'Biltema', 1245, 'receipt'], [5, 'Clas Ohlson', 349, 'receipt']]) {
  company.expenses.push({ id: 'blog_exp_' + i, type, date: day(i), description: '', supplier, amount, netAmount: Math.round(amount / 1.25 * 100) / 100, vatAmount: Math.round((amount - amount / 1.25) * 100) / 100, vatRate: 25, costAccount: '', receiptUrl: img, receiptType: 'image/png', uploadedBy: null });
}

for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: VIEW_W, height: VIEW_H }, deviceScaleFactor: 2, colorScheme: theme });
  await ctx.addCookies([{ name: 'bokix_cookie_consent', value: 'denied', url: BASE }]);
  const page = await ctx.newPage();
  await page.addInitScript(([key, val, t, c]) => {
    sessionStorage.setItem(key, val);
    localStorage.setItem('bokix_tour_done_v3_11111111-1111-4111-8111-111111111111', '1');
    localStorage.setItem('bokix_theme_pref', t);
    localStorage.setItem('bokix_dashboard_checklist_dismissed', '1');
    localStorage.setItem('bokix_getstarted_' + c, JSON.stringify({ path: 'new', dismissed: true, dismissedAt: Date.now() }));
  }, [`sb-${REF}-auth-token`, JSON.stringify(session), theme, cid]);
  const row = { id: 'r1', user_id: UID, state: { activeCompanyId: cid, companies: { [cid]: company } }, updated_at: '2026-11-29T12:00:00+00:00', onboarding_completed: true, onboarding_skipped: false, company_name: company.company.name };
  const reply = (route, data, obj) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(obj ? data : (data == null ? [] : Array.isArray(data) ? data : [data])) });
  await page.route(`${SUPA}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const obj = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    if (url.pathname.startsWith('/auth/v1/user')) return route.fulfill({ json: user });
    if (url.pathname.startsWith('/auth/v1/token')) return route.fulfill({ json: session });
    if (url.pathname.startsWith('/auth/v1/')) return route.fulfill({ json: {} });
    if (url.pathname.startsWith('/storage/')) return route.fulfill({ json: [] });
    if (url.pathname.startsWith('/rest/v1/rpc/')) return route.fulfill({ json: null });
    const table = url.pathname.replace('/rest/v1/', '');
    if (table === 'user_data') return reply(route, req.method() === 'GET' || req.method() === 'HEAD' ? row : { updated_at: row.updated_at }, obj);
    if (table === 'stripe_ledger_events') return reply(route, company.stripeLedgerEvents || [], obj);
    if (table === 'subscriptions') return reply(route, { user_id: UID, company_id: '', plan: 'employer_monthly', status: 'active', current_period_end: '2030-01-01T00:00:00Z', cancel_at_period_end: false }, obj);
    return reply(route, obj ? null : [], obj);
  });
  await page.route('**/api/**', r => r.fulfill({ json: {} }));
  await page.goto(`${BASE}/?app=1#dashboard`);
  await page.waitForTimeout(5000);

  const frame = await browser.newPage({ viewport: { width: OUT_W, height: OUT_H }, deviceScaleFactor: 1 });
  for (const shot of SHOTS.filter(s => !only || s.name === only)) {
    try {
      await page.evaluate((h) => { window.location.hash = h; }, shot.hash);
      await page.waitForTimeout(1800);
      if (shot.tab) {
        await page.locator('.main-content-inner button, .main-content-inner [role=tab]').filter({ hasText: new RegExp('^\\s*' + shot.tab) }).first().click({ timeout: 4000 }).catch(() => {});
        await page.waitForTimeout(1200);
      }
      await page.mouse.move(0, 0);
      const png = await page.screenshot({ type: 'png' });
      const t = THEMES[theme];
      await frame.setContent(`<!doctype html><html><body style="margin:0;width:${OUT_W}px;height:${OUT_H}px;background:${t.bg};display:flex;align-items:center;justify-content:center;overflow:hidden">
        <div style="width:${WIN_W}px;border-radius:16px;overflow:hidden;border:1px solid ${t.border};box-shadow:${t.shadow}">
          <div style="height:${BAR_H}px;background:${t.bar};display:flex;align-items:center;gap:8px;padding:0 18px">${('<span style="width:12px;height:12px;border-radius:50%;background:' + t.dot + '"></span>').repeat(3)}</div>
          <img src="data:image/png;base64,${png.toString('base64')}" style="width:100%;height:auto;display:block">
        </div>
      </body></html>`);
      await frame.waitForTimeout(200);
      const file = `${OUT_DIR}/${shot.name}${theme === 'dark' ? '-mork' : ''}.jpg`;
      await frame.screenshot({ path: file, type: 'jpeg', quality: 86 });
      console.log('✓', file, Math.round(fs.statSync(file).size / 1024) + ' kB');
    } catch (err) {
      console.warn('✗', theme, shot.name, err.message.split('\n')[0]);
    }
  }
  await frame.close();
  await ctx.close();
}
await browser.close();
