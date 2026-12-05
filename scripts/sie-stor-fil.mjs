// KÃ¶r: node scripts/sie-stor-fil.mjs [GB=1] [fil]
// Skapar en syntetisk SIE4-fil (CP437, tio Ã¥r) och lÃ¤ser den med
// parseSieStream, som importfÃ¶nstret gÃ¶r. MÃ¤ter tid och minne.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { parseSieStream } from '../src/utils/sieImport.js';

const gb = Number(process.argv[2] || 1);
const file = process.argv[3] || path.join(os.tmpdir(), `bokix-sie-${gb}gb.se`);
if (!fs.existsSync(file) || fs.statSync(file).size < gb * 1e9 * 0.95) {
  const out = fs.createWriteStream(file);
  const head = ['#FLAGGA 0', '#FORMAT PC8', '#SIETYP 4', '#FNAMN "Stora Testbolaget AB"'];
  for (let i = 0; i < 10; i++) head.push(`#RAR ${-i} ${2026 - i}0101 ${2026 - i}1231`);
  head.push('#KONTO 1930 "Foretagskonto"', '#KONTO 3001 "Forsaljning"', '#KONTO 2611 "Utgaende moms"', '#IB 0 1930 1000.00');
  out.write(head.join('\r\n') + '\r\n');
  const perYear = Math.round((gb * 1e9) / 10 / 150);
  let n = 0;
  for (let y = 2017; y <= 2026; y++) {
    let buf = '';
    for (let i = 0; i < perYear; i++) {
      const m = String(1 + (i % 12)).padStart(2, '0');
      buf += `#VER A ${++n} ${y}${m}15 "Forsaljning ${n}"\r\n{\r\n#TRANS 1930 {} 1250.00\r\n#TRANS 3001 {} -1000.00\r\n#TRANS 2611 {} -250.00\r\n}\r\n`;
      if (buf.length > 4e6) { if (!out.write(buf)) await new Promise(r => out.once('drain', r)); buf = ''; }
    }
    out.write(buf);
  }
  await new Promise(r => out.end(r));
}
const size = fs.statSync(file).size;
console.log(`Fil: ${(size / 1e9).toFixed(2)} GB`);
const t0 = Date.now();
let peak = 0;
const timer = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 200);
let lastPct = -1;
const r = await parseSieStream(await fs.openAsBlob(file), { onProgress: (p) => { const pct = Math.floor(p.done / p.total * 10) * 10; if (pct !== lastPct) { lastPct = pct; process.stdout.write(`${p.phase} ${pct}%  `); } } });
clearInterval(timer);
console.log(`\nTid: ${((Date.now() - t0) / 1000).toFixed(1)} s, minne hÃ¶gst ${(peak / 1e6).toFixed(0)} MB`);
console.log(`Verifikationer inlÃ¤sta: ${r.verifications.length.toLocaleString('sv-SE')}, Ã¶verhoppade: ${r.skippedVerifications.toLocaleString('sv-SE')}`);
console.log(r.warnings.slice(0, 2).join('\n'));
