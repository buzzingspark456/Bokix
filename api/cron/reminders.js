import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import Stripe from 'stripe';
import { syncStripeLedger } from '../stripe/_ledgerSync.js';
import { applySecurityHeaders } from '../_security.js';
import { hasResendApiKey, sendWithFallback } from '../_resend.js';
import { trySendFromOwnAddress } from '../_smtp.js';
import { buildInvoiceReminderHtml, buildVatDeadlineHtml, buildAgiDeadlineHtml, buildTrialEndingHtml } from '../_emailTemplates.js';
import { nextVatDeadline, nextAgiDeadline, vatContextFor } from '../../src/utils/declarationDeadlines.js';
import { planFromId } from '../../src/utils/plans.js';
import { runDataRetention } from './_dataRetention.js';
import { logSystemEvent } from '../_systemEvents.js';
import { hasPaidAccess } from '../_auth.js';
import { syncOnslipConnection } from '../_onslip.js';
import { syncShopifyConnection } from '../_shopify.js';
import { refreshZettleToken, fetchZettlePurchases, fetchZettleFinanceTransactions, zettleFinanceRows, zettleGiftcardAmount, zettlePaymentsList } from '../zettle/_client.js';
import { invoiceCustomerRemaining } from '../../src/utils/rotRutConfig.js';
import { withSentry } from '../_sentry.js';
import { withTablesState } from '../_companyStore.js';
import { processDueTrustpilotInvites } from './_trustpilotInvites.js';
import { processOnboardingEmails } from './_onboardingEmails.js';
import { dueStage, sendDunningStage, buildDunningEmail } from '../_dunning.js';

// Bugkritiskt (lokal utveckling, samma orsak/fix som api/_resend.js): måste
// vara en LAT, memoiserad getter, inte en toppnivå-konstant. server.js
// importerar den här filens handler direkt (se kommentaren vid
// remindersHandler-importen där) — ES-moduler evaluerar hela importgrafen
// INNAN server.js:s egen dotenv.config() körs, så en toppnivå-läsning av
// process.env.STRIPE_SECRET_KEY här hade fångat ett tomt värde lokalt.
// Vercel-produktionen opåverkad (env-variabler finns redan satta innan
// någon modul evalueras där).
let stripeClient;
function getStripeClient() {
  if (stripeClient !== undefined) return stripeClient;
  const stripeSecretKey = process.env.STRIPE_SECRET_KEY || null;
  stripeClient = stripeSecretKey && !stripeSecretKey.startsWith('pk_')
    ? new Stripe(stripeSecretKey, {
        // apiVersion removed to use Stripe account default
      })
    : null;
  return stripeClient;
}

// Vercel Cron (vercel.json: crons) anropar den här EN gång/dag — den ENDA
// nya funktionen för hela "automatiska påminnelser"-funktionen (Vercels
// 12-funktionsgräns, Hobby-plan, redan på 11/12 efter api/company-access.js
// — se filkommentaren där). Hanterar därför SEX olika sorters påminnelser/
// underlag i en enda körning istället för sex separata cron-endpoints:
//   1) Fakturapåminnelse till KUNDEN, N dagar efter förfallodatum
//   2) Momsdeklarations-deadline till FÖRETAGET, N dagar innan
//   3) AGI-deadline till FÖRETAGET, N dagar innan
//   4) Trial-slut-påminnelse till KONTOT, N dagar innan kortet dras
//   5) Stripe-bokföringsunderlag från KUNDENS anslutna Stripe-konto
//      (betalningar/utbetalningar/avgifter, se stripe_ledger_events i
//      supabase-setup.sql och ReviewQueue.jsx för resten av flödet)
//   6) Zettle-bokföringsunderlag (kortförsäljning) från KUNDENS anslutna
//      Zettle-konto — samma idé som punkt 5, se zettle_ledger_events i
//      supabase-setup.sql. "Pops up" en gång om dagen (den här cronens
//      schema i vercel.json), inte i realtid — Zettle skickar ingen
//      webhook Bokix lyssnar på, det här är en daglig hämtning.
//
// Ingen SQL-tabell med enskilda fakturor finns (allt ligger i user_data.
// state, en JSONB-blob per användare) — det går alltså INTE att göra en
// riktad "WHERE dueDate = ..."-fråga. Den här funktionen läser istället
// VARJE users hela state (service-role, kringgår RLS med avsikt — det är
// en betrodd serverprocess, ingen mänsklig anropare) och letar i JS.
// Fullständig genomsökning på varje körning, en gång om dagen — helt rimligt
// för en liten/medelstor kundbas, men skalar INTE till tiotusentals företag
// med hundratals fakturor vardera. Om det blir aktuellt: bygg om till en
// egen, indexerad "påminnelser att skicka"-tabell istället för att gissa i
// förväg — se plan-diskussionen för samma resonemang.
// (Punkt 4 och 5 ovan är INTE med i den begränsningen — de läser
// public.subscriptions/public.stripe_ledger_events, riktiga SQL-tabeller
// med riktade frågor, inte user_data-blobben.)
// `enabled` är kvar som det GAMLA, gemensamma på/av-fältet — bara som
// fallback (se invoiceRemindersOn/declarationRemindersOn nedan) för ett
// företag som sparade sin inställning innan Notiser-fliken delade upp den
// i "Förfallna fakturor" (invoiceRemindersEnabled) och "Moms & deklaration"
// (declarationRemindersEnabled), Settings.jsx. Nya företag/sparningar
// skriver de två nya fälten, aldrig `enabled`.
const DEFAULT_NOTIFICATIONS = { enabled: true, invoiceReminderDays: 3, declarationReminderDays: 7, agiRemindersSent: {} };
const SITE_URL = 'https://www.bokix.se';
// Kundrapporterad brist: ingen påminnelse skickades innan kortet drogs
// första gången efter provperioden — se TermsPolicy.jsx/PaymentRequiredGate.
// jsx ("30 dagar gratis, avsluta innan dess så kostar det ingenting"), ett
// löfte som kräver att kunden FAKTISKT hinner få veta att tiden går ut.
const TRIAL_REMINDER_DAYS_BEFORE = 3;

