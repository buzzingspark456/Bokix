/**
 * Årsredovisning för ett mindre aktiebolag eller en ekonomisk förening
 * enligt K2 (BFNAR 2016:10). Siffrorna är desamma; det som skiljer är eget
 * kapital (medlemsinsatser i stället för aktiekapital) och orden i texten
 * (föreningen, föreningsstämma, medlemmarna), se annualReportTerms.
 *
 * Siffrorna kommer ur samma beräkningar som INK2R (ink2r.js och
 * ink2rResultat.js), eftersom INK2R:s rader följer årsredovisningens
 * uppställning. Resultaträkningen är kostnadsslagsindelad och
 * balansräkningen följer ÅRL:s uppställning för mindre företag. Här räknas
 * bara siffrorna fram; PDF:en byggs i annualReportPdf.js och formuläret
 * finns i AnnualReport.jsx.
 */
import { computeInk2r, unclosedResult } from './ink2r';
import { computeInk2rResultat } from './ink2rResultat';
import { isBooked } from './reportCalculations';
import { getDebet, getKredit } from './verificationAmounts';
import { periodLabel } from './fiscalYear';
import { t } from '../i18n';
import { proposedRefundFor } from './patronageRefund';
import type { PatronageRefund } from './patronageRefund';
import type { Verification, FiscalYearRef } from './ledgerTypes';

type Fy = { start: string; end: string; label?: string };
type BalanceArgs = Parameters<typeof computeInk2r>;
export type ArCompany = { firstFiscalYear?: { start?: string; end?: string } | null; patronageRefunds?: PatronageRefund[]; [key: string]: unknown } | null | undefined;
/** Det användaren fyller i för årsredovisningen (verksamhet, styrelse, utdelning m.m.). */
export interface ArDetails {
  dividend?: number | string | null; employeesAverage?: number | string | null; employeesAveragePrevious?: number | string | null;
  business?: string | null; seat?: string | null; events?: string | null; eventsAfter?: string | null;
  pledges?: string | null; contingent?: string | null; boardMembers?: string | null;
  signPlace?: string | null; signDate?: string | null; agmDate?: string | null; certificateDate?: string | null;
  [key: string]: unknown;
}
export interface IncomeLine { kind: 'heading' | 'row' | 'sum' | 'result'; label: string; row?: string; current?: number; previous?: number }
export type KeyFigures = Record<string, { current: number; previous: number }>;
export interface IncomeStatement { lines: IncomeLine[]; keyFigures: KeyFigures; netSales: { current: number; previous: number } }
type RrSection = { title?: string; rows?: Array<[string, string, number]>; sum?: string; result?: string };
type BrSpec = Array<{ title: string; groups: Array<[string | null, Array<[string, string]>]> }>;
export interface BrLine { row: string; label: string; current: number; previous: number }
export interface BrGroup { title: string | null; lines: BrLine[]; current: number; previous: number }
export interface BrSection { title: string; groups: BrGroup[]; current: number; previous: number }
export interface EquityColumn { key: string; label: string; open: number; close: number; yearResult: number; other: number }
export interface Equity { columns: EquityColumn[]; restrictedTotal: number; freeTotal: number; retained: number; yearResult: number; total: number }
export interface AssetMovements { costOpen: number; costIn: number; costOut: number; depOpen: number; depYear: number; depOut: number; costClose: number; depClose: number; bookValue: number }
export type AnnualReportTerms = (typeof TERMS)['ab'];

// Bolagsskatten, för justerat eget kapital i soliditeten (obeskattade
// reserver räknas in med avdrag för uppskjuten skatt).
export const CORPORATE_TAX_RATE = 0.206;

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const endOfDay = (isoDate: string) => new Date(`${isoDate}T23:59:59`);

/** Räkenskapsåret före `fy` ({ start, end }). Ett avvikande första år
 * (company.firstFiscalYear) används om det slutar dagen före. */
