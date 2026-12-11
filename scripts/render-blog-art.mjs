// Renderar bloggens omslagsbilder (scripts/blog-art/*.html) till JPG i
// public/blog/. Bilderna används som omslag på artikeln, kort i /blogg och
// delningsbild (og:image), så de ska vara riktiga bilder och inte skärmdumpar.
// Kör: node scripts/render-blog-art.mjs [namn] (utan namn ritas alla om)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artDir = path.join(root, 'scripts', 'blog-art');
const outDir = path.join(root, 'public', 'blog');

const wordmarkSrc = fs.readFileSync(path.join(root, 'src/components/shared/BokixWordmark.tsx'), 'utf8');
const wordmarkPath = wordmarkSrc.match(/const PATH_D = "([^"]+)"/)?.[1];
if (!wordmarkPath) throw new Error('Hittade inte PATH_D i BokixWordmark.tsx');

// Bokix ordmärke i nedre högra hörnet på varje omslag (2026-11-29), så att
// man ser att bilden kommer från Bokix när den delas. Diskret och litet.
// Omslag som redan har Bokix i själva bilden (de med ordmärket, t.ex.
// Gmail-nyheten) eller som säger data-no-badge hoppas över.
const badgeWordmark = `<svg viewBox="0 0 125 40" style="height:22px;width:auto;display:block"><defs><linearGradient id="wmBadge" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#0ea5e9"/><stop offset="50%" stop-color="#14b8a6"/><stop offset="100%" stop-color="#84cc16"/></linearGradient></defs><path d="${wordmarkPath}" fill="url(#wmBadge)"/></svg>`;
// Bara ordmärket (2026-11-29, användarens val), på en ljus rundad platta.
const BADGE = `<div style="position:absolute;right:28px;bottom:26px;display:flex;align-items:center;padding:9px 14px;border-radius:12px;background:rgba(255,253,248,0.94);box-shadow:0 6px 18px -8px rgba(0,0,0,0.45);z-index:5">${badgeWordmark}</div>`;
const withBadge = (html) => (html.includes('{{WORDMARK_PATH}}') || html.includes('data-no-badge') ? html : html.replace('<div class="grain"></div>', `${BADGE}<div class="grain"></div>`));
const only = process.argv[2];
const pages = fs.readdirSync(artDir).filter(f => f.endsWith('.html') && !f.startsWith('.tmp-') && (!only || f === `${only}.html`));
const browser = await chromium.launch();
for (const file of pages) {
  const html = withBadge(fs.readFileSync(path.join(artDir, file), 'utf8')).replaceAll('{{WORDMARK_PATH}}', wordmarkPath);
  const tmp = path.join(artDir, `.tmp-${file}`);
  fs.writeFileSync(tmp, html);
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(pathToFileURL(tmp).href, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const out = path.join(outDir, file.replace('.html', '.jpg'));
  await page.screenshot({ path: out, type: 'jpeg', quality: 90 });
  await ctx.close();
  fs.unlinkSync(tmp);
  console.log('OK', path.relative(root, out), Math.round(fs.statSync(out).size / 1024) + ' kB');
}
await browser.close();
