import { describe, it, expect } from 'vitest';
import { computeAnnualReport } from './annualReport';
import { generateAnnualReportIxbrl, ixbrlElementForAccount, formatOrgNr, parseSignatory } from './annualReportIxbrl';
import { DEFAULT_ACCOUNTS } from '../components/AccountsData';

const fy = { start: '2026-01-01', end: '2026-12-31', label: '2026', key: '2026', isCalendar: true };
const v = (id, date, rows) => ({ id, number: id, date, status: 'booked', rows: rows.map(([account, debet, kredit]) => ({ account, debet, kredit })) });

// Samma lilla AB som i annualReport.test.js: startade 2025 med 25 000 kr i
// aktiekapital, 2025 års vinst 30 000 balanserad, utdelning 2026 på 5 000.
const verifications = [
  v('A1', '2025-02-01', [['1930', 25000, 0], ['2081', 0, 25000]]),
  v('A2', '2025-06-01', [['1510', 50000, 0], ['3001', 0, 40000], ['2611', 0, 10000]]),
  v('A3', '2025-06-20', [['1930', 50000, 0], ['1510', 0, 50000]]),
  v('A4', '2025-07-01', [['6540', 10000, 0], ['2641', 2500, 0], ['1930', 0, 12500]]),
  v('A5', '2025-12-31', [['8999', 30000, 0], ['2099', 0, 30000]]),
  v('A6', '2026-05-01', [['2099', 30000, 0], ['2091', 0, 30000]]),
  v('A7', '2026-05-20', [['2091', 5000, 0], ['1930', 0, 5000]]),
  v('B1', '2026-03-01', [['1510', 125000, 0], ['3001', 0, 100000], ['2611', 0, 25000]]),
  v('B2', '2026-03-30', [['1930', 125000, 0], ['1510', 0, 125000]]),
  v('B3', '2026-04-01', [['5010', 20000, 0], ['2641', 5000, 0], ['1930', 0, 25000]]),
  v('B4', '2026-05-25', [['7210', 30000, 0], ['1930', 0, 30000]]),
  v('B5', '2026-06-01', [['1220', 24000, 0], ['2641', 6000, 0], ['1930', 0, 30000]]),
  v('B6', '2026-12-31', [['7832', 4800, 0], ['1229', 0, 4800]]),
];
const company = { name: 'Exempel & Söner AB', orgNr: '5569999999' };
const details = {
  business: 'Bolaget säljer konsulttjänster inom IT.\n\nVerksamheten bedrivs i Umeå.',
  seat: 'Umeå', boardMembers: 'Anna Andersson\nBo Berg, Verkställande direktör',
  signPlace: 'Umeå', signDate: '2027-03-01', agmDate: '2027-04-15', certificateDate: '2027-04-16', dividend: 10000,
};

const build = (over = {}) => {
  const d = { ...details, ...over };
  const report = computeAnnualReport({ verifications, accounts: DEFAULT_ACCOUNTS, company, fy, details: d });
  return generateAnnualReportIxbrl({ company, report, details: d, verifications, today: '2027-04-16' });
};

