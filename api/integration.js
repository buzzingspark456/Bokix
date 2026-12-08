// /api/integration — Egen koppling (2026-12-05).
//
// Två sätt att anropa:
//  1. Kundens eget system skickar dagens försäljning:
//       POST /api/integration
//       Authorization: Bearer bx_live_...
//       { "id", "date", "sales": [...], "payments": [...] } eller { "days": [...] }
//     Formatet står i api/_customIntegration.js. Raderna hamnar i
//     onslip_ledger_events (source = 'custom') och godkänns i Bank. Inget
//     bokförs automatiskt.
//  2. Inloggad ägare eller redigerare hanterar kopplingarna: { company_id, action }
//       Flera kopplingar per företag sedan 2026-12-06 (en per system).
//       status:     { connected, integrations: [{ id, name, description, active, keyPrefix, createdAt, lastUsedAt }] }
//       create:     { name, description } → ny koppling, svaret har nyckeln EN gång
//       update:     { id, name?, description?, active? }
//       regenerate: { id } → ny nyckel för kopplingen (den gamla slutar gälla direkt)
//       revoke:     { id } → tar bort kopplingen. Det som skickats står kvar i Bank.
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { applySecurityHeaders } from './_security.js';
import { checkRateLimit } from './_rateLimit.js';
import { withSentry } from './_sentry.js';
import { requireAuthedUser, loadOwnedOrMemberCompany, requireOwnerPaidAccess } from './_auth.js';
import { generateKey, hashKey, keyPrefixOf, looksLikeKey, normalizeBody } from './_customIntegration.js';

const COMPANY_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

function adminClient() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key) : null;
}

const MAX_INTEGRATIONS = 20;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cleanText = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) || null;

const publicRow = (row) => ({
  id: row.id,
  name: row.system_name || null,
  description: row.description || null,
  active: row.active !== false,
  keyPrefix: row.key_prefix,
  createdAt: row.created_at,
  lastUsedAt: row.last_used_at || null,
});
const statusOf = (rows) => ({
  connected: rows.some(r => r.active !== false),
  integrations: rows.map(publicRow),
});