export function previousFiscalYear(fy: Fy, company: ArCompany): FiscalYearRef {
  const dayBefore = new Date(`${fy.start}T12:00:00`);
  dayBefore.setDate(dayBefore.getDate() - 1);
  const end = iso(dayBefore);
  const first = company?.firstFiscalYear;
  if (first?.start && first?.end === end) return withLabel({ start: first.start, end: first.end });
  const start = new Date(`${fy.start}T12:00:00`);
  start.setFullYear(start.getFullYear() - 1);
  return withLabel({ start: iso(start), end });
}

function withLabel({ start, end }: { start: string; end: string }): FiscalYearRef {
  const label = periodLabel({ start, end });
  return { start, end, label, key: label, isCalendar: /^\d{4}$/.test(label) };
}

/** Sista dag att lämna in till Bolagsverket: sju månader efter räkenskapsårets slut. */
export function annualReportDeadline(fyEnd: string): string {
  return monthsAfterYearEnd(fyEnd, 7);
}

/** Sista dag för årsstämman: sex månader efter räkenskapsårets slut (ABL 7 kap. 10 §). */
export function agmDeadline(fyEnd: string): string {
  return monthsAfterYearEnd(fyEnd, 6);
}

function monthsAfterYearEnd(fyEnd: string, months: number): string {
  const d = new Date(`${fyEnd}T12:00:00`);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  // Slutar året på en månads sista dag är fristen också en sista dag.
  const lastOfFyMonth = new Date(`${fyEnd}T12:00:00`);
  const fyMonthLast = new Date(lastOfFyMonth.getFullYear(), lastOfFyMonth.getMonth() + 1, 0).getDate();
  d.setDate(day === fyMonthLast ? last : Math.min(day, last));
  return iso(d);
}

// Utan datum blir jämförelsen false, som i JavaScript.
const hasBookings = (verifications: Verification[], period: Fy) =>
  verifications.some(v => isBooked(v) && (v.date as string) >= period.start && (v.date as string) <= period.end);

// ── Resultaträkning ──────────────────────────────────────────────────────
// Rubrikerna i K2:s kostnadsslagsindelade uppställning, med INK2R-raderna
// som bygger upp dem. `sign` är 1 för intäkter och -1 för kostnader, så att
// kostnader visas med minustecken som i en årsredovisning.
const RR_SECTIONS: RrSection[] = [
  { title: 'Rörelseintäkter, lagerförändringar m.m.', rows: [
    ['3.1', 'Nettoomsättning', 1], ['3.2', 'Förändring av lager av produkter i arbete, färdiga varor och pågående arbete för annans räkning', 1],
    ['3.3', 'Aktiverat arbete för egen räkning', 1], ['3.4', 'Övriga rörelseintäkter', 1],
  ], sum: 'Summa rörelseintäkter, lagerförändringar m.m.' },
  { title: 'Rörelsekostnader', rows: [
    ['3.5', 'Råvaror och förnödenheter', -1], ['3.6', 'Handelsvaror', -1], ['3.7', 'Övriga externa kostnader', -1],
    ['3.8', 'Personalkostnader', -1], ['3.9', 'Av- och nedskrivningar av materiella och immateriella anläggningstillgångar', -1],
    ['3.10', 'Nedskrivningar av omsättningstillgångar utöver normala nedskrivningar', -1], ['3.11', 'Övriga rörelsekostnader', -1],
  ], sum: 'Summa rörelsekostnader' },
  { result: 'Rörelseresultat' },
  { title: 'Finansiella poster', rows: [
    ['3.12', 'Resultat från andelar i koncernföretag', 1], ['3.13', 'Resultat från andelar i intresseföretag och gemensamt styrda företag', 1],
    ['3.14', 'Resultat från övriga företag som det finns ett ägarintresse i', 1], ['3.15', 'Resultat från övriga finansiella anläggningstillgångar', 1],
    ['3.16', 'Övriga ränteintäkter och liknande resultatposter', 1], ['3.17', 'Nedskrivningar av finansiella anläggningstillgångar och kortfristiga placeringar', -1],
    ['3.18', 'Räntekostnader och liknande resultatposter', -1],
  ], sum: 'Summa finansiella poster' },
  { result: 'Resultat efter finansiella poster' },
  { title: 'Bokslutsdispositioner', rows: [
    ['3.19', 'Lämnade koncernbidrag', -1], ['3.20', 'Mottagna koncernbidrag', 1], ['3.21', 'Återföring av periodiseringsfond', 1],
    ['3.22', 'Avsättning till periodiseringsfond', -1], ['3.23', 'Förändring av överavskrivningar', 1], ['3.24', 'Övriga bokslutsdispositioner', 1],
    ['gottg', 'Lämnad gottgörelse', -1],
  ], sum: 'Summa bokslutsdispositioner' },
  { result: 'Resultat före skatt' },
  { title: 'Skatter', rows: [['3.25', 'Skatt på årets resultat', -1]] },
  { result: 'Årets resultat' },
];

