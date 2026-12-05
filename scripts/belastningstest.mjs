// Belastningstest mot TESTPROJEKTET (bokix-test), aldrig produktionen.
// Kör: node scripts/belastningstest.mjs [företag=50] [omgångar=5]
// Skapar testkonton (loadtest-<n>@example.invalid) med var sitt företag och
// 300 verifikationer, och låter sedan alla samtidigt göra det appen gör mest:
// läsa företagen (load_companies) och spara en ny verifikation
// (save_company_changes), inloggade, så att RLS räknas. Skriver p50/p95/p99
// och fel. STADA=1 tar bort testkontona efteråt.
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';

const PROD_REF = 'geiaqplbaxizlmxxngfl';
const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).map(l => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map(m => [m[1], m[2].replace(/^"|"$/g, '')]));
const URL_ = env.TEST_SUPABASE_URL;
const ANON = env.TEST_SUPABASE_ANON_KEY;
const SERVICE = env.TEST_SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !ANON || !SERVICE) throw new Error('TEST_SUPABASE_* saknas i .env');
if (URL_.includes(PROD_REF)) throw new Error('Det här är produktionen. Avbryter.');

const N = Number(process.argv[2] || 50);
const ROUNDS = Number(process.argv[3] || 5);
const PASSWORD = `Last-${env.TEST_LOGIN_PASSWORD || 'x'}-9!`;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const SESSION_FILE = 'test-results/loadtest-sessions.json';
const SESSIONS = fs.existsSync(SESSION_FILE) ? JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8')) : {};

const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))] : 0; };
const report = (name, ms, errors) => console.log(`${name.padEnd(22)} n=${String(ms.length).padStart(5)}  p50 ${pct(ms, 50)} ms  p95 ${pct(ms, 95)} ms  p99 ${pct(ms, 99)} ms  fel ${errors}`);

function verification(i) {
  return { id: `lt-v-${i}-${Math.random().toString(36).slice(2, 8)}`, series: 'A', number: i, date: '2026-11-15', description: `Försäljning ${i}`,
    rows: [{ account: '1930', debet: '1250.00', kredit: '0' }, { account: '3001', debet: '0', kredit: '1000.00' }, { account: '2611', debet: '0', kredit: '250.00' }] };
}

// Nya försök vid nätverksfel och gränser (Supabase auth).
async function retry(fn) {
  for (let attempt = 0; ; attempt++) {
    const res = await fn().catch(e => ({ error: e }));
    const st = res?.error?.status;
    if (!res?.error || (st !== 0 && st !== 429 && st !== undefined) || attempt >= 40) return res;
    await new Promise(r => setTimeout(r, st === 429 ? 30000 : 2000));
  }
}

async function clientFor(i) {
  const email = `loadtest-${i}@example.invalid`;
  const c = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  // Sessionerna sparas och återanvänds: Supabase begränsar inloggningar per IP.
  const cached = SESSIONS[email];
  let ok = false;
  if (cached && cached.expires_at * 1000 > Date.now() + 10 * 60 * 1000) {
    const { error } = await c.auth.setSession({ access_token: cached.access_token, refresh_token: cached.refresh_token });
    ok = !error;
  }
  if (!ok) {
    const created = await retry(() => admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { first_name: 'Last' } }));
    if (created.error && !/already/i.test(created.error.message)) throw created.error;
    const link = await retry(() => admin.auth.admin.generateLink({ type: 'magiclink', email }));
    if (link.error) throw link.error;
    let res;
    for (let attempt = 0; attempt < 40; attempt++) {
      res = await c.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: 'magiclink' });
      if (res.error?.status !== 429) break;
      await new Promise(r => setTimeout(r, 30000));
      const again = await admin.auth.admin.generateLink({ type: 'magiclink', email });
      if (again.error) throw again.error;
      link.data = again.data;
    }
    if (res.error) throw res.error;
    SESSIONS[email] = res.data.session;
    fs.mkdirSync('test-results', { recursive: true });
    fs.writeFileSync(SESSION_FILE, JSON.stringify(SESSIONS));
  }
  // Nya konton läser och sparar bara i tabellerna (steg 4d).
  const { data: { user: me } } = await c.auth.getUser();
  const ud = await admin.from('user_data').upsert({ user_id: me.id, state: {}, onboarding_completed: true }, { onConflict: 'user_id' });
  if (ud.error) throw new Error(`user_data: ${ud.error.message}`);
  const mode = await admin.from('storage_modes').upsert({ user_id: me.id, mode: 'tables_only' });
  if (mode.error) throw new Error(`tabelläge: ${mode.error.message}`);
  // Betalspärren gäller även här: en provperiod för testkontot.
  const { data: { user } } = await c.auth.getUser();
  const { data: subs } = await admin.from('subscriptions').select('id').eq('user_id', user.id).limit(1);
  if (!subs?.length) {
    const ins = await admin.from('subscriptions').insert({ user_id: user.id, status: 'trialing', plan: 'solo_monthly' });
    if (ins.error) throw new Error(`provperiod: ${ins.error.message}`);
  }
  return c;
}

