import { applySecurityHeaders } from './_security.js';
import { canWriteField } from '../src/utils/pageAccess.js';
import { parseJsonBody } from './stripe/_parseBody.js';
import { requireAuthedUser, loadMemberCompany, requireActiveSubscription, requireOwnerPaidAccess, paidAccessLevel, findCompanyEntry } from './_auth.js';
import { checkRateLimit } from './_rateLimit.js';
import { memberCompanyView, redactCompany, mergeMemberCompanyWrite, pinServerConnections, foreignStoragePaths } from './_memberView.js';
import { createClient } from '@supabase/supabase-js';
import { gzipSync } from 'zlib';
import { COMPANY_WRITABLE_FIELDS } from '../src/utils/companyFields.js';
import { mergeField, applyRecordPatch, makeRecordPatch, renumberVerificationCollisions, keepCompanyId } from '../src/utils/stateMerge.js';
import { isBolagsverketConfigured, lookupOrgNumber, BolagsverketError } from './_bolagsverket.js';
import { registryPatch, companyWriteError, pinRegistryFields } from './_companyRegistrySync.js';
import { withSentry } from './_sentry.js';
import { readOwnerCompany, readOwnerCompanies, readOwnerState, tablesModeIds, storageModeOf } from './_companyStore.js';
import { assembleCompany } from '../src/utils/tableStore.js';
import { RECORD_KINDS } from '../src/utils/companyTables.js';

// Huvudsakligen till för en INBJUDEN användare (se supabase-setup.sql:
// company_members — ägare + upp till 2 inbjudna = max 3 per företag) att
// läsa/skriva ett delat företags data. En inbjuden användare har ALDRIG en
// egen user_data-rad för det här företaget (blobben ligger kvar hos
// ägaren) och får därför aldrig gå via klientens vanliga direkta
// supabase.from('user_data')-anrop — RLS på user_data tillåter fortfarande
// bara auth.uid() = user_id. Den här filen är den enda platsen som får
// kringgå det, via service-role-nyckeln, och bara efter att ha bevisat ett
// AKTIVT medlemskap (loadMemberCompany i _auth.js).
//
// ÄGAREN sparar normalt sett ALDRIG via den här filen (skriver direkt mot
// sin egen user_data-rad, RLS räcker där) — MED ETT UNDANTAG: field==='company'
// (Settings.jsx:s "Spara ändringar"-knapp för Företagsuppgifter) går hit
// ÄVEN för ägaren, eftersom just den skrivningen måste kunna spärra namn/
// org.nummer server-side (se låset längre ner) — något en ren klient-
// skrivning mot user_data aldrig kan göra. POST-grenen provar därför en
// ägar-snabbväg (egen user_data-rad) FÖRE loadMemberCompany.
//
// GET  ?company_id=X          → { company: <hela företagets state-gren>, role }
// POST { company_id, field, value } → sparar ETT fält via
//   set_company_field (samma vitlista av tillåtna fält som SQL-funktionen
//   själv kräver — se supabase-setup.sql). Avvisas med 403 om rollen är
//   'viewer', eller (bara för field==='company', ägaren själv) om
//   värdet försöker ändra ett redan låst namn/org.nummer.
// POST { action: 'lookup', mode: 'orgnr'|'name', query } → se
//   handleCompanyLookup nedan. En tredje, i grunden orelaterad rutt (slår
//   upp ett företag i FöretagsAPI:s register, rör aldrig company_members
//   eller user_data) klämd in i SAMMA fil av samma skäl som allt annat
//   nedan — Vercels 12-funktionsgräns var redan på 12/12 (räknat i denna
//   fil-kommentar historik, se company-access.js:24 nedan) innan den här
//   lades till, en fjärde separat fil hade inte gått att deploya alls.
// Kräver INGEN inloggning (till skillnad från GET/POST-fälten ovan) —
// Auth.jsx:s registreringsflöde (steg "Ditt företag") behöver kunna slå
// upp företaget INNAN kontot ens finns (supabase.auth.signUp() körs inte
// förrän steg 4, se Auth.jsx:s handleNextStep), det finns alltså ingen
// access-token att skicka med då. Skyddas istället precis som det andra
// oautentiserade formuläret i den här kodbasen (api/contact.js): BotID +
// en egen, striktare rate-limit-bucket (se 'company-lookup' nedan) —
// ingen ägarskaps- eller identitetsfråga att bevisa för "slå upp den här
// texten i ett offentligt register" ändå, så en inloggad anropare
// (Contacts.jsx) skickar fortfarande med sin token av vana, men den
// läses eller krävs aldrig här.
//
// Vercels 12-funktionsgräns (Hobby-plan, se send-invoice.js:21 för samma
// resonemang): GET och POST delar avsiktligt en och samma fil istället för
// två separata endpoints.
const WRITABLE_FIELDS = new Set(COMPANY_WRITABLE_FIELDS);

// Lägger till ett fält som saknas i ägarens företag (se anropet i POST).
async function addMissingField(admin, ownerUserId, companyKey, field, value) {
  if (await storageModeOf(admin, ownerUserId) === 'tables_only') return writeTablesField(admin, ownerUserId, companyKey, field, () => value);
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: row } = await admin.from('user_data').select('state, updated_at').eq('user_id', ownerUserId).maybeSingle();
    const company = row?.state?.companies?.[companyKey];
    if (!company) return false;
    const state = { ...row.state, companies: { ...row.state.companies, [companyKey]: { ...company, [field]: value } } };
    const { data: updated } = await admin.from('user_data').update({ state }).eq('user_id', ownerUserId).eq('updated_at', row.updated_at).select('user_id');
    if (updated?.length) return true;
  }
  return false;
}