// Skalningsskydd (kodgranskning): user_data-genomsökningen längre ner gör en
// riktig avvaktad nätverksbegäran (Resend, Stripe) per företag som faktiskt
// har något att påminna om — med tillräckligt många aktiva företag samma
// dag kan EN daglig körning i teorin ta längre än funktionens exekverings-
// gräns, oavsett vilken den faktiskt är (Vercel höjde nyligen Hobby-planens
// standardgräns rejält med Fluid compute, men den här filen kan inte läsa av
// projektets faktiska inställning, och en felaktigt optimistisk gissning här
// är värre än en för försiktig — se checkpoint-resonemanget nedan). Satt
// medvetet lågt med bred marginal, inte som en gissning på plattformens
// exakta gräns: konsekvensen av att stanna för tidigt är bara att en
// fullständig genomsökning sprids ut över fler dagars körningar (se
// cron_progress i supabase-setup.sql), aldrig ett avbrutet skriv-anrop.
// Sedan 2026-10-08 har funktionen 300 s (vercel.json, Pro-planen), så
// budgeten är 240 s: med 8 s hade några hundra konton spritt ut en
// genomsökning över flera dygn och påminnelserna kommit dagar för sent.
const TIME_BUDGET_MS = 240_000;

const daysBetween = (a, b) => Math.round((a - b) / 86400000);

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

