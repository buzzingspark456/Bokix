import { describe, it, expect } from 'vitest';
import { hasEventVerification } from './verificationIdempotency';

describe('dubblettspärr för externa händelser', () => {
  it('känner igen en Stripe-händelse som redan är bokförd', () => {
    const prev = [{ source: 'invoice_payment', sourceId: 'inv1', eventId: 'evt_123' }];
    expect(hasEventVerification(prev, 'evt_123')).toBe(true);
    expect(hasEventVerification(prev, 'evt_456')).toBe(false);
  });

  it('stoppar aldrig verifikationer utan händelse-id', () => {
    // Faktura + Ändring faktura, två delbetalningar och två rättelser delar sourceId.
    const prev = [
      { source: 'invoice', sourceId: 'inv1' },
      { source: 'invoice_payment', sourceId: 'inv1' },
      { source: 'invoice_payment_reversal', sourceId: 'inv1' },
    ];
    expect(hasEventVerification(prev, undefined)).toBe(false);
    expect(hasEventVerification(prev, '')).toBe(false);
  });

  it('räknar inte ett utkast som bokfört', () => {
    expect(hasEventVerification([{ eventId: 'evt_1', status: 'draft' }], 'evt_1')).toBe(false);
  });
});
