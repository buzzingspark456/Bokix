// Deadline-uträkningar för Skatteverket-inlämningar — delad mellan
// Dashboard.jsx (den synliga varningswidgeten, "X dagar kvar") och
// api/cron/reminders.js (den faktiska automatiska påminnelsen). Flyttad hit
// FRÅN Dashboard.jsx (som tidigare hade nextVatDeadline lokalt definierad)
// specifikt så de aldrig kan glida isär — en cron som räknade ut deadlines
// på ett annat sätt än det UI:t visar hade kunnat påminna en dag som inte
// stämmer med vad Dashboard säger.
//
// Ren datummatte, inga React-/webbläsar-globaler — säkert att importera
// från en Vercel serverless-funktion (Node-miljö, inget DOM/window).
//
// quarterToRange kopieras hit istället för att importeras från
// vatCalculation.js — verifierat (inte antaget) att Node's egen ESM-
// modulupplösning, till skillnad från Vites, KRÄVER en explicit ".js"-
// ändelse på relativa imports. vatCalculation.js importerar i sin tur
// extensionlöst från verificationAmounts/vatConfig, så att importera HELA
// den kedjan hade kraschat api/cron/reminders.js i produktion (Vercel kör
// api/**-filer med råa Node, aldrig genom Vite) — även om `vite build`
// själv aldrig hade upptäckt det, eftersom Vite tolererar extensionlösa
// imports. En liten, stabil 5-radersfunktion att hålla dubblerad är
// billigare än att lägga till .js-ändelser i hela vatCalculation.js:s
// beroendekedja.
import { detectOrgType } from './orgType.js';

export function quarterToRange(year, quarter) {
  const startMonth = (quarter - 1) * 3;
  const start = new Date(Date.UTC(year, startMonth, 1));
  const end = new Date(Date.UTC(year, startMonth + 3, 0));
  return [start.toISOString().split('T')[0], end.toISOString().split('T')[0]];
}

// Verifierat direkt mot skatteverket.se (två separata sidor, "När ska jag
// deklarera moms" och "När ska jag lämna arbetsgivardeklarationen") samt
// omkorsverifierat 2026-09-12 mot flera oberoende datumtabeller
// (foretagsdatum.se m.fl.): förfallodagen är den 17:e istället för den
// 12:e när förfallomånaden är AUGUSTI ELLER JANUARI — gäller BÅDA
// deklarationerna av samma bakomliggande skäl (Skatteverkets egen
// sommar- respektive nyårsuppehåll-regel).
//
// RÄTTELSE 2026-09-12: en tidigare version av den här kommentaren
// påstod att januari INTE hade något eget undantag (att det bara sett
// ut så för att en helg-framflyttning råkade träffa just 2026). Det var
// fel — omkontrollerat mot flera oberoende källor som visar december-
// lönens AGI-förfallodag (deklareras i januari) med bas-dag 17, inte 12
// (t.ex. "19 januari 2026" = 17:e framflyttat förbi lördagen 17/1 2026,
// inte 12:e som redan är en vardag den veckan). Samma mönster gäller
// momsens 2:a-månaden-efter-regel om den någonsin träffar januari (görs
// inte idag, se nextVatDeadline — bara kvartalsvis är implementerat, och
// inget kvartal faller i januari).
// Exporterad (utöver den interna användningen i den här filen) sedan
// /verktyg/momsdatum (freeToolCalculations.js: nextVatDeadlinePublic) —
// det publika verktyget ska räkna med EXAKT samma undantag som den
// inloggade appen, aldrig en egen kopia som kan glida isär.
export function dueDayForMonth(month /* 0-indexerad */) {
  return (month === 7 || month === 0) ? 17 : 12; // 7 = augusti, 0 = januari
}

/** Påskdagen för ett år (gregoriansk kalender, Meeus/Jones/Butcher). */
function easterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month, day);
}

