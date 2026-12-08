import { describe, it, expect } from 'vitest'
import { groupZettleQueue, summarizeZettleDay, buildZettleDayVerification, buildZettleFinanceVerification, isSafeZettleEntry, zettleQueueCount } from './zettleLedger'

const sale = (id, date, amount, vat, extra = {}) => ({ id, kind: 'purchase', created_at_zettle: `${date}T12:00:00Z`, amount, vat_amount: vat, payment_type: 'IZETTLE_CARD', ...extra })
const balance = (rows) => Math.round(rows.reduce((s, r) => s + r.debet - r.kredit, 0) * 100) / 100

describe('groupZettleQueue', () => {
  it('samlar köpen per dag, lägger dagens avgift i dagsavslutet och utbetalningen för sig', () => {
    const items = [
      sale('a', '2026-12-01', 125, 25),
      sale('b', '2026-12-01', 112, 12),
      sale('c', '2026-12-02', 100, 20),
      { id: 'f1', kind: 'fee', created_at_zettle: '2026-12-01T23:00:00Z', amount: 4.5 },
      { id: 'f2', kind: 'fee', created_at_zettle: '2026-11-30T23:00:00Z', amount: 2 },
      { id: 'p', kind: 'payout', created_at_zettle: '2026-12-03T06:00:00Z', amount: 300 },
      sale('r', '2026-12-01', 50, 10, { is_refund: true }),
    ]
    const q = groupZettleQueue(items)
    expect(q.map(e => e.kind)).toEqual(['zettle_payout', 'zettle_day', 'zettle_day', 'zettle_manual', 'zettle_fee'])
    const day1 = q.find(e => e.key === 'zday:2026-12-01')
    expect(day1.sales.map(s => s.id)).toEqual(['a', 'b'])
    expect(day1.fees.map(f => f.id)).toEqual(['f1'])
    expect(zettleQueueCount(items)).toBe(5)
  })

  it('ett köp med osäker moms gör dagen till ett val', () => {
    const [day] = groupZettleQueue([sale('a', '2026-12-01', 125, 25), sale('b', '2026-12-01', 100, 0)])
    expect(day.uncertain).toBe(1)
    expect(isSafeZettleEntry(day)).toBe(false)
  })
})

describe('dagsavslut', () => {
  it('moms per sats, kort och kontant, avgift och vad som landar på banken', () => {
    const [day] = groupZettleQueue([
      sale('a', '2026-12-01', 125, 25),
      sale('b', '2026-12-01', 112, 12),
      sale('c', '2026-12-01', 250, 50, { payment_type: 'CASH' }),
      { id: 'f', kind: 'fee', created_at_zettle: '2026-12-01T23:00:00Z', amount: 4.5 },
    ])
    const sum = summarizeZettleDay(day)
    expect(sum.rates).toEqual([
      { rate: 25, gross: 375, net: 300, vat: 75, count: 2 },
      { rate: 12, gross: 112, net: 100, vat: 12, count: 1 },
    ])
    expect(sum).toMatchObject({ card: 237, cash: 250, fee: 4.5, total: 487, toBank: 232.5 })
    const v = buildZettleDayVerification(day)
    expect(balance(v.rows)).toBe(0)
    expect(v.rows).toContainEqual({ account: '1686', debet: 237, kredit: 0 })
    expect(v.rows).toContainEqual({ account: '1910', debet: 250, kredit: 0 })
    expect(v.rows).toContainEqual({ account: '2611', debet: 0, kredit: 75 })
    expect(v.rows).toContainEqual({ account: '6570', debet: 4.5, kredit: 0 })
    expect(v.sourceId).toBe('zday:2026-12-01')
  })

  it('vald momssats räknas om från bruttot', () => {
    const [day] = groupZettleQueue([sale('a', '2026-12-01', 106, 0)])
    const v = buildZettleDayVerification(day, { rates: { a: 6 } })
    expect(v.rows).toContainEqual({ account: '2631', debet: 0, kredit: 6 })
    expect(balance(v.rows)).toBe(0)
  })

  it('utbetalning: banken mot fordran på Zettle', () => {
    const v = buildZettleFinanceVerification({ id: 'p', kind: 'payout', created_at_zettle: '2026-12-03T06:00:00Z', amount: 232.5 })
    expect(v.rows).toEqual([{ account: '1930', debet: 232.5, kredit: 0 }, { account: '1686', debet: 0, kredit: 232.5 }])
  })
})

