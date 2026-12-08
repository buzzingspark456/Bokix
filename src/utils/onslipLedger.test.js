import { describe, it, expect } from 'vitest'
import { summarizeOnslipDay, isSafeOnslipItem, buildOnslipVerification, isBalanced, unknownOnslipPayments, onslipPayments } from './onslipLedger'

const day = (summary, extra = {}) => ({ id: 'r1', report_date: '2026-12-02', till_name: 'Kassa 1', summary, ...extra })
const balance = (rows) => Math.round(rows.reduce((s, r) => s + r.debet - r.kredit, 0) * 100) / 100

describe('Onslip-dagsavslut', () => {
  it('bokför kort, kontant och Swish mot rätt konton och momsen per sats', () => {
    const item = day({
      vat: [{ rate: 25, gross: 1250, net: 1000, vat: 250 }, { rate: 12, gross: 560, net: 500, vat: 60 }],
      payments: [{ method: 'card', amount: 1000 }, { method: 'cash', amount: 500 }, { method: 'swish', amount: 310 }],
      change: 0, receipts: 14,
    })
    expect(isSafeOnslipItem(item)).toBe(true)
    const v = buildOnslipVerification(item)
    expect(v.rows).toEqual(expect.arrayContaining([
      { account: '1686', debet: 1000, kredit: 0 },
      { account: '1910', debet: 500, kredit: 0 },
      { account: '1930', debet: 310, kredit: 0 },
      { account: '3001', debet: 0, kredit: 1000 },
      { account: '2611', debet: 0, kredit: 250 },
      { account: '3002', debet: 0, kredit: 500 },
      { account: '2621', debet: 0, kredit: 60 },
    ]))
    expect(balance(v.rows)).toBe(0)
    expect(v.description).toBe('Onslip dagsavslut Kassa 1 2026-12-02 (14 kvitton)')
  })

  it('drar växeln från kontanterna', () => {
    const item = day({ vat: [{ rate: 25, gross: 450, net: 360, vat: 90 }], payments: [{ method: 'cash', amount: 500 }], change: 50 })
    expect(onslipPayments(item)).toEqual([{ method: 'cash', name: null, amount: 450 }])
    expect(isSafeOnslipItem(item)).toBe(true)
  })

  it('lägger öresavrundning på 3740', () => {
    const item = day({ vat: [{ rate: 25, gross: 99.6, net: 79.68, vat: 19.92 }], payments: [{ method: 'cash', amount: 100 }] })
    expect(isSafeOnslipItem(item)).toBe(true)
    const v = buildOnslipVerification(item)
    expect(v.rows).toContainEqual({ account: '3740', debet: 0, kredit: 0.4 })
    expect(isBalanced(v)).toBe(true)
  })

  it('kräver val för okänt betalsätt och bokför det på valt konto', () => {
    const item = day({ vat: [{ rate: 25, gross: 200, net: 160, vat: 40 }], payments: [{ method: 'card', amount: 100 }, { method: 'payment-voucher', name: 'Presentkort', amount: 100 }] })
    expect(isSafeOnslipItem(item)).toBe(false)
    expect(unknownOnslipPayments(item)).toHaveLength(1)
    expect(isBalanced(buildOnslipVerification(item))).toBe(false)
    const v = buildOnslipVerification(item, { payAccounts: { 'payment-voucher': '2420' } })
    expect(v.rows).toContainEqual({ account: '2420', debet: 100, kredit: 0 })
    expect(isBalanced(v)).toBe(true)
  })

  it('är inte säkert när betalningarna inte går ihop med försäljningen (t.ex. dricks)', () => {
    const item = day({ vat: [{ rate: 25, gross: 100, net: 80, vat: 20 }], payments: [{ method: 'card', amount: 120 }] })
    expect(summarizeOnslipDay(item).diff).toBe(20)
    expect(isSafeOnslipItem(item)).toBe(false)
  })

  it('bokför en dag med returer (negativt netto) åt rätt håll', () => {
    const item = day({ vat: [{ rate: 25, gross: -125, net: -100, vat: -25 }], payments: [{ method: 'card', amount: -125 }] })
    const v = buildOnslipVerification(item)
    expect(v.rows).toEqual(expect.arrayContaining([
      { account: '1686', debet: 0, kredit: 125 },
      { account: '3001', debet: 100, kredit: 0 },
      { account: '2611', debet: 25, kredit: 0 },
    ]))
    expect(isBalanced(v)).toBe(true)
  })
})

describe('konto per betalsättets namn', () => {
  it('Klarna och PayPal (båda other) får var sitt konto', () => {
    const item = { report_date: '2026-12-08', summary: { vat: [{ rate: 25, gross: 300, vat: 60, net: 240 }], payments: [{ method: 'other', name: 'Klarna', amount: 100 }, { method: 'other', name: 'PayPal', amount: 200 }] } };
    const v = buildOnslipVerification(item, { payAccounts: { 'other|Klarna': '1681', 'other|PayPal': '1682' } });
    expect(v.rows.find(r => r.account === '1681').debet).toBe(100);
    expect(v.rows.find(r => r.account === '1682').debet).toBe(200);
  });
});