async function handler(req, res) {
  const startTime = Date.now();
  applySecurityHeaders(res);

  // Delad hemlighet, inte requireAuthedUser — en cron-körning har ingen
  // mänsklig inloggad session. Vercel skickar automatiskt
  // `Authorization: Bearer $CRON_SECRET` på sina egna schemalagda anrop så
  // fort miljövariabeln finns satt i projektet; samma header går att sätta
  // manuellt för att trigga/testa körningen (se README-verifieringssteg).
  const expectedSecret = process.env.CRON_SECRET;
  const authHeader = req.headers['authorization'] || '';
  // Säkerhetsgranskningen: `!==` på en hemlighet är en icke-konstant-tids-
  // jämförelse (returnerar vid FÖRSTA avvikande tecknet) — teoretiskt
  // läcker det via svarstiden hur många tecken av CRON_SECRET som redan
  // stämmer. Bytt till crypto.timingSafeEqual, samma mönster som
  // _signedToken.js:s signaturjämförelse redan använder. Längdkollen
  // (Buffer.byteLength) FÅR göras icke-konstant — bara innehållet, inte
  // längden, är det som ska vara svårt att sidokanalsläsa ut.
  const expectedHeader = `Bearer ${expectedSecret || ''}`;
  const expectedBuf = Buffer.from(expectedHeader);
  const actualBuf = Buffer.from(authHeader);
  const authorized = !!expectedSecret
    && expectedBuf.length === actualBuf.length
    && crypto.timingSafeEqual(expectedBuf, actualBuf);
  if (!authorized) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  if (!hasResendApiKey()) {
    res.status(503).json({ error: 'RESEND_API_KEY saknas — kan inte skicka påminnelser.' });
    return;
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    res.status(503).json({ error: 'SUPABASE_SERVICE_ROLE_KEY saknas.' });
    return;
  }
  const admin = createClient(supabaseUrl, serviceRoleKey);

  // Dry run: ?dryRun=true — beräknar EXAKT samma sak (vilka påminnelser som
  // skulle skickas idag) men skickar aldrig något riktigt mejl via Resend
  // och skriver aldrig tillbaka några remindersSent-markörer. Enda säkra
  // sättet att verifiera att den här endpointen faktiskt fungerar utan
  // risk att mejla en riktig kund — se `summary.wouldSend` för vad en
  // skarp körning skulle ha gjort.
  const dryRun = req.query?.dryRun === 'true' || req.query?.dryRun === '1';

  const summary = { dryRun, usersScanned: 0, invoiceReminders: 0, vatReminders: 0, agiReminders: 0, trialReminders: 0, dunningEmails: 0, cardExpiryEmails: 0, trustpilotInvites: { sent: 0, wouldSend: 0, failed: 0, errors: [] }, stripeLedgerEvents: 0, zettleLedgerEvents: 0, skippedUnpaid: 0, errors: [], wouldSend: [] };

  try {
    const today = startOfToday();

    try {
      summary.trustpilotInvites = await processDueTrustpilotInvites(admin, { dryRun });
      if (summary.trustpilotInvites.wouldSend) {
        summary.wouldSend.push({ type: 'trustpilot_invite', count: summary.trustpilotInvites.wouldSend });
      }
      if (summary.trustpilotInvites.errors.length) {
        summary.errors.push(...summary.trustpilotInvites.errors);
      }
    } catch (err) {
      summary.errors.push(`Trustpilot-inbjudningar: ${err.message}`);
    }

    // Kom igång-mejlen till NYA konton (aldrig befintliga, se _onboardingEmails.js).
    try {
      summary.onboardingEmails = await processOnboardingEmails(admin, { dryRun, siteUrl: SITE_URL });
      if (summary.onboardingEmails.wouldSend.length) {
        summary.wouldSend.push(...summary.onboardingEmails.wouldSend.map(w => ({ type: 'onboarding', ...w })));
      }
      if (summary.onboardingEmails.errors.length) summary.errors.push(...summary.onboardingEmails.errors);
    } catch (err) {
      summary.errors.push(`Kom igång-mejl: ${err.message}`);
    }

    // ── 4) Trial-slut-påminnelse till KONTOT ── körs FÖRST och separat
    // från user_data-genomsökningen nedan — public.subscriptions är en
    // riktig tabell, ingen anledning att vänta på/blanda ihop med
    // JSONB-scanningen. is('trial_reminder_sent_at', null) är dedup-
    // markören (supabase-setup.sql) — utan den skulle "daysLeft <=" (robust
    // mot ett missat cron-pass, se samma resonemang för moms/AGI nedan)
    // skicka om mejlet varje dag ända fram till att provperioden tar slut.
    try {
      const { data: trialRows, error: trialError } = await admin
        .from('subscriptions')
        .select('id, user_id, trial_ends_at, plan')
        .eq('status', 'trialing')
        .is('trial_reminder_sent_at', null)
        .not('trial_ends_at', 'is', null);
      if (trialError) throw trialError;

      for (const row of trialRows || []) {
        const daysLeft = daysBetween(new Date(row.trial_ends_at), today);
        if (daysLeft > TRIAL_REMINDER_DAYS_BEFORE || daysLeft < 0) continue;

        try {
          if (dryRun) {
            summary.wouldSend.push({ type: 'trial', userId: row.user_id, trialEndsAt: row.trial_ends_at, daysLeft });
            summary.trialReminders += 1;
            continue;
          }
          // E-postadressen finns bara i auth.users, inte i user_data/
          // subscriptions — samma admin-klient (service-role) som redan
          // används här, GoTrue-admin-uppslag istället för en egen kopia av
          // kontots e-post i subscriptions-tabellen.
          const { data: authUserData, error: authError } = await admin.auth.admin.getUserById(row.user_id);
          const recipient = authUserData?.user?.email;
          if (authError || !recipient) {
            summary.errors.push(`trial ${row.user_id}: kunde inte slå upp kontots e-postadress`);
            continue;
          }

          // Beloppet ur kundens EGNA plan, inte 179 kr för alla: mejlet
          // säger vad som faktiskt dras när provperioden tar slut. Saknad
          // plan (konton från innan nivåerna fanns) faller tillbaka på 179,
          // samma nivå som checkouten själv använder utan angiven plan.
          const trialPlan = planFromId(row.plan);
          const html = buildTrialEndingHtml({
            trialEndsAt: row.trial_ends_at,
            monthlyPrice: trialPlan ? trialPlan.price : 179,
            siteUrl: SITE_URL,
          });
          const result = await sendWithFallback({
            to: [recipient],
            subject: 'Din provperiod hos Bokix går snart ut',
            html,
          });
          if (!result.ok) throw new Error(result.data?.message || 'Resend-fel');

          const { error: markError } = await admin
            .from('subscriptions')
            .update({ trial_reminder_sent_at: new Date().toISOString() })
            .eq('id', row.id);
          if (markError) throw markError;

          summary.trialReminders += 1;
        } catch (err) {
          summary.errors.push(`trial ${row.user_id}: ${err.message}`);
        }
      }
    } catch (err) {
      summary.errors.push(`trial scan: ${err.message}`);
    }
    // ── 5) Misslyckad betalning (2026-11-27) ── påminnelser dag 3, 7, 12, 14,
    // 28 och 30 efter första misslyckade dragningen (dag 0 skickas av webhooken,
    // eller här om den missades). Se api/_dunning.js.
    try {
      let { data: failRows, error: failError } = await admin
        .from('subscriptions')
        .select('id, user_id, status, plan, payment_failed_at, payment_reminder_stage')
        .not('payment_failed_at', 'is', null);
      if (failError && /payment_failed_at|payment_reminder_stage/.test(failError.message || '')) failRows = []; // migrationen inte körd än
      else if (failError) throw failError;
      for (const row of failRows || []) {
        const due = dueStage(row);
        if (!due) continue;
        try {
          if (await sendDunningStage(admin, row, due, { dryRun })) {
            summary.dunningEmails += 1;
            if (dryRun) summary.wouldSend.push({ type: 'payment_' + due.key, userId: row.user_id });
          }
        } catch (err) {
          summary.errors.push(`betalning ${row.user_id}: ${err.message}`);
        }
      }
    } catch (err) {
      summary.errors.push(`betalning scan: ${err.message}`);
    }

    // ── 6) Kortet går ut snart ── 14 dagar före månadens slut när kortet
    // abonnemanget dras från går ut den månaden. En gång per kort.
    try {
      const stripe = getStripeClient();
      let { data: activeRows, error: activeError } = await admin
        .from('subscriptions')
        .select('id, user_id, stripe_subscription_id, card_expiry_reminded_for')
        .eq('status', 'active')
        .not('stripe_subscription_id', 'is', null);
      if (activeError && /card_expiry_reminded_for/.test(activeError.message || '')) activeRows = [];
      else if (activeError) throw activeError;
      const nowDate = new Date();
      const monthEnd = new Date(Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() + 1, 0));
      const daysToMonthEnd = Math.ceil((monthEnd - nowDate) / 86400000);
      const thisMonth = `${nowDate.getUTCFullYear()}-${String(nowDate.getUTCMonth() + 1).padStart(2, '0')}`;
      if (stripe && daysToMonthEnd <= 14) {
        for (const row of activeRows || []) {
          if (row.card_expiry_reminded_for === thisMonth) continue;
          try {
            const sub = await stripe.subscriptions.retrieve(row.stripe_subscription_id);
            let pmId = typeof sub.default_payment_method === 'string' ? sub.default_payment_method : sub.default_payment_method?.id;
            if (!pmId) {
              const customer = await stripe.customers.retrieve(typeof sub.customer === 'string' ? sub.customer : sub.customer?.id);
              const dpm = customer?.invoice_settings?.default_payment_method;
              pmId = typeof dpm === 'string' ? dpm : dpm?.id;
            }
            if (!pmId) continue;
            const pm = await stripe.paymentMethods.retrieve(pmId);
            const exp = pm?.card ? `${pm.card.exp_year}-${String(pm.card.exp_month).padStart(2, '0')}` : null;
            if (exp !== thisMonth) continue;
            if (dryRun) {
              summary.cardExpiryEmails += 1;
              summary.wouldSend.push({ type: 'card_expiring', userId: row.user_id });
              continue;
            }
            const { data: authUserData } = await admin.auth.admin.getUserById(row.user_id);
            const to = authUserData?.user?.email;
            if (!to) continue;
            const mail = buildDunningEmail({ key: 'cardExpiring' });
            const result = await sendWithFallback({ to: [to], subject: mail.subject, html: mail.html });
            if (!result.ok) throw new Error(result.data?.message || 'Resend-fel');
            await admin.from('subscriptions').update({ card_expiry_reminded_for: thisMonth }).eq('id', row.id);
            summary.cardExpiryEmails += 1;
          } catch (err) {
            summary.errors.push(`kort ${row.user_id}: ${err.message}`);
          }
        }
      }
    } catch (err) {
      summary.errors.push(`kort scan: ${err.message}`);
    }

    // Sidindelad hämtning, inte ett enda .select() — PostgREST (Supabase)
    // begränsar tyst ett oavgränsat svar till projektets "max rows"
    // (default 1000). Utan detta skulle cronen efter ~1000 rader i
    // user_data sluta se resten av användarna helt tyst, trots
    // kommentaren ovan om "fullständig genomsökning" — och ingen error
    // hade avslöjat det.
    //
    // Checkpoint (se cron_progress i supabase-setup.sql och TIME_BUDGET_MS
    // ovan): fortsätter från senast FÄRDIGBEHANDLADE user_id i stället för
    // att alltid börja om från början — annars skulle en körning som tar
    // slut på tid varje dag bara hinna med samma första sida användare i
    // user_id-ordning, och resten skulle aldrig någonsin nås. Sidan/raden
    // hämtas OCH bearbetas varvat (inte "hämta allt, bearbeta sen") så att
    // tidsbudgeten också täcker själva hämtningen för en väldigt stor
    // tabell, inte bara e-postutskicken.
    // 50 åt gången: varje rad är ett helt konto med all bokföring.
    const PAGE_SIZE = 50;
    const { data: progressRow, error: progressError } = await admin
      .from('cron_progress')
      .select('cursor_value')
      .eq('id', 'reminders')
      .maybeSingle();
    if (progressError) summary.errors.push(`cron_progress läsning: ${progressError.message}`);
    const cursor = progressRow?.cursor_value || null;

    let lastCompletedUserId = cursor;
    let completedFullPass = true;

    // Påminnelser, Stripe- och Zettle-underlag är betalda funktioner: ett
    // konto som slutat betala ska inte få dem skickade eller synkade i det
    // tysta. Hämtar alla betalande konton i EN fråga; bara de som inte finns
    // där (gratiskonton, UF, eller om frågan misslyckas) slås upp var för sig.
    const { data: paidRows, error: paidError } = await admin
      .from('subscriptions')
      .select('user_id')
      .in('status', ['trialing', 'active', 'past_due']);
    const paidUserIds = paidError ? null : new Set((paidRows || []).map(r => r.user_id));

    // Smal läsning (supabase-2026-10-17-smalare-nattjobb.sql): bara de
    // delar av varje företag som jobbet läser, inte hela kontot. Saknas
    // funktionen läses hela konton som förut.
    let slimPages = true;
    let after = cursor;
    pageLoop:
    for (let from = 0; ; from += PAGE_SIZE) {
      if (Date.now() - startTime > TIME_BUDGET_MS) { completedFullPass = false; break; }

      let page = null;
      if (slimPages) {
        const { data, error } = await admin.rpc('cron_reminder_page', { p_after: after, p_limit: PAGE_SIZE });
        if (error && (error.code === 'PGRST202' || /cron_reminder_page/.test(error.message || ''))) slimPages = false;
        else if (error) throw error;
        else page = data;
      }
      if (!slimPages) {
        let pageQuery = admin
          .from('user_data')
          .select('user_id, state')
          .not('state', 'is', null)
          .order('user_id', { ascending: true })
          .limit(PAGE_SIZE);
        if (after) pageQuery = pageQuery.gt('user_id', after);
        const { data, error: pageError } = await pageQuery;
        if (pageError) throw pageError;
        page = data;
      }
      if (!page || page.length === 0) break;
      after = page[page.length - 1].user_id;
      // Konton i tabelläget läses ur tabellerna (_companyStore.js).
      page = await withTablesState(admin, page);

      for (const row of page) {
        if (Date.now() - startTime > TIME_BUDGET_MS) { completedFullPass = false; break pageLoop; }
        summary.usersScanned += 1;
        if (!paidUserIds?.has(row.user_id) && !(await hasPaidAccess(admin, row.user_id))) {
          summary.skippedUnpaid += 1;
          lastCompletedUserId = row.user_id;
          continue;
        }
        const companies = row.state?.companies || {};

        for (const [companyId, companyData] of Object.entries(companies)) {
          const notif = { ...DEFAULT_NOTIFICATIONS, ...(companyData.company?.notifications || {}) };
          // Två oberoende kategorier i stället för EN gemensam `enabled`
          // (Inställningar → Notiser: "Förfallna fakturor"/"Moms &
          // deklaration"). `?? notif.enabled` är bakåtkompatibiliteten:
          // ett företag som bara har det gamla `enabled`-fältet sparat
          // (aldrig rört de nya kategorierna) får samma beteende som förut
          // på båda — annars hade en gammal `enabled: false` tystnat och
          // sen plötsligt återuppstått som "på" för kategorier fältet
          // aldrig visste om.
          // "E-postnotiser" (emailNotificationsEnabled): huvudströmbrytaren
          // ovanför alla kategorier — samma fält som App.jsx:s betalnings-
          // notismejl (handleRegisterInvoicePayment) kollar. Av här stänger
          // ALLT den här cronen skickar, oavsett vad de enskilda
          // kategorierna nedan säger.
          const emailNotificationsOn = notif.emailNotificationsEnabled ?? true;
          const invoiceRemindersOn = emailNotificationsOn && (notif.invoiceRemindersEnabled ?? notif.enabled);
          const declarationRemindersOn = emailNotificationsOn && (notif.declarationRemindersEnabled ?? notif.enabled);

          if (!invoiceRemindersOn && !declarationRemindersOn) continue;

          // Samlar vad som FAKTISKT ändrades för DEN HÄR companyn så bara
          // ändrade fält skrivs tillbaka (set_company_field, ett fält i
          // taget) — aldrig ett helblobs-upsert från cronen.
          const changedFields = new Set();

          // ── 1) Fakturapåminnelser till kunden ── gated på invoiceRemindersOn
          // (tom lista i stället för en if-sats runt hela blocket — for-
          // loopen nedan itererar då noll gånger, minsta möjliga ändring).
          const invoices = invoiceRemindersOn && Array.isArray(companyData.invoices) ? companyData.invoices : [];
          for (const inv of invoices) {
            if (inv.status === 'paid' || inv.status === 'draft' || !inv.dueDate) continue;
            const daysOverdue = daysBetween(today, new Date(`${inv.dueDate}T00:00:00`));
            if (daysOverdue < notif.invoiceReminderDays) continue;

            const marker = `overdue_${notif.invoiceReminderDays}d`;
            if (inv.remindersSent?.includes(marker)) continue;

            const customer = (companyData.contacts || []).find(c => c.id === inv.customerId);
            if (!customer?.email) continue;

            try {
              if (dryRun) {
                summary.wouldSend.push({ type: 'invoice', companyId, to: customer.email, invoiceNumber: inv.invoiceNumber, daysOverdue });
                summary.invoiceReminders += 1;
                continue;
              }
              // Kundens del: vid ROT/RUT betalar Skatteverket avdraget.
              const remainingDue = invoiceCustomerRemaining(inv);
              const html = buildInvoiceReminderHtml({ invoice: inv, customer, company: companyData.company, grossAmount: remainingDue });
              // Har företaget kopplat sin egen adress ska påminnelsen komma
              // därifrån, precis som fakturan gjorde. En påminnelse från en
              // annan avsändare än fakturan ser ut som ett bedrägeriförsök.
              const subject = `Betalningspåminnelse – faktura ${inv.invoiceNumber}`;
              const own = await trySendFromOwnAddress(row.user_id, companyId, {
                to: customer.email,
                subject,
                html,
                ...(companyData.company?.email ? { replyTo: companyData.company.email } : {}),
              });
              const result = own.used && own.ok
                ? { ok: true, data: { id: own.id } }
                : await sendWithFallback({
                to: [customer.email],
                subject,
                html,
                // Svar ska gå till FÖRETAGET som skickar påminnelsen, inte
                // till Bokix. Samma reply_to som fakturautskicket självt
                // redan sätter (Invoices.jsx → api/email/send-invoice.js).
                // Blev skarpt när systemavsändaren byttes från en
                // noreply-adress till support@bokix.se: utan det här
                // hamnar kundens "jag har redan betalat" i Bokix
                // supportinkorg i stället för hos den som fakturerat.
                // Bara när företaget har en e-postadress ifylld — Resend
                // avvisar en tom reply_to.
                ...(companyData.company?.email ? { reply_to: companyData.company.email } : {}),
              }, companyData.company);
              if (!result.ok) throw new Error(result.data?.message || 'Resend-fel');

              inv.remindersSent = [...(inv.remindersSent || []), marker];
              changedFields.add('invoices');
              summary.invoiceReminders += 1;
            } catch (err) {
              summary.errors.push(`invoice ${inv.id} (${companyId}): ${err.message}`);
            }
          }

          // ── 2) Momsdeklarations-deadline till företaget ──
          // "<=" (inte "===") av samma skäl som fakturapåminnelsen ovan: ett
          // enda missat cron-pass (deploy-fönster, kall start, avbrott) skulle
          // annars göra att daysLeft aldrig träffar exakt N igen för den här
          // perioden och påminnelsen uteblir helt. remindersSent-markören
          // nedan gör ändå att den bara skickas EN gång per period.
          const vatDeadline = declarationRemindersOn ? nextVatDeadline(companyData.company, companyData.vatPeriods || {}, vatContextFor(companyData.company, companyData.verifications || [])) : null;
          if (vatDeadline && vatDeadline.daysLeft <= notif.declarationReminderDays) {
            const periodKey = vatDeadline.key;
            const period = (companyData.vatPeriods || {})[periodKey] || {};
            const marker = `deadline_${notif.declarationReminderDays}d`;
            const recipient = companyData.company?.email;
            if (!period.remindersSent?.includes(marker) && recipient) {
              try {
                if (dryRun) {
                  summary.wouldSend.push({ type: 'vat', companyId, to: recipient, quarter: vatDeadline.quarter, year: vatDeadline.year, daysLeft: vatDeadline.daysLeft });
                  summary.vatReminders += 1;
                } else {
                  const html = buildVatDeadlineHtml({ company: companyData.company, deadline: vatDeadline, siteUrl: SITE_URL });
                  const result = await sendWithFallback({
                    to: [recipient],
                    subject: `Påminnelse: momsdeklaration för ${vatDeadline.label} ska in ${vatDeadline.dueDate.toLocaleDateString('sv-SE')}`,
                    html,
                  }, companyData.company);
                  if (!result.ok) throw new Error(result.data?.message || 'Resend-fel');

                  companyData.vatPeriods = { ...(companyData.vatPeriods || {}), [periodKey]: { ...period, remindersSent: [...(period.remindersSent || []), marker] } };
                  changedFields.add('vatPeriods');
                  summary.vatReminders += 1;
                }
              } catch (err) {
                summary.errors.push(`vat ${companyId}: ${err.message}`);
              }
            }
          }

          // ── 3) AGI-deadline till företaget ── samma declarationRemindersOn-
          // spärr som momsdeadlinen ovan (kategorin "Moms & deklaration").
          if (declarationRemindersOn && Array.isArray(companyData.employees) && companyData.employees.length > 0) {
            const agiDeadline = nextAgiDeadline(today);
            // Samma "<=" istället för "===" som för momsdeadlinen ovan, och
            // av samma skäl — robust mot ett missat cron-pass.
            if (agiDeadline.daysLeft <= notif.declarationReminderDays) {
              const marker = `deadline_${notif.declarationReminderDays}d`;
              const sentForPeriod = notif.agiRemindersSent?.[agiDeadline.periodKey] || [];
              const recipient = companyData.company?.email;
              if (!sentForPeriod.includes(marker) && recipient) {
                try {
                  if (dryRun) {
                    summary.wouldSend.push({ type: 'agi', companyId, to: recipient, periodKey: agiDeadline.periodKey, daysLeft: agiDeadline.daysLeft });
                    summary.agiReminders += 1;
                  } else {
                    const html = buildAgiDeadlineHtml({ company: companyData.company, deadline: agiDeadline, siteUrl: SITE_URL });
                    const result = await sendWithFallback({
                      to: [recipient],
                      subject: `Påminnelse: AGI för ${agiDeadline.periodKey} ska in ${agiDeadline.dueDate.toLocaleDateString('sv-SE')}`,
                      html,
                    }, companyData.company);
                    if (!result.ok) throw new Error(result.data?.message || 'Resend-fel');

                    companyData.company = {
                      ...companyData.company,
                      notifications: {
                        ...notif,
                        agiRemindersSent: { ...notif.agiRemindersSent, [agiDeadline.periodKey]: [...sentForPeriod, marker] },
                      },
                    };
                    changedFields.add('company');
                    summary.agiReminders += 1;
                  }
                } catch (err) {
                  summary.errors.push(`agi ${companyId}: ${err.message}`);
                }
              }
            }
          }

          // ── 5) Stripe-bokföringsunderlag från kundens anslutna konto ──
          // Skriver till EN EGEN tabell (stripe_ledger_events), inte via
          // changedFields/set_company_field nedan som resten av loopen — se
          // filkommentaren i supabase-setup.sql för varför (samma "aldrig
          // rakt in i user_data.state"-skäl som stripe_payment_events/
          // subscriptions). Aldrig auto-bokfört: ReviewQueue.jsx föreslår en
          // kontering som användaren själv godkänner.
          const stripeAccountId = companyData.company?.stripeAccountId;
          const stripe = getStripeClient();
          if (stripe && stripeAccountId) {
            try {
              // Överlappande fönster (robust mot ett missat cron-pass), se
              // api/stripe/_ledgerSync.js.
              const { count } = await syncStripeLedger({
                admin, stripe, userId: row.user_id, companyId, stripeAccountId,
                sinceSeconds: 4 * 86400, dryRun,
              });
              if (dryRun && count) summary.wouldSend.push({ type: 'stripe_ledger', companyId, count });
              summary.stripeLedgerEvents += count;
            } catch (err) {
              summary.errors.push(`stripe ledger ${companyId}: ${err.message}`);
            }
          }

          // ── 6) Zettle-bokföringsunderlag från kundens anslutna Zettle-konto ──
          // Skriver till EN EGEN tabell (zettle_ledger_events), samma skäl
          // som Stripe-blocket ovan. ReviewQueue.jsx föreslår kontering,
          // användaren godkänner — aldrig auto-bokfört.
          const zettleRefreshToken = companyData.company?.zettleRefreshToken;
          const zettleClientId = process.env.ZETTLE_CLIENT_ID;
          const zettleClientSecret = process.env.ZETTLE_CLIENT_SECRET;
          // Provläget (dryRun) hoppar över Zettle helt: varje förnyelse gör den
          // gamla refresh-token ogiltig, och provläget sparar inte den nya, så
          // en provkörning hade kopplat bort kundens Zettle.
          if (dryRun && zettleRefreshToken) summary.wouldSend.push({ type: 'zettle_skipped_in_dry_run', companyId });
          if (!dryRun && zettleRefreshToken && zettleClientId && zettleClientSecret) {
            try {
              // Zettles access-token lever bara 2 timmar (se _client.js) —
              // cronen kör en gång om dagen, så en sparad access-token är
              // ALLTID för gammal. Förnya ovillkorligt varje körning
              // istället för att jämföra mot zettleTokenExpiresAt — enklare
              // och kan inte hamna fel av en klock-/tidszonsbugg.
              const refreshed = await refreshZettleToken({
                clientId: zettleClientId,
                clientSecret: zettleClientSecret,
                refreshToken: zettleRefreshToken,
              });

              if (!dryRun) {
                const { error: tokenError } = await admin.rpc('set_company_zettle_tokens', {
                  p_user_id: row.user_id,
                  p_company_id: companyId,
                  p_access_token: refreshed.accessToken,
                  p_refresh_token: refreshed.refreshToken,
                  p_expires_at: refreshed.expiresAt,
                });
                if (tokenError) throw tokenError;
              }

              // Samma överlappande 4-dagarsfönster som Stripe-blocket ovan
              // — robust mot ett missat cron-pass. UNIQUE(zettle_purchase_
              // uuid) + ignoreDuplicates gör en omkörning av samma dagar
              // ofarlig.
              const lookbackDays = 4;
              const endDate = new Date();
              const startDate = new Date(endDate.getTime() - lookbackDays * 86400000);
              const purchases = await fetchZettlePurchases({
                accessToken: refreshed.accessToken,
                startDate: startDate.toISOString().slice(0, 10),
                endDate: endDate.toISOString().slice(0, 10),
              });

              if (purchases.length > 0) {
                const toInsert = purchases
                  // purchaseUUID1 är den nuvarande, rekommenderade identifieraren
                  // (purchaseUUID är den gamla, avvecklade) — se _client.js.
                  .filter(p => p.purchaseUUID1)
                  .map(p => ({
                    user_id: row.user_id,
                    company_id: companyId,
                    zettle_purchase_uuid: p.purchaseUUID1,
                    purchase_number: p.purchaseNumber ?? null,
                    amount: (p.amount || 0) / 100,
                    vat_amount: (p.vatAmount || 0) / 100,
                    currency: p.currency || 'SEK',
                    // `refund` = den här RADEN är själva återbetalningen.
                    // `refunded` (en tidigare försäljning som SENARE fått en
                    // återbetalning) hanteras inte separat här — den
                    // ursprungliga försäljningsraden syns fortfarande som
                    // den var, återbetalningen dyker upp som sin EGEN rad.
                    is_refund: Boolean(p.refund),
                    // Flera betalsätt i samma köp (t.ex. kort + kontant) blir SPLIT och
                    // hanteras för hand; förut användes bara det första (2026-12-06).
                    payment_type: (p.payments?.length || 0) > 1 ? 'SPLIT' : (p.payments?.[0]?.type || null),
                    // Sålda presentkort bokas på 2421 utan moms (src/utils/zettleLedger.js).
                    giftcard_amount: zettleGiftcardAmount(p),
                    payments: zettlePaymentsList(p),
                    created_at_zettle: p.timestamp || p.created,
                  }));

                if (dryRun) {
                  summary.wouldSend.push({ type: 'zettle_ledger', companyId, count: toInsert.length });
                  summary.zettleLedgerEvents += toInsert.length;
                } else {
                  let { error: insertError } = await admin
                    .from('zettle_ledger_events')
                    .upsert(toInsert, { onConflict: 'zettle_purchase_uuid', ignoreDuplicates: true });
                  // Kolumnen payments saknas (20261208_zettle_betalsatt.sql inte körd): spara utan.
                  if (insertError && /payments/.test(String(insertError.message || ''))) {
                    ({ error: insertError } = await admin
                      .from('zettle_ledger_events')
                      .upsert(toInsert.map(({ payments, ...rest }) => rest), { onConflict: 'zettle_purchase_uuid', ignoreDuplicates: true }));
                  }
                  if (insertError) throw insertError;
                  summary.zettleLedgerEvents += toInsert.length;
                }
              }

              // Avgifter och utbetalningar (Finance API), bara hela dagar
              // (slutar vid dagens början, UTC) så att en dags avgiftssumma
              // aldrig sparas halvfärdig. Egen felhantering: saknas kolumnen
              // kind (supabase-2026-10-17-zettle-avgifter.sql inte körd)
              // hämtas köpen ändå som förut.
              try {
                const dayStart = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate()));
                const fmt = (d) => d.toISOString().slice(0, 19);
                const finance = await fetchZettleFinanceTransactions({
                  accessToken: refreshed.accessToken,
                  start: fmt(new Date(dayStart.getTime() - lookbackDays * 86400000)),
                  end: fmt(dayStart),
                });
                const financeRows = zettleFinanceRows(finance, { userId: row.user_id, companyId });
                if (financeRows.length && dryRun) {
                  summary.wouldSend.push({ type: 'zettle_finance', companyId, count: financeRows.length });
                } else if (financeRows.length) {
                  const { error: financeError } = await admin
                    .from('zettle_ledger_events')
                    .upsert(financeRows, { onConflict: 'zettle_purchase_uuid', ignoreDuplicates: true });
                  if (financeError) throw financeError;
                  summary.zettleLedgerEvents += financeRows.length;
                }
              } catch (err) {
                summary.errors.push(`zettle avgifter/utbetalningar ${companyId}: ${err.message}`);
              }
            } catch (err) {
              summary.errors.push(`zettle ledger ${companyId}: ${err.message}`);
            }
          }

          // ── Skriv tillbaka bara det som faktiskt ändrades, ett fält i
          // taget via set_company_field (samma funktion som
          // api/company-access.js använder för en delad editors ändringar) —
          // aldrig ett helblobs-upsert från cronen. changedFields är redan
          // tomt vid dryRun (ingen av grenarna ovan lägger till något då),
          // men loopen skyddas explicit ändå — försvar i djupled, inte
          // enbart beroende av att inget hamnade i setet. ──
          if (dryRun) continue;
          for (const field of changedFields) {
            const { error: rpcError } = await admin.rpc('set_company_field', {
              p_user_id: row.user_id,
              p_company_id: companyId,
              p_field: field,
              p_value: companyData[field],
            });
            if (rpcError) summary.errors.push(`set_company_field ${field} (${companyId}): ${rpcError.message}`);
          }
        }

        // Den här ANVÄNDAREN (alla dess företag) är nu helt klar — flyttar
        // checkpointen hit, inte vid varje enskilt fält, så en tidsbudget som
        // tar slut MITT I en användares företagslista aldrig lämnar den
        // användaren halvbehandlad över ett cron-pass till nästa: nästa
        // körnings `.gt('user_id', cursor)` börjar om just den användaren
        // från noll (idempotent — remindersSent-markörerna ovan gör redan
        // utskickade påminnelser till ett billigt no-op, aldrig ett dubbelt
        // mejl).
        lastCompletedUserId = row.user_id;
      }

      if (page.length < PAGE_SIZE) break;
    }

    // completedFullPass: hela user_data hann genomsökas den här körningen
    // (ingen tidsbudget-avbrytning ovan) — nollställ checkpointen så NÄSTA
    // körning börjar om från början igen i stället för att stå still för
    // evigt på det sista user_id:t. Annars (avbruten av TIME_BUDGET_MS):
    // spara var vi kom, så nästa körning fortsätter därifrån.
    if (!dryRun) {
      const { error: checkpointError } = await admin
        .from('cron_progress')
        .upsert({ id: 'reminders', cursor_value: completedFullPass ? null : lastCompletedUserId, updated_at: new Date().toISOString() }, { onConflict: 'id' });
      if (checkpointError) summary.errors.push(`cron_progress skrivning: ${checkpointError.message}`);
    }
    summary.truncatedByTimeBudget = !completedFullPass;
    if (!completedFullPass) summary.resumeFrom = lastCompletedUserId;

    // ── 7) Onslip-dagsavslut (2026-12-03) ──
    // Kopplingarna ligger i en egen tabell (api/_onslip.js), inte på
    // företaget, så de gås igenom här för sig. Bara betalande konton, och
    // inte i provläget. Två veckor bakåt varje gång: missas en natt kommer
    // dagarna med nästa, dubbletter hoppas över.
    summary.onslipLedgerEvents = 0;
    if (!dryRun) {
      try {
        const { data: onslipRows, error: onslipError } = await admin.from('onslip_connections').select('*');
        // Tabellen finns inte förrän 20261203_onslip.sql är körd: inget att hämta, inget fel.
        const tableMissing = onslipError && (onslipError.code === '42P01' || onslipError.code === 'PGRST205');
        if (onslipError && !tableMissing) throw onslipError;
        for (const conn of onslipRows || []) {
          // Huvudgenomgången får ta 240 s av 300; Onslip får det mesta av resten.
          if (Date.now() - startTime > TIME_BUDGET_MS + 40_000) break;
          try {
            // eslint-disable-next-line no-await-in-loop
            if (!(await hasPaidAccess(admin, conn.user_id))) continue;
            // eslint-disable-next-line no-await-in-loop
            summary.onslipLedgerEvents += await syncOnslipConnection(admin, conn, { days: 14 });
          } catch (err) {
            summary.errors.push(`onslip ${conn.company_id}: ${err.message}`);
          }
        }
      } catch (err) {
        summary.errors.push(`onslip scan: ${err.message}`);
      }
    }

    // ── 8) Shopify-dagsavslut (2026-12-06) ──
    // Samma upplägg som Onslip: egen tabell, bara betalande konton, två
    // veckor bakåt varje natt, dubbletter hoppas över (api/_shopify.js).
    summary.shopifyLedgerEvents = 0;
    if (!dryRun) {
      try {
        const { data: shopRows, error: shopError } = await admin.from('shopify_connections').select('*');
        const shopTableMissing = shopError && (shopError.code === '42P01' || shopError.code === 'PGRST205');
        if (shopError && !shopTableMissing) throw shopError;
        for (const conn of shopRows || []) {
          if (Date.now() - startTime > TIME_BUDGET_MS + 50_000) break;
          try {
            // eslint-disable-next-line no-await-in-loop
            if (!(await hasPaidAccess(admin, conn.user_id))) continue;
            // eslint-disable-next-line no-await-in-loop
            summary.shopifyLedgerEvents += await syncShopifyConnection(admin, conn, { days: 14 });
          } catch (err) {
            summary.errors.push(`shopify ${conn.company_id}: ${err.message}`);
          }
        }
      } catch (err) {
        summary.errors.push(`shopify scan: ${err.message}`);
      }
    }

    // Datastädning (dataminimering) — se _dataRetention.js för vad som
    // städas och, viktigare, vad som ALDRIG rörs: allt som är
    // räkenskapsinformation omfattas av bokföringslagens arkivkrav och är
    // undantaget. Körs bara när hela genomgången hann klart, så en
    // tidsbudget-avbruten körning inte städar på halva underlaget.
    // Datastädningen har sin egen cron sedan 2026-10-08
    // (api/cron/data-retention.js), med egen tidsgräns. Här körs den bara
    // vid ett manuellt provanrop (?retention=1).
    if (completedFullPass && req.query?.retention) {
      summary.dataRetention = await runDataRetention(admin, { dryRun });
      if (summary.dataRetention.errors?.length) {
        summary.errors.push(...summary.dataRetention.errors);
        // Här ingår nattkopiorna (sjuårsarkivet): ett fel är värt ett larm.
        await logSystemEvent('cron_failed', `Nattkopior/städning: ${summary.dataRetention.errors.slice(0, 5).join('; ')}`);
      }
    }

    res.status(200).json(summary);
  } catch (error) {
    console.error('Cron reminders error:', error);
    await logSystemEvent('cron_failed', `Påminnelser/städning: ${error?.message || error}`);
    res.status(500).json({ error: error?.message || 'Cron-körningen misslyckades.', partialSummary: summary });
  }
}

export default withSentry(handler, '/api/cron/reminders');
