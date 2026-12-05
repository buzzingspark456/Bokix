// Ett helt år i ett testbolag, bokfört med samma funktioner som appen och
// jämfört med ett facit räknat för hand. Fångar fel som bara syns när allt
// hänger ihop: moms per kvartal, lön med åldersregler, skulder som ska
// gå jämnt ut, bokslutet och SIE-filen.
//
// Bolaget (AB, kalenderår 2026, kvartalsmoms):
//   Ingående balans: aktiekapital 25 000 kr på banken.
//   Varje månad: kundfaktura 120 000 kr + 25 % moms (betald samma månad,
//     utom december), kvitto 1 250 kr med 25 % moms, hyra 10 000 kr + 25 %
//     moms som leverantörsfaktura (betald samma månad), lön till två
//     anställda. Skatt och avgifter betalas månaden efter.
//   Maj: en faktura 10 000 kr + 12 % moms. Juni: hotell 1 120 kr med 12 %.
//   Anna, född 1985, 32 000 kr, tabell 33 kolumn 1: 6 381 kr skatt.
//   Elias, född 2005, 28 000 kr, tabell 33 kolumn 1: 5 376 kr skatt.
//     Nedsatt avgift för unga från april: 25 000 × 20,81 % + 3 000 × 31,42 %.
//   Momsen redovisas per kvartal mot 2650 och betalas kvartalet efter.

import { describe, it, expect, beforeAll } from 'vitest'
import { buildSimpleBooking } from './plainBooking'
import { invoiceBookingRows } from './invoiceBooking'
import { preloadSkattetabell } from './skattetabell'
import { computeEmployeePayroll, summarizePayrollRun, FEE_RULES_VERSION } from './payrollCalculation'
import { payrollVerificationBlocks } from './payrollBooking'
import { computeVatPeriod, roundedVatPeriod, vatSettlementRows } from './vatCalculation'
import { computeResultStatement, computeBalanceSheet } from './reportCalculations'
import { buildYearEndClosing } from './yearEnd'
import { generateSIE4 } from './sieExport'
import { parseSieFile } from './sieImport'
import { encodeCp437 } from './sieCharset'
import { getDebet, getKredit } from './verificationAmounts'

// Två riktiga rader ur Skatteverkets tabell 33 för 2026 (hämtade 2026-12-05).
const TABELL_33 = [
  { tabellnr: '33', 'antal dgr': '30B', år: '2026', 'inkomst fr.o.m.': '27801', 'inkomst t.o.m.': '28000', 'kolumn 1': '5376' },
  { tabellnr: '33', 'antal dgr': '30B', år: '2026', 'inkomst fr.o.m.': '31801', 'inkomst t.o.m.': '32000', 'kolumn 1': '6381' },
]

const ANNA = { firstName: 'Anna', ssn: '198503150000', salaryForm: 'manadslon', monthlySalary: 32000, employmentRate: 100, taxTable: { year: '2026', tabellnr: '33', kolumn: 1 } }
const ELIAS = { firstName: 'Elias', ssn: '200506200000', salaryForm: 'manadslon', monthlySalary: 28000, employmentRate: 100, taxTable: { year: '2026', tabellnr: '33', kolumn: 1 } }

const ACCOUNTS = [
  ['1510', 'Kundfordringar'], ['1930', 'Företagskonto'], ['2081', 'Aktiekapital'], ['2099', 'Årets resultat'],
  ['2440', 'Leverantörsskulder'], ['2611', 'Utgående moms 25 %'], ['2621', 'Utgående moms 12 %'], ['2641', 'Ingående moms'],
  ['2650', 'Redovisningskonto för moms'], ['2710', 'Personalskatt'], ['2731', 'Avräkning arbetsgivaravgifter'],
  ['2920', 'Upplupna semesterlöner'], ['2940', 'Upplupna sociala avgifter'],
  ['3001', 'Försäljning 25 %'], ['3002', 'Försäljning 12 %'], ['5010', 'Lokalhyra'], ['5831', 'Kost och logi'],
  ['6110', 'Kontorsmateriel'], ['7210', 'Löner'], ['7290', 'Förändring semesterlöneskuld'], ['7510', 'Arbetsgivaravgifter'],
  ['7519', 'Sociala avgifter semester'], ['8999', 'Årets resultat'],
].map(([code, name]) => ({ code, name }))

