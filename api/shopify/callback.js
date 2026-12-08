// Shopify-kopplingen (2026-12-06). En fil för både OAuth-retur och
// Bokix egna anrop, samma mönster som api/zettle/callback.js:
//   GET  — Shopify skickar tillbaka butiken hit efter godkännandet
//          (?code&hmac&shop&state&timestamp). Ange som omdirigerings-URL i
//          Shopifys Dev Dashboard: https://app.bokix.se/api/shopify/callback
//   POST { company_id, action } — inloggad användare i Bokix:
//     start      { shop } → { url } att skicka webbläsaren till
//     status     → { connected, shop, shopName, lastSyncedAt, lastError, devStore }
//     sync       → hämtar de senaste 30 dagarna igen (dubbletter hoppas över)
//     disconnect → tar bort nycklarna. Hämtade dagsavslut står kvar.
//     products   → { articles } butikens aktiva produkter som artiklar (2026-12-08)
// Nycklarna lämnar aldrig servern (shopify_connections har ingen policy för
// inloggade). Se api/_shopify.js.
import { createClient } from '@supabase/supabase-js';
import { applySecurityHeaders } from '../_security.js';
import { checkRateLimit } from '../_rateLimit.js';
import { withSentry } from '../_sentry.js';
import { parseJsonBody } from '../stripe/_parseBody.js';
import { requireAuthedUser, loadOwnedOrMemberCompany, requireOwnerPaidAccess } from '../_auth.js';
import { hasEmailSecretKey } from '../_smtp.js';
import {
  normalizeShop, isShop, shopifyConfigured, verifyQueryHmac, secretLooksRight, createState, verifyState,
  SHOPIFY_STATE_COOKIE, stateCookie, clearStateCookie, readCookie, authorizeUrl,
  exchangeCode, tokenColumns, shopifyGraphql, SHOP_QUERY, syncShopifyConnection,
  accessTokenFor, fetchShopifyArticles, missingScopes,
} from '../_shopify.js';

const COMPANY_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const appUrl = () => process.env.SHOPIFY_RETURN_URL || 'https://app.bokix.se';

function adminClient() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key) : null;
}

const statusOf = (row) => (row
  ? { connected: true, shop: row.shop, shopName: row.shop_name || null, devStore: Boolean(row.dev_store), lastSyncedAt: row.last_synced_at || null, lastError: row.last_error || null, live: Boolean(row.webhooks_at), missingScopes: missingScopes(row.scope) }
  : { connected: false });

// why: kort kod för vilket steg som stoppade (visas i felmeddelandet), så att
// ett misslyckat försök går att felsöka utan loggar. Inga hemligheter.
function back(res, status, why = '') {
  if (why) console.warn('Shopify callback stoppad:', why);
  res.writeHead(302, { Location: `${appUrl()}/?shopify_connect=${encodeURIComponent(status)}${why ? `&shopify_why=${encodeURIComponent(why)}` : ''}#settings` });
  res.end();
}

// ── Shopify skickar tillbaka butiken ──
async function handleCallback(req, res) {
  if (!(await checkRateLimit(req, res, { key: 'shopify-callback', max: 20 }))) return;
  res.setHeader('Set-Cookie', clearStateCookie());
  const query = req.query || {};
  if (query.error) return back(res, 'cancelled');
  const shop = String(query.shop || '');
  // hmac först: bevisar att adressen kommer från Shopify och inte ändrats.
  if (!isShop(shop)) return back(res, 'error', 'shop');
  if (!verifyQueryHmac(query, undefined, req.url)) return back(res, 'error', secretLooksRight() ? 'hmac' : 'hmac-secret');
  const state = String(query.state || '');
  const cookieState = readCookie(req.headers?.cookie, SHOPIFY_STATE_COOKIE);
  const payload = verifyState(state);
  // Cookien bevisar att det är samma webbläsare som startade; den signerade
  // state:n säger vems företag. Butiken måste vara den som valdes vid start.
  if (!cookieState) return back(res, 'error', 'cookie');
  if (cookieState !== state) return back(res, 'error', 'cookie-mismatch');
  if (!payload) return back(res, 'error', 'state');
  if (payload.shop !== shop || !payload.user_id || !payload.company_id) return back(res, 'error', 'state-shop');
  if (!query.code) return back(res, 'cancelled');

  const admin = adminClient();
  if (!admin || !hasEmailSecretKey()) return back(res, 'error', 'config');
  let step = 'token';
  try {
    const token = await exchangeCode(shop, query.code);
    step = 'save';
    const info = await shopifyGraphql(shop, token.access_token, SHOP_QUERY).catch(() => null);
    const row = {
      user_id: payload.user_id,
      company_id: payload.company_id,
      shop,
      shop_name: info?.shop?.name || null,
      timezone: info?.shop?.ianaTimezone || 'Europe/Stockholm',
      currency: info?.shop?.currencyCode || null,
      dev_store: Boolean(info?.shop?.plan?.partnerDevelopment),
      ...tokenColumns(token),
      connected_at: new Date().toISOString(),
      last_synced_at: null,
      last_error: null,
    };
    const { error } = await admin.from('shopify_connections').upsert(row, { onConflict: 'user_id,company_id' });
    if (error) {
      // shop är unik: butiken är redan kopplad till ett annat företag.
      if (error.code === '23505') return back(res, 'taken');
      throw error;
    }
    try { await syncShopifyConnection(admin, row, { days: 30 }); } catch { /* syns som last_error i Inställningar */ }
    return back(res, 'connected');
  } catch (err) {
    console.error('Shopify callback:', err?.message || err);
    return back(res, 'error', `${step}${err?.status ? `-${err.status}` : ''}`);
  }
}

