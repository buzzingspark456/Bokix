// Onslip 360 (kassasystem), 2026-12-03. Kunden skapar en API-nyckel i Onslip
// Backoffice (menyn uppe till höger → API-nycklar & Webhooks) med
// behörigheterna show-records och show-tills, och klistrar in nyckel-id och
// nyckel i Bokix. Inget partneravtal behövs för det (Onslip: "Onslip API:er
// är helt öppna").
//
// Allt nedan följer Onslips egen SDK (@onslip/onslip-360-node-api 1.38.2 och
// deras Hawk-fork @onslip/hawk 9.0.2-onslip.4), lästa 2026-12-03:
//  - Hawk med sha256, nyckeln base64-avkodas före HMAC, headern heter
//    Authorization, payload-hash bara när det finns en body (GET har ingen).
//  - Nyckel-id har formen key:<användare>+<token>@<realm>; realm är
//    företagets alias och ingår i adressen: /v1/~<realm>/...
//  - Varje kassa har en egen journal: GET ~realm/journal/<kassa-id>/.
//    Z-rapporten är en post med type 'report' och report.type 'z-report'.
//  - Belopp är decimaltal i kronor (Money, "up to 3 decimals").
// Inte provat mot ett riktigt Onslip-konto än. Stämmer något inte vid första
// testet mot test.onslip360.com, titta här först.

import crypto from 'crypto';
import { encryptSecret, decryptSecret } from './_smtp.js';

export const ONSLIP_API_BASE = process.env.ONSLIP_API_BASE || 'https://api.onslip360.com/v1/';
const USER_AGENT = 'Bokix/1.0 (+https://www.bokix.se)';

/** Realm (företagets alias) ur nyckel-id:t key:user+token@realm. */
export function realmFromKeyId(keyId) {
  const m = /@([^@\s]+)$/.exec(String(keyId || '').trim());
  return m ? m[1] : null;
}

/** Ser inmatningen ut som ett nyckel-id och en base64-nyckel? */
export function validateOnslipCredentials(keyId, key) {
  const id = String(keyId || '').trim();
  const k = String(key || '').trim();
  if (!/^[^\s"]{3,300}@[^\s@"]{1,120}$/.test(id)) return 'Nyckel-id:t ska se ut som key:namn+token@företag. Kopiera det rakt av från Onslip.';
  if (!/^[A-Za-z0-9+/=_-]{16,200}$/.test(k)) return 'Nyckeln ser inte rätt ut. Kopiera den rakt av från Onslip.';
  return null;
}

/** Hawk-headern för en förfrågan (samma normalisering som Onslips Hawk). */
export function hawkHeader({ url, method = 'GET', id, key, body, contentType, ts, nonce, ext }) {
  const u = new URL(url);
  const port = u.port || (u.protocol === 'https:' ? 443 : 80);
  const resource = u.pathname + u.search;
  const timestamp = ts ?? Math.floor(Date.now() / 1000);
  const n = nonce ?? crypto.randomBytes(6).toString('base64url').slice(0, 8);
  let hash = '';
  if (typeof body === 'string') {
    const type = String(contentType || '').split(';')[0].trim().toLowerCase();
    hash = crypto.createHash('sha256').update(`hawk.1.payload\n${type}\n${body}\n`).digest('base64');
  }
  const extPart = ext ? String(ext).replace(/\\/g, '\\\\').replace(/\n/g, '\\n') : '';
  const normalized = `hawk.1.header\n${timestamp}\n${n}\n${method.toUpperCase()}\n${resource}\n${u.hostname.toLowerCase()}\n${port}\n${hash}\n${extPart}\n`;
  const mac = crypto.createHmac('sha256', Buffer.from(String(key), 'base64')).update(normalized).digest('base64');
  return `Hawk id="${id}", ts="${timestamp}", nonce="${n}"${hash ? `, hash="${hash}"` : ''}${ext ? `, ext="${String(ext).replace(/[\\"]/g, '\\$&')}"` : ''}, mac="${mac}"`;
}

function endpoint(realm, path, query = {}) {
  const url = new URL(`~${encodeURIComponent(realm)}/${path}`, ONSLIP_API_BASE);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  return url.toString();
}

