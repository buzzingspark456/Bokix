// ── SIE4-import — läser en SIE4-fil (SIE4I ELLER SIE4E) och bygger de
// poster Bokix faktiskt kan skriva in: kontoplansrader och verifikationer.
// EN generell parser, inte fem hårdkodade Fortnox/Spiris/Bokio-
// integrationer — SIE4 är samma filstandard oavsett vilket program som
// skrev den. #SIETYP 4 är gemensamt för både 4I och 4E; vilken variant en
// fil faktiskt är avgörs inte av ett eget kodat fält utan av VILKA
// valfria taggar som förekommer (#RAR för flera år, #DIM/#OBJEKT för
// dimensioner brukar bara finnas i 4E) — så den här parsern läser alla
// valfria taggar tolerant istället för att grena på en "variant" som inte
// finns i själva formatet. Det är det som gör EN parser tillräcklig för
// båda.
//
// Lazy-importeras bara när en fil faktiskt släpps i wizard-modalen (se
// SieImportModal.jsx) — samma anledning som bankImport.js redan hålls
// utanför huvudbunten (papaparse/xlsx-motsvarigheten här är egen
// parsningslogik, inget tungt bibliotek, men principen — inte belasta
// alla besökare med kod bara import-flödet behöver — gäller ändå).
import { decodeSieBuffer, detectSieEncoding, createSieChunkDecoder } from './sieCharset';

// ── Radtokenisering ──────────────────────────────────────────────────
// SIE-rader är #TAGG värde1 värde2 "citerad text med mellanslag" ... —
// citattecken skyddar mellanslag, klammerparenteser {…} är en egen
// atomär token (dimensionslistan i #TRANS, oftast tom "{}"). #VER:s
// block-start/slut ("{" / "}" HELA på egen rad) hanteras separat i
// parseLines nedan, inte här — annars vore det omöjligt att skilja en
// tom dimensionslista "{}" i en #TRANS-rad från en flerradig blockstart.
function tokenizeLine(line) {
  const tokens = [];
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === ' ' || ch === '\t') { i++; continue; }
    if (ch === '"') {
      let j = i + 1;
      let str = '';
      // \" är ett citattecken i texten (SIE 4, avsnitt 5.7).
      while (j < line.length && line[j] !== '"') {
        if (line[j] === '\\' && line[j + 1] === '"') { str += '"'; j += 2; continue; }
        str += line[j];
        j++;
      }
      tokens.push(str);
      i = j + 1;
    } else if (ch === '{') {
      let j = i + 1;
      let depth = 1;
      let content = '';
      while (j < line.length && depth > 0) {
        if (line[j] === '{') depth++;
        else if (line[j] === '}') { depth--; if (depth === 0) { j++; break; } }
        content += line[j];
        j++;
      }
      tokens.push(`{${content}}`);
      i = j;
    } else {
      let j = i;
      while (j < line.length && line[j] !== ' ' && line[j] !== '\t') j++;
      tokens.push(line.slice(i, j));
      i = j;
    }
  }
  return tokens;
}

// Grupperar rå textrader till { tag, tokens, trans? } — #TRANS-rader
// samlas in under sin omslutande #VER via ett enkelt "aktuell verifikation
// pågår"-tillstånd, styrt av fristående "{"/"}"-rader. En rad i taget, så
// att stora filer kan läsas i bitar (parseSieStream, 2026-12-05).
function createLineGrouper(onRecord, { collectTrans = null } = {}) {
  let currentVer = null;
  let skipTrans = false;
  return {
    line(rawLine) {
      const line = rawLine.trim();
      if (!line) return;
      if (line === '{') return;
      if (line === '}') {
        if (currentVer) { onRecord(currentVer); currentVer = null; }
        return;
      }
      // Snabbväg: rader som inte börjar med # tokeniseras aldrig, och inte
      // heller #TRANS i en verifikation som ändå inte sparas.
      if (line[0] !== '#') return;
      if (skipTrans && currentVer && line.startsWith('#TRANS')) return;
      const tokens = tokenizeLine(line);
      const tag = tokens[0];
      if (!tag || tag[0] !== '#') return; // strunta i skräprader utan taggmarkör
      if (tag === '#VER') {
        if (currentVer) onRecord(currentVer);
        currentVer = { tag: '#VER', tokens: tokens.slice(1), trans: [] };
        skipTrans = collectTrans ? !collectTrans(currentVer.tokens) : false;
      } else if (tag === '#TRANS' && currentVer) {
        currentVer.trans.push(tokens.slice(1));
      } else {
        onRecord({ tag, tokens: tokens.slice(1) });
      }
    },
    // En fil som glömt sista "}" — bevara ändå den sista verifikationen
    // istället för att tyst tappa den.
    end() { if (currentVer) { onRecord(currentVer); currentVer = null; } },
  };
}

