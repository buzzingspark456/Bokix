import { createClient } from '@supabase/supabase-js';
import { readOwnerCompany } from '../_companyStore.js';

// Stripe-kunden fick bara e-postadressen från checkouten, och som namn det
// kunden skrev på kortet. I Stripe gick det då inte att se vilket företag
// eller vilken person det var (2026-12-05). När prenumerationen skapas får
// kunden företagets namn, kontaktpersonen, org.nr och kontots id, så att
// Stripe och /internal hänger ihop.

/** Namn, beskrivning och metadata för Stripe-kunden. Tomma fält skickas inte. */
export function customerProfile({ companyName, orgNr, personName, phone, userId, companyId }) {
  const description = [personName && `Kontaktperson: ${personName}`, orgNr && `Org.nr ${orgNr}`].filter(Boolean).join(' · ');
  const metadata = {
    bokix_user_id: userId || '',
    ...(companyId ? { bokix_company_id: companyId } : {}),
    ...(companyName ? { foretag: companyName } : {}),
    ...(orgNr ? { org_nr: orgNr } : {}),
    ...(personName ? { kontaktperson: personName } : {}),
    ...(phone ? { telefon: phone } : {}),
  };
  return {
    ...(companyName || personName ? { name: companyName || personName } : {}),
    ...(description ? { description } : {}),
    ...(phone ? { phone } : {}),
    metadata,
  };
}

/** Läser kontot och företaget och skriver in dem på Stripe-kunden. Ett fel
 *  här stoppar aldrig webhooken. */
export async function syncCustomerProfile(stripe, sub) {
  const userId = sub?.metadata?.user_id;
  const customerId = typeof sub?.customer === 'string' ? sub.customer : sub?.customer?.id;
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!userId || !customerId || !url || !key) return;
  try {
    const admin = createClient(url, key);
    const { data } = await admin.auth.admin.getUserById(userId);
    const meta = data?.user?.user_metadata || {};
    const companyId = sub.metadata?.company_id || null;
    let company = null;
    if (companyId) company = (await readOwnerCompany(admin, userId, companyId, { kinds: [] }))?.data?.company || null;
    const companyName = company?.name || (!companyId ? meta.company_name : '') || '';
    const orgNr = company?.orgNr || (!companyId ? meta.org_nr : '') || '';
    const personName = [meta.first_name, meta.last_name].filter(Boolean).join(' ').trim();
    // Är "personnamnet" bara företagets namn (en förening som delar kontot)
    // står det inte som kontaktperson.
    const samePerson = personName && companyName && companyName.toLowerCase().startsWith(personName.toLowerCase());
    await stripe.customers.update(customerId, customerProfile({
      companyName, orgNr, personName: samePerson ? '' : personName, phone: meta.phone || '', userId, companyId,
    }));
  } catch (err) {
    console.warn('Kunde inte skriva företaget på Stripe-kunden:', err.message);
  }
}
