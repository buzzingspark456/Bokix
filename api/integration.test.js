import { describe, it, expect, vi, beforeEach } from 'vitest';

// Egna kopplingar (2026-12-06): flera nycklar per företag, på/av, ny nyckel,
// och att ett id från ett annat företag aldrig träffar något.

const tables = { custom_integration_keys: [], onslip_ledger_events: [] };
let authedUserId = 'u1';
// Vilka företag användaren får hantera: { [companyId]: ownerUserId }.
let access = { c1: 'u1' };

function builder(table) {
  let rows = () => tables[table];
  const filters = [];
  let op = 'select';
  let payload = null;
  let upsertOpts = null;
  let wantRows = false;
  const matches = (r) => filters.every(([k, v]) => r[k] === v);
  const run = () => {
    if (op === 'select') return { data: rows().filter(matches), error: null };
    if (op === 'update') {
      const hit = rows().filter(matches);
      hit.forEach(r => Object.assign(r, payload));
      return { data: wantRows ? hit.map(r => ({ id: r.id })) : null, error: null };
    }
    if (op === 'delete') {
      tables[table] = rows().filter(r => !matches(r));
      return { data: null, error: null };
    }
    if (op === 'insert') {
      tables[table].push(...[].concat(payload));
      return { data: null, error: null };
    }
    if (op === 'upsert') {
      const added = [];
      for (const r of [].concat(payload)) {
        if (upsertOpts?.ignoreDuplicates && tables[table].some(x => upsertOpts.onConflict.split(',').every(c => x[c] === r[c]))) continue;
        const row = { id: `e${tables[table].length + 1}`, ...r };
        tables[table].push(row);
        added.push({ id: row.id });
      }
      return { data: added, error: null };
    }
    return { data: null, error: null };
  };
  const q = {
    select: () => { if (op === 'select') op = 'select'; else wantRows = true; return q; },
    update: (p) => { op = 'update'; payload = p; return q; },
    delete: () => { op = 'delete'; return q; },
    insert: (p) => { op = 'insert'; payload = p; return q; },
    upsert: (p, o) => { op = 'upsert'; payload = p; upsertOpts = o; return q; },
    eq: (k, v) => { filters.push([k, v]); return q; },
    order: () => q,
    maybeSingle: async () => { const r = run(); return { data: r.data?.[0] || null, error: null }; },
    then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
  };
  return q;
}

vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ from: (t) => builder(t) }) }));
vi.mock('./_security.js', () => ({ applySecurityHeaders: () => {} }));
vi.mock('./_sentry.js', () => ({ withSentry: (h) => h }));
vi.mock('./_rateLimit.js', () => ({ checkRateLimit: async () => true }));
vi.mock('./_auth.js', () => ({
  requireAuthedUser: async () => ({ id: authedUserId }),
  requireOwnerPaidAccess: async () => true,
  loadOwnedOrMemberCompany: async (userId, companyId, res) => {
    if (!access[companyId]) { res.status(403).json({ error: 'nej' }); return null; }
    return { ownerUserId: access[companyId], role: 'owner' };
  },
}));

const { default: handler } = await import('./integration.js');

function call(body, headers = {}) {
  const res = { statusCode: 0, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  return handler({ method: 'POST', headers, body }, res).then(() => res);
}
const manage = (action, extra = {}, companyId = 'c1') => call({ company_id: companyId, action, ...extra });
const day = (id, amount = 100) => ({ id, date: new Date().toISOString().slice(0, 10), sales: [{ rate: 25, amount }], payments: [{ method: 'card', amount }] });
const send = (key, body) => call(body, { authorization: `Bearer ${key}` });

beforeEach(() => {
  tables.custom_integration_keys = [];
  tables.onslip_ledger_events = [];
  authedUserId = 'u1';
  access = { c1: 'u1' };
  process.env.VITE_SUPABASE_URL = 'https://x.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 's';
});

describe('egna kopplingar', () => {
  it('flera kopplingar per företag, var och en med egen nyckel', async () => {
    const a = await manage('create', { name: 'Kassa', description: 'Butiken' });
    const b = await manage('create', { name: 'Webbshop' });
    expect(a.body.key).toMatch(/^bx_live_/);
    expect(b.body.integrations.map(i => i.name)).toEqual(['Kassa', 'Webbshop']);
    expect(b.body.integrations[0].description).toBe('Butiken');
    expect(JSON.stringify(b.body.integrations)).not.toContain(a.body.key);
    // Samma id från två system tränger inte undan varandra.
    expect((await send(a.body.key, day('2026-12-05'))).body.added).toBe(1);
    expect((await send(b.body.key, day('2026-12-05'))).body.added).toBe(1);
    expect((await send(a.body.key, day('2026-12-05'))).body.added).toBe(0);
  });

  it('en avstängd koppling tar inte emot något', async () => {
    const a = await manage('create', { name: 'Kassa' });
    const id = a.body.keyFor;
    await manage('update', { id, active: false });
    const r = await send(a.body.key, day('d1'));
    expect(r.statusCode).toBe(403);
    expect(tables.onslip_ledger_events).toHaveLength(0);
    await manage('update', { id, active: true });
    expect((await send(a.body.key, day('d1'))).statusCode).toBe(200);
  });

  it('ny nyckel: den gamla slutar gälla direkt', async () => {
    const a = await manage('create', { name: 'Kassa' });
    const r = await manage('regenerate', { id: a.body.keyFor });
    expect(r.body.key).not.toBe(a.body.key);
    expect((await send(a.body.key, day('d1'))).statusCode).toBe(401);
    expect((await send(r.body.key, day('d1'))).statusCode).toBe(200);
  });

  it('ett id från ett annat företag går inte att ändra, förnya eller ta bort', async () => {
    access = { c1: 'u1', c2: 'u2' };
    authedUserId = 'u2';
    const other = await manage('create', { name: 'Andras kassa' }, 'c2');
    authedUserId = 'u1';
    const id = other.body.keyFor;
    expect((await manage('update', { id, active: false })).statusCode).toBe(404);
    expect((await manage('regenerate', { id })).statusCode).toBe(404);
    await manage('revoke', { id });
    expect(tables.custom_integration_keys.find(r => r.id === id)?.active).toBe(true);
    expect((await send(other.body.key, day('d1'))).statusCode).toBe(200);
  });

  it('den första nyckeln (före 2026-12-06) behåller formatet, så omskickade dagar inte dubbleras', async () => {
    tables.custom_integration_keys.push({ id: '00000000-0000-4000-8000-000000000001', user_id: 'u1', company_id: 'c1', key_hash: 'h', key_prefix: 'bx_live_xxxx', system_name: 'Gammal', active: true, event_scope: null });
    tables.onslip_ledger_events.push({ id: 'old', user_id: 'u1', company_id: 'c1', onslip_key: 'custom:u1:c1:2026-12-01' });
    const { hashKey } = await import('./_customIntegration.js');
    const key = 'bx_live_' + 'a'.repeat(32);
    tables.custom_integration_keys[0].key_hash = hashKey(key);
    expect((await send(key, day('2026-12-01'))).body.added).toBe(0);
  });

  it('text rensas och längden begränsas', async () => {
    const r = await manage('create', { name: 'Ka\u0000ssa' + 'x'.repeat(100), description: 'y'.repeat(500) });
    expect(r.body.integrations[0].name).toHaveLength(60);
    expect(r.body.integrations[0].name).not.toContain('\u0000');
    expect(r.body.integrations[0].description).toHaveLength(300);
  });
});
