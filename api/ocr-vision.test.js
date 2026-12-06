import { describe, it, expect, vi, beforeEach } from 'vitest';

// Planspärren i kvittoavläsningen (2026-11-28): Solo 100, Team 300, Handel
// 1 000 per företag och månad; köpta paket (Stripe-fakturaposter) räknas när
// planens del är slut; konton utan plan har ingen planspärr.

const counters = new Map();
let subsRows = [];
let invoiceItems = [];
// Företag som kontot äger (companies.legacy_key).
let ownedCompanies = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'];

vi.mock('./_security.js', () => ({ applySecurityHeaders: () => {} }));
vi.mock('./_sentry.js', () => ({ withSentry: (h) => h }));
vi.mock('./_systemEvents.js', () => ({ logSystemEvent: async () => {} }));
vi.mock('./_auth.js', () => ({
  requireAuthedUser: async () => ({ id: 'u1' }),
  requireActiveSubscription: async () => true,
  payingAccountFor: async () => ({ id: 'u1', uf: false }),
}));
vi.mock('./_rateLimit.js', () => ({
  checkRateLimit: async () => true,
  // Samma regel som hit_rate_limit: räkna upp, svara count <= max.
  hitShared: async (key, _w, max) => { const n = (counters.get(key) || 0) + 1; counters.set(key, n); return n <= max; },
  peekShared: async (key) => counters.get(key) || 0,
  giveBackShared: async (key) => { counters.set(key, Math.max((counters.get(key) || 0) - 1, 0)); return true; },
}));
vi.mock('./stripe/_parseBody.js', () => ({ parseJsonBody: async (req) => req.body }));
let visionOk = true;
vi.mock('./_vision.js', async (orig) => {
  const real = await orig();
  return { ...real, documentFromBody: () => ({ isPdf: false }), readWithVision: async () => (visionOk ? { ok: true, text: 'ICA 123,00', lines: [] } : { ok: false, status: 502, error: 'fel' }) };
});
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table) => {
      if (table === 'companies') {
        let id = '';
        const q = { select: () => q, eq: () => q, is: () => q, or: (f) => { id = /legacy_key.eq.([^,]+)/.exec(f)?.[1] || ''; return q; }, limit: async () => ({ data: ownedCompanies.includes(id) ? [{ id }] : [], error: null }) };
        return q;
      }
      return { select: () => ({ eq: async () => ({ data: subsRows }) }) };
    },
  }),
}));
vi.mock('stripe', () => ({
  default: class { constructor() { this.invoiceItems = { list: async () => ({ data: invoiceItems, has_more: false }) }; } },
}));

const { default: handler } = await import('./ocr-vision.js');

function call(companyId = 'f1') {
  const res = { statusCode: 0, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  return handler({ method: 'POST', body: { image: 'x', company_id: companyId } }, res).then(() => res);
}

beforeEach(() => {
  counters.clear();
  visionOk = true;
  invoiceItems = [];
  process.env.GOOGLE_VISION_API_KEY = 'k';
  process.env.VITE_SUPABASE_URL = 'https://x.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 's';
  process.env.STRIPE_SECRET_KEY = 'sk_test_x';
});

describe('kvittoavläsningens planspärr', () => {
  it('påhittade företags-id ger ingen ny plankvot (granskningen 2026-12-06)', async () => {
    subsRows = [{ company_id: '', plan: 'solo_monthly', stripe_customer_id: 'cus_9' }];
    for (let i = 0; i < 100; i++) expect((await call(`falskt${i}`)).statusCode).toBe(200);
    expect((await call('ytterligare-ett')).body.code).toBe('plan_quota');
  });

  it('Solo stoppas efter 100 per företag och månad', async () => {
    subsRows = [{ company_id: '', plan: 'solo_monthly', stripe_customer_id: 'cus_1' }];
    for (let i = 0; i < 100; i++) expect((await call()).statusCode).toBe(200);
    const stopped = await call();
    expect(stopped.statusCode).toBe(429);
    expect(stopped.body.code).toBe('plan_quota');
    expect(stopped.body.error).toMatch(/100 avläsningar i Solo/);
  });

  it('ett köpt paket ger 100 till samma månad', async () => {
    subsRows = [{ company_id: '', plan: 'solo_monthly', stripe_customer_id: 'cus_2' }];
    const month = new Date().toISOString().slice(0, 7);
    invoiceItems = [{ metadata: { bokix_ocr_month: month, bokix_company: 'f2' } }];
    for (let i = 0; i < 200; i++) expect((await call('f2')).statusCode).toBe(200);
    expect((await call('f2')).body.code).toBe('plan_quota');
  });

  it('företagets egen prenumeration styr, och Team har 300', async () => {
    subsRows = [{ company_id: '', plan: 'solo_monthly', stripe_customer_id: 'cus_3' }, { company_id: 'f3', plan: 'employer_monthly', stripe_customer_id: 'cus_4' }];
    for (let i = 0; i < 300; i++) expect((await call('f3')).statusCode).toBe(200);
    expect((await call('f3')).body.error).toMatch(/300 avläsningar i Team/);
  });

  it('konto utan sparad plan har ingen planspärr', async () => {
    subsRows = [{ company_id: '', plan: null, stripe_customer_id: 'cus_5' }];
    for (let i = 0; i < 150; i++) expect((await call('f5')).statusCode).toBe(200);
  });
});

describe('avläsningar som inte blev av lämnas tillbaka', () => {
  it('Google svarar fel: kundens räknare är oförändrad', async () => {
    subsRows = [{ company_id: '', plan: 'solo_monthly', stripe_customer_id: 'cus_1' }];
    await call()
    visionOk = false
    expect((await call()).statusCode).toBe(502)
    const planKey = [...counters.keys()].find(k => k.startsWith('ocr-vision-foretag:'))
    expect(counters.get(planKey)).toBe(1)
  })
  it('Visions tak nått: ingen av kundens räknare räknas upp', async () => {
    subsRows = [{ company_id: '', plan: 'solo_monthly', stripe_customer_id: 'cus_1' }];
    const { monthQuotaKey, MONTHLY_LIMIT } = await import('./_vision.js')
    counters.set(monthQuotaKey(), MONTHLY_LIMIT)
    const r = await call()
    expect(r.statusCode).toBe(429)
    expect([...counters.keys()].filter(k => k !== monthQuotaKey())).toEqual([])
  })
  it('planens räknare går aldrig över planen', async () => {
    subsRows = [{ company_id: '', plan: 'solo_monthly', stripe_customer_id: 'cus_1' }];
    for (let i = 0; i < 103; i++) await call()
    const planKey = [...counters.keys()].find(k => k.startsWith('ocr-vision-foretag:') && !k.endsWith(':extra'))
    expect(counters.get(planKey)).toBe(100)
  })
})
