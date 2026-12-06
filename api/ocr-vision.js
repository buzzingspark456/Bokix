// Kvittoläsning med Google Cloud Vision. Appen läser foton och PDF:er bara
// här, så länge månadens kvot räcker (MONTHLY_LIMIT); därefter kan kvittot
// inte läsas (se src/utils/ocrCloud.js och ocrCache.js). Själva anropet till
// Google ligger i _vision.js, delat med gratisverktyget (ocr-free.js).
import { applySecurityHeaders } from './_security.js';
import { checkRateLimit, hitShared, peekShared, giveBackShared } from './_rateLimit.js';
import { requireAuthedUser, requireActiveSubscription, payingAccountFor } from './_auth.js';
import { parseJsonBody } from './stripe/_parseBody.js';
import { documentFromBody, readWithVision, MONTHLY_LIMIT, monthQuotaKey, MONTH_WINDOW_MS, ACCOUNT_MONTHLY_LIMIT, UF_MONTHLY_LIMIT, accountQuotaKey, companyQuotaKey } from './_vision.js';
import { createClient } from '@supabase/supabase-js';
import { planFromId, PLAN_LIMITS } from '../src/utils/plans.js';
import Stripe from 'stripe';
import { OCR_TOPUP, topupsThisMonth } from './stripe/_ocrTopups.js';

// Planen för företaget kvittot gäller: företagets egen prenumeration, annars
// kontots (company_id ''). plan null = ingen plan sparad (äldre konto).
async function planForCompany(accountId, companyId) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { plan: null, customerId: null };
  try {
    const admin = createClient(url, key);
    // company_id kommer från webbläsaren. Bara ett företag som kontot äger får
    // en egen räknare; annars hade varje påhittat id gett en ny plankvot
    // (säkerhetsgranskningen 2026-12-06). Okända id räknas på kontot ('').
    let quotaCompanyId = '';
    if (/^[A-Za-z0-9_-]{1,100}$/.test(companyId || '')) {
      const { data: found, error } = await admin.from('companies').select('id')
        .eq('owner_user_id', accountId).is('deleted_at', null)
        .or(`legacy_key.eq.${companyId},legacy_company_id.eq.${companyId}`).limit(1);
      if (!error && found?.length) quotaCompanyId = companyId;
    }
    const { data } = await admin.from('subscriptions').select('company_id, plan, stripe_customer_id').eq('user_id', accountId);
    const rows = data || [];
    const own = quotaCompanyId ? rows.find(r => r.company_id === quotaCompanyId) : null;
    const row = own || rows.find(r => (r.company_id || '') === '');
    return { plan: planFromId(row?.plan) || null, customerId: row?.stripe_customer_id || null, quotaCompanyId };
  } catch {
    return { plan: null, customerId: null, quotaCompanyId: '' };
  }
}

// Köpta extra avläsningar den här månaden (api/stripe/_ocrTopups.js).
async function purchasedReads(customerId, companyId) {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret || secret.startsWith('pk_') || !customerId) return 0;
  try {
    return (await topupsThisMonth(new Stripe(secret), customerId, companyId)) * OCR_TOPUP.reads;
  } catch {
    return 0;
  }
}
import { withSentry } from './_sentry.js';
import { logSystemEvent } from './_systemEvents.js';

