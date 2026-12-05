// Engångskörning: skriver företag, kontaktperson och org.nr på befintliga
// Stripe-kunder för Bokix egna prenumerationer (samma som webhooken gör för
// nya sedan 2026-12-05, api/stripe/_customerProfile.js).
//
//   node --env-file=.env.produktion scripts/stripe-kundprofiler.mjs          (visar bara)
//   node --env-file=.env.produktion scripts/stripe-kundprofiler.mjs --skriv  (skriver)
import Stripe from 'stripe';
import { syncCustomerProfile } from '../api/stripe/_customerProfile.js';

const write = process.argv.includes('--skriv');
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const dry = {
  customers: {
    update: async (id, params) => { console.log(id, JSON.stringify(params)); },
  },
};

let n = 0;
for await (const sub of stripe.subscriptions.list({ status: 'all', limit: 100 })) {
  if (!sub.metadata?.user_id) continue;
  if (sub.status === 'canceled' || sub.status === 'incomplete_expired') continue;
  await syncCustomerProfile(write ? stripe : dry, sub);
  n += 1;
}
console.log(`${n} prenumerationer ${write ? 'uppdaterade' : 'att uppdatera (kör med --skriv)'}`);