function sieDateToIso(sieDate) {
  if (!sieDate || sieDate.length !== 8) return null;
  return `${sieDate.slice(0, 4)}-${sieDate.slice(4, 6)}-${sieDate.slice(6, 8)}`;
}

// SIE4:s beloppskonvention: debet är positivt, kredit är negativt (samma
// tecken-konvention som sieExport.js redan använder på export-hållet,
// getDebet(row)-getKredit(row)) — importern gör den omvända uppdelningen
// till appens EGNA radform (debet/kredit som TVÅ separata FÄLT, lagrade
// som STRÄNGAR — se verificationAmounts.js:s getDebet/getKredit, som
// läser row.debet/row.kredit, inte ett enda signerat belopp).
function splitSignedAmount(amount) {
  const rounded = Math.round(amount * 100) / 100;
  return rounded >= 0
    ? { debet: rounded.toFixed(2), kredit: '0' }
    : { debet: '0', kredit: (-rounded).toFixed(2) };
}

const BALANCE_EPSILON = 0.01;
// Varningslistan växer annars med filen (en trasig fil på flera GB).
const MAX_WARNINGS = 1000;

// Riktiga SIE4-taggar den här generella importern medvetet INTE sparar
// någonstans (företagsadress, taxeringsår, valutakod, kontotyp/enhet,
// SRU-kodkoppling, dimensioner/objekt, budget m.fl. — ingen av dem har
// en motsvarighet i Bokix datamodell och är inte del av kravspecen).
// Skiljs medvetet från GENUINT okända/felstavade taggar: bara de senare
// ska generera en varning, annars skulle varenda verklig, fullständig
// SIE4-fil dränka förhandsgranskningen i varningar för helt normala rader.
const KNOWN_UNHANDLED_TAGS = new Set([
  '#FLAGGA', '#PROSA', '#FNR', '#ADRESS', '#TAXAR', '#KPTYP',
  '#VALUTA', '#KTYP', '#ENHET', '#SRU', '#DIM', '#UNDERDIM', '#OBJEKT',
  '#OIB', '#OUB', '#PSALDO', '#PBUDGET', '#RTRANS', '#BTRANS', '#KSUMMA',
]);

/** Läser en uppladdad SIE4-fils rådata (ArrayBuffer) och bygger de
 * poster Bokix behöver. Kastar ALDRIG på ett trasigt/ofullständigt block
 * — okända/felaktiga rader blir warnings, inte en krasch, eftersom
 * verkliga exportfiler från andra program aldrig kan antas vara
 * läroboksrena. */
export function parseSieFile(arrayBuffer) {
  const builder = createSieBuilder();
  const grouper = createLineGrouper(builder.record);
  for (const line of decodeSieBuffer(arrayBuffer).split(/\r\n|\r|\n/)) grouper.line(line);
  grouper.end();
  return builder.result();
}

/** Bygger resultatet en post i taget. keepVerification(date) väljer vilka
 * verifikationer som sparas (stora filer läser bara de senaste åren);
 * countOnly räknar verifikationer per månad utan att spara dem. */