const holidayCache = new Map();
/** Svenska helgdagar och dagar som räknas som helg för förfallodagar
 * (midsommarafton, julafton, nyårsafton), som "M-D"-nycklar. */
function swedishHolidays(year) {
  if (holidayCache.has(year)) return holidayCache.get(year);
  const key = (dt) => `${dt.getMonth()}-${dt.getDate()}`;
  const easter = easterSunday(year);
  const plus = (n) => new Date(year, easter.getMonth(), easter.getDate() + n);
  // Midsommarafton: fredagen 19–25 juni.
  const midsommar = [19, 20, 21, 22, 23, 24, 25].map(d => new Date(year, 5, d)).find(dt => dt.getDay() === 5);
  const set = new Set([
    '0-1', '0-6', '4-1', '5-6', '11-24', '11-25', '11-26', '11-31',
    key(plus(-2)), key(plus(1)), key(plus(39)), key(midsommar),
  ]);
  holidayCache.set(year, set);
  return set;
}

/** True om dagen är en svensk helgdag (lördagar och söndagar räknas inte här). */
export function isSwedishHoliday(d) {
  return swedishHolidays(d.getFullYear()).has(`${d.getMonth()}-${d.getDate()}`);
}

/** Framflyttning till nästa vardag om förfallodagen landar på en lördag,
 * söndag eller helgdag (Skatteverket: "infaller förfallodagen på en
 * lördag, söndag eller helgdag flyttas den till närmast följande vardag").
 * Helgdagarna räknas ut per år (påsk, Kristi himmelsfärd, midsommarafton),
 * så inget behöver läggas in för hand vid årsskiftet. */
export function rollForwardPastWeekend(d) {
  for (let i = 0; i < 10; i++) {
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6 && !isSwedishHoliday(d)) break;
    d.setDate(d.getDate() + 1);
  }
  return d;
}

/** Momsdeklarationens förfallodag enligt Skatteverkets regel för
 * kvartalsvis redovisning (12:e — eller 17:e i januari/augusti, se
 * dueDayForMonth — i andra månaden efter periodens slut), framflyttat till nästa vardag
 * om det landar på en helg. Tar INTE hänsyn till röda dagar (annandag jul
 * m.fl.) som Skatteverket ibland flyttar fram separat utöver helger — se
 * rollForwardPastWeekend. Returnerar null för månads-/årsvis redovisning
 * — det enda flödet som faktiskt är implementerat är kvartalsvis (se
 * VatDeclaration.jsx). */
export function vatDueDate(year, quarter) {
  const [, periodEnd] = quarterToRange(year, quarter);
  const d = new Date(periodEnd + 'T00:00:00');
  // setDate(1) först: se kommentaren i nextVatDeadline om överspillet för kvartal 4.
  d.setDate(1);
  d.setMonth(d.getMonth() + 2);
  d.setDate(dueDayForMonth(d.getMonth()));
  return rollForwardPastWeekend(d);
}

/** Nästa momsdeklaration. Kvartal och månad räknas alltid; helår kräver
 * opts.fiscalYears (se nextVatDeadlineFor). Svaret har daysLeft, dueDate,
 * key, label, start, end, och year/quarter för kvartal (som förut). */
export function nextVatDeadline(company, vatPeriods, opts = {}) {
  return nextVatDeadlineFor(company, vatPeriods || {}, opts);
}

/** AGI (arbetsgivardeklaration) — förfallodag 12:e (eller 17:e i
 * januari/augusti, se dueDayForMonth) i månaden EFTER den månad lönerna avser, samma
 * helgframflyttning som momsdeklarationen ovan. Antagande att flagga: den
 * skärpta 26:e-regeln för större arbetsgivare med fler anställda gäller
 * INTE här — 12:e-regeln är rätt för Bokix målgrupp (småföretag), men det
 * är ett medvetet val, inte en verifierad universell regel. periodKey
 * ("YYYY-MM") är månaden lönerna avser, INTE deadline-månaden. */
