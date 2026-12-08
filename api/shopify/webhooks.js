// Shopify-webhooks (2026-12-08): https://app.bokix.se/api/shopify/webhooks
//
// orders/paid, refunds/create — dagens dagsavslut hämtas om direkt, så att
//   ordrar syns i Bank inom några sekunder (api/_shopify.js saveShopifyDays).
//   Prenumereras från Bokix när butiken kopplas (registerShopifyWebhooks).
// app/uninstalled — appen togs bort i Shopify: nycklarna raderas.
// customers/data_request, customers/redact, shop/redact — Shopifys
//   obligatoriska dataskyddswebhooks. Läggs in i Shopifys Dev Dashboard
//   (Compliance webhooks), inte via API:t. Bokix sparar inga kunduppgifter
//   från Shopify (bara dagssummor per momssats och betalsätt), så det finns
//   inget att lämna ut eller radera om en kund. shop/redact raderar
//   kopplingen. Bokförda dagsavslut står kvar: de är företagets räkenskaper
//   (sju år enligt bokföringslagen) och innehåller inga personuppgifter.
//
// Shopify ger 5 sekunder för svaret och försöker igen vid fel. Allt här tål
// att köras flera gånger.
import { createClient } from '@supabase/supabase-js';
import { applySecurityHeaders } from '../_security.js';
import { withSentry } from '../_sentry.js';
import { isShop, verifyWebhookHmac, syncShopifyConnection } from '../_shopify.js';

function adminClient() {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key) : null;
}

// Råa kroppen krävs för hmac (samma som api/stripe/webhook.js).
async function readRawBody(req) {
  if (typeof req.text === 'function') return req.text();
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (typeof req.body === 'string') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const header = (req, name) => {
  const v = req.headers?.[name] ?? req.headers?.[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
};

async function handler(req, res) {
  applySecurityHeaders(res);
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const raw = await readRawBody(req);
  if (!verifyWebhookHmac(raw || '', header(req, 'x-shopify-hmac-sha256'))) {
    return res.status(401).json({ error: 'Ogiltig signatur.' });
  }
  const topic = String(header(req, 'x-shopify-topic') || '').toLowerCase();
  const shop = String(header(req, 'x-shopify-shop-domain') || '').toLowerCase();
  if (!isShop(shop)) return res.status(200).json({ ok: true });

  // Ingen kunddata sparas: inget att lämna ut eller radera.
  if (topic === 'customers/data_request' || topic === 'customers/redact') {
    return res.status(200).json({ ok: true });
  }

  const admin = adminClient();
  if (!admin) return res.status(503).json({ error: 'Inte tillgängligt just nu.' });

  if (topic === 'app/uninstalled' || topic === 'shop/redact') {
    const { error } = await admin.from('shopify_connections').delete().eq('shop', shop);
    if (error) return res.status(500).json({ error: 'Kunde inte ta bort kopplingen.' });
    return res.status(200).json({ ok: true });
  }

  if (topic === 'orders/paid' || topic === 'refunds/create') {
    const { data: conn } = await admin.from('shopify_connections').select('*').eq('shop', shop).maybeSingle();
    if (!conn) return res.status(200).json({ ok: true });
    // Svara inom Shopifys 5 sekunder även om hämtningen dröjer; den körs
    // klart efteråt. Missas något tar nattens hämtning det.
    const work = syncShopifyConnection(admin, conn, { days: 2, payouts: false }).catch(err => {
      console.warn('Shopify webhook-hämtning:', err?.message || err);
    });
    await Promise.race([work, new Promise(r => setTimeout(r, 4000))]);
    res.status(200).json({ ok: true });
    await work;
    return undefined;
  }

  return res.status(200).json({ ok: true });
}

export default withSentry(handler, '/api/shopify/webhooks');