function createSieBuilder({ keepVerification = null, countOnly = false } = {}) {
  /** @type {{ program: string | null, format: string | null, sieType: string | null, companyName: string | null, orgNr: string | null, generatedDate: string | null, companyType: string | null }} */
  const meta = { program: null, format: null, sieType: null, companyName: null, orgNr: null, generatedDate: null, companyType: null };
  const fiscalYears = [];
  const accountsByCode = new Map();
  const verifications = [];
  const openingBalances = [];
  const closingBalances = [];
  const warnings = [];

  const verificationsPerMonth = new Map();
  let skippedVerifications = 0;
  const record = (rec) => {
    switch (rec.tag) {
      case '#PROGRAM':
        meta.program = rec.tokens.join(' ').trim();
        break;
      case '#FORMAT':
        meta.format = rec.tokens[0] || null;
        break;
      case '#SIETYP':
        meta.sieType = rec.tokens[0] || null;
        break;
      case '#FNAMN':
        meta.companyName = rec.tokens[0] || null;
        break;
      case '#ORGNR': {
        const raw = rec.tokens[0] || '';
        meta.orgNr = { raw, digitsOnly: raw.replace(/\D/g, '') };
        break;
      }
      case '#GEN':
        meta.generatedDate = sieDateToIso(rec.tokens[0]);
        break;
      // Företagsform (AB, E, HB, KB, EK …): avgör vilket eget kapital-konto
      // en skillnad i ingående balans hör hemma på (sieImportCheck.js).
      case '#FTYP':
        meta.companyType = (rec.tokens[0] || '').toUpperCase() || null;
        break;
      case '#RAR': {
        const index = Number.parseInt(rec.tokens[0], 10);
        const start = sieDateToIso(rec.tokens[1]);
        const end = sieDateToIso(rec.tokens[2]);
        if (Number.isFinite(index) && start && end) {
          fiscalYears.push({ index, start, end });
        } else {
          warnings.push(`Kunde inte tolka #RAR-raden: ${rec.tokens.join(' ')}`);
        }
        break;
      }
      case '#KONTO': {
        const code = rec.tokens[0];
        const name = rec.tokens[1] || code;
        if (code) {
          // Senare #KONTO för samma kod (förekommer i verkliga filer,
          // t.ex. om ett program skriver ut kontoplanen två gånger) vinner
          // — inte en dubblett i listan.
          accountsByCode.set(code, { code, name });
        }
        break;
      }
      case '#IB': {
        const fiscalYearIndex = Number.parseInt(rec.tokens[0], 10);
        const account = rec.tokens[1];
        const amount = Number.parseFloat(rec.tokens[2]);
        if (account && Number.isFinite(amount)) {
          openingBalances.push({ fiscalYearIndex, account, amount });
        } else {
          warnings.push(`Kunde inte tolka #IB-raden: ${rec.tokens.join(' ')}`);
        }
        break;
      }
      case '#UB': {
        const fiscalYearIndex = Number.parseInt(rec.tokens[0], 10);
        const account = rec.tokens[1];
        const amount = Number.parseFloat(rec.tokens[2]);
        if (account && Number.isFinite(amount)) {
          closingBalances.push({ fiscalYearIndex, account, amount });
        }
        break;
      }
      case '#RES':
        // Resultatkontobalanser — den här appen har inget eget lagrat
        // "resultatbalans"-fält, resultaträkningen härleds alltid ur
        // verifikationerna (samma princip som IB/UB). Rent informativt,
        // sparas inte.
        break;
      case '#VER': {
        const [series, number, dateRaw, description] = rec.tokens;
        const date = sieDateToIso(dateRaw);
        if (!date) {
          warnings.push(`Verifikation utan giltigt datum hoppades över: ${rec.tokens.join(' ')}`);
          break;
        }
        if (countOnly) {
          const month = date.slice(0, 7);
          verificationsPerMonth.set(month, (verificationsPerMonth.get(month) || 0) + 1);
          break;
        }
        if (keepVerification && !keepVerification(date)) { skippedVerifications++; break; }
        const rows = [];
        for (const transTokens of rec.trans) {
          const account = transTokens[0];
          // transTokens[1] är dimensionslistan ("{}" oftast) — den här
          // generella importern sparar inte projekt-/kostnadsställe-
          // dimensioner, bara själva kontotransaktionen.
          const amount = Number.parseFloat(transTokens[2]);
          if (!account || !Number.isFinite(amount)) {
            warnings.push(`Kunde inte tolka #TRANS-raden i verifikation ${series || ''}${number || ''}: ${transTokens.join(' ')}`);
            continue;
          }
          rows.push({ account, accountName: accountsByCode.get(account)?.name || account, ...splitSignedAmount(amount) });
        }
        const debetSum = rows.reduce((s, r) => s + Number(r.debet), 0);
        const kreditSum = rows.reduce((s, r) => s + Number(r.kredit), 0);
        if (Math.abs(debetSum - kreditSum) > BALANCE_EPSILON) {
          warnings.push(`Verifikation ${series || ''}${number || ''} (${date}) balanserar inte (debet ${debetSum.toFixed(2)}, kredit ${kreditSum.toFixed(2)}) — kontrolleras manuellt innan import.`);
        }
        verifications.push({
          series: series || 'A',
          sieNumber: number || '',
          date,
          description: description || '',
          rows,
          balanced: Math.abs(debetSum - kreditSum) <= BALANCE_EPSILON,
        });
        break;
      }
      default:
        // Genuint okänd tagg (felstavning, en programspecifik utökning,
        // eller helt korrupt indata) — se KNOWN_UNHANDLED_TAGS ovan för
        // riktiga SIE4-taggar vi medvetet väljer att inte spara, de
        // hamnar aldrig här.
        if (rec.tag && rec.tag.startsWith('#') && !KNOWN_UNHANDLED_TAGS.has(rec.tag)) {
          // En varning per tagg räcker, annars växer listan med filen.
          const msg = `Okänd/ej hanterad post ignorerad: ${rec.tag}`;
          if (!warnings.includes(msg)) warnings.push(msg);
        }
    }
  };

  const result = () => {

  // Konton som förekommer i en #TRANS men aldrig deklarerats via #KONTO
  // — vanligt i lite slarviga exporter. Läggs ändå till (kodnamnet blir
  // kontokoden själv) men flaggas, så mappningssteget i wizarden kan visa
  // det tydligt istället för att tyst hitta på ett kontonamn.
  const referencedCodes = new Set();
  verifications.forEach(v => v.rows.forEach(r => referencedCodes.add(r.account)));
  referencedCodes.forEach(code => {
    if (!accountsByCode.has(code)) {
      accountsByCode.set(code, { code, name: code });
      warnings.push(`Konto ${code} används i en verifikation men saknar egen #KONTO-rad i filen — kontrollera kontonamnet.`);
    }
  });

  const out = {
    meta,
    fiscalYears: fiscalYears.sort((a, b) => b.index - a.index),
    accounts: Array.from(accountsByCode.values()),
    verifications,
    openingBalances,
    closingBalances,
    warnings,
    verificationsPerMonth,
    skippedVerifications,
  };
  if (out.warnings.length > MAX_WARNINGS) {
    const extra = out.warnings.length - MAX_WARNINGS;
    out.warnings = [...out.warnings.slice(0, MAX_WARNINGS), `… och ${extra.toLocaleString('sv-SE')} varningar till.`];
  }
  return out;
  };
  return { record, result };
}