// Värdet i instansen: text utan mellanslag, negativt om sign="-", gånger 10^scale.
function facts(xhtml) {
  const out = [];
  for (const m of xhtml.matchAll(/<ix:nonFraction ([^>]*)>([^<]*)<\/ix:nonFraction>/g)) {
    const a = Object.fromEntries([...m[1].matchAll(/([\w:-]+)="([^"]*)"/g)].map(x => [x[1], x[2]]));
    const n = Number(m[2].replace(/\s/g, '').replace(',', '.')) * 10 ** Number(a.scale || 0) * (a.sign === '-' ? -1 : 1);
    out.push({ name: a.name.split(':')[1], ctx: a.contextRef, unit: a.unitRef, value: Math.round(n * 1e6) / 1e6 });
  }
  return out;
}
const fact = (all, name, ctx) => {
  const hits = all.filter(f => f.name === name && f.ctx === ctx);
  return hits.length ? hits[0].value : undefined;
};

// Enkel kontroll av att XHTML:en är välformad XML (taggar öppnas och stängs i ordning).
function wellFormed(xml) {
  const stack = [];
  const body = xml.replace(/<\?xml[^>]*\?>/, '').replace(/<style[\s\S]*?<\/style>/, '');
  for (const m of body.matchAll(/<(\/?)([\w:-]+)([^>]*?)(\/?)>/g)) {
    const [, close, tag, , self] = m;
    if (self) continue;
    if (close) { if (stack.pop() !== tag) return `fel slut på ${tag}`; } else stack.push(tag);
  }
  if (stack.length) return `ostängda: ${stack.join(',')}`;
  if (/&(?!amp;|lt;|gt;|quot;|#)/.test(body)) return 'oescapat &';
  return true;
}

describe('årsredovisning som iXBRL', () => {
  const out = build();
  const all = facts(out.xhtml);

  it('är välformad och pekar på Bolagsverkets taxonomi', () => {
    expect(wellFormed(out.xhtml)).toBe(true);
    expect(out.xhtml).toContain('se-k2-ab-risbs-2024-09-12.xsd');
    expect(out.xhtml).toContain('se-coa-rplc-2020-12-01.xsd');
    expect(out.xhtml).toContain('Exempel &amp; Söner AB');
    expect(out.filename).toBe('Arsredovisning-556999-9999-2026.xhtml');
  });

  it('alla kontexter och enheter som används finns', () => {
    const ctxs = new Set([...out.xhtml.matchAll(/<xbrli:context id="([^"]+)"/g)].map(m => m[1]));
    const refs = new Set([...out.xhtml.matchAll(/contextRef="([^"]+)"/g)].map(m => m[1]));
    for (const r of refs) expect(ctxs.has(r)).toBe(true);
    for (const c of ctxs) expect(refs.has(c)).toBe(true);
    expect(out.xhtml).toContain('<xbrli:instant>2026-12-31</xbrli:instant>');
    expect(out.xhtml).toContain('<xbrli:startDate>2025-01-01</xbrli:startDate>');
  });

  it('samma begrepp och kontext har alltid samma värde', () => {
    const seen = new Map();
    for (const f of all) {
      const k = `${f.name}@${f.ctx}`;
      if (seen.has(k)) expect([k, f.value]).toEqual([k, seen.get(k)]);
      else seen.set(k, f.value);
    }
  });

  it('resultaträkningen: kostnader positiva i filen, summor stämmer', () => {
    expect(fact(all, 'Nettoomsattning', 'period0')).toBe(100000);
    expect(fact(all, 'Nettoomsattning', 'period1')).toBe(40000);
    expect(fact(all, 'OvrigaExternaKostnader', 'period0')).toBe(20000);
    expect(fact(all, 'Personalkostnader', 'period0')).toBe(30000);
    expect(fact(all, 'AvskrivningarNedskrivningarMateriellaImmateriellaAnlaggningstillgangar', 'period0')).toBe(4800);
    expect(fact(all, 'Rorelsekostnader', 'period0')).toBe(54800);
    expect(fact(all, 'Rorelseresultat', 'period0')).toBe(45200);
    expect(fact(all, 'AretsResultat', 'period0')).toBe(45200);
    expect(fact(all, 'AretsResultat', 'period1')).toBe(30000);
    // I presentationen står kostnaden med minus utanför märkningen.
    expect(out.xhtml).toMatch(/-<ix:nonFraction name="se-gen-base:Personalkostnader" contextRef="period0"[^>]*>30 000</);
  });

  it('balansräkningen: inventarier som eget element, tillgångar = eget kapital och skulder', () => {
    expect(fact(all, 'InventarierVerktygInstallationer', 'balans0')).toBe(19200);
    expect(fact(all, 'MaskinerAndraTekniskaAnlaggningar', 'balans0')).toBeUndefined();
    const assets = fact(all, 'Tillgangar', 'balans0');
    expect(assets).toBe(fact(all, 'EgetKapitalSkulder', 'balans0'));
    expect(fact(all, 'Tillgangar', 'balans1')).toBe(fact(all, 'EgetKapitalSkulder', 'balans1'));
    expect(fact(all, 'Aktiekapital', 'balans0')).toBe(25000);
    expect(fact(all, 'BalanseratResultat', 'balans0')).toBe(25000);
    expect(fact(all, 'AretsResultatEgetKapital', 'balans0')).toBe(45200);
    expect(fact(all, 'EgetKapital', 'balans0')).toBe(95200);
    expect(fact(all, 'KassaBank', 'balans0')).toBe(fact(all, 'KassaBankExklRedovisningsmedel', 'balans0'));
    const sumAssets = ['Anlaggningstillgangar', 'Omsattningstillgangar'].reduce((s, n) => s + fact(all, n, 'balans0'), 0);
    expect(sumAssets).toBe(assets);
  });

  it('förändringar i eget kapital går från ingång till utgång', () => {
    expect(fact(all, 'ForandringEgetKapitalTotalt', 'balans1')).toBe(55000);
    expect(fact(all, 'ForandringEgetKapitalBalanseratResultatBalanserasNyRakning', 'period0')).toBe(30000);
    expect(fact(all, 'ForandringEgetKapitalAretsResultatBalanserasNyRakning', 'period0')).toBe(-30000);
    expect(fact(all, 'ForandringEgetKapitalBalanseratResultatUtdelning', 'period0')).toBe(5000);
    expect(fact(all, 'ForandringEgetKapitalTotaltAretsResultat', 'period0')).toBe(45200);
    expect(fact(all, 'ForandringEgetKapitalTotalt', 'balans0')).toBe(55000 - 5000 + 45200);
    expect(fact(all, 'ForandringEgetKapitalTotalt', 'balans0')).toBe(fact(all, 'EgetKapital', 'balans0'));
  });

  it('resultatdisposition, flerårsöversikt, anställda och not', () => {
    expect(fact(all, 'FrittEgetKapital', 'balans0')).toBe(70200);
    expect(fact(all, 'ForslagDispositionUtdelning', 'balans0')).toBe(10000);
    expect(fact(all, 'ForslagDispositionBalanserasINyRakning', 'balans0')).toBe(60200);
    expect(fact(all, 'ForslagDisposition', 'balans0')).toBe(70200);
    expect(fact(all, 'Soliditet', 'balans0')).toBeGreaterThan(0);
    expect(fact(all, 'Soliditet', 'balans0')).toBeLessThan(1);
    expect(fact(all, 'MedelantaletAnstallda', 'period0')).toBe(0);
    expect(fact(all, 'InventarierVerktygInstallationerForandringAnskaffningsvardenInkop', 'period0')).toBe(24000);
    expect(fact(all, 'InventarierVerktygInstallationerForandringAvskrivningarAretsAvskrivningar', 'period0')).toBe(4800);
    expect(fact(all, 'InventarierVerktygInstallationerAvskrivningar', 'balans0')).toBe(4800);
    expect(out.xhtml).toContain('StyrelsensYttrandeVinstutdelning');
  });

  it('fastställelseintyg, underskrifter och dolda uppgifter', () => {
    expect(out.xhtml).toContain('<ix:nonNumeric name="se-bol-base:Arsstamma" contextRef="balans0">2027-04-15</ix:nonNumeric>');
    expect(out.xhtml).toContain('se-bol-base:UnderskriftFaststallelseintygForetradareTilltalsnamn" contextRef="period0">Anna<');
    expect(out.xhtml).toContain('tupleRef="foretradare-2">Verkställande direktör<');
    expect(out.xhtml).toContain('FinansiellRapportStyrelsenVerkstallandeDirektorenAvgerArsredovisningMember');
    expect(out.xhtml).toContain('<ix:nonNumeric name="se-cd-base:Organisationsnummer" contextRef="period0">556999-9999</ix:nonNumeric>');
    expect(out.issues.filter(i => i.blocking)).toEqual([]);
  });

  it('säger vad som saknas', () => {
    const o = build({ agmDate: '', signDate: '', boardMembers: '', business: '' });
    const texts = o.issues.map(i => i.text).join(' | ');
    expect(texts).toMatch(/årsstämmans datum/);
    expect(texts).toMatch(/skrevs under/);
    expect(texts).toMatch(/styrelsens ledamöter/);
    expect(texts).toMatch(/verksamheten/);
  });
});

describe('hjälpfunktioner', () => {
  it('BAS-konton till element', () => {
    expect(ixbrlElementForAccount('1930')).toBe('KassaBankExklRedovisningsmedel');
    expect(ixbrlElementForAccount('1210')).toBe('MaskinerAndraTekniskaAnlaggningar');
    expect(ixbrlElementForAccount('1250')).toBe('InventarierVerktygInstallationer');
    expect(ixbrlElementForAccount('2440')).toBe('Leverantorsskulder');
    expect(ixbrlElementForAccount('2650')).toBe('OvrigaKortfristigaSkulder');
    expect(ixbrlElementForAccount('2081')).toBeNull();
  });
  it('organisationsnummer och företrädare', () => {
    expect(formatOrgNr('16556999-9999')).toBe('556999-9999');
    expect(formatOrgNr('5569999999')).toBe('556999-9999');
    expect(parseSignatory('Anna Maria Andersson')).toMatchObject({ first: 'Anna', last: 'Maria Andersson', role: 'Styrelseledamot' });
    expect(parseSignatory('Bo Berg, Verkställande direktör')).toMatchObject({ first: 'Bo', last: 'Berg', role: 'Verkställande direktör' });
  });
});
