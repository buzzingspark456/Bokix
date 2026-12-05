import { applySecurityHeaders } from '../_security.js';
import Stripe from 'stripe';
import { recordStripePaymentEvent } from './_paymentEvents.js';
import { upsertSubscription, stripePeriodEnd } from './_subscriptions.js';
import { enforceCardTrialLimit } from './_trialGuard.js';
import { notifyAdminsAboutEvent } from './_adminNotify.js';
import { scheduleTrustpilotInvite } from './_trustpilotInvites.js';
import { sendBillingCc } from './_billingCc.js';
import { syncCustomerProfile } from './_customerProfile.js';
import { createClient } from '@supabase/supabase-js';
import { readOwnerCompany } from '../_companyStore.js';
import { withSentry } from '../_sentry.js';
import { dueStage, sendDunningStage } from '../_dunning.js';

// Stripe kan skicka händelser i fel ordning (t.ex. en äldre "trialing" efter
// "active"). Prenumerationen hämtas därför färsk, så att det alltid är det
// aktuella läget som sparas (2026-11-27). Går hämtningen inte används händelsens objekt.
async function freshSubscription(stripe, sub) {
  try {
    return await stripe.subscriptions.retrieve(sub.id);
  } catch (err) {
    console.warn('Kunde inte hämta prenumerationen färskt, använder händelsen:', err.message);
    return sub;
  }
}

// Kunden betalade på nytt (ny prenumeration) efter att den gamla misslyckats
// eller tagit slut: den gamla avslutas, utan slutfaktura, så att den inte kan
// dras senare eller fortsätta skicka händelser. Ett fel här stoppar inget.
async function cancelReplacedSubscription(result) {
  const oldId = result?.replacedSubscriptionId;
  if (!oldId) return;
  try {
    const old = await stripe.subscriptions.retrieve(oldId);
    if (old.status === 'canceled' || old.status === 'incomplete_expired') return;
    await stripe.subscriptions.cancel(oldId, { invoice_now: false, prorate: false });
    console.log('Gammal prenumeration avslutad efter ny betalning:', oldId);
  } catch (err) {
    console.warn('Kunde inte avsluta den gamla prenumerationen', oldId, err.message);
  }
}

// Första mejlet när dragningen misslyckas skickas direkt, resten av nattjobbet.
async function sendFirstDunningEmail(result) {
  if (!result?.newlyFailed) return;
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    const admin = createClient(url, key);
    const { data: row } = await admin
      .from('subscriptions')
      .select('id, user_id, status, plan, payment_failed_at, payment_reminder_stage')
      .eq('user_id', result.userId)
      .eq('company_id', result.companyId)
      .maybeSingle();
    if (row) await sendDunningStage(admin, row, dueStage(row));
  } catch (err) {
    // Webhooken ska inte misslyckas för ett mejl; nattjobbet skickar det i morgon.
    console.warn('Kunde inte skicka mejlet om misslyckad betalning:', err.message);
  }
}

// Är det anslutna kontot som skickade händelsen verkligen det konto
// företaget har kopplat? Metadatan på en checkout-session på ett anslutet
// konto skrivs av kontots ägare och bevisar ingenting i sig
// (säkerhetsgranskningen 2026-10-20).
async function accountBelongsToCompany(account, userId, companyId) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || !account) return false;
  // Bara företagsuppgifterna behövs (_companyStore.js, inga listor). Ett
  // läsfel kastas vidare: då svarar webhooken 500 och Stripe försöker igen,
  // i stället för att en riktig betalning tyst hoppas över.
  const entry = await readOwnerCompany(createClient(url, key), userId, companyId, { kinds: [] });
  return entry?.data?.company?.stripeAccountId === account;
}

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  // apiVersion removed to use Stripe account default
});

