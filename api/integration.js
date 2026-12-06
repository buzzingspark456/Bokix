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
//  2. Inloggad ägare hanterar nyckeln: { company_id, action }
//       status: { connected, keyPrefix, systemName, createdAt, lastUsedAt }
//       create: ny nyckel (den gamla slutar gälla), svaret har nyckeln EN gång
//       revoke: tar bort nyckeln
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

const statusOf = (row) => (row
  ? { connected: true, keyPrefix: row.key_prefix, systemName: row.system_name || null, createdAt: row.created_at, lastUsedAt: row.last_used_at || null }
  : { connected: false });

async function handleIncoming(req, res, admin, key) {
  if (!looksLikeKey(key)) return res.status(401).json({ error: 'Ogiltig nyckel.' });
  const keyHash = hashKey(key);
  if (!(await checkRateLimit(req, res, { key: 'integration-in', windowMs: 60 * 1000, max: 60, identifier: keyHash.slice(0, 24) }))) return undefined;
  const { data: owner, error } = await admin.from('custom_integration_keys').select('*').eq('key_hash', keyHash).maybeSingle();
  if (error) return res.status(503).json({ error: 'Egen koppling är inte tillgänglig just nu.' });
  if (!owner) return res.status(401).json({ error: 'Nyckeln finns inte eller har tagits bort.' });
  if (!(await requireOwnerPaidAccess(owner.user_id, res))) return undefined;

  const parsed = normalizeBody(req.body);
  if (parsed.error) return res.status(400).json({ error: parsed.error });

  const rows = parsed.days.map(d => ({
    user_id: owner.user_id,
    company_id: owner.company_id,
    source: 'custom',
    // Kontot ingår i nyckeln: två konton med samma företags-id ska aldrig
    // kunna tränga undan varandras dagsavslut (onslip_key är unik i hela tabellen).
    onslip_key: `custom:${owner.user_id}:${owner.company_id}:${d.id}`,
    till_name: d.system || owner.system_name || null,
    report_id: d.id,
    report_date: d.date,
    total: d.total,
    summary: d.summary,
  }));
  const { data: inserted, error: insertError } = await admin.from('onslip_ledger_events')
    .upsert(rows, { onConflict: 'onslip_key', ignoreDuplicates: true })
    .select('id');
  if (insertError) return res.status(500).json({ error: 'Kunde inte spara dagsavsluten.' });
  await admin.from('custom_integration_keys').update({ last_used_at: new Date().toISOString() })
    .eq('user_id', owner.user_id).eq('company_id', owner.company_id);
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
  if (!['status', 'create', 'revoke'].includes(action)) return res.status(400).json({ error: 'Okänd åtgärd.' });

  const owned = await loadOwnedOrMemberCompany(user.id, companyId, res, { requireEditor: action !== 'status' });
  if (!owned) return undefined;
  const ownerUserId = owned.ownerUserId;
  const loadRow = async () => {
    const { data, error } = await admin.from('custom_integration_keys').select('*').eq('user_id', ownerUserId).eq('company_id', companyId).maybeSingle();
    if (error) throw error;
    return data;
  };

  if (action === 'status') {
    try { return res.status(200).json(statusOf(await loadRow())); } catch { return res.status(200).json({ connected: false }); }
  }
  if (action === 'revoke') {
    const { error } = await admin.from('custom_integration_keys').delete().eq('user_id', ownerUserId).eq('company_id', companyId);
    if (error) return res.status(500).json({ error: 'Kunde inte ta bort nyckeln.' });
    return res.status(200).json({ connected: false });
  }

  // create
  if (!(await requireOwnerPaidAccess(ownerUserId, res))) return undefined;
  if (!(await checkRateLimit(req, res, { key: 'integration-create', max: 10, identifier: user.id }))) return undefined;
  const key = generateKey();
  const row = {
    user_id: ownerUserId,
    company_id: companyId,
    key_hash: hashKey(key),
    key_prefix: keyPrefixOf(key),
    system_name: String(req.body?.system_name || '').trim().slice(0, 60) || null,
    created_at: new Date().toISOString(),
    last_used_at: null,
  };
  const { error } = await admin.from('custom_integration_keys').upsert(row, { onConflict: 'user_id,company_id' });
  if (error) return res.status(500).json({ error: 'Kunde inte skapa nyckeln.' });
  return res.status(200).json({ key, ...statusOf(row) });
}

export default withSentry(handler, '/api/integration');
