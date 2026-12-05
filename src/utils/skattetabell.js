// ─────────────────────────────────────────────────────────────────────────
// Skatteverkets skattetabeller — hämtas och cachas, inte anropas live vid
// varje löneberäkning (skulle vara långsamt och göra en hel lönekörning
// sårbar för ett API-avbrott mitt i processen).
//
// Källa (bekräftad fungerande, testad med riktigt anrop under utveckling):
// https://skatteverket.entryscape.net/rowstore/dataset/
//   88320397-5c32-4c16-ae79-d36d95b17b95/json?år=<year>&tabellnr=<nr>
//
// Verifierade fältnamn i svaret (hämtat live): "tabellnr", "antal dgr",
// "år", "inkomst fr.o.m.", "inkomst t.o.m.", "kolumn 1".."kolumn 7".
// Värdet i respektive "kolumn N" är skatteavdraget i kronor för det
// inkomstintervallet.
//
// Begränsning värd att känna till: v1 slår alltid upp mot periodkoden
// "30B" (månadstabell). Skatteverkets tabellsystem har separata koder för
// vecko-/dagavlönade och för engångsbelopp (t.ex. ojämn timlön) — det är
// inte implementerat här. Timavlönades grundlön räknas ut korrekt
// (timlön × arbetade timmar), men skatteavdraget slås upp mot samma
// månadstabell som månadsavlönade, vilket är en förenkling, inte en exakt
// motsvarighet till Skatteverkets regler för oregelbunden inkomst.
// ─────────────────────────────────────────────────────────────────────────

const BASE_URL = 'https://skatteverket.entryscape.net/rowstore/dataset/88320397-5c32-4c16-ae79-d36d95b17b95/json';
const CACHE_PREFIX = 'bokix_skattetabell_';
const DEFAULT_PERIOD_CODE = '30B';

const memoryCache = new Map(); // year:tabellnr -> rows[]

function cacheKey(year, tabellnr) {
  return `${year}:${tabellnr}`;
}

// Sparade tabeller förnyas efter 30 dagar. Skatteverket rättar ibland en
// tabell efter publiceringen, och en tabell som sparats en gång ska inte
// gälla för alltid. Går hämtningen inte då används den sparade.
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function loadFromLocalStorage(year, tabellnr) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + cacheKey(year, tabellnr));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // En tom tabell sparades förut när året inte var publicerat än, och gav
    // sedan 0 kr i skatt för alltid. Den räknas som saknad.
    if (!Array.isArray(parsed?.rows) || parsed.rows.length === 0) return null;
    const age = Date.now() - Date.parse(parsed.fetchedAt || '');
    return { rows: parsed.rows, stale: !Number.isFinite(age) || age > MAX_AGE_MS };
  } catch {
    return null;
  }
}

function saveToLocalStorage(year, tabellnr, rows) {
  try {
    localStorage.setItem(CACHE_PREFIX + cacheKey(year, tabellnr), JSON.stringify({ rows, fetchedAt: new Date().toISOString() }));
  } catch {
    // localStorage kan vara full eller otillgänglig (privat läge) — cachen
    // blir då bara in-memory för den här sessionen, vilket är okej.
  }
}

/**
 * Hämtar och cachar en hel skattetabell (alla inkomstintervall) för ett
 * givet år + tabellnummer. Paginerar via "next" tills sista sidan.
 * Görs bara en gång per (år, tabellnr) — resultatet återanvänds därefter.
 */
export async function preloadSkattetabell(year, tabellnr) {
  const key = cacheKey(year, tabellnr);
  if (memoryCache.has(key)) return memoryCache.get(key);

  const fromStorage = loadFromLocalStorage(year, tabellnr);
  if (fromStorage && !fromStorage.stale) {
    memoryCache.set(key, fromStorage.rows);
    return fromStorage.rows;
  }

  let rows;
  try {
    rows = await fetchTable(year, tabellnr);
  } catch (err) {
    if (fromStorage) { memoryCache.set(key, fromStorage.rows); return fromStorage.rows; }
    throw err;
  }
  if (rows.length === 0) {
    if (fromStorage) { memoryCache.set(key, fromStorage.rows); return fromStorage.rows; }
    // Året är inte publicerat än (nästa års tabeller kommer i december)
    // eller tabellnumret finns inte. Sparas inte, så att nästa försök
    // hämtar på nytt, och skatten blir aldrig tyst 0 kr.
    throw new Error(`Skatteverket har inte publicerat skattetabell ${tabellnr} för ${year} än. Försök igen när tabellerna finns.`);
  }
  memoryCache.set(key, rows);
  saveToLocalStorage(year, tabellnr, rows);
  return rows;
}