export function nextAgiDeadline(referenceDate = new Date()) {
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  const y = today.getFullYear();
  const m = today.getMonth(); // 0-indexerad, innevarande månad

  const dueThisMonth = new Date(y, m, dueDayForMonth(m));
  const nextMonth = (m + 1) % 12;
  const dueDate = today > dueThisMonth ? new Date(y, m + 1, dueDayForMonth(nextMonth)) : dueThisMonth;
  rollForwardPastWeekend(dueDate);

  const daysLeft = Math.round((dueDate - today) / 86400000);
  const periodDate = new Date(dueDate.getFullYear(), dueDate.getMonth() - 1, 1);
  const periodKey = `${periodDate.getFullYear()}-${String(periodDate.getMonth() + 1).padStart(2, '0')}`;
  return { daysLeft, periodKey, dueDate };
}

/** Kontrolluppgifter (KU) — samma fasta datum året runt (31 januari,
 * framflyttat till nästa vardag om det landar på en helg — Taxes.jsx:s
 * egen KU-flik anger redan "senast 31 januari" i sin brödtext, så det här
 * är INTE en ny, ogissad regel, bara samma redan angivna datum uttryckt
 * som en deadline-uträkning). Till skillnad från moms/AGI är KU:s
 * förfallodag INTE beroende av vilken period/månad man befinner sig i —
 * den upprepas en gång per KALENDERÅR, för föregående inkomstår.
 *
 * Kundfeedback ("viktiga datum visar inget när det senaste är avklarat"):
 * moms/AGI-korten (Taxes.jsx: vatDeadlineInfo/agiDeadlineInfo) är de enda
 * två deadline-typerna som fanns tidigare — utanför en snar moms-/löne-
 * deadline (eller om företaget saknar löneunderlag/kvartalsvis moms) blev
 * "Viktiga datum" därför tomt även om KU-deadlinen (31 januari) alltid
 * finns där ute och närmar sig. En tredje, alltid närvarande deadline-typ
 * (för alla företag med bokförda lönekörningar, precis som AGI) gör att
 * sidan sällan står helt tom mellan moms-/lönehändelser. */
export function nextKuDeadline(referenceDate = new Date()) {
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  const y = today.getFullYear();

  let dueDate = new Date(y, 0, 31); // 31 januari samma år
  rollForwardPastWeekend(dueDate);
  if (today > dueDate) {
    dueDate = new Date(y + 1, 0, 31); // redan passerad i år — nästa är 31 januari nästa år
    rollForwardPastWeekend(dueDate);
  }

  const daysLeft = Math.round((dueDate - today) / 86400000);
  const incomeYear = dueDate.getFullYear() - 1; // KU:n som förfaller avser alltid FÖREGÅENDE inkomstår
  return { daysLeft, incomeYear, dueDate };
}

// ── Fler förfallodagar (2026-10-10) ──
// Så att Översikten har ett riktigt datum för allt, oavsett momsperiod och
// bolagsform. Källa: skatteverket.se, "När ska jag deklarera moms?" och
// "Viktiga datum" för inkomstdeklarationen. Bokix-användare lämnar in
// digitalt (fil eller e-tjänst), så de digitala datumen används.

const dayAfterWeekend = (y, m, d) => rollForwardPastWeekend(new Date(y, m, d));
const daysFromToday = (d, referenceDate = new Date()) => {
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  return Math.round((d - today) / 86400000);
};

/** Månadsmoms (omsättning upp till 40 mkr): den 12:e i andra månaden efter
 * perioden, den 17:e i januari och augusti. periodKey är "YYYY-MM". */
export function monthlyVatDueDate(periodKey) {
  const [y, m] = periodKey.split('-').map(Number);
  const due = new Date(y, m - 1 + 2, 1);
  return dayAfterWeekend(due.getFullYear(), due.getMonth(), dueDayForMonth(due.getMonth()));
}

/** Nästa månadsmoms som inte har passerat. Månaden som tog slut för två
 * månader sedan först, annars förra månaden. */
