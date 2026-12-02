// Kvartalets återställningsprov (docs/isms/05-rutiner.md). Läser senaste
// kopian i R2, lägger tillbaka VARJE konto som ett testkonto i bokix-test
// (påhittad e-post, nytt företags-id), läser upp det som det kontot (RLS)
// och jämför med kopian. Avkrypterar alla filer i minnet. Tar alltid bort
// testkontona efteråt, även om något går fel.
//
//   npm run db:prov            senaste kopian
//   npm run db:prov 2026-12-02 en viss natt (eller YYYY-MM-DDTHH)
//
// Skriver bara till projektet i .env och vägrar om det inte är bokix-test.
// R2-nycklarna läses ur .env.produktion.
//
// Ordningen för ett konto i tabelläget: user_data utan blobbens företag,
// storage_modes, companies (utan lockedFiscalYears), company_records, sedan
// låsen. Stripe-konto och Zettle-nycklar
// rensas av guard_company_connections och läggs tillbaka med serverns egna
// funktioner (set_company_stripe_account, set_company_zettle_tokens).
import fs from 'fs';
import { randomUUID, randomBytes } from 'crypto';
import { readBackupConfig, createOffsiteStore, readDatabaseDump, decrypt, unpackJson } from '../api/_offsiteBackup.js';
import { buildCompany } from '../src/utils/companyTables.js';

