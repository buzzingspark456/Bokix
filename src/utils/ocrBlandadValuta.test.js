import { describe, it, expect } from 'vitest'
import { analyzeReceipt } from './receiptScan'

// Stripes fakturor skriver kronor och euro på samma totalrad (2026-12-06).
describe('kronor och euro på samma rad', () => {
  it('beloppet vid kr gäller, inte euron', async () => {
    const text = ['Stripe', 'Tax Invoice', 'Invoice number BG56XRC8-2026-11', 'Date of issue Dec 1, 2026', 'Stripe Payments Europe, Limited',
      'Card payments - transaction fee 9.80 kr', 'Stripe Fees 17.35 kr €1.56', 'Total VAT 0.00 kr €0.00', 'Total 17.35 kr €1.56'].join('\n')
    const res = await analyzeReceipt({ text }, { ownCompany: {} })
    expect(res.amountSek).toBe(17.35)
    expect(res.parsed.currency).toBeNull()
  })
})
