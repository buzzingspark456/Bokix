import { describe, it, expect } from 'vitest';
import { stripeEventAction } from './stripeEventApply';

const event = { stripe_event_id: 'evt_1', invoice_id: 'inv1', amount_total: 1250 };
const invoice = { id: 'inv1', amount: 1250, paidAmount: 0 };

describe('stripeEventAction: kvittera först när betalningen är sparad', () => {
  it('väntar när fakturan inte är inläst', () => {
    expect(stripeEventAction(event, { invoices: [], verifications: [] })).toBe('wait');
  });
  it('bokför när ingen verifikation finns, utan att kvittera', () => {
    expect(stripeEventAction(event, { invoices: [invoice], verifications: [] })).toBe('register');
  });
  it('kvitterar när verifikationen för händelsen finns', () => {
    expect(stripeEventAction(event, { invoices: [invoice], verifications: [{ eventId: 'evt_1' }] })).toBe('claim');
  });
  it('ett utkast räknas inte som bokfört', () => {
    expect(stripeEventAction(event, { invoices: [invoice], verifications: [{ eventId: 'evt_1', status: 'draft' }] })).toBe('register');
  });
  it('kvitterar när fakturan redan betalats för hand', () => {
    expect(stripeEventAction(event, { invoices: [{ ...invoice, paidAmount: 999999 }], verifications: [] })).toBe('claim');
  });
});