/** GET mot Onslip. Kastar ett fel med status när svaret inte är 2xx. */
export async function onslipGet({ realm, keyId, key }, path, query) {
  const url = endpoint(realm, path, query);
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
      Authorization: hawkHeader({ url, method: 'GET', id: keyId, key }),
      'User-Agent': USER_AGENT,
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`Onslip svarade ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/** Företaget och behörigheterna nyckeln har (kräver ingen särskild behörighet). */
export const getClientInfo = (creds) => onslipGet(creds, '');

/** Alla kassor (behörigheten show-tills). */
export const listTills = (creds) => onslipGet(creds, 'tills/', { c: 1000 });

/** Z-rapporter för en kassa från och med `since` (ISO), nyast först. */
export async function listZReports(creds, tillId, since) {
  const q = `type:report AND report.type:z-report AND date>="${since}"`;
  const rows = await onslipGet(creds, `journal/${tillId}/`, { q, s: '-date', c: 1000 });
  return Array.isArray(rows) ? rows : [];
}

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

/** Datumet i svensk tid (Z-rapporten tas oftast sent på kvällen). */
export function stockholmDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** En Z-rapport som rad i onslip_ledger_events (null om den inte går att läsa). */
export function zReportRow(record, { userId, companyId, realm, till }) {
  const report = record?.report;
  if (!record || record.training || record.type !== 'report' || report?.type !== 'z-report' || record.id == null) return null;
  const endAt = report['end-date'] || record.date;
  const reportDate = stockholmDate(endAt);
  if (!reportDate) return null;
  const vat = (report['vat-summaries'] || []).map(v => ({
    rate: Number(v['vat-rate']) || 0,
    gross: round2(v['gross-amount']),
    net: round2(v['net-amount']),
    vat: round2(v['vat-amount']),
  })).filter(v => v.gross !== 0 || v.vat !== 0);
  const payments = (report.payments || []).map(p => ({
    method: String(p.method || 'custom'),
    name: p.name || null,
    amount: round2(p.amount),
  })).filter(p => p.amount !== 0);
  const total = round2(vat.reduce((s, v) => s + v.gross, 0));
  return {
    user_id: userId,
    company_id: companyId,
    onslip_key: `${realm}:${till?.id ?? record.client ?? 'x'}:${record.id}`,
    till_id: till?.id ?? record.client ?? null,
    till_name: till?.name || record['client-name'] || null,
    batch_id: record['batch-id'] ?? null,
    report_id: report.id ?? null,
    report_date: reportDate,
    start_at: report['start-date'] || null,
    end_at: endAt || null,
    total,
    summary: {
      vat,
      payments,
      change: round2(report['total-change-amount']),
      returns: round2(report['return-receipts']?.amount),
      receipts: Number(report['sales-receipts']?.count) || 0,
    },
  };
}

/** Kryptera/dekryptera nyckeln (samma nyckel som e-posthemligheterna). */
export const sealOnslipKey = (key) => encryptSecret(String(key).trim());
export const openOnslipKey = (secret) => decryptSecret(secret);

/**
 * Hämtar Z-rapporter för en koppling och sparar dem. `days` bakåt; dubbletter
 * hoppas över (onslip_key är unik per företag). Returnerar antalet nya rader.
 */
export async function syncOnslipConnection(admin, conn, { days = 14 } = {}) {
  const creds = { realm: conn.realm, keyId: conn.key_id, key: openOnslipKey(conn.secret) };
  const since = new Date(Date.now() - days * 86400000).toISOString();
  let inserted = 0;
  try {
    const tills = await listTills(creds);
    const rows = [];
    for (const till of (Array.isArray(tills) ? tills : []).filter(t => !t.deleted && t.id != null)) {
      // eslint-disable-next-line no-await-in-loop
      const reports = await listZReports(creds, till.id, since);
      for (const r of reports) {
        const row = zReportRow(r, { userId: conn.user_id, companyId: conn.company_id, realm: conn.realm, till });
        if (row) rows.push(row);
      }
    }
    if (rows.length) {
      const { data, error } = await admin
        .from('onslip_ledger_events')
        .upsert(rows, { onConflict: 'user_id,company_id,onslip_key', ignoreDuplicates: true })
        .select('id');
      if (error) throw error;
      inserted = data?.length || 0;
    }
    await admin.from('onslip_connections')
      .update({ last_synced_at: new Date().toISOString(), last_error: null })
      .eq('user_id', conn.user_id).eq('company_id', conn.company_id);
    return inserted;
  } catch (err) {
    await admin.from('onslip_connections')
      .update({ last_error: String(err.message || err).slice(0, 300) })
      .eq('user_id', conn.user_id).eq('company_id', conn.company_id);
    throw err;
  }
}
