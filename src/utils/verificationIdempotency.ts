// Skydd mot att samma externa händelse (t.ex. en Stripe-betalning) bokförs
// två gånger. Spärren gäller BARA verifikationer med ett händelse-id
// (`eventId`). Vanliga verifikationer får dela source + sourceId: en faktura
// kan ha både fakturaverifikation och "Ändring faktura", flera delbetalningar
// och flera rättelser, alla med fakturans id som sourceId.

export function hasEventVerification(
  prev: Array<{ eventId?: unknown; status?: string | null }> | null | undefined,
  eventId: unknown,
): boolean {
  if (!eventId) return false;
  return (prev || []).some(v => v.eventId === eventId && (v.status || 'booked') !== 'draft');
}
