// Appens adress i Shopify (App-URL), 2026-12-06:
//   https://app.bokix.se/api/shopify/install
// Shopify skickar hit butiken när appen läggs till eller öppnas från
// Shopify-admin (?shop&hmac&timestamp...). Kopplingen görs alltid inifrån
// Bokix, där vi vet vilket företag butiken ska till: efter kontrollen av
// hmac skickas webbläsaren till Inställningar → Kopplingar med butiken
// ifylld. Inget sparas här.
import { applySecurityHeaders } from '../_security.js';
import { checkRateLimit } from '../_rateLimit.js';
import { withSentry } from '../_sentry.js';
import { isShop, verifyQueryHmac } from '../_shopify.js';

const appUrl = () => process.env.SHOPIFY_RETURN_URL || 'https://app.bokix.se';

async function handler(req, res) {
  applySecurityHeaders(res);
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!(await checkRateLimit(req, res, { key: 'shopify-install', max: 30 }))) return undefined;
  const query = req.query || {};
  const shop = String(query.shop || '');
  if (!isShop(shop) || !verifyQueryHmac(query, undefined, req.url)) {
    res.writeHead(302, { Location: `${appUrl()}/?shopify_connect=error&shopify_why=install-${isShop(shop) ? 'hmac' : 'shop'}#settings` });
    return res.end();
  }
  res.writeHead(302, { Location: `${appUrl()}/?shopify_shop=${encodeURIComponent(shop)}#settings` });
  return res.end();
}

export default withSentry(handler, '/api/shopify/install');