/** SIE4:s #IB-rader (ingående balans per konto) har ingen egen
 * motsvarighet i Bokix datamodell — computeLedger() i
 * reportCalculations.js härleder alltid saldon ur bokförda
 * verifikationer, det finns inget separat "IB"-fält att skriva till.
 * Samma mönster som InitialData.js:s "Ägarens insättning" och
 * Taxes.jsx:s bokslutsverifikation: en riktig, daterad, balanserad
 * verifikation som SÄTTER startsaldot genom att bokföra det, istället för
 * en särskild balanspost. */
/**
 * @param {{ fiscalYearIndex: number, account: string, amount: number }[]} openingBalances
 * @param {string} fiscalYearStart
 * @param {{ series?: string, accountsByCode?: Map<string, { name?: string }> }} [opts]
 */
export function buildOpeningVerification(openingBalances, fiscalYearStart, { series = 'A', accountsByCode } = {}) {
  // Bara innevarande räkenskapsår (index 0) blir en verifikation — äldre
  // års #IB (index -1, -2, …) visas bara som sammanhang i förhandsgranskningen,
  // den här appen har ingen flerårig huvudbok utöver lockedFiscalYears.
  const currentYearBalances = openingBalances.filter(b => b.fiscalYearIndex === 0 && b.amount !== 0);
  if (currentYearBalances.length === 0) return null;

  const rows = currentYearBalances.map(b => ({
    account: b.account,
    accountName: accountsByCode?.get(b.account)?.name || b.account,
    ...splitSignedAmount(b.amount),
  }));
  const debetSum = rows.reduce((s, r) => s + Number(r.debet), 0);
  const kreditSum = rows.reduce((s, r) => s + Number(r.kredit), 0);
  const balanced = Math.abs(debetSum - kreditSum) <= BALANCE_EPSILON;

  return {
    series,
    date: fiscalYearStart,
    description: 'Ingående balanser (SIE4-import)',
    source: 'sie_import',
    sieOpening: true,
    status: 'booked',
    rows,
    balanced,
  };
}

// ── Stora filer (2026-12-05) ────────────────────────────────────────────
// En SIE-fil på flera GB går inte att läsa in som en enda text i
// webbläsaren. parseSieStream läser filen i bitar om CHUNK_BYTES och
// bygger resultatet rad för rad. Är filen stor räknas verifikationerna
// först per räkenskapsår (utan att sparas), och sedan läses bara de senaste
// åren som ryms i MAX_VERIFICATIONS. Äldre år hoppas över med en varning;
// de finns kvar i det gamla programmet, och en egen fil per år går att
// läsa in för sig.
export const SIE_CHUNK_BYTES = 8 * 1024 * 1024;
export const SIE_LARGE_FILE_BYTES = 150 * 1024 * 1024;
export const SIE_MAX_VERIFICATIONS = 250000;
// En rad längre än så här är inte SIE (t.ex. en binärfil som fått fel namn).
const MAX_LINE_CHARS = 1024 * 1024;