async function ensureCompany(c, i) {
  const { data, error } = await c.rpc('load_companies');
  if (error) throw new Error(`load_companies: ${error.message}`);
  const keys = Object.keys(data?.companies || {});
  if (keys.length) return keys[0];
  const key = `lt-${i}`;
  const value = { company: { id: key, name: `Lasttest ${i} AB`, orgNr: '559000-0000' }, accounts: [], verifications: Array.from({ length: 300 }, (_, j) => verification(j + 1)) };
  const res = await c.rpc('save_company_changes', { p_ops: [{ op: 'set', path: ['companies', key], value }, { op: 'set', path: ['activeCompanyId'], value: key }], p_expected: {} });
  if (res.error) throw new Error(`skapa företag: ${res.error.message}`);
  if (!res.data?.ok) throw new Error(`skapa företag: ${JSON.stringify(res.data).slice(0, 200)}`);
  return key;
}

console.log(`Testprojekt: ${new URL(URL_).hostname.split('.')[0]}, ${N} företag, ${ROUNDS} omgångar`);
const t0 = Date.now();
const clients = [];
for (let i = 0; i < N; i += 10) {
  const batch = await Promise.all(Array.from({ length: Math.min(10, N - i) }, async (_, j) => {
    const c = await clientFor(i + j);
    return { c, key: await ensureCompany(c, i + j) };
  }));
  clients.push(...batch);
}
fs.mkdirSync('test-results', { recursive: true });
fs.writeFileSync(SESSION_FILE, JSON.stringify(SESSIONS));
console.log(`Konton och företag klara på ${((Date.now() - t0) / 1000).toFixed(1)} s`);

const loadMs = []; const saveMs = []; let loadErr = 0; let saveErr = 0; let conflicts = 0;
const t1 = Date.now();
for (let r = 0; r < ROUNDS; r++) {
  await Promise.all(clients.map(async ({ c, key }, i) => {
    let s = Date.now();
    const { error } = await c.rpc('load_companies');
    if (error) loadErr++; else loadMs.push(Date.now() - s);
    s = Date.now();
    const res = await c.rpc('save_company_changes', { p_ops: [{ op: 'patch', path: ['companies', key, 'verifications'], upsert: [verification(1000 + r * N + i)] }], p_expected: {} });
    if (res.error) { saveErr++; if (saveErr <= 3) console.log('sparfel:', res.error.message); } else if (!res.data?.ok) conflicts++; else saveMs.push(Date.now() - s);
  }));
}
const secs = (Date.now() - t1) / 1000;
report('läsa företagen', loadMs, loadErr);
report('spara verifikation', saveMs, saveErr);
console.log(`krockar ${conflicts}, ${((loadMs.length + saveMs.length) / secs).toFixed(0)} anrop/s under ${secs.toFixed(1)} s`);

if (process.env.STADA) {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data.users.filter(u => /^loadtest-\d+@example\.invalid$/.test(u.email))) await admin.auth.admin.deleteUser(u.id);
  console.log('Testkontona borttagna.');
}