// En inbjuden medlems sparning, villkorad på att ägarens rad inte ändrats
// sedan den lästes (samma updated_at-villkor som ägarens egen sparning).
// Förut lästes företaget, värdet räknades fram och set_company_field skrev
// sedan över fältet utan villkor: sparade ägaren under tiden försvann
// ägarens ändring. `compute(companyData)` räknas om på den färska raden vid
// varje försök. false = krockade tre gånger, klienten får 409 och försöker igen.
export async function writeMemberField(admin, ownerUserId, companyKey, field, compute) {
  if (await storageModeOf(admin, ownerUserId) === 'tables_only') return writeTablesField(admin, ownerUserId, companyKey, field, compute);
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: row, error } = await admin.from('user_data').select('state, updated_at').eq('user_id', ownerUserId).maybeSingle();
    if (error) throw error;
    const company = row?.state?.companies?.[companyKey];
    if (!company) return false;
    const value = compute(company);
    const state = { ...row.state, companies: { ...row.state.companies, [companyKey]: { ...company, [field]: value } } };
    const { data: updated, error: updateError } = await admin.from('user_data').update({ state }).eq('user_id', ownerUserId).eq('updated_at', row.updated_at).select('user_id');
    if (updateError) throw updateError;
    if (updated?.length) return true;
  }
  return false;
}

// Samma villkorade skrivning för konton som bara sparar i tabellerna (steg
// 4d): blobbens företag är frysta där och får inte skrivas. Företaget läses
// ur tabellerna (bara listan som skrivs), värdet räknas fram och skrivs med
// server_apply_company_ops, som bara skriver om företagets updated_at är
// det som lästes. Annars läses det om, som ovan.
async function writeTablesField(admin, ownerUserId, companyKey, field, compute) {
  const kinds = RECORD_KINDS.includes(field) ? [field] : [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await admin.rpc('server_read_company', { p_owner: ownerUserId, p_company: String(companyKey), p_kinds: kinds });
    if (error) throw error;
    if (!data?.payload?.updated_at) return false;
    const company = assembleCompany(data.payload);
    const value = compute(company);
    const { data: written, error: writeError } = await admin.rpc('server_apply_company_ops', {
      p_owner: ownerUserId,
      p_key: data.key,
      p_expected_updated_at: data.payload.updated_at,
      p_ops: [tablesFieldOp(data.key, field, company[field], value)],
    });
    if (writeError) throw writeError;
    if (written === true) return true;
  }
  return false;
}

const sameIdOrder = (a, b) => a.length === b.length && a.every((x, i) => String(x?.id) === String(b[i]?.id));

// En lista skickas som patch (bara de ändrade posterna), inte som hela
// listan: med hela listan räknas varje posts plats om, och en ny post
// överst flyttade alla andra ett steg, så att hela listan skrevs om medan
// kontot var låst. För en stor bokföring tog det längre än databasens
// tidsgräns och sparningarna köade på varandra (2026-10-27). Hela listan
// skickas bara när patchen inte ger samma ordning.
function tablesFieldOp(key, field, before, after) {
  const path = ['companies', key, field];
  const set = { op: 'set', path, value: after === undefined ? null : after };
  if (!RECORD_KINDS.includes(field) || !Array.isArray(before) || !Array.isArray(after)) return set;
  const patch = makeRecordPatch(before, after);
  if (!patch) return set;
  for (const prepend of [false, true]) {
    if (sameIdOrder(applyRecordPatch(before, { ...patch, prepend }), after)) {
      return { op: 'patch', path, upsert: patch.upsert, remove: patch.remove, prepend };
    }
  }
  return set;
}