function getWebhookSecrets() {
  return [
    process.env.STRIPE_WEBHOOK_SECRET,
    process.env.STRIPE_WEBHOOK_SECRET_TUNNEL,
    process.env.STRIPE_WEBHOOK_SECRET_SNAPSHOT,
    // Produktionens Vercel-projekt har INGEN variabel som heter
    // STRIPE_WEBHOOK_SECRET* — bara två med Vercel-Stripe-integrationens
    // egna auto-genererade namn (`vercel env ls` bekräftar detta). Utan de
    // här två raderna verifieras webhooken aldrig i produktion — alla
    // Stripe-händelser (inklusive de nya customer.subscription.*) skulle
    // tyst avvisas med 400 "signature verification failed". constructEvent
    // provar varje hemlighet i tur och ordning och kastar bara om INGEN
    // matchar, så att ha extra kandidater här är riskfritt.
    process.env.Bokix_Stripe_Connect_Snapshot,
    process.env.empowering_splendor_thin,
    // De två ovan lyssnar bara på events_from:["@accounts"] (Stripe v2
    // Event Destinations) — ALDRIG händelser från Bokix eget konto, där
    // våra egna prenumerationer skapas. events_from går inte att ändra i
    // efterhand (bara vid create), så en NY destination ("@self") skapades
    // istället, med denna egna signeringshemlighet.
    process.env.STRIPE_WEBHOOK_SECRET_SELF,
  ].filter(Boolean);
}