// Zettles riktiga namn på betalsätten (Purchase API payments[].type), 2026-12-06:
// kontanter heter IZETTLE_CASH och bokades förut som kort på 1686.
describe('betalsätt', () => {
  it('IZETTLE_CASH är kontanter i kassan, inte en fordran på Zettle', () => {
    const [day] = groupZettleQueue([sale('a', '2026-12-01', 125, 25), sale('b', '2026-12-01', 250, 50, { payment_type: 'IZETTLE_CASH' })])
    expect(summarizeZettleDay(day)).toMatchObject({ card: 125, cash: 250, total: 375 })
    const v = buildZettleDayVerification(day)
    expect(v.rows).toContainEqual({ account: '1910', debet: 250, kredit: 0 })
    expect(v.rows).toContainEqual({ account: '1686', debet: 125, kredit: 0 })
    expect(isSafeZettleEntry(day)).toBe(true)
  })

  it('Swish och presentkort går inte via Zettle: eget konto och användaren godkänner', () => {
    const [day] = groupZettleQueue([
      sale('a', '2026-12-01', 125, 25),
      sale('b', '2026-12-01', 250, 50, { payment_type: 'SWISH' }),
      sale('c', '2026-12-01', 100, 20, { payment_type: 'GIFTCARD' }),
    ])
    const sum = summarizeZettleDay(day)
    expect(sum.card).toBe(125)
    expect(sum.total).toBe(475)
    expect(sum.toBank).toBe(125)
    expect(isSafeZettleEntry(day)).toBe(false)
    const v = buildZettleDayVerification(day)
    expect(balance(v.rows)).toBe(0)
    expect(v.rows).toContainEqual({ account: '1930', debet: 250, kredit: 0 })
    expect(v.rows).toContainEqual({ account: '2421', debet: 100, kredit: 0 })
    const chosen = buildZettleDayVerification(day, { payAccounts: { SWISH: '1940' } })
    expect(chosen.rows).toContainEqual({ account: '1940', debet: 250, kredit: 0 })
    expect(balance(chosen.rows)).toBe(0)
  })

  it('okänt betalsätt får ett förslag men är aldrig säkert', () => {
    const [day] = groupZettleQueue([sale('a', '2026-12-01', 125, 25, { payment_type: 'NYTT_SATT' })])
    expect(isSafeZettleEntry(day)).toBe(false)
    expect(buildZettleDayVerification(day).rows).toContainEqual({ account: '1680', debet: 125, kredit: 0 })
  })

  it('kort online räknas som kort via Zettle', () => {
    const [day] = groupZettleQueue([sale('a', '2026-12-01', 125, 25, { payment_type: 'IZETTLE_CARD_ONLINE' })])
    expect(summarizeZettleDay(day).card).toBe(125)
    expect(isSafeZettleEntry(day)).toBe(true)
  })
})