// Får användaren läsa en fil i någon annans mapp (bokix-uploads/<id>/…)?
// Filen hamnar i mappen hos den som laddade upp den. Kvitton som en inbjuden
// laddar upp ligger alltså i den inbjudnas mapp men hör till ägarens
// bokföring. Tillåtet när filen finns i ett företag användaren har tillgång
// till, och mappen är företagsägarens eller någon som är eller har varit
// inbjuden till just det företaget:
//   - ägaren: alla egna företag (även efter att den inbjudna tagits bort,
//     bokföringen ska gå att läsa i sju år);
//   - en aktiv inbjuden: bara på sidor hen får se (memberCompanyView).
// Att sökvägen måste finnas i företagets data hindrar att någon skriver in
// en främmande sökväg i sin egen bokföring och läser andras filer; att
// mappen måste tillhöra företagets ägare eller inbjudna hindrar samma sak
// från andra håll.
//
// Granskningen 2026-10-28: datan kan skrivas av samma personer som
// kontrolleras. Därför dessutom:
//   - en inbjuden får inte skriva in andras sökvägar (foreignStoragePaths
//     vid medlemmens sparning nedan);
//   - en fil i en inbjudens mapp räknas bara om den laddades upp medan hen
//     var inbjuden till just det företaget. Hens egna filer från andra
//     företag kan då inte läsas genom att någon skriver in sökvägen.
export async function canReadCompanyFile(admin, userId, path) {
  const folder = path.split('/')[0];
  if (!folder || folder === userId) return folder === userId;
  // Mappnamnet hamnar i en filterfråga nedan: bara riktiga konto-id.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(folder)) return false;
  // Länkarna i datan kan vara URL-kodade (mellanslag som %20).
  const variants = [path, encodeURI(path), path.split('/').map(encodeURIComponent).join('/')];
  const mentions = (data) => { const text = JSON.stringify(data); return variants.some(v => text.includes(v)); };

  // Alla inbjudningar där mappens ägare finns med (ägare eller inbjuden).
  const { data: rows, error } = await admin
    .from('company_members')
    .select('owner_user_id, member_user_id, company_id, role, page_access, status, redeemed_at, revoked_at')
    .or(`owner_user_id.eq.${folder},member_user_id.eq.${folder}`);
  if (error || !rows?.length) return false;

  // Företag (ägare + nyckel) där mappen hör hemma. membership = mappens egen
  // inbjudan till företaget, när mappen är en inbjudens.
  const folderCompanies = rows.map(r => ({ owner: r.owner_user_id, company: r.company_id, membership: r.member_user_id === folder ? r : null }));
  const states = new Map();
  const stateOf = async (owner) => {
    if (!states.has(owner)) states.set(owner, await readOwnerState(admin, owner).catch(() => null));
    return states.get(owner);
  };

  // Som ägare: mappen är en (nuvarande eller tidigare) inbjuden i mitt företag.
  for (const fc of folderCompanies.filter(x => x.owner === userId)) {
    const entry = findCompanyEntry((await stateOf(userId))?.companies, fc.company);
    if (entry?.data && mentions(entry.data) && await uploadedWhileMember(admin, path, fc.membership)) return true;
  }

  // Som aktiv inbjuden: företaget jag är inbjuden till är mappens (ägarens
  // eller en annan inbjudens) företag.
  const { data: mine } = await admin
    .from('company_members')
    .select('owner_user_id, company_id, role, page_access')
    .eq('member_user_id', userId)
    .eq('status', 'active');
  for (const m of mine || []) {
    const ownerFolder = m.owner_user_id === folder;
    const fellow = folderCompanies.find(x => x.owner === m.owner_user_id && x.company === m.company_id && x.membership);
    if (!ownerFolder && !fellow) continue;
    const entry = findCompanyEntry((await stateOf(m.owner_user_id))?.companies, m.company_id);
    if (!entry?.data || !mentions(memberCompanyView(entry.data, m.page_access, m.role))) continue;
    if (ownerFolder || await uploadedWhileMember(admin, path, fellow.membership)) return true;
  }
  return false;
}

// Laddades filen upp medan mappens ägare var inbjuden (inlöst, inte
// borttagen) till företaget? Tiden kommer från lagringen, inte från datan.
// En minuts marginal åt båda hållen för klockor och sparningar i kö.
async function uploadedWhileMember(admin, path, membership) {
  if (!membership?.redeemed_at) return false;
  const slash = path.lastIndexOf('/');
  const name = path.slice(slash + 1);
  try {
    const { data, error } = await admin.storage.from('bokix-uploads').list(path.slice(0, slash), { search: name, limit: 20 });
    const created = Date.parse((!error && (data || []).find(o => o.name === name))?.created_at);
    if (Number.isNaN(created)) return false;
    const from = Date.parse(membership.redeemed_at) - 60_000;
    const to = membership.revoked_at ? Date.parse(membership.revoked_at) + 60_000 : Infinity;
    return created >= from && created <= to;
  } catch {
    return false;
  }
}

// Läses INTE in som modul-nivå-konstant — samma gotcha som _signedToken.js/
// _oauthState.js redan har en identisk kommentar om: server.js:s
// dotenv.config() körs EFTER sina egna imports (ES-moduler kör hela det
// importerade modul-kroppen innan importörens egen kod, dotenv.config()
// inkluderad). Den här filen importerades tidigare aldrig direkt av
// server.js (som hade en egen handkopierad FORETAGSAPI_KEY-konstant,
// deklarerad EFTER sin egen dotenv.config()-rad och därför opåverkad) —
// när server.js:s /api/company-access byttes till att importera
// PRODUKTIONSFILEN direkt (se den kommentaren) blev en modul-nivå-konstant
// här plötsligt `null` för alltid i lokal utveckling, trots en korrekt
// ifylld .env ("FORETAGSAPI_KEY saknas" även med nyckeln på plats).
// Fungerade ändå hela tiden i produktion (Vercel injicerar env-variabler
// innan modulen ens laddas, inget dotenv/körordning inblandat där).
// Ägarens plan för ett delat företag (2026-11-28): den inbjudna ska få samma
// sidor som ägaren betalar för, inget som hör till Handel om ägaren har Bas
// eller Personal. Företagets egen rad, annars kontots (company_id '').
async function ownerPlans(admin, owners) {
  if (!owners.length) return [];
  try {
    const { data } = await admin.from('subscriptions').select('user_id, company_id, plan, created_at').in('user_id', owners);
    return data || [];
  } catch {
    return []; // okänd plan = som förut, inget låses ute
  }
}
function ownerRowFor(rows, ownerId, companyId) {
  return rows.find(r => r.user_id === ownerId && r.company_id === companyId)
    || rows.find(r => r.user_id === ownerId && (r.company_id || '') === '') || null;
}
function ownerPlanFor(rows, ownerId, companyId) {
  return ownerRowFor(rows, ownerId, companyId)?.plan || null;
}
function ownerPlanCreatedAtFor(rows, ownerId, companyId) {
  return ownerRowFor(rows, ownerId, companyId)?.created_at || null;
}