const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))
const QUARTERS = [['01', '03'], ['04', '06'], ['07', '09'], ['10', '12']]
const endOf = (m) => `2026-${m}-${new Date(2026, Number(m), 0).getDate()}`

let vers = []
let seq = 0
const book = (date, description, rows, extra = {}) => {
  const v = { id: `v${++seq}`, verNumber: seq, series: 'A', date, description, rows, status: 'booked', ...extra }
  vers.push(v)
  return v
}
const sum = (rows, side) => rows.reduce((s, r) => s + (side === 'd' ? getDebet(r) : getKredit(r)), 0)
const balance = (account, through = '2026-12-31') => Math.round(vers
  .filter(v => v.date <= through)
  .flatMap(v => v.rows)
  .filter(r => String(r.account) === account)
  .reduce((s, r) => s + getDebet(r) - getKredit(r), 0) * 100) / 100

const payrollByMonth = {}
const vatByQuarter = {}

beforeAll(async () => {
  global.fetch = async () => ({ ok: true, json: async () => ({ results: TABELL_33, next: null }) })
  await preloadSkattetabell('2026', '33')

  vers = []
  seq = 0
  book('2026-01-01', 'Ingående balans', [{ account: '1930', debet: 25000, kredit: 0 }, { account: '2081', debet: 0, kredit: 25000 }])

  for (const m of months) {
    const d = (day) => `2026-${m}-${String(day).padStart(2, '0')}`

    // Kundfaktura och betalning.
    const inv = invoiceBookingRows([{ qty: 1, unitPrice: 120000, vatRate: 25 }], { revenueAccounts: { 25: '3001', 12: '3002' }, vatAccounts: { 25: '2611', 12: '2621' } })
    book(d(5), `Kundfaktura ${m}`, inv)
    if (m !== '12') book(d(25), `Betalning kundfaktura ${m}`, [{ account: '1930', debet: 150000, kredit: 0 }, { account: '1510', debet: 0, kredit: 150000 }])
    if (m === '05') {
      book(d(6), 'Kundfaktura "Projekt Norr" 12 %', invoiceBookingRows([{ qty: 2, unitPrice: 5000, vatRate: 12 }], { revenueAccounts: { 25: '3001', 12: '3002' }, vatAccounts: { 25: '2611', 12: '2621' } }))
      book(d(26), 'Betalning kundfaktura 12 %', [{ account: '1930', debet: 11200, kredit: 0 }, { account: '1510', debet: 0, kredit: 11200 }])
    }

    // Kvitton.
    const receipt = buildSimpleBooking({ kind: 'expense', amount: 1250, vatRate: 25, account: '6110', payAccount: '1930' }, { orgType: 'Aktiebolag' })
    expect(receipt.errors).toEqual([])
    book(d(8), `Kontorsmateriel ${m}`, receipt.rows)
    if (m === '06') {
      const hotel = buildSimpleBooking({ kind: 'expense', amount: 1120, vatRate: 12, account: '5831', payAccount: '1930' }, { orgType: 'Aktiebolag' })
      book(d(9), 'Hotell', hotel.rows)
    }

    // Hyran som leverantörsfaktura.
    book(d(1), `Hyra ${m}`, [{ account: '5010', debet: 10000, kredit: 0 }, { account: '2641', debet: 2500, kredit: 0 }, { account: '2440', debet: 0, kredit: 12500 }])
    book(d(28), `Betalning hyra ${m}`, [{ account: '2440', debet: 12500, kredit: 0 }, { account: '1930', debet: 0, kredit: 12500 }])

    // Lön, med samma kod som lönekörningen.
    const period = `2026-${m}`
    const computedRows = [ANNA, ELIAS].map(emp => {
      const row = { employeeId: emp.firstName, period, feeRules: FEE_RULES_VERSION, employeeSnapshot: emp }
      return { row, computed: computeEmployeePayroll(emp, row) }
    })
    const totals = summarizePayrollRun(computedRows.map(r => r.computed))
    payrollByMonth[m] = { computedRows, totals }
    const { block1, block2, block3 } = payrollVerificationBlocks({ computedRows, totals, period })
    book(d(25), `Lön ${period}`, block1)
    book(d(25), `Arbetsgivaravgifter ${period}`, block2)
    book(endOf(m), `Semester ${period}`, block3)

    // Skatt och avgifter för förra månaden.
    if (m !== '01') {
      const prev = payrollByMonth[String(Number(m) - 1).padStart(2, '0')].totals
      book(d(12), 'Skatt och avgifter', [
        { account: '2710', debet: prev.tax, kredit: 0 },
        { account: '2731', debet: prev.employerFee, kredit: 0 },
        { account: '1930', debet: 0, kredit: prev.tax + prev.employerFee },
      ])
    }

    // Momsen vid kvartalets slut, betald kvartalet efter.
    const q = QUARTERS.findIndex(([, e]) => e === m)
    if (q >= 0) {
      const [s] = QUARTERS[q]
      const rounded = roundedVatPeriod(computeVatPeriod({ verifications: vers, periodStart: `2026-${s}-01`, periodEnd: endOf(m) }))
      vatByQuarter[q + 1] = rounded
      book(endOf(m), `Moms kvartal ${q + 1}`, vatSettlementRows(rounded))
      if (q < 3) {
        const payMonth = String(Number(m) + 2).padStart(2, '0')
        const day = payMonth === '08' ? 17 : 12
        vers.push({ id: `pay_q${q + 1}`, date: `2026-${payMonth}-${day}`, description: `Betalning moms kvartal ${q + 1}`, status: 'booked',
          rows: [{ account: '2650', debet: rounded.netToPay, kredit: 0 }, { account: '1930', debet: 0, kredit: rounded.netToPay }] })
      }
    }
  }
  vers.sort((a, b) => a.date.localeCompare(b.date))
})