// Sålda presentkort (products[].type = 'GIFTCARD'), 2026-12-08: skuld på 2421
// utan moms, inte försäljning.
describe('presentkort', () => {
  it('ett sålt presentkort i ett köp går på 2421 och momsen räknas på resten', () => {
    const [day] = groupZettleQueue([sale('a', '2026-12-01', 625, 25, { giftcard_amount: 500 })])
    expect(isSafeZettleEntry(day)).toBe(true)
    const sum = summarizeZettleDay(day)
    expect(sum.rates).toEqual([{ rate: 25, gross: 125, net: 100, vat: 25, count: 1 }])
    expect(sum).toMatchObject({ card: 625, giftcards: 500, total: 625 })
    const v = buildZettleDayVerification(day)
    expect(v.rows).toContainEqual({ account: '2421', debet: 0, kredit: 500 })
    expect(v.rows).toContainEqual({ account: '1686', debet: 625, kredit: 0 })
    expect(balance(v.rows)).toBe(0)
  })

  it('ett köp med bara ett presentkort är säkert och har ingen moms', () => {
    const [day] = groupZettleQueue([sale('a', '2026-12-01', 300, 0, { giftcard_amount: 300, payment_type: 'IZETTLE_CASH' })])
    expect(isSafeZettleEntry(day)).toBe(true)
    const v = buildZettleDayVerification(day)
    expect(v.rows).toEqual([{ account: '1910', debet: 300, kredit: 0 }, { account: '2421', debet: 0, kredit: 300 }])
  })

  it('betalning med presentkort tar ner skulden på 2421', () => {
    const [day] = groupZettleQueue([sale('a', '2026-12-01', 125, 25, { payment_type: 'GIFTCARD' })])
    const v = buildZettleDayVerification(day)
    expect(v.rows).toContainEqual({ account: '2421', debet: 125, kredit: 0 })
    expect(balance(v.rows)).toBe(0)
  })
})

describe('återbetalningar och flera betalsätt i dagsavslutet (2026-12-08)', () => {
  const at = '2026-12-05T10:00:00Z';
  const sale = { id: 's1', amount: 250, vat_amount: 50, currency: 'SEK', is_refund: false, payment_type: 'IZETTLE_CARD', created_at_zettle: at };
  it('återbetalning med säker moms minskar dagen och går jämnt ut', () => {
    const refund = { id: 'r1', amount: -125, vat_amount: -25, currency: 'SEK', is_refund: true, payment_type: 'IZETTLE_CARD', created_at_zettle: at };
    const [day] = groupZettleQueue([sale, refund]);
    expect(day.kind).toBe('zettle_day');
    expect(day.uncertain).toBe(0);
    const v = buildZettleDayVerification(day);
    expect(v.rows).toEqual(expect.arrayContaining([{ account: '1686', debet: 125, kredit: 0 }, { account: '3001', debet: 0, kredit: 100 }, { account: '2611', debet: 0, kredit: 25 }]));
    const sumD = v.rows.reduce((s, r) => s + r.debet - r.kredit, 0);
    expect(Math.abs(sumD)).toBeLessThan(0.005);
  });
  it('bara återbetalning: intäkt och moms i debet, 1686 i kredit', () => {
    const refund = { id: 'r2', amount: -125, vat_amount: -25, currency: 'SEK', is_refund: true, payment_type: 'IZETTLE_CARD', created_at_zettle: at };
    const [day] = groupZettleQueue([refund]);
    expect(buildZettleDayVerification(day).rows).toEqual([{ account: '1686', debet: 0, kredit: 125 }, { account: '3001', debet: 100, kredit: 0 }, { account: '2611', debet: 25, kredit: 0 }]);
  });
  it('kort + kontant i samma köp fördelas; äldre SPLIT utan belopp är manuell', () => {
    const split = { id: 'p1', amount: 250, vat_amount: 50, currency: 'SEK', payment_type: 'SPLIT', payments: [{ type: 'IZETTLE_CARD', amount: 200 }, { type: 'IZETTLE_CASH', amount: 50 }], created_at_zettle: at };
    const [day] = groupZettleQueue([split]);
    expect(day.kind).toBe('zettle_day');
    const rows = buildZettleDayVerification(day).rows;
    expect(rows).toEqual(expect.arrayContaining([{ account: '1686', debet: 200, kredit: 0 }, { account: '1910', debet: 50, kredit: 0 }]));
    const [old] = groupZettleQueue([{ ...split, payments: null }]);
    expect(old.kind).toBe('zettle_manual');
  });
});