// ink2rResultat ger intäktsrader positiva och kostnadsrader som positiva
// kostnader; här blir allt ett resultatbidrag med tecken.
function resultContributions(verifications: Verification[], period: Fy): Map<string, number> {
  const { rows } = computeInk2rResultat(verifications, period);
  const byRow = new Map<string, number>();
  for (const r of rows) {
    if (r.row === '3.26' || r.row === '3.27') continue;
    byRow.set(r.row, r.polarity === 'revenue' ? r.amount : -r.amount);
  }
  // Lämnad gottgörelse (8840) är en egen post för ekonomisk förening (K2
  // 4.14); i INK2R ligger den i 3.24 Övriga bokslutsdispositioner.
  let refund = 0;
  for (const v of verifications || []) {
    if (!isBooked(v) || !v.date || v.date < period.start || v.date > period.end) continue;
    for (const row of v.rows || []) {
      const n = Number(row.account);
      if (n >= 8840 && n <= 8849) refund += getKredit(row) - getDebet(row);
    }
  }
  if (Math.abs(refund) >= 0.5) {
    byRow.set('3.24', (byRow.get('3.24') || 0) - refund);
    byRow.set('gottg', refund);
  }
  return byRow;
}

function buildIncomeStatement(current: Map<string, number>, previous: Map<string, number>): IncomeStatement {
  const lines: IncomeLine[] = [];
  let runCur = 0;
  let runPrev = 0;
  const keyFigures: KeyFigures = {};
  for (const sec of RR_SECTIONS) {
    if (sec.result) {
      lines.push({ kind: 'result', label: sec.result, current: runCur, previous: runPrev });
      keyFigures[sec.result] = { current: runCur, previous: runPrev };
      continue;
    }
    const rows = sec.rows!
      .map(([row, label]) => ({ kind: 'row' as const, row, label, current: current.get(row) || 0, previous: previous.get(row) || 0 }))
      .filter(r => Math.abs(r.current) >= 0.5 || Math.abs(r.previous) >= 0.5);
    if (rows.length === 0) continue;
    lines.push({ kind: 'heading', label: sec.title as string });
    lines.push(...rows);
    const sumCur = rows.reduce((s, r) => s + r.current, 0);
    const sumPrev = rows.reduce((s, r) => s + r.previous, 0);
    if (sec.sum && rows.length > 1) lines.push({ kind: 'sum', label: sec.sum, current: sumCur, previous: sumPrev });
    runCur += sumCur;
    runPrev += sumPrev;
  }
  return { lines, keyFigures, netSales: { current: current.get('3.1') || 0, previous: previous.get('3.1') || 0 } };
}