export function nextMonthlyVatDeadline(referenceDate = new Date()) {
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  for (let back = 2; back >= 0; back--) {
    const p = new Date(today.getFullYear(), today.getMonth() - back, 1);
    const periodKey = `${p.getFullYear()}-${String(p.getMonth() + 1).padStart(2, '0')}`;
    const dueDate = monthlyVatDueDate(periodKey);
    if (dueDate >= today) return { periodKey, dueDate, daysLeft: daysFromToday(dueDate, today) };
  }
  return null;
}

// Räkenskapsårets sista månad (1–12) styr aktiebolagets datum.
const endMonthOf = (fyEnd) => Number(String(fyEnd).slice(5, 7));
const endYearOf = (fyEnd) => Number(String(fyEnd).slice(0, 4));

/** Helårsmoms. Enskild firma: 12 maj året efter (26 februari vid handel med
 * andra EU-länder). Aktiebolag och ekonomisk förening utan EU-handel: samma
 * dag som inkomstdeklarationen, digitalt. Handelsbolag och alla med
 * EU-handel: den 26:e i andra månaden efter året (27:e i december). */
export function yearlyVatDueDate({ orgType, fyEnd, euTrade = false }) {
  if (!fyEnd) return null;
  const y = endYearOf(fyEnd);
  const m = endMonthOf(fyEnd);
  const isSoleProp = orgType === 'Enskild firma';
  // Aktiebolag (AB), ekonomisk förening och okänd form räknas som bolag.
  const isCompany = !isSoleProp && orgType !== 'Handelsbolag / Kommanditbolag';
  if (isSoleProp && !euTrade) return dayAfterWeekend(y + 1, 4, 12);
  if (isSoleProp && euTrade) return dayAfterWeekend(y + 1, 1, 26);
  if (isCompany && !euTrade) {
    if (m <= 4) return dayAfterWeekend(y, 11, 12);       // 12 december
    if (m <= 6) return dayAfterWeekend(y + 1, 0, 17);    // 17 januari
    if (m <= 8) return dayAfterWeekend(y + 1, 3, 12);    // 12 april
    return dayAfterWeekend(y + 1, 7, 17);                // 17 augusti
  }
  const due = new Date(y, m - 1 + 2, 1);
  return dayAfterWeekend(due.getFullYear(), due.getMonth(), due.getMonth() === 11 ? 27 : 26);
}

/** Inkomstdeklarationen, digitalt. Aktiebolag och ekonomisk förening
 * (INK2) efter räkenskapsårets slut: januari–april 1 december, maj–juni
 * 15 januari, juli–augusti 1 april, september–december 1 augusti. Enskild
 * firma (INK1 med NE): 2 maj året efter. Handelsbolag: null, delägarna
 * deklarerar själva. */
export function incomeDeclarationDueDate({ orgType, fyEnd }) {
  if (!fyEnd) return null;
  const y = endYearOf(fyEnd);
  const m = endMonthOf(fyEnd);
  if (orgType === 'Enskild firma') return dayAfterWeekend(y + 1, 4, 2);
  if (orgType === 'Handelsbolag / Kommanditbolag') return null;
  if (m <= 4) return dayAfterWeekend(y, 11, 1);
  if (m <= 6) return dayAfterWeekend(y + 1, 0, 15);
  if (m <= 8) return dayAfterWeekend(y + 1, 3, 1);
  return dayAfterWeekend(y + 1, 7, 1);
}

/** AGI för en lönemånad: den 12:e månaden efter (17:e i januari och augusti). */
export function agiDueDate(periodKey) {
  const [y, m] = periodKey.split('-').map(Number);
  const due = new Date(y, m, 1);
  return dayAfterWeekend(due.getFullYear(), due.getMonth(), dueDayForMonth(due.getMonth()));
}

export { daysFromToday };