const TEST_REF = 'ksiurskxebszzm';
const readEnv = (file) => fs.existsSync(file)
  ? Object.fromEntries(fs.readFileSync(file, 'utf8').split(/\r?\n/).map(l => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map(m => [m[1], m[2].replace(/^"|"$/g, '')]))
  : {};
const env = readEnv('.env');
for (const [k, v] of Object.entries(readEnv('.env.produktion'))) if (/^(OFFSITE_S3_|BACKUP_ENCRYPTION_KEY$)/.test(k) && !process.env[k]) process.env[k] = v;
const URL_ = env.VITE_SUPABASE_URL, SR = env.SUPABASE_SERVICE_ROLE_KEY, ANON = env.VITE_SUPABASE_ANON_KEY;
if (!URL_?.includes(TEST_REF)) { console.error('.env pekar inte på bokix-test, avbryter.'); process.exit(1); }

const H = (k, extra = {}) => ({ apikey: k, Authorization: `Bearer ${k}`, 'Content-Type': 'application/json', ...extra });
async function call(method, path, body, extra = {}) {
  const r = await fetch(`${URL_}${path}`, { method, headers: H(SR, { Prefer: 'return=minimal', ...extra }), body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${path.split('?')[0]}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json().catch(() => null);
}
const sorted = x => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
const t0 = Date.now();
const log = s => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)} s] ${s}`);

const config = readBackupConfig();
if (config.missing.length) { console.error(`Saknas: ${config.missing.join(', ')}`); process.exit(1); }
const store = createOffsiteStore(config);
const manifest = await unpackJson(await store.get('manifest.json.gz.enc'), config.key);
const slot = process.argv[2] || manifest.dumps.at(-1);
const dump = await readDatabaseDump(store, config.key, slot);
if (!dump) { console.error(`Ingen kopia för ${slot}.`); process.exit(1); }
log(`kopian ${slot}: ${dump.users.length} konton, ${dump.tables.companies.length} företag, ${dump.tables.company_records.length} poster`);

const created = [];
let identical = 0, differing = 0, records = 0, verifications = 0, unbalanced = 0;
try {
  for (const [i, ud] of dump.tables.user_data.entries()) {
    const mode = dump.tables.storage_modes.find(r => r.user_id === ud.user_id)?.mode || 'blob';
    const comps = dump.tables.companies.filter(c => c.owner_user_id === ud.user_id);
    const email = `prov-${slot.toLowerCase()}-${i}@example.com`, password = randomBytes(18).toString('base64url');
    const user = await call('POST', '/auth/v1/admin/users', { email, password, email_confirm: true });
    created.push(user.id);
    const { id: _id, user_id: _uid, ...row } = ud;
    const ids = new Map(comps.map(c => [c.id, randomUUID()]));

    if (mode === 'blob') {
      await call('POST', '/rest/v1/user_data', { ...row, user_id: user.id });
    } else {
      await call('POST', '/rest/v1/user_data', { ...row, state: { ...row.state, companies: {} }, user_id: user.id });
      await call('POST', '/rest/v1/storage_modes', { user_id: user.id, mode, note: `Återställningsprov ${slot}` });
      for (const comp of comps) {
        // Låsta år läggs på sist: guard_verification_records kastar annars
        // tyst varje bokförd verifikation i ett låst år.
        const { lockedFiscalYears, ...unlocked } = comp.settings || {};
        await call('POST', '/rest/v1/companies', { ...comp, settings: unlocked, id: ids.get(comp.id), owner_user_id: user.id });
        const recs = dump.tables.company_records.filter(r => r.company_id === comp.id);
        for (let j = 0; j < recs.length; j += 200) await call('POST', '/rest/v1/company_records', recs.slice(j, j + 200).map(r => ({ ...r, company_id: ids.get(comp.id) })));
        if (lockedFiscalYears !== undefined) await call('PATCH', `/rest/v1/companies?id=eq.${ids.get(comp.id)}`, { settings: comp.settings });
        const s = comp.settings || {};
        if (s.stripeAccountId) await call('POST', '/rest/v1/rpc/set_company_stripe_account', { p_user_id: user.id, p_company_id: comp.legacy_key, p_stripe_account_id: s.stripeAccountId });
        if (s.zettleAccessToken) await call('POST', '/rest/v1/rpc/set_company_zettle_tokens', { p_user_id: user.id, p_company_id: comp.legacy_key, p_access_token: s.zettleAccessToken, p_refresh_token: s.zettleRefreshToken || null, p_expires_at: s.zettleTokenExpiresAt || null });
      }
    }

    // Läs upp som kontot självt, genom radnivåskyddet.
    const tok = (await (await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: 'POST', headers: H(ANON), body: JSON.stringify({ email, password }) })).json()).access_token;
    const UH = { apikey: ANON, Authorization: `Bearer ${tok}` };
    const get = async (path) => (await fetch(`${URL_}/rest/v1/${path}`, { headers: UH })).json();
    let same = true;
    if (mode === 'blob') {
      same = sorted((await get(`user_data?select=state&user_id=eq.${user.id}`))[0]?.state) === sorted(ud.state);
    } else {
      for (const comp of comps) {
        const nid = ids.get(comp.id);
        const back = (await get(`companies?select=*&id=eq.${nid}`))[0];
        let recs = [];
        for (let from = 0; ; from += 1000) {
          const page = await (await fetch(`${URL_}/rest/v1/company_records?select=*&company_id=eq.${nid}`, { headers: { ...UH, Range: `${from}-${from + 999}` } })).json();
          recs = recs.concat(page);
          if (page.length < 1000) break;
        }
        const orig = dump.tables.company_records.filter(r => r.company_id === comp.id);
        const a = buildCompany(comp, orig.filter(r => !r.deleted_at));
        const b = back && buildCompany(back, recs.filter(r => !r.deleted_at));
        if (!b || recs.length !== orig.length || sorted(a) !== sorted(b)) { same = false; continue; }
        records += recs.length;
        for (const v of b.verifications || []) {
          verifications++;
          if (Math.abs((v.rows || []).reduce((t, x) => t + (+x.debit || 0) - (+x.credit || 0), 0)) > 0.005) unbalanced++;
        }
      }
    }
    same ? identical++ : differing++;
    log(`konto ${i + 1} (${mode}, ${comps.length} företag): ${same ? 'identiskt' : 'AVVIKER'}`);
  }

  let files = 0, missing = 0;
  for (const [id, entry] of Object.entries(manifest.files)) {
    if (entry.missingSince) continue;
    const blob = await store.get(`files/${id}.enc`);
    if (blob) { decrypt(blob, config.key); files++; } else missing++;
  }
  log(`filer: ${files} avkrypterade, ${missing} saknas`);
  console.log(`\nRESULTAT ${slot}: ${identical} identiska, ${differing} avviker. ${records} poster, ${verifications} verifikationer, ${unbalanced} obalanserade.`);
  if (differing || unbalanced || missing) process.exitCode = 1;
} finally {
  // Städa: poster, företag, user_data (storage_modes följer med), konto.
  for (const uid of created) {
    try {
      for (const c of (await call('GET', `/rest/v1/companies?owner_user_id=eq.${uid}&select=id`)) || []) await call('DELETE', `/rest/v1/company_records?company_id=eq.${c.id}`);
      await call('DELETE', `/rest/v1/companies?owner_user_id=eq.${uid}`);
      await call('DELETE', `/rest/v1/storage_modes?user_id=eq.${uid}`);
      await call('DELETE', `/rest/v1/user_data?user_id=eq.${uid}`);
      await call('DELETE', `/auth/v1/admin/users/${uid}`);
    } catch (err) {
      console.error(`Kunde inte städa ${uid}: ${err.message}`);
      process.exitCode = 1;
    }
  }
  log(`${created.length} testkonton borttagna`);
}