describe('helårsbolag 2026: varje verifikation', () => {
  it('går jämnt ut', () => {
    for (const v of vers) expect(Math.round((sum(v.rows, 'd') - sum(v.rows, 'k')) * 100), v.description).toBe(0)
  })
})

describe('helårsbolag 2026: lön', () => {
  it('Anna varje månad', () => {
    const anna = payrollByMonth['06'].computedRows[0].computed
    expect([anna.gross, anna.tax, anna.net, anna.employerFee, anna.vacationProvision, anna.vacationFee]).toEqual([32000, 6381, 25619, 10054, 3461, 1088])
  })
  it('Elias full avgift januari till mars', () => {
    const e = payrollByMonth['03'].computedRows[1].computed
    expect([e.tax, e.net, e.employerFee, e.vacationProvision, e.vacationFee]).toEqual([5376, 22624, 8798, 3029, 952])
    expect(e.feeCategory.key).toBe('standard')
  })
  it('Elias nedsatt avgift från april, med taket 25 000 kr', () => {
    const e = payrollByMonth['04'].computedRows[1].computed
    expect(e.feeCategory.key).toBe('youth')
    expect([e.employerFee, e.vacationFee]).toEqual([6145, 630])
  })
  it('årets summor per konto', () => {
    expect(balance('7210')).toBe(720000)
    expect(balance('7510')).toBe(202347)
    expect(balance('7290')).toBe(77880)
    expect(balance('7519')).toBe(21582)
  })
  it('kontrolluppgifter: lön och skatt per anställd', () => {
    const year = (i, key) => months.reduce((s, m) => s + payrollByMonth[m].computedRows[i].computed[key], 0)
    expect([year(0, 'gross'), year(0, 'tax')]).toEqual([384000, 76572])
    expect([year(1, 'gross'), year(1, 'tax')]).toEqual([336000, 64512])
  })
})