// ── Balansräkning ────────────────────────────────────────────────────────
const BR_ASSETS: BrSpec = [
  { title: t('ui.anlaggningstillgangar'), groups: [
    ['Immateriella anläggningstillgångar', [['2.1', 'Koncessioner, patent, licenser, varumärken samt liknande rättigheter'], ['2.2', 'Förskott avseende immateriella anläggningstillgångar']]],
    ['Materiella anläggningstillgångar', [['2.3', 'Byggnader och mark'], ['2.4', 'Maskiner och inventarier'], ['2.5', 'Förbättringsutgifter på annans fastighet'], ['2.6', 'Pågående nyanläggningar och förskott avseende materiella anläggningstillgångar']]],
    ['Finansiella anläggningstillgångar', [['2.7', 'Andelar i koncernföretag'], ['2.8', 'Andelar i intresseföretag och gemensamt styrda företag'], ['2.9', 'Ägarintressen i övriga företag och andra långfristiga värdepappersinnehav'], ['2.10', 'Fordringar hos koncern-, intresse- och gemensamt styrda företag'], ['2.11', 'Lån till delägare eller närstående'], ['2.12', 'Andra långfristiga fordringar']]],
  ] },
  { title: 'Omsättningstillgångar', groups: [
    ['Varulager m.m.', [['2.13', 'Råvaror och förnödenheter'], ['2.14', 'Varor under tillverkning'], ['2.15', 'Färdiga varor och handelsvaror'], ['2.16', 'Övriga lagertillgångar'], ['2.17', 'Pågående arbete för annans räkning'], ['2.18', 'Förskott till leverantörer']]],
    ['Kortfristiga fordringar', [['2.19', 'Kundfordringar'], ['2.20', 'Fordringar hos koncern-, intresse- och gemensamt styrda företag'], ['2.21', 'Övriga fordringar'], ['2.22', 'Upparbetad men ej fakturerad intäkt'], ['2.23', 'Förutbetalda kostnader och upplupna intäkter']]],
    ['Kortfristiga placeringar', [['2.24', 'Andelar i koncernföretag'], ['2.25', 'Övriga kortfristiga placeringar']]],
    ['Kassa och bank', [['2.26', 'Kassa och bank']]],
  ] },
];
const BR_LIABILITIES: BrSpec = [
  { title: 'Obeskattade reserver', groups: [[null, [['2.29', 'Periodiseringsfonder'], ['2.30', 'Ackumulerade överavskrivningar'], ['2.31', 'Övriga obeskattade reserver']]]] },
  { title: 'Avsättningar', groups: [[null, [['2.32', 'Avsättningar för pensioner och liknande förpliktelser enligt lagen (1967:531) om tryggande av pensionsutfästelse m.m.'], ['2.33', 'Övriga avsättningar för pensioner och liknande förpliktelser'], ['2.34', 'Övriga avsättningar']]]] },
  { title: 'Långfristiga skulder', groups: [[null, [['2.35', 'Obligationslån'], ['2.36', 'Checkräkningskredit'], ['2.37', 'Övriga skulder till kreditinstitut'], ['2.38', 'Skulder till koncern-, intresse- och gemensamt styrda företag'], ['2.39', 'Övriga skulder']]]] },
  { title: 'Kortfristiga skulder', groups: [[null, [['2.40', 'Checkräkningskredit'], ['2.41', 'Övriga skulder till kreditinstitut'], ['2.42', 'Förskott från kunder'], ['2.43', 'Pågående arbete för annans räkning'], ['2.44', 'Fakturerad men ej upparbetad intäkt'], ['2.45', 'Leverantörsskulder'], ['2.46', 'Växelskulder'], ['2.47', 'Skulder till koncern-, intresse- och gemensamt styrda företag'], ['2.48', 'Övriga skulder'], ['2.49', 'Skatteskulder'], ['2.50', 'Upplupna kostnader och förutbetalda intäkter']]]] },
];

const rowAmounts = (ink2r: { rows: Array<{ row: string; amount: number }> }) => new Map(ink2r.rows.map(r => [r.row, r.amount]));

