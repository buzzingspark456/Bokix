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

function checkServerImports() {
  const problems = [];
  const seen = new Set();
  const queue = entryFiles();
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    const src = fs.readFileSync(file, 'utf8');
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
  return { problems, count: seen.size };
}

describe('serverns importer', () => {
  it('varje fil som servern når har filändelse och är JavaScript', () => {
    const { problems, count } = checkServerImports();
    expect(count).toBeGreaterThan(50);
    expect(problems).toEqual([]);
  });
});