describe('helårsbolag 2026: moms per kvartal', () => {
  it('kvartal 1', () => {
    const q = vatByQuarter[1]
    expect([q.underlagByRate[25], q.outputVatByRate[25], q.inputVat, q.netToPay]).toEqual([360000, 90000, 8250, 81750])
  })
  it('kvartal 2 med 12 % på försäljning och hotell', () => {
    const q = vatByQuarter[2]
    expect([q.underlagByRate[25], q.underlagByRate[12], q.outputVatByRate[12], q.inputVat, q.netToPay]).toEqual([360000, 10000, 1200, 8370, 82830])
  })
  it('kvartal 3 och 4', () => {
    expect(vatByQuarter[3].netToPay).toBe(81750)
    expect(vatByQuarter[4].netToPay).toBe(81750)
  })
  it('momskontona är nollställda och bara kvartal 4 är kvar att betala', () => {
    for (const a of ['2611', '2621', '2641']) expect(balance(a), a).toBe(0)
    expect(balance('2650')).toBe(-81750)
  })
})

describe('helårsbolag 2026: resultat och balans', () => {
  it('resultaträkningen', () => {
    const r = computeResultStatement(vers, ACCOUNTS, { start: new Date('2026-01-01T00:00:00'), end: new Date('2026-12-31T23:59:59'), prevStart: new Date('2025-01-01T00:00:00'), prevEnd: new Date('2025-12-31T23:59:59') })
    expect(Math.round(r.omsattning)).toBe(1450000)
    expect(Math.round(r.kostnader)).toBe(1154809)
    expect(Math.round(r.resultat)).toBe(295191)
  })
  it('skulder och tillgångar vid årets slut', () => {
    expect(balance('1930')).toBe(379359)
    expect(balance('1510')).toBe(150000)
    expect(balance('2440')).toBe(0)
    expect(balance('2710')).toBe(-11757)
    expect(balance('2731')).toBe(-16199)
    expect(balance('2920')).toBe(-77880)
    expect(balance('2940')).toBe(-21582)
  })
  it('bokslutet för resultatet till 2099 och balansräkningen går ihop', () => {
    const { verification, result } = buildYearEndClosing({ verifications: vers, year: '2026', orgType: 'Aktiebolag' })
    expect(result).toBe(295191)
    const closed = [...vers, { ...verification, id: 'close', status: 'booked' }]
    const bs = computeBalanceSheet(closed, ACCOUNTS, new Date('2026-12-31T23:59:59'))
    expect(Math.round(bs.totalAssets)).toBe(529359)
    expect(Math.round(bs.totalEquityAndLiabilities)).toBe(529359)
    const r2099 = closed.flatMap(v => v.rows).filter(r => r.account === '2099').reduce((s, r) => s + getKredit(r) - getDebet(r), 0)
    expect(r2099).toBe(295191)
  })
})

describe('helårsbolag 2026: SIE-filen', () => {
  it('samma saldo per konto efter export och import', () => {
    const sie = generateSIE4({ name: 'Testbolaget AB', orgNr: '559999-0000', fiscalYear: { start: '01-01', end: '12-31' } }, ACCOUNTS, vers, { from: '2026-01-01', to: '2026-12-31' })
    const bytes = encodeCp437(sie)
    const parsed = parseSieFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
    const totals = new Map()
    for (const v of parsed.verifications) for (const r of v.rows) totals.set(String(r.account), Math.round(((totals.get(String(r.account)) || 0) + getDebet(r) - getKredit(r)) * 100) / 100)
    for (const a of ['1930', '1510', '2650', '2710', '2731', '3001', '7210', '7510']) {
      expect(totals.get(a) || 0, a).toBe(balance(a))
    }
    // Citattecken i en beskrivning överlever exporten.
    expect(parsed.verifications.some(v => v.description === 'Kundfaktura "Projekt Norr" 12 %')).toBe(true)
    expect(parsed.verifications.length).toBe(vers.length)
  })
})
