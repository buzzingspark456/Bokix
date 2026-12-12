#!/usr/bin/env node
// De ritade appvyerna som bildfiler (2026-12-09), för Google bildsök.
// Fotar varje vy på /dev/mockup (src/dev/DevMockup.tsx) i dubbel upplösning
// och skriver public/product/app/bokix-<file>.jpg (namnen i
// src/content/marketing/mockupImages.js). Sidorna visar fortfarande de ritade
// vyerna; bilderna används bara i bildsitemapen och som ImageObject.
// Ändras en vy i LandingFeatureGrid.jsx: kör skriptet igen.
//
// Kör med `npm run dev` igång:
//   node scripts/render-mockups.mjs [vy,vy]
import { chromium } from 'playwright';
import fs from 'node:fs';
import { MOCKUP_IMAGES } from '../src/content/marketing/mockupImages.js';

const DEV_URL = (process.env.CAPTURE_URL || 'http://localhost:5173').replace(/\/$/, '');
const OUT_DIR = 'public/product/app';
const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null;
fs.mkdirSync(OUT_DIR, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
await page.addInitScript(() => { try { localStorage.setItem('bokix_theme_pref', 'light'); localStorage.setItem('bokix_theme', 'light'); } catch { /* */ } });
await page.goto(`${DEV_URL}/dev/mockup`, { waitUntil: 'networkidle' });
await page.waitForSelector('[id^="shot-"] .mk');
await page.evaluate(() => document.fonts.ready);
// Kakbannern och annat som ligger fast över sidan ska inte med på bilderna.
await page.addStyleTag({ content: '.ck { display: none !important; }' });

let n = 0;
for (const [name, { file }] of Object.entries(MOCKUP_IMAGES)) {
  if (only && !only.has(name)) continue;
  const el = page.locator(`#shot-${name}`);
  if (!(await el.count()) || !(await el.locator('.mk > *').count())) { console.warn(`! ${name}: vyn finns inte`); continue; }
  await el.scrollIntoViewIfNeeded();
  // Vyerna spelar sin animation när de syns; vänta tills den är klar.
  await page.waitForTimeout(6000);
  await el.screenshot({ path: `${OUT_DIR}/bokix-${file}.jpg`, type: 'jpeg', quality: 86 });
  n++;
}
await browser.close();
console.log(`✓ ${n} bilder i ${OUT_DIR}. Kör sedan node scripts/asset-versions.mjs`);