function buildSections(spec: BrSpec, cur: Map<string, number>, prev: Map<string, number>): BrSection[] {
  const out: BrSection[] = [];
  for (const sec of spec) {
    const groups: BrGroup[] = [];
    for (const [title, rows] of sec.groups) {
      const lines = rows
        .map(([row, label]) => ({ row, label, current: cur.get(row) || 0, previous: prev.get(row) || 0 }))
        .filter(r => Math.abs(r.current) >= 0.5 || Math.abs(r.previous) >= 0.5);
      if (lines.length === 0) continue;
      groups.push({ title, lines, current: lines.reduce((s, r) => s + r.current, 0), previous: lines.reduce((s, r) => s + r.previous, 0) });
    }
    if (groups.length === 0) continue;
    out.push({ title: sec.title, groups, current: groups.reduce((s, g) => s + g.current, 0), previous: groups.reduce((s, g) => s + g.previous, 0) });
  }
  return out;
}

// ── Ord per bolagsform ───────────────────────────────────────────────────
// Används i PDF:en (annualReportPdf.js), som alltid är på svenska.
const TERMS = {
  ab: {
    kind: 'ab', org: 'bolaget', Org: 'Bolaget', orgGen: 'bolagets',
    capital: 'Aktiekapital', otherRestricted: 'Övrigt bundet eget kapital',
    dividendTo: 'Utdelas till aktieägarna',
    meeting: 'årsstämma', Meeting: 'Årsstämman',
  },
  association: {
    kind: 'association', org: 'föreningen', Org: 'Föreningen', orgGen: 'föreningens',
    capital: 'Medlemsinsatser', otherRestricted: 'Reservfond och övrigt bundet eget kapital',
    dividendTo: 'Utdelas till medlemmarna',
    meeting: 'föreningsstämma', Meeting: 'Föreningsstämman',
  },
};
export const isAssociation = (orgType: unknown) => orgType === 'Ekonomisk förening';
export function annualReportTerms(orgType: unknown): AnnualReportTerms {
  return isAssociation(orgType) ? TERMS.association : TERMS.ab;
}

// ── Eget kapital ─────────────────────────────────────────────────────────
// Eget kapital per konto: 2081 aktiekapital, 2082 ej registrerat
// aktiekapital, 2083 medlemsinsatser, 2084 förlagsinsatser, 2085
// uppskrivningsfond, 2086 reservfond (bundet); 2091-2098 balanserat
// resultat och 2097 överkursfond (fritt); 2099 årets resultat. För en
// förening visas förlagsinsatserna (2084) som en egen rad.
function equityAt(verifications: Verification[], asOf: string) {
  const bal = new Map<string, number>();
  for (const v of verifications) {
    if (!isBooked(v) || !v.date || v.date > asOf) continue;
    for (const r of v.rows || []) {
      const code = String(r.account || '');
      if (!code.startsWith('20')) continue;
      bal.set(code, (bal.get(code) || 0) + getKredit(r) - getDebet(r));
    }
  }
  const sum = (pred: (c: number) => boolean) => [...bal.entries()].filter(([c]) => pred(Number(c))).reduce((s, [, v]) => s + v, 0);
  return {
    shareCapital: sum(c => c >= 2081 && c <= 2084),
    contributions: sum(c => c === 2084),
    restricted: sum(c => c >= 2085 && c <= 2089),
    retained: sum(c => c >= 2090 && c <= 2098),
    resultAccount: sum(c => c === 2099),
  };
}