async function fetchTable(year, tabellnr) {
  const rows = [];
  let url = `${BASE_URL}?${encodeURIComponent('år')}=${year}&tabellnr=${tabellnr}&_limit=100&_offset=0`;
  let guard = 0;
  while (url && guard < 200) { // guard mot oändlig loop om API:et någonsin skulle bete sig fel
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Kunde inte hämta skattetabell ${tabellnr} för ${year} (HTTP ${res.status}).`);
    const data = await res.json();
    rows.push(...(data.results || []));
    url = data.next || null;
    guard++;
  }
  return rows;
}

/**
 * Slår upp skatteavdraget för en given inkomst, tabell och kolumn.
 * Måste anropas EFTER preloadSkattetabell (kastar annars, eftersom det inte
 * ska göras ett nytt nätverksanrop mitt i en synkron beräkning).
 */
export function lookupSkatteavdrag({ year, tabellnr, kolumn, inkomst, periodCode = DEFAULT_PERIOD_CODE }) {
  const rows = memoryCache.get(cacheKey(year, tabellnr));
  if (!rows) {
    throw new Error(`Skattetabell ${tabellnr} för ${year} är inte inläst än — anropa preloadSkattetabell() först.`);
  }
  const periodRows = rows.filter(r => r['antal dgr'] === periodCode);
  const income = Math.round(inkomst || 0);

  const match = periodRows.find(r => income >= Number(r['inkomst fr.o.m.']) && income <= Number(r['inkomst t.o.m.']));
  if (match) {
    const val = match[`kolumn ${kolumn}`];
    return { amount: val === '' || val === undefined ? 0 : Number(val), extrapolated: false };
  }

  // Över de kronbelopp tabellen anger (för månadstabellen 80 000 kr) har
  // Skatteverket procentrader ("30%"): skatteavdraget är en procentsats av
  // hela inkomsten. Den översta raden saknar övre gräns. Förut användes
  // högsta kronraden i stället, så skatten slutade öka över 80 000 kr i
  // månaden (2026-10-10, syntes med många anställda i en lönekörning).
  const percentRows = rows.filter(r => r['antal dgr'] === periodCode.replace(/B$/, '%'));
  const percentMatch = percentRows.find(r => income >= Number(r['inkomst fr.o.m.'])
    && (r['inkomst t.o.m.'] === '' || r['inkomst t.o.m.'] === undefined || income <= Number(r['inkomst t.o.m.'])));
  if (percentMatch) {
    const pct = Number(percentMatch[`kolumn ${kolumn}`]);
    if (Number.isFinite(pct)) return { amount: Math.floor(income * pct / 100), extrapolated: false, percent: pct };
  }

  // Inkomst utanför tabellens angivna intervall — använd närmaste kända
  // raden som approximation och flagga det tydligt, hellre än att krascha
  // eller tyst returnera fel belopp.
  //
  // Bugkritiskt (kundrapport): valde tidigare ALLTID högsta raden, oavsett
  // åt vilket håll inkomsten låg utanför intervallet. En timanställd utan
  // registrerade timmar denna period (inkomst 0 kr, se computeEmployeePayroll
  // i payrollCalculation.js) föll då UNDER tabellens lägsta angivna rad,
  // men fick ändå skatten för den ALLRA HÖGSTA inkomstraden — 25 944 kr i
  // avdrag på 0 kr bruttolön, ett negativt nettolön. Måste skilja på
  // riktning: en inkomst UNDER lägsta raden ska approximeras mot LÄGSTA
  // raden (typiskt 0 kr skatt vid 0 kr inkomst), bara en inkomst ÖVER
  // högsta raden ska approximeras mot HÖGSTA raden.
  if (periodRows.length === 0) return { amount: 0, extrapolated: true, notFound: true };

  const sorted = [...periodRows].sort((a, b) => Number(a['inkomst t.o.m.']) - Number(b['inkomst t.o.m.']));
  const lowest = sorted[0];
  const highest = sorted[sorted.length - 1];
  const belowRange = income < Number(lowest['inkomst fr.o.m.']);
  const nearest = belowRange ? lowest : highest;

  const val = nearest[`kolumn ${kolumn}`];
  return {
    amount: val === '' || val === undefined ? 0 : Number(val),
    extrapolated: true,
    // Vilket håll approximationen gjordes åt — payrollCalculation.js
    // använder den för att beskriva rätt riktning i taxNote istället för
    // att alltid påstå "högsta bracket" (se filkommentaren ovan för buggen
    // det ersätter).
    extrapolatedFrom: belowRange ? 'lowest' : 'highest',
  };
}

export function isSkattetabellCached(year, tabellnr) {
  return memoryCache.has(cacheKey(year, tabellnr)) || Boolean(loadFromLocalStorage(year, tabellnr));
}