// Stripe-signaturen räknas på de exakta byten Stripe skickade, så kroppen
// måste läsas rå. Vercels Node-runtime ger ett vanligt IncomingMessage utan
// req.text() — det anropet kraschade varje webhook med 500
// (FUNCTION_INVOCATION_FAILED), så ingen betalning nådde public.subscriptions
// och nyss betalande kunder fastnade i betalspärren (kundrapport 2026-10-02).
export async function readRawBody(req) {
  if (typeof req.text === 'function') return req.text();
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (typeof req.body === 'string') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function handler(req, res) {
  applySecurityHeaders(res);
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const signature = req.headers['stripe-signature'];
  const rawBody = await readRawBody(req);

  if (!signature) {
    res.status(400).json({ error: 'Missing stripe-signature header' });
    return;
  }

  if (!rawBody) {
    res.status(400).json({ error: 'Missing request body' });
    return;
  }

  const secrets = getWebhookSecrets();
  if (secrets.length === 0) {
    res.status(500).json({ error: 'Stripe webhook secret is not configured' });
    return;
  }

  let event;
  let lastError;

  for (const secret of secrets) {
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, secret);
      break;
    } catch (error) {
      lastError = error;
    }
  }

  if (!event) {
    console.error('Stripe webhook verification failed:', lastError?.message || lastError);
    res.status(400).json({ error: 'Webhook signature verification failed' });
    return;
  }

  console.log('Stripe webhook event:', event.type);
  // Händelser från anslutna konton (kundernas egna Stripe) har event.account.
  // Bokix egna prenumerationer finns bara på plattformskontot.
  const fromConnected = Boolean(event.account);

  try {
    switch (event.type) {
      case 'account.updated':
        // Onboarding-status läses redan alltid live vid behov (samma "aldrig
        // en cachad flagga"-princip som resolveSenderAddress för Resend) —
        // inget att spara här.
        break;
      case 'checkout.session.completed': {
        // payment_status kan vara 'unpaid' här för asynkrona betalmetoder
        // (t.ex. banköverföring) — sessionen är "completed" (kunden är klar
        // i UI:t) men pengarna inte bekräftat mottagna än. Bokför bara
        // faktiskt bekräftade betalningar.
        const session = event.data.object;
        if (session.payment_status !== 'paid') break;
        // Fakturabetalningar sker på kundens anslutna konto.
        if (!fromConnected) break;

        const { user_id: userId, company_id: companyId, invoice_id: invoiceId } = session.metadata || {};
        if (!userId || !companyId || !invoiceId) {
          // Gamla/manuellt skapade sessioner utan metadata — inget vi kan
          // koppla till en faktura. Loggas, men är inget att larma om eller
          // låta Stripe försöka igen för (det löser sig aldrig av sig själv).
          console.warn('checkout.session.completed utan user_id/company_id/invoice_id i metadata, hoppar över:', session.id);
          break;
        }

        if (!await accountBelongsToCompany(event.account, userId, companyId)) {
          console.warn('checkout.session.completed från ett konto som inte är företagets, hoppar över:', session.id, event.account);
          break;
        }

        await recordStripePaymentEvent({
          stripeEventId: event.id,
          userId,
          companyId,
          invoiceId,
          amountTotal: session.amount_total != null ? session.amount_total / 100 : null,
          currency: session.currency,
          paidAt: new Date(event.created * 1000).toISOString(),
        });
        break;
      }
      case 'payout.paid':
        // Utbetalningshistorik för det anslutna kontot hämtas idag inte in
        // någonstans i appen (ingen sida visar den) — inget att spara förrän
        // en sådan sida faktiskt finns, se PRODUCTION_READINESS.md.
        break;
      case 'invoice.paid':
        // Omdömesinbjudan är en bisak: ett fel här ska aldrig ge Stripe ett
        // 500-svar (då uteblir grundarnas notis och händelsen skickas om).
        if (!fromConnected) {
          try { await scheduleTrustpilotInvite(stripe, event); } catch (err) { console.error('Trustpilot-inbjudan kunde inte schemaläggas:', err); }
          // Kopia av kvittot till fakturamejladressen, om ägaren angett en.
          try { await sendBillingCc(stripe, event.data.object); } catch (err) { console.error('Kvittokopian kunde inte skickas:', err); }
        }
        break;

      // ── Bokix egen prenumeration (create-subscription-checkout.js,
      // registreringsflödet i Auth.jsx) — HELT separat från checkout.session.
      // completed ovan, som gäller kunders fakturabetalningar via ett
      // anslutet Stripe-konto. created/updated täcker både "provperiod
      // startad", "provperiod slut → första betalning", "betalning
      // misslyckades" (status blir past_due/unpaid) osv. — alla skickar
      // samma händelsetyp med olika status, ingen anledning att sära på dem. ──
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        if (fromConnected) break;
        const sub = await freshSubscription(stripe, event.data.object);
        const upserted = await upsertSubscription({
          userId: sub.metadata?.user_id,
          // Vilket abonnemang som köptes, satt som metadata av
          // create-subscription-checkout.js. Följer med på varje
          // customer.subscription.*-händelse eftersom metadatan sitter på
          // själva prenumerationen, inte bara på checkout-sessionen.
          plan: sub.metadata?.plan || undefined,
          // company_id — betala-per-företag (kundkrav), se create-
          // subscription-checkout.js. Saknas (undefined) för kontots
          // ORIGINALprenumeration, precis som innan — upsertSubscription/
          // _subscriptions.js behandlar det som legacy-raden.
          companyId: sub.metadata?.company_id || null,
          stripeCustomerId: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id,
          stripeSubscriptionId: sub.id,
          status: sub.status,
          trialEndsAt: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
          currentPeriodEnd: stripePeriodEnd(sub),
          cancelAtPeriodEnd: !!sub.cancel_at_period_end,
        });
        // Samma kort på ett nytt konto: provperioden avslutas och kortet dras
        // (se _trialGuard.js). Stripe skickar då en ny updated-händelse med
        // den nya statusen, som sparas av raden ovan.
        if (event.type === 'customer.subscription.created') await enforceCardTrialLimit(stripe, sub);
        // Företag, kontaktperson och org.nr på Stripe-kunden (_customerProfile.js).
        if (event.type === 'customer.subscription.created') await syncCustomerProfile(stripe, sub);
        await sendFirstDunningEmail(upserted);
        await cancelReplacedSubscription(upserted);
        break;
      }
      case 'customer.subscription.deleted': {
        // Stripe sätter redan status till 'canceled' på själva objektet här
        // — samma upsertSubscription-anrop, ingen särskild "ta bort rad"-väg.
        if (fromConnected) break;
        const sub = event.data.object;
        await upsertSubscription({
          userId: sub.metadata?.user_id,
          // Vilket abonnemang som köptes, satt som metadata av
          // create-subscription-checkout.js. Följer med på varje
          // customer.subscription.*-händelse eftersom metadatan sitter på
          // själva prenumerationen, inte bara på checkout-sessionen.
          plan: sub.metadata?.plan || undefined,
          companyId: sub.metadata?.company_id || null,
          stripeCustomerId: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id,
          stripeSubscriptionId: sub.id,
          status: sub.status,
          trialEndsAt: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
          currentPeriodEnd: stripePeriodEnd(sub),
          cancelAtPeriodEnd: !!sub.cancel_at_period_end,
        });
        break;
      }
      default:
        break;
    }
  } catch (error) {
    // Databasfel etc. — svara 5xx så Stripe försöker igen (idempotent via
    // stripe_event_id-unikheten i recordStripePaymentEvent), istället för
    // att tyst tappa en riktig betalningshändelse.
    console.error('Stripe webhook processing error:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
    return;
  }

  // Mejl till grundarna om ny provperiod eller betalning (_adminNotify.js).
  // Efter sparningen, så att ett misslyckat mejl aldrig hindrar den.
  if (!fromConnected) await notifyAdminsAboutEvent(stripe, event);

  res.status(200).json({ received: true, type: event.type });
}

export default withSentry(handler, '/api/stripe/webhook');