function buildEquity(verifications: Verification[], fy: Fy, yearResult: number, terms: AnnualReportTerms = TERMS.ab): Equity {
  const dayBefore = new Date(`${fy.start}T12:00:00`);
  dayBefore.setDate(dayBefore.getDate() - 1);
  const open = equityAt(verifications, iso(dayBefore));
  const close = equityAt(verifications, fy.end);
  // Fritt eget kapital = balanserat resultat (2090-2098) + 2099 + resultat
  // som ännu inte förts över i ett bokslut. Årets resultat är alltid
  // resultaträkningens belopp; resten räknas som balanserat. Då blir det
  // rätt både före och efter att bokslutet bokförts, och även om ett
  // tidigare års resultat aldrig flyttats från 2099.
  const freeAt = (eq: ReturnType<typeof equityAt>, date: string) => eq.retained + eq.resultAccount + unclosedResult(verifications, endOfDay(date));
  const closeResult = yearResult;
  const closeRetained = freeAt(close, fy.end) - yearResult;
  // Vid årets ingång står förra årets resultat (2099 och det som inte
  // bokförts i bokslut) under Årets resultat; dispositionsraden flyttar det
  // till balanserat resultat, med eventuell utdelning.
  const openRetained = open.retained;
  const openResult = freeAt(open, iso(dayBefore)) - open.retained;
  // Förening med förlagsinsatser: de står på en egen rad, inte bland medlemsinsatserna.
  const splitContrib = terms.kind === 'association' && (Math.abs(open.contributions) >= 0.5 || Math.abs(close.contributions) >= 0.5);
  const capOpen = open.shareCapital - (splitContrib ? open.contributions : 0);
  const capClose = close.shareCapital - (splitContrib ? close.contributions : 0);
  // yearResult och other fylls i nedan.
  const columns = [
    { key: 'shareCapital', label: terms.capital, open: capOpen, close: capClose },
    ...(splitContrib ? [{ key: 'contributions', label: 'Förlagsinsatser', open: open.contributions, close: close.contributions }] : []),
    ...(Math.abs(open.restricted) >= 0.5 || Math.abs(close.restricted) >= 0.5
      ? [{ key: 'restricted', label: terms.kind === 'association' ? 'Reservfond m.m.' : 'Övrigt bundet kapital', open: open.restricted, close: close.restricted }] : []),
    { key: 'retained', label: 'Balanserat resultat', open: openRetained, close: closeRetained },
    { key: 'result', label: t('ui.arets_resultat'), open: openResult, close: closeResult },
  ] as EquityColumn[];
  for (const c of columns) {
    c.yearResult = c.key === 'result' ? closeResult : 0;
    c.other = c.close - c.open - c.yearResult;
  }
  return {
    columns,
    restrictedTotal: close.shareCapital + close.restricted,
    freeTotal: closeRetained + closeResult,
    retained: closeRetained,
    yearResult: closeResult,
    total: close.shareCapital + close.restricted + closeRetained + closeResult,
  };
}

// ── Noter ────────────────────────────────────────────────────────────────
// Materiella anläggningstillgångar per BAS-grupp: anskaffningsvärden på
// kontona som inte slutar på 8 eller 9, ackumulerade avskrivningar på de
// som slutar på 9 (t.ex. 1229) och nedskrivningar på 8.
const ASSET_NOTE_GROUPS: Array<{ title: string; from: number; to: number }> = [
  { title: 'Byggnader och mark', from: 1100, to: 1199 },
  { title: 'Maskiner och inventarier', from: 1200, to: 1299 },
];

function assetNote(verifications: Verification[], fy: Fy, group: { title: string; from: number; to: number }) {
  const n = assetMovements(verifications, fy, (code: string) => { const x = Number(code); return x >= group.from && x <= group.to; });
  return n && { title: group.title, ...n };
}

/**
 * Anskaffningsvärden och avskrivningar under räkenskapsåret för de konton
 * som inGroup(kontonummer) släpper igenom. Konton som slutar på 8 eller 9
 * räknas som ackumulerade av- och nedskrivningar. Null om gruppen är tom.
 * Används för noterna här och i iXBRL-filen (annualReportIxbrl.js).
 */
export function assetMovements(verifications: Verification[], fy: Fy, inGroup: (code: string) => boolean): AssetMovements | null {
  const dayBefore = new Date(`${fy.start}T12:00:00`);
  dayBefore.setDate(dayBefore.getDate() - 1);
  const openDate = iso(dayBefore);
  const acc = { costOpen: 0, costIn: 0, costOut: 0, depOpen: 0, depYear: 0, depOut: 0 };
  for (const v of verifications) {
    if (!isBooked(v) || !v.date || v.date > fy.end) continue;
    const inYear = v.date >= fy.start;
    for (const r of v.rows || []) {
      if (!inGroup(String(r.account))) continue;
      const net = getDebet(r) - getKredit(r);
      const isDep = String(r.account).endsWith('9') || String(r.account).endsWith('8');
      if (isDep) {
        if (!inYear) acc.depOpen += net;
        else if (net < 0) acc.depYear += net;
        else acc.depOut += net;
      } else if (!inYear) acc.costOpen += net;
      else if (net > 0) acc.costIn += net;
      else acc.costOut += net;
    }
  }
  if (openDate < fy.start && [acc.costOpen, acc.costIn, acc.costOut, acc.depOpen, acc.depYear].every(x => Math.abs(x) < 0.5)) return null;
  const costClose = acc.costOpen + acc.costIn + acc.costOut;
  const depClose = acc.depOpen + acc.depYear + acc.depOut;
  return { ...acc, costClose, depClose, bookValue: costClose + depClose };
}