function getForetagsApiKey() {
  return process.env.FORETAGSAPI_KEY || null;
}
const FORETAGSAPI_SEARCH_URL = 'https://data.foretagsapi.se/v1/search';

// Krymper FöretagsAPI:s fulla Company-objekt (se openapi.json) till bara de
// fält Kunder/Leverantörer-formulären faktiskt fyller i — aldrig financials,
// sniCodes, trademarks m.m. till klienten. Mindre svar, och ingen risk att
// råkar läcka fält vi aldrig bad om (`include` skickas aldrig med här).
function toCompanySummary(c) {
  return {
    name: c?.name || '',
    orgNumber: c?.orgNumber || '',
    legalForm: c?.legalForm || '',
    street: c?.postalAddress?.street || '',
    postalCode: c?.postalAddress?.postalCode || '',
    city: c?.postalAddress?.city || '',
    active: !c?.deregistrationDate,
    // För förslaget på räkenskapsår när ett företag läggs upp
    // (FiscalYearVatFields.jsx): senaste årsredovisningens period, och
    // registreringsdatumet för ett nytt företag utan årsredovisning än.
    registrationDate: c?.registrationDate || '',
    fiscalYearStart: c?.financials?.fiscalYearStart || '',
    fiscalYearEnd: c?.financials?.fiscalYearEnd || '',
  };
}

// Momsregistrering: FöretagsAPI har inte uppgiften, men Skatteverket
// rapporterar svenska momsregistreringsnummer (SE + org.nr + 01) till EU:s
// VIES, som har ett öppet REST-API utan nyckel. Bara VALID/INVALID räknas
// som svar; allt annat (medlemslandets tjänst nere, timeout) blir ett fel
// så att klienten frågar användaren i stället för att gissa "inte registrerat".

// Momsregistreringsnummer i hela EU (kvittovyn slår upp säljarens namn ur
// numret på fakturan). Grekland heter EL i VIES.
const VIES_COUNTRIES = new Set(['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'EL', 'ES', 'FI', 'FR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'XI']);

async function handleVatLookup(body, res) {
  let country = 'SE';
  let number;
  if (typeof body?.vatId === 'string' && body.vatId) {
    const id = body.vatId.toUpperCase().replace(/[^A-Z0-9]/g, '');
    country = id.slice(0, 2) === 'GR' ? 'EL' : id.slice(0, 2);
    number = id.slice(2);
    if (!VIES_COUNTRIES.has(country) || !/^[0-9A-Z]{8,12}$/.test(number)) {
      res.status(400).json({ error: 'Ogiltigt momsregistreringsnummer.' });
      return;
    }
  } else {
    const digits = String(body?.query || '').replace(/\D/g, '');
    if (digits.length !== 10) {
      res.status(400).json({ error: 'Organisationsnumret måste vara 10 siffror.' });
      return;
    }
    number = `${digits}01`;
  }
  const vatNr = `${country}${number}`;
  const url = `https://ec.europa.eu/taxation_customs/vies/rest-api/ms/${country}/vat/${number}`;
  // VIES svarar ibland tillfälligt MS_UNAVAILABLE eller
  // MS_MAX_CONCURRENT_REQ; ett andra försök räcker oftast.
  let data;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
      data = await response.json().catch(() => ({}));
    } catch (error) {
      console.error('VIES-anrop misslyckades:', error?.name || error);
      data = null;
    } finally {
      clearTimeout(timeout);
    }
    if (data?.userError === 'VALID' || data?.userError === 'INVALID') break;
    if (attempt === 0) await new Promise(r => setTimeout(r, 600));
  }
  if (data?.userError !== 'VALID' && data?.userError !== 'INVALID') {
    console.error('VIES gav inget svar:', data?.userError);
    res.status(502).json({ error: 'Momsregistret går inte att nå just nu.' });
    return;
  }
  // Vissa länder (t.ex. Tyskland) lämnar inte ut namnet: VIES svarar "---".
  const name = data.isValid && data.name && !/^-+$/.test(String(data.name).trim()) ? String(data.name).trim() : '';
  res.status(200).json({ registered: data.isValid === true, vatNr, name });
}

/** POST { action: 'lookup' }-grenen. `mode: 'orgnr'` slår upp exakt (1 träff
 * eller ingen), `mode: 'name'` fritextsöker (flera kandidater att välja
 * mellan i UI:t). Skriver själv res.status(...) och returnerar — samma
 * anropsmönster som requireAuthedUser m.fl. i _auth.js. */