// ── Momsperioder för alla redovisningssätt (2026-10-10) ──
// En period har en nyckel: "2026-09" (månad), "2026-Q3" (kvartal) eller
// räkenskapsårets nyckel "2026" / "2025/2026" (helår). vatPeriodInfo ger
// datum, sista dag och eSKD-periodens ÅÅÅÅMM (sista månaden i perioden).
const MONTH_NAMES_SV = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function vatPeriodType(company) {
  const p = company?.vatPeriod || 'quarterly';
  return p === 'monthly' || p === 'yearly' ? p : 'quarterly';
}

/**
 * En momsperiod. quarter finns bara för kvartal, month bara för månader.
 * @typedef {{ key: string, type: 'monthly' | 'quarterly' | 'yearly', start: string, end: string, year: number, month?: number, quarter?: number, dueDate: Date | null, eskdPeriod: string, label: string }} VatPeriodInfo
 */

/** @param {string} key @param {{ largeTurnover?: boolean }} [opts] @returns {VatPeriodInfo} */
export function monthlyVatPeriodInfo(key, { largeTurnover = false } = {}) {
  const [y, m] = key.split('-').map(Number);
  const start = `${key}-01`;
  const end = iso(new Date(y, m, 0));
  return { key, type: 'monthly', start, end, year: y, month: m, dueDate: largeTurnover ? monthlyVatDueDateLarge(key) : monthlyVatDueDate(key), eskdPeriod: `${y}${String(m).padStart(2, '0')}`, label: `${MONTH_NAMES_SV[m - 1]} ${y}` };
}

/** @param {string} key @returns {VatPeriodInfo} */
export function quarterlyVatPeriodInfo(key) {
  const [y, q] = key.split('-Q').map(Number);
  const [start, end] = quarterToRange(y, q);
  return { key, type: 'quarterly', start, end, year: y, quarter: q, dueDate: vatDueDate(y, q), eskdPeriod: `${y}${String(q * 3).padStart(2, '0')}`, label: `kvartal ${q} ${y}` };
}

/** fy: { key, start, end, label }. orgType/euTrade styr helårsdatumet. */
/** @param {{ key: string, start: string, end: string, label?: string }} fy @param {{ orgType?: string | null, euTrade?: boolean }} [opts] @returns {VatPeriodInfo} */
export function yearlyVatPeriodInfo(fy, { orgType = null, euTrade = false } = {}) {
  const end = fy.end;
  return { key: fy.key, type: 'yearly', start: fy.start, end, year: Number(end.slice(0, 4)), dueDate: yearlyVatDueDate({ orgType, fyEnd: end, euTrade }), eskdPeriod: end.slice(0, 4) + end.slice(5, 7), label: `räkenskapsåret ${fy.label || fy.key}` };
}

/** Nyckeln för perioden som innehåller ett datum (månad eller kvartal). */
export function vatPeriodKeyFor(type, date) {
  const d = typeof date === 'string' ? new Date(`${date}T12:00:00`) : date;
  if (type === 'monthly') return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  return `${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`;
}

