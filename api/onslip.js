// POST /api/onslip { company_id, action } — Onslip-kopplingen (2026-12-03).
//   status:     { connected, realm, companyName, lastSyncedAt, lastError }
//   connect:    { key_id, key } → provar nyckeln mot Onslip, sparar den krypterad
//               och hämtar de senaste 30 dagarnas dagsavslut
//   sync:       hämtar de senaste 30 dagarna igen (dubbletter hoppas över)
//   disconnect: tar bort nyckeln. Hämtade dagsavslut står kvar.
// Nyckeln lämnar aldrig servern: onslip_connections har ingen policy för
// inloggade (supabase/migrations/20261203_onslip.sql). Se api/_onslip.js.
import { createClient } from '@supabase/supabase-js';
import { applySecurityHeaders } from './_security.js';
import { checkRateLimit } from './_rateLimit.js';
import { withSentry } from './_sentry.js';
import { requireAuthedUser, loadOwnedOrMemberCompany, requireOwnerPaidAccess } from './_auth.js';
import { hasEmailSecretKey } from './_smtp.js';
import {
  realmFromKeyId, validateOnslipCredentials, getClientInfo, listTills, sealOnslipKey, syncOnslipConnection,
} from './_onslip.js';

const COMPANY_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

function adminClient() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key) : null;
}

const statusOf = (row) => (row
  ? { connected: true, realm: row.realm, companyName: row.company_name || null, lastSyncedAt: row.last_synced_at || null, lastError: row.last_error || null }
  : { connected: false });

/** Begripligt fel när Onslip säger nej till nyckeln. */
function onslipErrorMessage(err) {
  if (err?.status === 401) return 'Onslip godkände inte nyckeln. Kontrollera att du kopierat både nyckel-id och nyckel rakt av.';
  if (err?.status === 403) return 'Nyckeln saknar behörighet. Skapa en ny nyckel i Onslip med behörigheterna Visa journal (show-records) och Visa kassor (show-tills).';
  if (err?.status === 404) return 'Onslip hittade inte företaget. Kontrollera nyckel-id:t, delen efter @ ska vara ert företagsalias.';
  return 'Kunde inte nå Onslip just nu. Försök igen om en stund.';
}

async function handler(req, res) {
  applySecurityHeaders(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const user = await requireAuthedUser(req, res);
  if (!user) return undefined;

  const { company_id: companyId, action } = req.body || {};
  if (!COMPANY_ID_RE.test(String(companyId || ''))) return res.status(400).json({ error: 'company_id krävs.' });
  if (!['status', 'connect', 'sync', 'disconnect'].includes(action)) return res.status(400).json({ error: 'Okänd åtgärd.' });

  const admin = adminClient();
  if (!admin) return res.status(503).json({ error: 'Onslip är inte tillgängligt just nu.' });

  const owned = await loadOwnedOrMemberCompany(user.id, companyId, res, { requireEditor: action !== 'status' });
  if (!owned) return undefined;
  const ownerUserId = owned.ownerUserId;

  const loadRow = async () => {
    const { data, error } = await admin.from('onslip_connections').select('*')
      .eq('user_id', ownerUserId).eq('company_id', companyId).maybeSingle();
    if (error) throw error;
    return data;
  };

  if (action === 'status') {
    try {
      return res.status(200).json(statusOf(await loadRow()));
    } catch {
      return res.status(200).json({ connected: false });
    }
  }

  if (action === 'disconnect') {
    const { error } = await admin.from('onslip_connections').delete().eq('user_id', ownerUserId).eq('company_id', companyId);
    if (error) return res.status(500).json({ error: 'Kunde inte koppla bort Onslip.' });
    return res.status(200).json({ connected: false });
  }

  if (!(await requireOwnerPaidAccess(ownerUserId, res))) return undefined;
  if (!(await checkRateLimit(req, res, { key: `onslip-${action}`, max: 15, identifier: user.id }))) return undefined;

  if (action === 'sync') {
    let row;
    try { row = await loadRow(); } catch { return res.status(500).json({ error: 'Kunde inte läsa Onslip-kopplingen.' }); }
    if (!row) return res.status(404).json({ error: 'Onslip är inte kopplat.' });
    try {
      const count = await syncOnslipConnection(admin, row, { days: 30 });
      return res.status(200).json({ count, ...statusOf(await loadRow()) });
    } catch (err) {
      return res.status(502).json({ error: onslipErrorMessage(err) });
    }
  }

  // connect
  if (!hasEmailSecretKey()) return res.status(503).json({ error: 'Onslip går inte att koppla just nu (krypteringsnyckel saknas på servern).' });
  const keyId = String(req.body?.key_id || '').trim();
  const key = String(req.body?.key || '').trim();
  const invalid = validateOnslipCredentials(keyId, key);
  if (invalid) return res.status(400).json({ error: invalid });
  const realm = realmFromKeyId(keyId);

  let info;
  try {
    const creds = { realm, keyId, key };
    info = await getClientInfo(creds);
    if (Array.isArray(info?.permissions) && !info.permissions.includes('show-records')) {
      return res.status(400).json({ error: onslipErrorMessage({ status: 403 }) });
    }
    await listTills(creds); // provar show-tills direkt, så att felet syns nu och inte i natt
  } catch (err) {
    return res.status(400).json({ error: onslipErrorMessage(err) });
  }

  const row = {
    user_id: ownerUserId,
    company_id: companyId,
    realm,
    key_id: keyId,
    secret: sealOnslipKey(key),
    company_name: info?.company?.name || info?.name || null,
    connected_at: new Date().toISOString(),
    last_synced_at: null,
    last_error: null,
  };
  const { error } = await admin.from('onslip_connections').upsert(row, { onConflict: 'user_id,company_id' });
  if (error) return res.status(500).json({ error: 'Kunde inte spara Onslip-kopplingen.' });

  let count = 0;
  let syncError = null;
  try {
    count = await syncOnslipConnection(admin, row, { days: 30 });
  } catch (err) {
    syncError = onslipErrorMessage(err);
  }
  return res.status(200).json({ count, syncError, ...statusOf(await loadRow().catch(() => row)) });
}

export default withSentry(handler, '/api/onslip');