async function handleIncoming(req, res, admin, key) {
  if (!looksLikeKey(key)) return res.status(401).json({ error: 'Ogiltig nyckel.' });
  const keyHash = hashKey(key);
  if (!(await checkRateLimit(req, res, { key: 'integration-in', windowMs: 60 * 1000, max: 60, identifier: keyHash.slice(0, 24) }))) return undefined;
  const { data: owner, error } = await admin.from('custom_integration_keys').select('*').eq('key_hash', keyHash).maybeSingle();
  if (error) return res.status(503).json({ error: 'Egen koppling är inte tillgänglig just nu.' });
  if (!owner) return res.status(401).json({ error: 'Nyckeln finns inte eller har tagits bort.' });
  if (owner.active === false) return res.status(403).json({ error: 'Kopplingen är avstängd i Bokix. Slå på den under Inställningar → Kopplingar → Egen koppling.' });
  if (!(await requireOwnerPaidAccess(owner.user_id, res))) return undefined;

  const parsed = normalizeBody(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  const rows = parsed.days.map(d => ({
    user_id: owner.user_id,
    company_id: owner.company_id,
    source: 'custom',
    // Kontot ingår i nyckeln: två konton med samma företags-id ska aldrig
    // kunna tränga undan varandras dagsavslut (onslip_key var unik i hela tabellen fram till 2026-12-08, nu per konto och företag).
    // Kopplingar skapade efter 2026-12-06 har event_scope, så att två system i
    // samma företag kan använda samma id. Den första nyckeln behåller formatet.
    onslip_key: `custom:${owner.user_id}:${owner.company_id}:${owner.event_scope ? `${owner.event_scope}:` : ''}${d.id}`,
    till_name: d.system || owner.system_name || null,
    report_id: d.id,
    report_date: d.date,
    total: d.total,
    summary: d.summary,
  }));
  const { data: inserted, error: insertError } = await admin.from('onslip_ledger_events')
    .upsert(rows, { onConflict: 'user_id,company_id,onslip_key', ignoreDuplicates: true })
    .select('id');
  if (insertError) return res.status(500).json({ error: 'Kunde inte spara dagsavsluten.' });
  await admin.from('custom_integration_keys').update({ last_used_at: new Date().toISOString() }).eq('id', owner.id);
  const added = inserted?.length || 0;
  return res.status(200).json({ received: rows.length, added, skipped: rows.length - added });
}

async function handler(req, res) {
  applySecurityHeaders(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const admin = adminClient();
  if (!admin) return res.status(503).json({ error: 'Egen koppling är inte tillgänglig just nu.' });

  const auth = String(req.headers['authorization'] || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (bearer.startsWith('bx_')) return handleIncoming(req, res, admin, bearer);

  const user = await requireAuthedUser(req, res);
  if (!user) return undefined;
  const { company_id: companyId, action } = req.body || {};
  if (!COMPANY_ID_RE.test(String(companyId || ''))) return res.status(400).json({ error: 'company_id krävs.' });
  if (!['status', 'create', 'update', 'regenerate', 'revoke'].includes(action)) return res.status(400).json({ error: 'Okänd åtgärd.' });
  const integrationId = req.body?.id;
  if (['update', 'regenerate', 'revoke'].includes(action) && !UUID_RE.test(String(integrationId || ''))) return res.status(400).json({ error: 'id krävs.' });

  const owned = await loadOwnedOrMemberCompany(user.id, companyId, res, { requireEditor: action !== 'status' });
  if (!owned) return undefined;
  const ownerUserId = owned.ownerUserId;
  // Alla uppslag avgränsas till ägaren och företaget: ett id från ett annat
  // företag träffar aldrig något.
  const scoped = (q) => q.eq('user_id', ownerUserId).eq('company_id', companyId);
  const loadRows = async () => {
    const { data, error } = await scoped(admin.from('custom_integration_keys').select('*')).order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  };
  const reply = async (extra = {}) => res.status(200).json({ ...statusOf(await loadRows()), ...extra });

  if (action === 'status') {
    try { return await reply(); } catch { return res.status(200).json({ connected: false, integrations: [] }); }
  }
  if (action === 'revoke') {
    const { error } = await scoped(admin.from('custom_integration_keys').delete()).eq('id', integrationId);
    if (error) return res.status(500).json({ error: 'Kunde inte ta bort kopplingen.' });
    return reply();
  }
  if (action === 'update') {
    const patch = {};
    if ('name' in req.body) patch.system_name = cleanText(req.body.name, 60);
    if ('description' in req.body) patch.description = cleanText(req.body.description, 300);
    if ('active' in req.body) patch.active = req.body.active === true;
    if (!Object.keys(patch).length) return res.status(400).json({ error: 'Inget att ändra.' });
    const { data, error } = await scoped(admin.from('custom_integration_keys').update(patch)).eq('id', integrationId).select('id');
    if (error) return res.status(500).json({ error: 'Kunde inte spara kopplingen.' });
    if (!data?.length) return res.status(404).json({ error: 'Kopplingen finns inte.' });
    return reply();
  }

  // create och regenerate ger en ny nyckel.
  if (!(await requireOwnerPaidAccess(ownerUserId, res))) return undefined;
  if (!(await checkRateLimit(req, res, { key: 'integration-create', max: 10, identifier: user.id }))) return undefined;
  const key = generateKey();
  const keyFields = { key_hash: hashKey(key), key_prefix: keyPrefixOf(key) };

  if (action === 'regenerate') {
    const { data, error } = await scoped(admin.from('custom_integration_keys').update({ ...keyFields, last_used_at: null })).eq('id', integrationId).select('id');
    if (error) return res.status(500).json({ error: 'Kunde inte skapa en ny nyckel.' });
    if (!data?.length) return res.status(404).json({ error: 'Kopplingen finns inte.' });
    return reply({ key, keyFor: integrationId });
  }

  let existing;
  try { existing = await loadRows(); } catch { return res.status(500).json({ error: 'Kunde inte läsa kopplingarna.' }); }
  if (existing.length >= MAX_INTEGRATIONS) return res.status(400).json({ error: `Högst ${MAX_INTEGRATIONS} egna kopplingar per företag.` });
  const id = crypto.randomUUID();
  const row = {
    id,
    user_id: ownerUserId,
    company_id: companyId,
    ...keyFields,
    system_name: cleanText(req.body?.name ?? req.body?.system_name, 60),
    description: cleanText(req.body?.description, 300),
    active: true,
    event_scope: id,
    created_at: new Date().toISOString(),
    last_used_at: null,
  };
  const { error } = await admin.from('custom_integration_keys').insert(row);
  if (error) return res.status(500).json({ error: 'Kunde inte skapa kopplingen.' });
  return reply({ key, keyFor: id });
}

export default withSentry(handler, '/api/integration');