/** Perioden före (månad eller kvartal). */
export function previousVatPeriodKey(key) {
  if (/-Q\d$/.test(key)) {
    let [y, q] = key.split('-Q').map(Number);
    q -= 1; if (q < 1) { q = 4; y -= 1; }
    return `${y}-Q${q}`;
  }
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Nästa momsdeklaration för alla redovisningssätt. För helår krävs
 * fiscalYears: { current, previous } (räkenskapsår), annars null.
 * Hoppar över bokförda perioder. Returnerar periodinfo plus daysLeft. */
/**
 * @param {{ vatPeriod?: string } | null | undefined} company
 * @param {Record<string, unknown>} [vatPeriods]
 * @param {{ fiscalYears?: { current?: { key: string, start: string, end: string, label?: string } | null, previous?: { key: string, start: string, end: string, label?: string } | null } | null, orgType?: string | null, euTrade?: boolean, largeTurnover?: boolean, referenceDate?: Date }} [opts]
 */
export function nextVatDeadlineFor(company, vatPeriods = {}, { fiscalYears = null, orgType = null, euTrade = false, largeTurnover = false, referenceDate = new Date() } = {}) {
  if (company?.vatRegistered === false) return null;
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  const type = vatPeriodType(company);
  const withDays = (info) => ({ ...info, daysLeft: Math.round((info.dueDate - today) / 86400000) });
  if (type === 'yearly') {
    if (!fiscalYears?.current) fiscalYears = fiscalYearsAt(company, today);
    if (!orgType) orgType = detectOrgType(company?.orgNr);
    const candidates = [fiscalYears.previous, fiscalYears.current].filter(Boolean)
      .map(fy => yearlyVatPeriodInfo(fy, { orgType, euTrade }))
      .filter(p => !vatPeriods[p.key] && p.dueDate && p.dueDate >= today);
    return candidates[0] ? withDays(candidates[0]) : null;
  }
  const info = type === 'monthly' ? (k) => monthlyVatPeriodInfo(k, { largeTurnover }) : quarterlyVatPeriodInfo;
  // Börja två perioder bakåt: den som senast tog slut kan fortfarande vara kvar att lämna.
  let key = vatPeriodKeyFor(type, today);
  key = previousVatPeriodKey(previousVatPeriodKey(key));
  for (let i = 0; i < 16; i++) {
    const p = info(key);
    if (!vatPeriods[key] && p.dueDate >= today) return withDays(p);
    key = nextVatPeriodKey(key);
  }
  return null;
}

export function nextVatPeriodKey(key) {
  if (/-Q\d$/.test(key)) {
    let [y, q] = key.split('-Q').map(Number);
    q += 1; if (q > 4) { q = 1; y += 1; }
    return `${y}-Q${q}`;
  }
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// ── Räkenskapsår och momsregler utan beroenden (2026-10-10) ──
// Samma regler som fiscalYear.js (activeFiscalYear, periodLabel) och
// annualReport.js (previousFiscalYear), men utan importer så att även
// servern (api/cron/reminders.js) kan räkna helårsmomsens datum.
const fyLabel = (start, end) => {
  const y1 = start.slice(0, 4); const y2 = end.slice(0, 4);
  if (start.slice(5) === '01-01' && end.slice(5) === '12-31' && y1 === y2) return y1;
  return y1 === y2 ? `${start} – ${end}` : `${y1}/${y2}`;
};
const fyOf = (start, end) => { const label = fyLabel(start, end); return { start, end, label, key: label }; };

/** { current, previous } räkenskapsår för ett datum. */
export function fiscalYearsAt(company, now = new Date()) {
  const today = iso(now);
  const first = company?.firstFiscalYear;
  let current;
  if (first?.start && first?.end && today >= first.start && today <= first.end) {
    current = fyOf(first.start, first.end);
  } else {
    const configured = company?.fiscalYear ? new Date(`${String(company.fiscalYear).slice(0, 10)}T12:00:00`) : new Date(now.getFullYear(), 0, 1);
    let start = new Date(now.getFullYear(), configured.getMonth(), configured.getDate());
    if (iso(start) > today) start = new Date(now.getFullYear() - 1, configured.getMonth(), configured.getDate());
    const end = new Date(start.getFullYear() + 1, start.getMonth(), start.getDate());
    end.setDate(end.getDate() - 1);
    current = fyOf(iso(start), iso(end));
  }
  const dayBefore = new Date(`${current.start}T12:00:00`);
  dayBefore.setDate(dayBefore.getDate() - 1);
  const prevEnd = iso(dayBefore);
  let previous;
  if (first?.start && first?.end === prevEnd) previous = fyOf(first.start, first.end);
  else {
    const s = new Date(`${current.start}T12:00:00`);
    s.setFullYear(s.getFullYear() - 1);
    previous = fyOf(iso(s), prevEnd);
  }
  return { current, previous };
}

// Momsens gränser (SFL 26 kap. 10–14 §§): beskattningsunderlaget (exkl.
// import) över 40 mkr kräver månadsmoms med den 26:e månaden efter; helår
// får bara väljas när underlaget är högst 1 mkr.
export const VAT_MONTHLY_REQUIRED_ABOVE = 40000000;
export const VAT_YEARLY_ALLOWED_UP_TO = 1000000;

/** Momspliktig försäljning (3000–3799 netto, kredit positivt) i en period.
 * Ett närmevärde för beskattningsunderlaget. */
export function vatTurnover(verifications, period) {
  let sum = 0;
  for (const v of verifications || []) {
    if (!v?.date || v.date < period.start || v.date > period.end || v.status === 'draft') continue;
    for (const r of v.rows || []) {
      const n = Number(String(r.account || '').slice(0, 4));
      if (n >= 3000 && n <= 3799) sum += (Number(r.kredit) || 0) - (Number(r.debet) || 0);
    }
  }
  return sum;
}

/** Omsättningen som avgör momsperioden: förra räkenskapsåret om det har
 * bokföring, annars det pågående (uppräknat till helår). */
export function vatTurnoverForRules(verifications, fiscalYears) {
  const prev = fiscalYears?.previous;
  const cur = fiscalYears?.current;
  if (prev && (verifications || []).some(v => v.date >= prev.start && v.date <= prev.end)) return vatTurnover(verifications, prev);
  if (!cur) return 0;
  const days = (a, b) => Math.max(1, Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000) + 1);
  const today = iso(new Date());
  const to = today < cur.end ? today : cur.end;
  if (to < cur.start) return 0;
  return vatTurnover(verifications, { start: cur.start, end: to }) * (days(cur.start, cur.end) / days(cur.start, to));
}

/** Kontroll av företagets valda momsperiod mot omsättningen. Returnerar
 * { required: 'monthly'|null, allowedYearly, largeTurnover, problem }. */
export function vatPeriodRules(company, turnover) {
  const chosen = vatPeriodType(company);
  const largeTurnover = turnover > VAT_MONTHLY_REQUIRED_ABOVE;
  const allowedYearly = turnover <= VAT_YEARLY_ALLOWED_UP_TO;
  let problem = null;
  if (largeTurnover && chosen !== 'monthly') problem = 'mustBeMonthly';
  else if (chosen === 'yearly' && !allowedYearly) problem = 'yearlyTooLarge';
  return { chosen, largeTurnover, allowedYearly, problem };
}

/** Månadsmoms när omsättningen är över 40 mkr: den 26:e månaden efter,
 * den 27:e när det är december. */
export function monthlyVatDueDateLarge(periodKey) {
  const [y, m] = periodKey.split('-').map(Number);
  const due = new Date(y, m, 1);
  return dayAfterWeekend(due.getFullYear(), due.getMonth(), due.getMonth() === 11 ? 27 : 26);
}

// Handel med andra EU-länder (EU-försäljning, EU-förvärv, omvänd moms) syns
// på de här kontona. Styr helårsmomsens datum.
const EU_ACCOUNTS = new Set(['2614', '2615', '2645', '3108', '3308', '4515', '4516', '4535', '4536']);
export function hasEuTrade(verifications, since) {
  return (verifications || []).some(v => v.date >= since && (v.rows || []).some(r => EU_ACCOUNTS.has(String(r.account))));
}

/** Allt som behövs för företagets momsdatum, räknat ur bokföringen. */
export function vatContextFor(company, verifications, now = new Date()) {
  const fiscalYears = fiscalYearsAt(company, now);
  const turnover = vatTurnoverForRules(verifications, fiscalYears);
  return {
    fiscalYears,
    orgType: detectOrgType(company?.orgNr),
    euTrade: hasEuTrade(verifications, fiscalYears.previous.start),
    largeTurnover: turnover > VAT_MONTHLY_REQUIRED_ABOVE,
    turnover,
    rules: vatPeriodRules(company, turnover),
  };
}