/**
 * Hela årsredovisningens innehåll för räkenskapsåret `fy` ({ start, end, label }).
 * `details` är det användaren fyller i (verksamhet, styrelse, utdelning m.m.).
 */
export function computeAnnualReport({ verifications = [], accounts = [], company, fy, details = {}, employeesAverage, orgType }: {
  verifications?: Verification[];
  accounts?: BalanceArgs[1];
  company?: ArCompany;
  fy: Fy & { label: string; key?: string; isCalendar?: boolean };
  details?: ArDetails;
  employeesAverage?: number | null;
  orgType?: unknown;
}) {
  const terms = annualReportTerms(orgType);
  const prevFy = previousFiscalYear(fy, company);
  const hasPrevious = hasBookings(verifications, prevFy);

  const income = buildIncomeStatement(
    resultContributions(verifications, { start: fy.start, end: fy.end }),
    hasPrevious ? resultContributions(verifications, { start: prevFy.start, end: prevFy.end }) : new Map(),
  );
  const yearResult = income.keyFigures['Årets resultat'].current;

  const curBr = computeInk2r(verifications, accounts, endOfDay(fy.end));
  const prevBr = hasPrevious ? computeInk2r(verifications, accounts, endOfDay(prevFy.end)) : { rows: [], totalAssets: 0 };
  const cur = rowAmounts(curBr);
  const prev = rowAmounts(prevBr);
  const assets = buildSections(BR_ASSETS, cur, prev);
  const equity = buildEquity(verifications, fy, yearResult, terms);
  const prevEquity = hasPrevious ? buildEquity(verifications, prevFy, income.keyFigures['Årets resultat'].previous, terms) : null;
  const liabilities = buildSections(BR_LIABILITIES, cur, prev);
  const totalAssets = assets.reduce((s, x) => s + x.current, 0);
  const totalAssetsPrev = assets.reduce((s, x) => s + x.previous, 0);
  const totalEqLiab = equity.total + liabilities.reduce((s, x) => s + x.current, 0);
  const totalEqLiabPrev = (prevEquity?.total || 0) + liabilities.reduce((s, x) => s + x.previous, 0);

  // Flerårsöversikt: räkenskapsåret och upp till tre föregående år med bokföring.
  const years: Array<Fy & { label: string }> = [fy];
  let p = fy;
  for (let i = 0; i < 3; i++) {
    p = previousFiscalYear(p, company);
    if (!hasBookings(verifications, p)) break;
    years.push(p);
  }
  const overview = years.map(y => {
    const contrib = resultContributions(verifications, { start: y.start, end: y.end });
    const inc = buildIncomeStatement(contrib, new Map());
    const br = computeInk2r(verifications, accounts, endOfDay(y.end));
    const rows = rowAmounts(br);
    const eqY = buildEquity(verifications, y, inc.keyFigures['Årets resultat'].current, terms);
    const untaxed = (rows.get('2.29') || 0) + (rows.get('2.30') || 0) + (rows.get('2.31') || 0);
    const total = br.totalAssets;
    const solidity = total > 0 ? (eqY.total + untaxed * (1 - CORPORATE_TAX_RATE)) / total * 100 : null;
    return { label: y.label, start: y.start, end: y.end, netSales: inc.netSales.current, resultAfterFinancial: inc.keyFigures['Resultat efter finansiella poster']?.current || 0, solidity };
  });

  const dividend = Math.max(0, Number(details.dividend) || 0);
  // Återbäring som stämman ska besluta om efter årets slut (Skatt och bokslut
  // → Återbäring). Den ingår inte i årets resultat och står som ett eget förslag.
  const proposedRefund: { total: number; basis?: unknown } = terms.kind === 'association' ? proposedRefundFor(company?.patronageRefunds || [], fy) : { total: 0 };
  const available = equity.freeTotal;
  const notes = ASSET_NOTE_GROUPS.map(g => assetNote(verifications, fy, g)).filter((n): n is NonNullable<typeof n> => Boolean(n));

  const warnings: string[] = [];
  if (Math.abs(totalAssets - totalEqLiab) >= 1) warnings.push(t('ui.balansrakningen_gar_inte_ihop_tillgangarna_ar_kr', { v0: Math.round(totalAssets), v1: Math.round(totalEqLiab) }));
  if (curBr.unmatched?.length) warnings.push(t('ui.konto_i_balansrakningen_har_ingen_plats_i_uppsta', { length: curBr.unmatched.length, v1: curBr.unmatched.length === 1 ? '' : 'n', v2: curBr.unmatched.map(a => a.code).join(', ') }));
  if (dividend > available + 0.5) warnings.push(t('ui.foreslagen_utdelning_kr_ar_storre_an_det_fria_eg', { v0: Math.round(dividend), v1: Math.round(available) }));
  if (!details.boardMembers || !String(details.boardMembers).trim()) warnings.push(t('ui.fyll_i_styrelsens_ledamoter_de_skriver_under_ars'));

  return {
    fy, prevFy, hasPrevious, terms,
    income,
    yearResult,
    balance: {
      assets, liabilities, equity, prevEquity,
      totalAssets, totalAssetsPrev, totalEqLiab, totalEqLiabPrev,
    },
    overview,
    disposition: {
      retained: equity.retained,
      yearResult: equity.yearResult,
      available,
      dividend,
      carriedForward: available - dividend,
      refund: proposedRefund.total,
      refundBasis: proposedRefund.basis,
    },
    employeesAverage: Number.isFinite(Number(details.employeesAverage)) && details.employeesAverage !== '' && details.employeesAverage != null
      ? Number(details.employeesAverage) : (employeesAverage ?? 0),
    notes,
    warnings,
    // Kontona bakom balansräkningens rader, för iXBRL-filen.
    ink2r: { current: curBr, previous: hasPrevious ? prevBr : null },
  };
}

