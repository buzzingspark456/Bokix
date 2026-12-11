// Serverns filer körs av vanlig Node på Vercel, inte av Vite. Node hittar
// inte en import utan filändelse ('./payrollConfig'), och den kör inte
// .ts-filer. Ett sådant fel syns inte i Vitest (som löser upp allt), bara
// som en krasch i produktionen: "Mejla lönebesked" gav 500 från 2026-12-01
// till 2026-12-10 av just det skälet (payrollCalculation.js).
//
// Testet följer varje relativ import från api/ och server.js, också in i
// src/, och kräver att varje fil på vägen har en riktig filändelse och är
// JavaScript.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';

const ROOT = path.resolve(__dirname, '..');
const IMPORT_RE = /(?:^|[\s;])(?:import|export)\s[^'"]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)|^\s*import\s*['"](\.{1,2}\/[^'"]+)['"]/gm;

function entryFiles() {
  const out = [path.join(ROOT, 'server.js')];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.m?js$/.test(name) && !/\.test\./.test(name)) out.push(p);
    }
  };
  walk(path.join(ROOT, 'api'));
  return out;
}

// Standardimport av ett paket: `import X from 'paket'` (även `import X, { y }`).
const PKG_DEFAULT_RE = /^\s*import\s+([A-Za-z_$][\w$]*)\s*(?:,[^'"]*)?from\s*['"]([^.'"][^'"]*)['"]/gm;

function checkServerImports() {
  const problems = [];
  const pkgDefaults = new Map();
  const seen = new Set();
  const queue = entryFiles();
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(PKG_DEFAULT_RE)) {
      if (m[2].startsWith('node:')) continue;
      if (!pkgDefaults.has(m[2])) pkgDefaults.set(m[2], path.relative(ROOT, file));
    }
    for (const m of src.matchAll(IMPORT_RE)) {
      const spec = m[1] || m[2] || m[3];
      const target = path.resolve(path.dirname(file), spec);
      const rel = `${path.relative(ROOT, file)} -> ${spec}`;
      if (!/\.(m?js|json)$/.test(spec)) {
        problems.push(`${rel}: saknar filändelse (.js)`);
        continue;
      }
      if (!fs.existsSync(target)) {
        problems.push(`${rel}: filen finns inte${fs.existsSync(target.replace(/\.js$/, '.ts')) ? ' (den är .ts, och Node på servern kör inte .ts)' : ''}`);
        continue;
      }
      if (/\.m?js$/.test(target)) queue.push(target);
    }
  }
  return { problems, count: seen.size, pkgDefaults };
}

// Kör kod i en egen, vanlig Node-process (inte Vite), som servern gör.
function runInNode(code, env = {}) {
  const clean = Object.fromEntries(Object.entries(process.env)
    .filter(([k]) => !/SUPABASE|STRIPE|RESEND|SENTRY|SECRET|TOKEN|_KEY/i.test(k)));
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', code], {
    cwd: ROOT, env: { ...clean, ...env }, encoding: 'utf8', timeout: 60000,
  });
  // Sista raden är svaret; filerna kan skriva egna rader när de laddas.
  return JSON.parse(out.trim().split('\n').pop());
}

describe('serverns importer', () => {
  it('varje fil som servern når har filändelse och är JavaScript', () => {
    const { problems, count } = checkServerImports();
    expect(count).toBeGreaterThan(50);
    expect(problems).toEqual([]);
  });

  // jsPDF-felet (500 på "Mejla lönebesked" till 2026-12-10): paketet är
  // byggt med __esModule, så Vite ger `.default` men Node ger hela
  // modulobjektet för `import X from 'paket'`. Testerna gick igenom, servern
  // kraschade. Skriv `import * as m from 'paket'` och ta klassen ur m.
  it('ingen standardimport av ett paket ger något annat i Node än i Vite', () => {
    const { pkgDefaults } = checkServerImports();
    expect(pkgDefaults.size).toBeGreaterThan(0);
    const specs = [...pkgDefaults.keys()];
    const bad = runInNode(`
      const out = [];
      for (const s of ${JSON.stringify(specs)}) {
        const ns = await import(s);
        if (ns.default && ns.default.__esModule === true) out.push(s);
      }
      console.log(JSON.stringify(out));
    `);
    expect(bad.map(s => `${pkgDefaults.get(s)} -> ${s}`)).toEqual([]);
    // Startar en egen Node-process som laddar paketen: tar över fem
    // sekunder när hela sviten körs samtidigt.
  }, 90000);

  it('varje fil under api/ går att ladda i vanlig Node', () => {
    const files = entryFiles().filter(f => f.includes(`${path.sep}api${path.sep}`))
      .map(f => pathToFileURL(f).href);
    const failed = runInNode(`
      const out = [];
      for (const f of ${JSON.stringify(files)}) {
        try { await import(f); } catch (e) { out.push(f.split('/api/')[1] + ': ' + String(e && e.message).split('\\n')[0]); }
      }
      console.log(JSON.stringify(out));
      process.exit(0);
    `, { STRIPE_SECRET_KEY: 'sk_test_bara_for_test' });
    expect(failed).toEqual([]);
  }, 90000);
});
