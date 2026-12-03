#!/usr/bin/env node
// Bilderna till /bilder ("Bokix i bilder", 2026-12-03): riktiga skärmbilder av
// dagens app med exempeldata, varje sida och varje flik, i ljust och mörkt
// läge. Filerna heter bokix-<sida>-<flik>.jpg och bokix-<sida>-<flik>-morkt.jpg
// (inte -mork.jpg, som bildsitemapen hoppar över) så att bildsök på "bokix"
// har många egna bilder. Listan skrivs till src/content/marketing/appGallery.json.
//
// Supabase och /api mockas som i render-blog-shots.mjs, inget går mot någon
// databas. Kör med en dev-server igång: npx vite --port 5199, sedan
// node scripts/render-app-gallery.mjs
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:5199';
const OUT_DIR = 'public/bilder';
const MANIFEST = 'src/content/marketing/appGallery.json';
fs.mkdirSync(OUT_DIR, { recursive: true });

// Sidorna i appen (hash) och vad de heter i bildtexten.
const PAGES = [
  { hash: 'dashboard', name: 'startsida', title: 'Startsidan' },
  { hash: 'expenses', name: 'underlag', title: 'Kvitton och underlag' },
  { hash: 'invoices', name: 'kundfakturor', title: 'Kundfakturor' },
  { hash: 'quotes', name: 'offerter', title: 'Offerter' },
  { hash: 'contacts', name: 'kunder-och-leverantorer', title: 'Kunder och leverantörer' },
  { hash: 'verifications', name: 'bokforing', title: 'Bokföringen' },
  { hash: 'bank', name: 'bank', title: 'Bank' },
  { hash: 'reports', name: 'rapporter', title: 'Rapporter' },
  { hash: 'taxes', name: 'skatt-och-bokslut', title: 'Skatt och bokslut' },
  { hash: 'payroll', name: 'lon', title: 'Lön' },
  { hash: 'projects', name: 'projekt', title: 'Projekt' },
  { hash: 'settings', name: 'installningar', title: 'Inställningar' },
  { hash: 'articles', name: 'artiklar', title: 'Artiklar' },
];

const slug = (s) => String(s).toLowerCase()
  .replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/é/g, 'e')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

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
// Lager och projekt påslagna, så att de sidorna finns i menyn.
company.company.enabledFeatures = { ...(company.company.enabledFeatures || {}), articles: true, projects: true, time: true };

const shots = [];

for (const theme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: VIEW_W, height: VIEW_H }, deviceScaleFactor: 1.5, colorScheme: theme });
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
  const t = THEMES[theme];
  const capture = async (file) => {
    await page.mouse.move(0, 0);
    const png = await page.screenshot({ type: 'png' });
    await frame.setContent(`<!doctype html><html><body style="margin:0;width:${OUT_W}px;height:${OUT_H}px;background:${t.bg};display:flex;align-items:center;justify-content:center;overflow:hidden">
      <div style="width:${WIN_W}px;border-radius:16px;overflow:hidden;border:1px solid ${t.border};box-shadow:${t.shadow}">
        <div style="height:${BAR_H}px;background:${t.bar};display:flex;align-items:center;gap:8px;padding:0 18px">${('<span style="width:12px;height:12px;border-radius:50%;background:' + t.dot + '"></span>').repeat(3)}</div>
        <img src="data:image/png;base64,${png.toString('base64')}" style="width:100%;height:auto;display:block">
      </div>
    </body></html>`);
    await frame.waitForTimeout(150);
    await frame.screenshot({ path: file, type: 'jpeg', quality: 80 });
  };

  for (const p of PAGES) {
    try {
      await page.evaluate((h) => { window.location.hash = h; }, p.hash);
      await page.waitForTimeout(1800);
      // Flikarna: knapparna bredvid den aktiva (aria-current="page" i
      // sidhuvudet, aria-selected i Rapporter).
      const tabs = (await page.evaluate(() => {
        const main = document.querySelector('.main-content-inner') || document.querySelector('main') || document.body;
        const active = main.querySelector('button[aria-current="page"], [role="tab"][aria-selected="true"]');
        if (!active || !active.parentElement) return [];
        return [...active.parentElement.querySelectorAll(':scope > button, :scope > [role="tab"]')]
          .map(b => (b.querySelector('.tab-label-long')?.textContent || b.textContent || '').replace(/\s*\d+\s*$/, '').replace(/\s*·\s*$/, '').trim());
      })).filter(Boolean);
      // Prenumerationen visar betalning, inte appen: hoppas över.
      const list = tabs.length ? tabs : [null];
      for (const [i, tab] of list.entries()) {
        if (tab && /prenumeration/i.test(tab)) continue;
        if (tab && i > 0) {
          await page.evaluate((idx) => {
            const main = document.querySelector('.main-content-inner') || document.querySelector('main') || document.body;
            const active = main.querySelector('button[aria-current="page"], [role="tab"][aria-selected="true"]');
            const btns = active?.parentElement ? [...active.parentElement.querySelectorAll(':scope > button, :scope > [role="tab"]')] : [];
            btns[idx]?.click();
          }, i);
          await page.waitForTimeout(1300);
        }
        const name = tab && i > 0 ? `${p.name}-${slug(tab)}` : p.name;
        const file = `${OUT_DIR}/bokix-${name}${theme === 'dark' ? '-morkt' : ''}.jpg`;
        await capture(file);
        if (theme === 'light') shots.push({ name, page: p.title, tab: tab && i > 0 ? tab : (tab || null) });
        console.log('✓', file, Math.round(fs.statSync(file).size / 1024) + ' kB');
      }
    } catch (err) {
      console.warn('✗', theme, p.name, err.message.split('\n')[0]);
    }
  }
  await frame.close();
  await ctx.close();
}
await browser.close();

fs.writeFileSync(MANIFEST, JSON.stringify(shots, null, 2) + '\n');
console.log(`✓ ${MANIFEST} (${shots.length} vyer, ${shots.length * 2} bilder)`);