/** Hela årsredovisningen, som computeAnnualReport räknar fram den. */
export type AnnualReport = ReturnType<typeof computeAnnualReport>;

/**
 * Medelantalet anställda under räkenskapsåret, ur bokförda lönekörningar:
 * antal anställda med lön varje månad, summerat och delat med årets antal
 * månader, avrundat till hela personer. Förslag som användaren kan ändra.
 */
export function averageEmployees(payrollRuns: Array<{ period?: string; completedSteps?: string[]; rows?: Array<{ employeeId?: unknown; employeeSnapshot?: { id?: unknown } | null; name?: unknown }> }> | null | undefined, fy: Fy): number {
  const byMonth = new Map<string, Set<unknown>>();
  for (const run of payrollRuns || []) {
    const month = String(run.period || '').slice(0, 7);
    if (!month || `${month}-01` < fy.start.slice(0, 7) + '-01' || `${month}-01` > fy.end) continue;
    if (run.completedSteps && !run.completedSteps.includes('booked')) continue;
    const set = byMonth.get(month) || new Set();
    for (const row of run.rows || []) set.add(row.employeeId || row.employeeSnapshot?.id || row.name);
    byMonth.set(month, set);
  }
  const start = new Date(`${fy.start}T12:00:00`);
  const end = new Date(`${fy.end}T12:00:00`);
  const months = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1;
  const total = [...byMonth.values()].reduce((s, set) => s + set.size, 0);
  return months > 0 ? Math.round(total / months) : 0;
}