async function handleCompanyLookup(body, res) {
  if (body?.mode === 'vat') {
    await handleVatLookup(body, res);
    return;
  }
  const query = typeof body?.query === 'string' ? body.query.trim() : '';
  if (!query) {
    res.status(400).json({ error: 'query krävs.' });
    return;
  }

  // Uppslag på organisationsnummer går direkt till Bolagsverket (gratis,
  // ingen mellanhand, se _bolagsverket.js) när nycklarna finns. FöretagsAPI
  // är kvar för namnsökningen, som Bolagsverkets API inte har, och som
  // reserv för nummeruppslag tills Bolagsverket-nycklarna är på plats.
  if (body?.mode === 'orgnr' && isBolagsverketConfigured()) {
    const digits = query.replace(/\D/g, '');
    if (digits.length !== 10) {
      res.status(400).json({ error: 'Organisationsnumret måste vara 10 siffror.' });
      return;
    }
    try {
      res.status(200).json({ companies: await lookupOrgNumber(digits) });
      return;
    } catch (error) {
      // Bolagsverket nere, överbelastat (429) eller inloggningen trasig:
      // fall tillbaka på FöretagsAPI nedan om nyckeln finns, så att
      // användaren ändå får sina uppgifter.
      console.error('Bolagsverket-uppslaget misslyckades, provar FöretagsAPI:', error?.status || '', error?.message || error);
      if (!getForetagsApiKey()) {
        res.status(error instanceof BolagsverketError ? error.status : 502).json({ error: error?.message || 'Kunde inte slå upp företaget just nu.' });
        return;
      }
    }
  }

  const foretagsApiKey = getForetagsApiKey();
  if (!foretagsApiKey) {
    res.status(503).json({
      error: body?.mode === 'name'
        ? 'Sök på organisationsnummer i stället, eller fyll i uppgifterna manuellt.'
        : 'Företagsuppslag är inte konfigurerat.',
    });
    return;
  }

  let requestBody;
  if (body?.mode === 'orgnr') {
    const digits = query.replace(/\D/g, '');
    if (digits.length !== 10) {
      res.status(400).json({ error: 'Organisationsnumret måste vara 10 siffror.' });
      return;
    }
    requestBody = { org_number: digits };
  } else if (body?.mode === 'name') {
    // 1-10 (FöretagsAPI:s eget tak, se openapi.json SearchByNameRequest.limit).
    const limit = Math.min(Math.max(Number(body?.limit) || 5, 1), 10);
    requestBody = { q: query, limit };
  } else {
    res.status(400).json({ error: 'mode måste vara "orgnr" eller "name".' });
    return;
  }

  let apiResponse;
  try {
    apiResponse = await fetch(FORETAGSAPI_SEARCH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${foretagsApiKey}` },
      body: JSON.stringify(requestBody),
    });
  } catch (error) {
    console.error('FöretagsAPI-anrop misslyckades:', error);
    res.status(502).json({ error: 'Kunde inte nå företagsregistret just nu.' });
    return;
  }
  const data = await apiResponse.json().catch(() => ({}));

  if (!apiResponse.ok) {
    // 402 (kontots månadskrediter slut) och 429 (FöretagsAPI:s egen
    // rate-limit, skild från VÅR checkRateLimit ovan) är de enda vi
    // realistiskt stöter på i drift — visas som ett kort, icke-blockerande
    // meddelande i formuläret (se useCompanyLookup.js), aldrig ett krasch.
    if (apiResponse.status === 402) {
      res.status(402).json({ error: 'Företagsuppslaget är slut för den här månaden. Fyll i uppgifterna manuellt.' });
      return;
    }
    if (apiResponse.status === 429) {
      res.status(429).json({ error: 'För många uppslag mot företagsregistret just nu. Försök igen om en stund.' });
      return;
    }
    console.error('FöretagsAPI-fel:', apiResponse.status, data);
    res.status(502).json({ error: 'Kunde inte slå upp företaget just nu.' });
    return;
  }

  const companies = Array.isArray(data?.companies) ? data.companies.map(toCompanySummary) : [];
  res.status(200).json({ companies });
}

// Användar-id ur inloggningstoken, bara för att räkna anrop (själva
// behörigheten kontrolleras med requireAuthedUser). Faller tillbaka på
// tokenet om det inte går att läsa.
function tokenSubject(token) {
  try {
    const payload = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'));
    return payload?.sub || token;
  } catch {
    return token;
  }
}

async function handler(req, res) {
  applySecurityHeaders(res);
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  // Inloggade anrop (hämta och spara delade företag) räknas per inloggning
  // med en hög gräns: en revisor som arbetar sparar ett anrop per ändrat
  // fält, och flera på samma kontor delar IP-adress. Med 60 per IP slog
  // spärren till mitt i arbetet och gav Kunde inte hämta företaget.
  // Anrop utan inloggning (företagsuppslaget) har kvar gränsen per IP.
  const authHeader = String(req.headers?.authorization || '');
  const rateOk = authHeader.startsWith('Bearer ')
    ? await checkRateLimit(req, res, { key: 'company-access-user', max: 1500, identifier: tokenSubject(authHeader.slice(7)) })
    : await checkRateLimit(req, res, { key: 'company-access', max: 60 });
  if (!rateOk) return;

  // OBS: ingen BotID-koll här längre (till skillnad från main.jsx:s
  // filkommentar, som är föråldrad på den punkten — se rättningen i den
  // filen). api/company-access.js POST är MEDVETET borttagen ur
  // initBotId-listan i main.jsx (den fixen för "hängde permanent") — utan
  // en matchande client-registrering skickar botid/client ALDRIG
  // x-is-human-headern för det här anropet (se dess källa:
  // node_modules/botid/dist/client/core/index.js, `d==null||!l` faller
  // igenom till ett helt orört fetch-anrop). Ett checkBotId()-anrop här
  // trodde vi tidigare bara "larmade i loggen och fail-öppnade" (se
  // _botid.js) — men det gäller bara när checkBotId() KASTAR ett fel.
  // Utan headern klassificerar Vercels riktiga bot-tjänst själva anropet
  // och kan (verifierat i produktion — det här var buggen bakom "Åtkomst
  // nekad" / sökningen funkar inte) landa i isBot:true för helt vanliga
  // användare, ingen kastad exception att fånga. Skyddet den här filens
  // egen kommentar redan pekade på (rate limit ovan för lookup-grenen,
  // requireAuthedUser + loadMemberCompany + role==='editor' för
  // fältsparningen) är det faktiska försvaret — BotID var bara ett extra
  // lager som numera inte kan fungera för den här filen.
  let postBody = null;
  if (req.method === 'POST') {
    // Body läses av här (en gång — req är en ström, kan inte parsas
    // två gånger) EFTERSOM lookup-grenen nedan måste kunna svara INNAN
    // requireAuthedUser körs. Sparas i postBody och återanvänds istället
    // för att parsas igen längre ner för den vanliga company_id/field/
    // value-grenen.
    postBody = await parseJsonBody(req);

    if (postBody?.action === 'lookup') {
      // Egen, striktare bucket än de 60/15 min ovan (som redan kört och
      // godkänt anropet) — FöretagsAPI-nyckeln har en ändlig månadskvot,
      // detta är bara ett golv mot en enskild klient som spammar en varm
      // instans, inte ett riktigt globalt kredit-tak (kräver delad
      // datastore, se _rateLimit.js:s egen kommentar om samma begränsning).
      if (!(await checkRateLimit(req, res, { key: 'company-lookup', max: 20 }))) return;
      try {
        await handleCompanyLookup(postBody, res);
      } catch (error) {
        console.error('company-access lookup error:', error);
        res.status(500).json({ error: error?.message || 'Kunde inte slå upp företaget.' });
      }
      return;
    }
  }

  // Allt annat (GET-hämtning + POST-fältsparning) kräver fortfarande en
  // inloggad, bevisad ägare/medlem — oförändrat, se filkommentaren ovan.
  const user = await requireAuthedUser(req, res);
  if (!user) return;

  try {
    // GET ?list=1: bara namn och uppgifter för varje företag jag är inbjuden
    // till, i ett anrop. En redovisningskonsult med många kunder ska inte
    // behöva ladda ned alla kunders bokföring vid inloggningen. Hela
    // företaget hämtas först när det öppnas (GET ?company_id=X nedan).
    if (req.method === 'GET' && req.query?.list) {
      const url = process.env.VITE_SUPABASE_URL;
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!url || !key) {
        res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY saknas.' });
        return;
      }
      const admin = createClient(url, key);
      const { data: memberships, error } = await admin
        .from('company_members')
        .select('company_id, owner_user_id, role, page_access')
        .eq('member_user_id', user.id)
        .eq('status', 'active');
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      const owners = [...new Set((memberships || []).map(m => m.owner_user_id))];
      const ownerState = new Map();
      const ownerPaid = new Map();
      // Ägarens nivå (full/read/locked, 2026-11-27): 'read' = läsläge efter
      // misslyckad betalning, medlemmen får se men inte ändra.
      const ownerAccess = new Map();
      // Alla ägares rader i en fråga, inte en per ägare (N+1). Bara
      // companies-delen av state, inte resten av raden.
      if (owners.length) {
        const { data: rows, error: rowsError } = await admin.from('user_data').select('user_id, companies:state->companies').in('user_id', owners);
        if (rowsError) {
          res.status(500).json({ error: rowsError.message });
          return;
        }
        for (const row of rows || []) ownerState.set(row.user_id, row.companies || {});
        // Ägare i tabelläget: ur tabellerna, bara företagsuppgifterna (_companyStore.js).
        for (const ownerId of await tablesModeIds(admin, owners)) {
          ownerState.set(ownerId, (await readOwnerCompanies(admin, ownerId, { kinds: [] })).companies);
        }
      }
      await Promise.all(owners.map(async (ownerId) => {
        const level = await paidAccessLevel(admin, ownerId);
        ownerAccess.set(ownerId, level);
        ownerPaid.set(ownerId, level === 'full');
      }));
      const plans = await ownerPlans(admin, owners);
      const companies = (memberships || []).map((m) => {
        const entry = findCompanyEntry(ownerState.get(m.owner_user_id), m.company_id);
        if (!entry?.data) return null;
        return {
          company_id: m.company_id,
          owner_user_id: m.owner_user_id,
          company: redactCompany(entry.data.company || {}),
          role: m.role,
          pageAccess: m.page_access || null,
          ownerPaid: ownerPaid.get(m.owner_user_id) !== false,
          ownerAccess: ownerAccess.get(m.owner_user_id) || 'full',
          ownerPlan: ownerPlanFor(plans, m.owner_user_id, m.company_id),
          ownerPlanCreatedAt: ownerPlanCreatedAtFor(plans, m.owner_user_id, m.company_id),
        };
      }).filter(Boolean);
      res.status(200).json({ companies });
      return;
    }

    if (req.method === 'GET') {
      const companyId = req.query?.company_id;
      if (!companyId) {
        res.status(400).json({ error: 'company_id krävs.' });
        return;
      }
      const member = await loadMemberCompany(user.id, companyId, res);
      if (!member) return;
      // Betalar ägaren? Annars låser appen företaget för medlemmen direkt, i
      // stället för att låta hen redigera och sedan få sparfel (databasen
      // stoppar skrivningar när ägaren inte betalar, se has_paid_access).
      // Kan det inte avgöras räknas ägaren som betalande (hasPaidAccess).
      const url = process.env.VITE_SUPABASE_URL;
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      const ownerAccess = url && key ? await paidAccessLevel(createClient(url, key), member.ownerUserId) : 'full';
      const ownerPaid = ownerAccess === 'full';
      const ownerRows = url && key ? await ownerPlans(createClient(url, key), [member.ownerUserId]) : [];
      const ownerPlan = ownerPlanFor(ownerRows, member.ownerUserId, companyId);
      const ownerPlanCreatedAt = ownerPlanCreatedAtFor(ownerRows, member.ownerUserId, companyId);
      // Stora företag (flera års bokföring) kan bli större än Vercels gräns
      // för svar (4,5 MB). Över 1 MB skickas svaret komprimerat; webbläsaren
      // packar upp det själv.
      const body = JSON.stringify({ company: memberCompanyView(member.companyData, member.pageAccess, member.role), role: member.role, pageAccess: member.pageAccess || null, ownerPaid, ownerAccess, ownerPlan, ownerPlanCreatedAt });
      const acceptsGzip = /gzip/.test(String(req.headers?.['accept-encoding'] || ''));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (acceptsGzip && body.length > 1024 * 1024) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.status(200).send(gzipSync(body));
      } else {
        res.status(200).send(body);
      }
      return;
    }

    // POST — Signerade URL:er för privata filer (bokix-uploads).
    // Även utgångna prenumerationer har laglig rätt att läsa sina sparade filer (7 år).
    if (postBody?.action === 'signed_url') {
      const { path } = postBody;
      // Bara den privata underlagsbucketen. Arkivet (bokix-arkiv) och andra
      // buckets har egna regler och ska aldrig kunna signeras härifrån.
      const bucket = 'bokix-uploads';
      if (postBody.bucket && postBody.bucket !== bucket) {
        res.status(400).json({ error: 'Ogiltig bucket.' });
        return;
      }
      if (!path || typeof path !== 'string' || path.includes('..') || path.startsWith('/')) {
        res.status(400).json({ error: 'Ogiltig sökväg.' });
        return;
      }
      const supabaseUrl = process.env.VITE_SUPABASE_URL;
      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!supabaseUrl || !serviceRoleKey) {
        res.status(503).json({ error: 'Lagring är inte konfigurerad på servern.' });
        return;
      }
      const admin = createClient(supabaseUrl, serviceRoleKey);

      // Bevilja bara egend fil eller en fil som hör till ett verifierat företag.
      // Betalstatus eller gratiskonto ger inte generell lagringsbehörighet.
      const isAllowed = path.split('/')[0] === user.id || await canReadCompanyFile(admin, user.id, path);
      if (!isAllowed) {
        res.status(403).json({ error: 'Åtkomst nekad till denna fil.' });
        return;
      }
      const { data, error } = await admin.storage.from(bucket).createSignedUrl(path, 3600);
      if (error) {
        res.status(500).json({ error: error.message });
        return;
      }
      res.status(200).json({ signedUrl: data.signedUrl });
      return;
    }

    // POST (fältsparning) — postBody parsades redan ovan. Betalkontrollen
    // görs längre ner, när vi vet om anroparen är ägaren (egen prenumeration)
    // eller en inbjuden medlem (ägarens prenumeration).
    // patch = { upsert, remove }: bara de ändrade posterna i en lista (se
    // makeRecordPatch i src/utils/stateMerge.js), läggs på serverns lista nedan.
    const { company_id: companyId, field, base, patch, registry_sync: registrySync } = postBody || {};
    let { value } = postBody || {};
    const isPatch = patch && Array.isArray(patch.upsert) && Array.isArray(patch.remove);
    if (!companyId || !field || (value === undefined && !isPatch && !registrySync)) {
      res.status(400).json({ error: 'company_id, field och value krävs.' });
      return;
    }
    if (!WRITABLE_FIELDS.has(field)) {
      res.status(400).json({ error: `Ogiltigt fält: ${field}` });
      return;
    }

    const supabaseUrl = process.env.VITE_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    // Ägar-snabbväg, provas FÖRE loadMemberCompany: den funktionen letar
    // bara i company_members, dit ägaren själv aldrig läggs (se filens
    // kommentar högst upp — ägaren har sin egen rad i user_data direkt,
    // ingen medlemskapsrad att slå upp). Ägaren sparar annars ALLTID
    // direkt via klientens egen supabase.from('user_data')-anrop
    // (App.jsx:s updateCompanyField) — förutom just 'company'-fältet, som
    // Settings.jsx skickar hit istället EFTERSOM namn/org.nummer-låset
    // (se nedan) måste kunna verifieras server-side, vilket ett rent
    // klient-anrop aldrig kan.
    let ownerUserId = null;
    let ownerCompanyData = null;
    let registryResult = null;
    // Företagets nuvarande innehåll (ägarens eller medlemmens uppslag).
    let currentCompanyData = null;
    // Nyckeln där företaget faktiskt ligger i ägarens state, som kan skilja
    // sig från det id klienten skickar (se findCompanyEntry i _auth.js).
    // set_company_field skriver bara till en befintlig nyckel.
    let companyKey = companyId;
    {
      // Ur tabellerna för konton i tabelläget, annars blobben (_companyStore.js).
      let existing;
      try {
        existing = await readOwnerCompany(admin, user.id, companyId);
      } catch (ownRowError) {
        res.status(500).json({ error: ownRowError.message });
        return;
      }
      if (existing) { ownerUserId = user.id; ownerCompanyData = existing.data; currentCompanyData = existing.data; companyKey = existing.key; }
    }

    if (ownerUserId) {
      if (!await requireActiveSubscription(user, res)) return;
      // Företagsuppgifterna ligger under .company i företagets post; låsen här
      // läste tidigare ett plan fält som aldrig finns och slog därför aldrig
      // till. Skyddet för kopplingarna jämförde mot samma fel objekt och tog
      // bort Stripe- och Zettle-kopplingarna vid varje sparning.
      const currentCompany = ownerCompanyData?.company;
      // "Uppdatera från Bolagsverket": servern hämtar uppgifterna själv.
      if (field === 'company' && registrySync) {
        try {
          registryResult = await registryPatch(currentCompany);
        } catch (registryError) {
          console.warn('Bolagsverket-uppdateringen misslyckades:', registryError?.message);
        }
        if (!registryResult) {
          res.status(200).json({ ok: true, synced: false });
          return;
        }
        value = { ...currentCompany, ...registryResult.fields };
      } else if (field === 'company') {
        // Namnet och org.numret är företagets identitet i allt appen skickar
        // vidare: fakturor, deklarationer, SIE-exporten. Servern är den
        // riktiga spärren, Settings.jsx:s låsta fält är bara återspeglingen.
        const lockError = companyWriteError(currentCompany, value);
        if (lockError) {
          res.status(403).json({ error: lockError });
          return;
        }
        value = pinRegistryFields(currentCompany, value);
      }
      // Stripe-konto och Zettle-nycklar sätts bara av servern (_memberView.js).
      if (field === 'company') value = keepCompanyId(currentCompany, pinServerConnections(currentCompany, value));
    } else {
      if (registrySync) {
        res.status(403).json({ error: 'Bara ägaren kan uppdatera företagets uppgifter från Bolagsverket.' });
        return;
      }
      const member = await loadMemberCompany(user.id, companyId, res);
      if (!member) return;
      if (member.role !== 'editor') {
        res.status(403).json({ error: 'Din roll (läsare) tillåter inte att spara ändringar. Be ägaren ändra din roll till Kan redigera under Inställningar → Användare.' });
        return;
      }
      if (!await requireOwnerPaidAccess(member.ownerUserId, res)) return;
      // Sidbehörigheter (company_members.page_access): kontrollen som gör
      // dem verkliga. Klienten döljer sidor, men det är HÄR skrivningen
      // faktiskt stoppas — en dold meny är ingen behörighet. Saknas listan
      // (alla inbjudningar gjorda innan behörigheterna fanns) släpps allt
      // igenom precis som förut.
      if (!canWriteField(member.pageAccess, field, member.role)) {
        res.status(403).json({ error: 'Du har inte behörighet till den delen av företaget. Be ägaren ge dig Kan redigera för sidan under Inställningar → Användare.' });
        return;
      }
      ownerUserId = member.ownerUserId;
      companyKey = member.companyKey || companyId;
      currentCompanyData = member.companyData;
      // Inga nya länkar till andras filer (se foreignStoragePaths).
      const visible = memberCompanyView(currentCompanyData, member.pageAccess, member.role);
      if (foreignStoragePaths(isPatch ? patch.upsert : value, visible, user.id).length) {
        res.status(403).json({ error: 'Du kan bara bifoga filer som du själv har laddat upp.' });
        return;
      }
      // Medlemmen skickar med vad fältet var när den senast sparade (base).
      // Har ägaren ändrat samma lista sedan dess slås de ihop post för post
      // i stället för att medlemmens kopia skriver över ägarens nya poster.
      const incoming = value;
      const compute = (companyData) => {
        let v = incoming;
        if (isPatch) v = applyRecordPatch(companyData?.[field], patch);
        else if (base !== undefined) v = mergeField(base, incoming, companyData?.[field]);
        // Företagsuppgifterna: bara medlemmens egna ändringar, aldrig nycklar,
        // kopplingar eller låst namn/org.nr (se api/_memberView.js).
        if (field === 'company') v = pinRegistryFields(companyData?.company, mergeMemberCompanyWrite(companyData?.company, v));
        if (field === 'verifications') v = renumberVerificationCollisions(v, companyData?.verifications);
        return v;
      };
      const written = await writeMemberField(admin, ownerUserId, companyKey, field, compute);
      if (!written) {
        res.status(409).json({ error: 'Företaget ändrades samtidigt. Försök igen.' });
        return;
      }
      res.status(200).json({ ok: true });
      return;
    }
    if (isPatch && value === undefined) value = applyRecordPatch(ownerCompanyData?.[field], patch);

    // set_company_field skriver bara över ett fält som redan finns
    // (jsonb_set med create_missing = false). Ett företag som aldrig haft
    // t.ex. offerter eller AGI-rapporter fick då medlemmens första sparning
    // tyst bortslängd. Saknas fältet skrivs det här i stället, villkorat på
    // updated_at så att en samtidig ändring inte skrivs över.
    if (currentCompanyData && !(field in currentCompanyData)) {
      const written = await addMissingField(admin, ownerUserId, companyKey, field, value);
      if (!written) {
        res.status(409).json({ error: 'Företaget ändrades samtidigt. Försök igen.' });
        return;
      }
      res.status(200).json({ ok: true });
      return;
    }

    const { error: rpcError } = await admin.rpc('set_company_field', {
      p_user_id: ownerUserId,
      p_company_id: companyKey,
      p_field: field,
      p_value: value,
    });
    if (rpcError) {
      res.status(500).json({ error: rpcError.message });
      return;
    }

    res.status(200).json({ ok: true, ...(registryResult ? { synced: true, company: registryResult.fields, changed: registryResult.changed } : {}) });
  } catch (error) {
    console.error('company-access error:', error);
    res.status(500).json({ error: error?.message || 'Kunde inte hämta/spara företagsdata.' });
  }
}

export default withSentry(handler, '/api/company-access');