async function streamLines(blob, encoding, onLine, onProgress, phase, chunkBytes = SIE_CHUNK_BYTES) {
  const decoder = createSieChunkDecoder(encoding);
  let rest = '';
  let tooLong = false;
  const feed = (text, last) => {
    let start = 0;
    const all = rest + text;
    for (let i = 0; i < all.length; i++) {
      const ch = all.charCodeAt(i);
      if (ch === 10 || ch === 13) {
        if (i > start) onLine(all.slice(start, i));
        start = i + 1;
      }
    }
    rest = all.slice(start);
    if (last && rest) { onLine(rest); rest = ''; }
    if (rest.length > MAX_LINE_CHARS) { tooLong = true; rest = ''; }
  };
  for (let offset = 0; offset < blob.size; offset += chunkBytes) {
    const bytes = new Uint8Array(await blob.slice(offset, offset + chunkBytes).arrayBuffer());
    feed(decoder.decode(bytes), false);
    onProgress?.({ phase, done: Math.min(blob.size, offset + chunkBytes), total: blob.size });
  }
  feed(decoder.flush(), true);
  return { tooLong };
}

/** Läser en SIE4-fil (File eller Blob) i bitar. Samma resultat som
 * parseSieFile för vanliga filer; för stora filer bara de senaste åren
 * (se ovan). onProgress({ phase: 'count'|'read', done, total }). */
/**
 * @param {Blob} blob
 * @param {{ onProgress?: (p: { phase: 'count' | 'read', done: number, total: number }) => void, maxVerifications?: number, largeFileBytes?: number, chunkBytes?: number }} [opts]
 */
export async function parseSieStream(blob, { onProgress, maxVerifications = SIE_MAX_VERIFICATIONS, largeFileBytes = SIE_LARGE_FILE_BYTES, chunkBytes = SIE_CHUNK_BYTES } = {}) {
  const sample = new Uint8Array(await blob.slice(0, Math.min(blob.size, 4 * 1024 * 1024)).arrayBuffer());
  const encoding = detectSieEncoding(sample);

  let keepVerification = null;
  let skippedYears = [];
  if (blob.size > largeFileBytes) {
    const counter = createSieBuilder({ countOnly: true });
    const grouper = createLineGrouper(counter.record, { collectTrans: () => false });
    await streamLines(blob, encoding, grouper.line, onProgress, 'count', chunkBytes);
    grouper.end();
    const counted = counter.result();
    const perMonth = counted.verificationsPerMonth;
    const total = [...perMonth.values()].reduce((a, b) => a + b, 0);
    if (total > maxVerifications) {
      // Räkenskapsåren från #RAR, nyaste först; saknas de räknas kalenderår.
      const years = counted.fiscalYears.length
        ? counted.fiscalYears.map(y => ({ start: y.start, end: y.end }))
        : [...new Set([...perMonth.keys()].map(m => m.slice(0, 4)))].sort().reverse().map(y => ({ start: `${y}-01-01`, end: `${y}-12-31` }));
      const countFor = (y) => [...perMonth].reduce((sum, [month, n]) => (month >= y.start.slice(0, 7) && month <= y.end.slice(0, 7) ? sum + n : sum), 0);
      let kept = 0;
      let cutoff = null;
      for (const y of years) {
        const n = countFor(y);
        if (cutoff && kept + n > maxVerifications) break;
        kept += n;
        cutoff = y.start;
      }
      skippedYears = years.filter(y => cutoff && y.end < cutoff);
      if (cutoff) keepVerification = (date) => date >= cutoff;
    }
  }

  const builder = createSieBuilder({ keepVerification });
  const grouper = createLineGrouper(builder.record, keepVerification ? { collectTrans: (tokens) => { const d = sieDateToIso(tokens[2]); return !d || keepVerification(d); } } : {});
  const { tooLong } = await streamLines(blob, encoding, grouper.line, onProgress, 'read', chunkBytes);
  grouper.end();
  const result = builder.result();
  if (tooLong) result.warnings.push('Filen har rader som är för långa för en SIE-fil. Kontrollera att det är rätt fil.');
  if (skippedYears.length) {
    const names = skippedYears.map(y => (y.start.slice(0, 4) === y.end.slice(0, 4) ? y.start.slice(0, 4) : `${y.start.slice(0, 4)}/${y.end.slice(2, 4)}`));
    result.warnings.unshift(`Filen är mycket stor. De senaste åren lästes in; ${names.join(', ')} hoppades över (${result.skippedVerifications.toLocaleString('sv-SE')} verifikationer). Exportera äldre år som egna filer om du vill ha med dem.`);
  }
  return result;
}
