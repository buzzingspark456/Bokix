import { describe, it, expect } from 'vitest'
import { matchSupplier, lastAccountFor, planSupplierInvoiceFill, remainderForNewRow } from './supplierInvoiceScan'

const contacts = [
  { id: 's1', type: 'supplier', name: 'Fastighets AB Norr', orgNr: '556677-8899' },
  { id: 's2', type: 'supplier', name: 'Telia Sverige AB', orgNr: '' },
  { id: 'c1', type: 'customer', name: 'Kunden AB', orgNr: '556000-0000' },
]
const previous = [
  { type: 'supplier_invoice', supplierId: 's1', date: '2026-10-01', rows: [{ account: '5010', netAmount: 10000 }, { account: '6990', netAmount: 50 }] },
  { type: 'supplier_invoice', supplierId: 's1', date: '2026-09-01', rows: [{ account: '5020', netAmount: 10000 }] },
]
const scan = (parsed, details = {}, extra = {}) => ({
  parsed: { notReceipt: false, vatRateGuessed: false, amountGuessed: false, dateGuessed: false, ...parsed },
  details, supplierName: 'Fastighets AB Norr', amountSek: parsed.amount ?? null, netAmount: null, ...extra,
})

describe('matchSupplier', () => {
  it('org.nr går före namnet', () => {
    expect(matchSupplier(contacts, { orgNr: '5566778899', name: 'Något annat' })?.id).toBe('s1')
  })
  it('namn utan bolagsform', () => {
    expect(matchSupplier(contacts, { name: 'TELIA SVERIGE' })?.id).toBe('s2')
  })
  it('kunder räknas inte', () => {
    expect(matchSupplier(contacts, { orgNr: '556000-0000' })).toBeNull()
  })
})

describe('lastAccountFor', () => {
  it('största raden på senaste fakturan', () => {
    expect(lastAccountFor(previous, 's1')).toBe('5010')
    expect(lastAccountFor(previous, 's2')).toBe('')
  })
})

describe('planSupplierInvoiceFill', () => {
  it('fyller i det som stod på fakturan', () => {
    const p = planSupplierInvoiceFill(scan(
      { date: '2026-11-01', amount: 12500, vatRate: 25, receiptNumber: '4711', receiptNumberKind: 'faktura' },
      { dueDate: '2026-11-30', ocrNumber: '1234567897', bankgiro: '5555-5555' },
      { netAmount: 10000 },
    ), { contacts, previousInvoices: previous })
    expect(p.supplierId).toBe('s1')
    expect([p.invoiceNumber, p.date, p.dueDate, p.ocrNumber, p.statedTotal]).toEqual(['4711', '2026-11-01', '2026-11-30', '1234567897', 12500])
    expect(p.row).toEqual({ account: '5010', netAmount: 10000, vatRate: 25 })
    expect(p.bankgiro).toBe('5555-5555')
  })
  it('gissningar fylls inte i', () => {
    const p = planSupplierInvoiceFill(scan(
      { date: '2026-11-01', dateGuessed: true, amount: 999, amountGuessed: true, receiptNumber: '12', receiptNumberKind: 'faktura', receiptNumberGuessed: true },
      { ocrNumber: '1234', ocrNumberGuessed: true, bankgiro: '1-2', bankgiroGuessed: true },
    ), { contacts })
    expect([p.date, p.invoiceNumber, p.ocrNumber, p.statedTotal, p.row, p.bankgiro]).toEqual(['', '', '', null, null, ''])
  })
  it('osäker moms: totalen men ingen rad', () => {
    const p = planSupplierInvoiceFill(scan({ amount: 1000, vatRate: 25, vatRateGuessed: true }), { contacts })
    expect(p.statedTotal).toBe(1000)
    expect(p.row).toBeNull()
    expect(p.notes).toContain('vatUnclear')
  })
  it('utländsk valuta fyller inte i belopp', () => {
    const p = planSupplierInvoiceFill(scan({ amount: 100, currency: 'EUR', vatRate: 25 }, {}, { amountSek: 1150 }), { contacts })
    expect(p.statedTotal).toBeNull()
    expect(p.notes).toContain('foreignCurrency')
  })
  it('okänd leverantör blir ett förslag', () => {
    const p = planSupplierInvoiceFill(scan({ amount: 100, vatRate: 25 }, { orgNr: '559111-2222' }, { supplierName: 'Nya Leverantören AB' }), { contacts })
    expect(p.supplierId).toBeNull()
    expect(p.newSupplier).toEqual({ name: 'Nya Leverantören AB', orgNr: '559111-2222' })
  })
  it('förfallodag före fakturadatum fylls inte i', () => {
    const p = planSupplierInvoiceFill(scan({ date: '2026-11-10', amount: 100, vatRate: 25 }, { dueDate: '2026-11-01' }), { contacts })
    expect(p.dueDate).toBe('')
  })
  it('inte en faktura', () => {
    expect(planSupplierInvoiceFill({ parsed: { notReceipt: true } }).notes).toEqual(['unreadable'])
  })
})

describe('kontoförslag från avläsningen (2026-12-06)', () => {
  it('ny leverantör: avläsningens säkra konto fylls i', () => {
    const p = planSupplierInvoiceFill(scan({ amount: 1250, vatRate: 25, accountCode: '6110', accountGuessed: false }, {}, { supplierName: 'Ny Leverantör AB' }), { contacts, previousInvoices: previous })
    expect(p.row.account).toBe('6110')
  })
  it('en gissning fylls inte i', () => {
    const p = planSupplierInvoiceFill(scan({ amount: 1250, vatRate: 25, accountCode: '6990', accountGuessed: true }, {}, { supplierName: 'Ny Leverantör AB' }), { contacts, previousInvoices: previous })
    expect(p.row.account).toBe('')
  })
  it('förra fakturans konto går före avläsningen', () => {
    const p = planSupplierInvoiceFill(scan({ amount: 1250, vatRate: 25, accountCode: '6110', accountGuessed: false }), { contacts, previousInvoices: previous })
    expect(p.row.account).toBe('5010')
  })
})

describe('remainderForNewRow', () => {
  it('resten av totalen, exkl. moms, med förra radens sats', () => {
    expect(remainderForNewRow([{ netAmount: '800', vatRate: 25 }], '1250')).toEqual({ netAmount: 200, vatRate: 25 })
  })
  it('12 % på förra raden', () => {
    expect(remainderForNewRow([{ netAmount: '100', vatRate: 12 }], '336')).toEqual({ netAmount: 200, vatRate: 12 })
  })
  it('omvänd moms räknar utan moms', () => {
    expect(remainderForNewRow([{ netAmount: '600', vatRate: 25 }], '1000', { reverseCharge: true })).toEqual({ netAmount: 400, vatRate: 0 })
  })
  it('inget kvar eller ingen total ger null', () => {
    expect(remainderForNewRow([{ netAmount: '1000', vatRate: 25 }], '1250')).toBeNull()
    expect(remainderForNewRow([{ netAmount: '1000', vatRate: 25 }], '')).toBeNull()
  })
})