async function handleAction(req, res) {
  const user = await requireAuthedUser(req, res);
  if (!user) return undefined;
  const body = await parseJsonBody(req).catch(() => ({}));
  const { company_id: companyId, action } = body || {};
  if (!COMPANY_ID_RE.test(String(companyId || ''))) return res.status(400).json({ error: 'company_id krävs.' });
  if (!['status', 'start', 'sync', 'disconnect', 'products'].includes(action)) return res.status(400).json({ error: 'Okänd åtgärd.' });

  const admin = adminClient();
  if (!admin) return res.status(503).json({ error: 'Shopify är inte tillgängligt just nu.' });
  const owned = await loadOwnedOrMemberCompany(user.id, companyId, res, { requireEditor: action !== 'status' });
  if (!owned) return undefined;
  const ownerUserId = owned.ownerUserId;

  const loadRow = async () => {
    const { data, error } = await admin.from('shopify_connections').select('*')
      .eq('user_id', ownerUserId).eq('company_id', companyId).maybeSingle();
    if (error) throw error;
    return data;
  };

  if (action === 'status') {
    try { return res.status(200).json(statusOf(await loadRow())); } catch { return res.status(200).json({ connected: false }); }
  }

  if (action === 'disconnect') {
    const { error } = await admin.from('shopify_connections').delete().eq('user_id', ownerUserId).eq('company_id', companyId);
    if (error) return res.status(500).json({ error: 'Kunde inte koppla bort Shopify.' });
    return res.status(200).json({ connected: false });
  }

  if (!(await requireOwnerPaidAccess(ownerUserId, res))) return undefined;
  if (!(await checkRateLimit(req, res, { key: `shopify-${action}`, max: 15, identifier: user.id }))) return undefined;

  if (action === 'sync') {
    let row;
    try { row = await loadRow(); } catch { return res.status(500).json({ error: 'Kunde inte läsa Shopify-kopplingen.' }); }
    if (!row) return res.status(404).json({ error: 'Shopify är inte kopplat.' });
    try {
      const count = await syncShopifyConnection(admin, row, { days: 30 });
      return res.status(200).json({ count, ...statusOf(await loadRow()) });
    } catch (err) {
      return res.status(502).json({ error: err?.status === 401 ? 'Shopify godkände inte nyckeln längre. Koppla butiken igen.' : 'Kunde inte nå Shopify just nu. Försök igen om en stund.' });
    }
  }

  if (action === 'products') {
    let row;
    try { row = await loadRow(); } catch { return res.status(500).json({ error: 'Kunde inte läsa Shopify-kopplingen.' }); }
    if (!row) return res.status(404).json({ error: 'Shopify är inte kopplat.' });
    try {
      const token = await accessTokenFor(admin, row);
      return res.status(200).json(await fetchShopifyArticles(row.shop, token));
    } catch (err) {
      return res.status(502).json({ error: err?.status === 401 ? 'Shopify godkände inte nyckeln längre. Koppla butiken igen.' : 'Kunde inte hämta produkterna från Shopify just nu.' });
    }
  }

  // start
  if (!shopifyConfigured() || !hasEmailSecretKey()) return res.status(503).json({ error: 'Shopify går inte att koppla just nu.' });
  const shop = normalizeShop(body.shop);
  if (!shop) return res.status(400).json({ error: 'Skriv butikens adress, till exempel minbutik.myshopify.com.' });
  const state = createState({ user_id: ownerUserId, company_id: companyId, shop });
  res.setHeader('Set-Cookie', stateCookie(state));
  return res.status(200).json({ url: authorizeUrl(shop, state) });
}

async function handler(req, res) {
  applySecurityHeaders(res);
  if (req.method === 'GET') return handleCallback(req, res);
  if (req.method === 'POST') return handleAction(req, res);
  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
}

export default withSentry(handler, '/api/shopify/callback');