async function handler(req, res) {
  applySecurityHeaders(res);
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const apiKey = process.env.GOOGLE_VISION_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: 'Reservläsningen är inte påslagen.' });
    return;
  }

  const user = await requireAuthedUser(req, res);
  if (!user) return;
  // Varje läsning kostar pengar: gränsen per konto skyddar mot en klient som
  // skickar samma bild om och om igen.
  if (!(await checkRateLimit(req, res, { key: 'ocr-vision', windowMs: 60 * 60 * 1000, max: 60, identifier: user.id }))) return;
  if (!(await requireActiveSubscription(user, res))) return;

  let body;
  try {
    body = await parseJsonBody(req);
  } catch {
    res.status(400).json({ error: 'Ogiltig JSON.' });
    return;
  }
  const doc = documentFromBody(body);
  if (!doc) {
    res.status(400).json({ error: 'Filen saknas eller är för stor.' });
    return;
  }
  // Visions gemensamma tak kontrolleras först utan att räkna upp: är det
  // nått ska kundens egna avläsningar inte heller räknas (förut försvann en
  // avläsning för kunden varje gång, 2026-12-05).
  const globalUsed = await peekShared(monthQuotaKey());
  if (globalUsed !== null && globalUsed >= MONTHLY_LIMIT) {
    res.status(429).json({ error: 'Månadens kvot är slut, fyll i uppgifterna själv.', code: 'quota' });
    return;
  }
  // Det som räknats upp lämnas tillbaka om läsningen inte blir av.
  const counted = [];
  const giveBack = () => Promise.all(counted.map(k => giveBackShared(k)));

  // Kundens eget tak, så att ett konto som nått sitt inte äter av den
  // gemensamma kvoten. Inbjudna räknas mot ägaren som betalar (_auth.js).
  // Går räknaren inte att nå avgör den gemensamma kontrollen nedan.
  const account = await payingAccountFor(user);
  const withinAccount = await hitShared(accountQuotaKey(account.id), MONTH_WINDOW_MS, account.uf ? UF_MONTHLY_LIMIT : ACCOUNT_MONTHLY_LIMIT);
  if (withinAccount === false) {
    await giveBackShared(accountQuotaKey(account.id));
    res.status(429).json({ error: 'Månadens kvot för avläsningar är slut för ert konto.', code: 'quota' });
    return;
  }
  if (withinAccount) counted.push(accountQuotaKey(account.id));
  // Planens gräns för företaget (Solo 100, Team 300, Handel 1 000 per månad).
  // Kvittot sparas ändå; bara den automatiska avläsningen hoppas över.
  const companyId = typeof body.company_id === 'string' ? body.company_id.slice(0, 100) : '';
  const { plan, customerId, quotaCompanyId } = account.uf ? { plan: null, customerId: null, quotaCompanyId: '' } : await planForCompany(account.id, companyId);
  const planLimit = plan ? PLAN_LIMITS[plan.tierId]?.ocrPerMonth : null;
  if (planLimit) {
    const planKey = companyQuotaKey(account.id, quotaCompanyId);
    const withinPlan = await hitShared(planKey, MONTH_WINDOW_MS, planLimit);
    if (withinPlan === false) {
      // Räknaren räknar upp även när den säger nej; det lämnas tillbaka så
      // att "X av 100" aldrig visar mer än planen.
      await giveBackShared(planKey);
      // Planens del är slut: köpta avläsningar räknas i en egen räknare.
      const extra = await purchasedReads(customerId, quotaCompanyId);
      const extraKey = `${planKey}:extra`;
      const withinExtra = extra > 0 ? await hitShared(extraKey, MONTH_WINDOW_MS, extra) : false;
      if (withinExtra === false) {
        if (extra > 0) await giveBackShared(extraKey);
        await giveBack();
        res.status(429).json({ error: `Månadens ${(planLimit + extra).toLocaleString('sv-SE')} avläsningar i ${plan.name} är använda.`, code: 'plan_quota', limit: planLimit, extra, plan: plan.tierId });
        return;
      }
      if (withinExtra) counted.push(extraKey);
    } else if (withinPlan) {
      counted.push(planKey);
    }
  }
  // Månadens kvot, räknad i databasen så att alla serverinstanser delar den.
  // Nyckeln har månaden i sig, så räknaren börjar om den 1:a. Går räknaren
  // inte att nå används inte Vision alls: hellre att kunden fyller i själv
  // en stund än en räkning från Google.
  const withinQuota = await hitShared(monthQuotaKey(), MONTH_WINDOW_MS, MONTHLY_LIMIT);
  if (withinQuota !== true) {
    if (withinQuota === null) console.warn('[ocr-vision] Kvoträknaren (hit_rate_limit) gick inte att nå, Vision används inte.');
    else await giveBackShared(monthQuotaKey());
    await giveBack();
    res.status(429).json({ error: 'Månadens kvot är slut, fyll i uppgifterna själv.', code: 'quota' });
    return;
  }
  counted.push(monthQuotaKey());
  // Larm vid 80 % och 95 % av taket, en gång per månad och nivå (exakt
  // träff på räknaren, så bara ett anrop larmar). Taket höjs med
  // OCR_VISION_MONTHLY_LIMIT i Vercel.
  const usedNow = await peekShared(monthQuotaKey());
  for (const share of [0.8, 0.95]) {
    if (usedNow === Math.ceil(MONTHLY_LIMIT * share)) {
      await logSystemEvent('vision_quota', `${usedNow.toLocaleString('sv-SE')} av ${MONTHLY_LIMIT.toLocaleString('sv-SE')} avläsningar använda den här månaden (${Math.round(share * 100)} %). Höj OCR_VISION_MONTHLY_LIMIT i Vercel om det behövs.`, { alertKey: `vision_quota_${share}` });
    }
  }

  const read = await readWithVision(doc, apiKey);
  if (!read.ok) {
    await giveBack();
    // Statussidan räknar bara de här (api/_status.js), aldrig felrapporter
    // från webbläsaren: dem kan vem som helst skicka (granskningen 2026-10-28).
    await logSystemEvent('vision_error', `${doc.isPdf ? 'PDF' : 'bild'}: ${read.error} (${read.status})\nKonto: ${user.id}`);
    res.status(read.status).json({ error: read.error });
    return;
  }
  res.status(200).json({ text: read.text, lines: read.lines });
}

export default withSentry(handler, '/api/ocr-vision');
