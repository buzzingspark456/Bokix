import { describe, it, expect, beforeEach, vi } from 'vitest';
import crypto from 'crypto';

const deleted = [];
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => ({
      delete: () => ({ eq: async (k, v) => { deleted.push([k, v]); return { error: null }; } }),
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }),
    }),
  }),
}));

const { default: handler } = await import('./webhooks.js');

function call(topic, body, { secret = 'hush', shop = 'butik.myshopify.com' } = {}) {
  const raw = JSON.stringify(body);
  const hmac = crypto.createHmac('sha256', secret).update(raw).digest('base64');
  const req = { method: 'POST', body: Buffer.from(raw), headers: { 'x-shopify-hmac-sha256': hmac, 'x-shopify-topic': topic, 'x-shopify-shop-domain': shop } };
  const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
  return Promise.resolve(handler(req, res)).then(() => res);
}

beforeEach(() => {
  process.env.SHOPIFY_API_SECRET = 'hush';
  process.env.VITE_SUPABASE_URL = 'https://x.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 's';
  deleted.length = 0;
});

describe('Shopify-webhooks', () => {
  it('fel signatur ger 401', async () => {
    expect((await call('customers/redact', { shop_id: 1 }, { secret: 'fel' })).statusCode).toBe(401);
  });

  it('dataskyddswebhooks svarar 200 (inga kunduppgifter sparas)', async () => {
    expect((await call('customers/data_request', { shop_id: 1, customer: { id: 2 } })).statusCode).toBe(200);
    expect((await call('customers/redact', { shop_id: 1, customer: { id: 2 } })).statusCode).toBe(200);
    expect(deleted).toEqual([]);
  });

  it('shop/redact och app/uninstalled tar bort kopplingen', async () => {
    expect((await call('shop/redact', { shop_id: 1 })).statusCode).toBe(200);
    expect((await call('app/uninstalled', { id: 1 })).statusCode).toBe(200);
    expect(deleted).toEqual([['shop', 'butik.myshopify.com'], ['shop', 'butik.myshopify.com']]);
  });

  it('order för en butik som inte är kopplad svarar 200', async () => {
    expect((await call('orders/paid', { id: 5 })).statusCode).toBe(200);
  });
});
