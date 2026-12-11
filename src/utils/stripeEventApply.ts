import { hasEventVerification } from './verificationIdempotency';
import { invoiceCustomerDue } from './rotRutConfig';

/**
 * Vad appen ska göra med en Stripe-betalning som inte är kvitterad
 * (stripe_payment_events.applied_at är tom), 2026-12-05:
 *   'wait'     fakturan är inte inläst än, försök igen senare
 *   'claim'    betalningen finns redan bokförd (eller fakturan betald för
 *              hand): kvittera så att den inte dyker upp igen
 *   'register' bokför betalningen; den kvitteras nästa gång, när
 *              verifikationen finns sparad
 * Händelsen kvitteras alltså aldrig innan betalningen är sparad.
 */
export type StripeEventAction = 'wait' | 'claim' | 'register';

export interface StripePaymentEvent {
  invoice_id?: unknown;
  stripe_event_id?: unknown;
  amount_total?: number | null;
  [key: string]: unknown;
}

export function stripeEventAction(
  event: StripePaymentEvent | null | undefined,
  { invoices = [], verifications = [] }: {
    invoices?: Array<{ id?: unknown; creditedAmount?: unknown; paidAmount?: unknown; [key: string]: unknown }>;
    verifications?: Array<{ eventId?: unknown; status?: string | null }>;
  } = {},
): StripeEventAction {
  const invoice = invoices.find(i => i.id === event?.invoice_id);
  if (!invoice || !event) return 'wait'; // utan event hittas ingen faktura, så !event ändrar inget
  if (hasEventVerification(verifications, event.stripe_event_id)) return 'claim';
  if (!event.amount_total) return 'claim';
  const totalGross = invoiceCustomerDue(invoice) - (Number(invoice.creditedAmount) || 0);
  if (totalGross > 0 && Number(invoice.paidAmount || 0) >= totalGross) return 'claim';
  return 'register';
}
