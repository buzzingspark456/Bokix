// Demokonto i TESTPROJEKTET (bokix-test), aldrig produktionen.
// Kör: npx jiti scripts/demo-konto.mjs
// Skapar demo@example.invalid med demoföretagets data (landingDemoData.js),
// provperiod och tabelläge, så att hela appen kan provas lokalt
// (npx vite, sedan http://localhost:5199/?app=1). Kör igen = data återställs.
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { createDemoSeed } from '../src/utils/landingDemoData.js';

const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).map(l => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map(m => [m[1], m[2].replace(/^"|"$/g, '')]));
const URL_ = env.VITE_SUPABASE_URL, ANON = env.VITE_SUPABASE_ANON_KEY, SERVICE = env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || URL_.includes('geiaqplbaxizlmxxngfl')) throw new Error('.env pekar inte på testprojektet. Avbryter.');

const EMAIL = 'demo@example.invalid';
const PASSWORD = `Demo-${crypto.randomBytes(4).toString('hex')}`;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
let user = list.users.find(u => u.email === EMAIL);
if (user) {
  const upd = await admin.auth.admin.updateUserById(user.id, { password: PASSWORD });
  if (upd.error) throw upd.error;
  // Gammal data bort, så att demon börjar om.
  await admin.from('companies').delete().eq('owner_user_id', user.id);
} else {
  const created = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { first_name: 'Demo' } });
  if (created.error) throw created.error;
  user = created.data.user;
}
const ud = await admin.from('user_data').upsert({ user_id: user.id, state: {}, onboarding_completed: true }, { onConflict: 'user_id' });
if (ud.error) throw new Error(`user_data: ${ud.error.message}`);
const sm = await admin.from('storage_modes').upsert({ user_id: user.id, mode: 'tables_only' });
if (sm.error) throw new Error(`storage_modes: ${sm.error.message}`);
const { data: subs } = await admin.from('subscriptions').select('id').eq('user_id', user.id).limit(1);
if (!subs?.length) {
  const ins = await admin.from('subscriptions').insert({ user_id: user.id, status: 'trialing', plan: process.env.PLAN || 'employer_monthly' });
  if (ins.error) throw new Error(`provperiod: ${ins.error.message}`);
}

const c = createClient(URL_, ANON, { auth: { persistSession: false } });
const signIn = await c.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
if (signIn.error) throw signIn.error;
const seed = JSON.parse(JSON.stringify(createDemoSeed()));
const key = seed.company?.id || 'demo';
const res = await c.rpc('save_company_changes', { p_ops: [{ op: 'set', path: ['companies', key], value: seed }, { op: 'set', path: ['activeCompanyId'], value: key }], p_expected: {} });
if (res.error) throw new Error(`företaget: ${res.error.message}`);
if (!res.data?.ok) throw new Error(`företaget: ${JSON.stringify(res.data).slice(0, 300)}`);
console.log(`Klart. Logga in på http://localhost:5199/?app=1\n  e-post:   ${EMAIL}\n  lösenord: ${PASSWORD}`);
