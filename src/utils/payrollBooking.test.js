import { describe, it, expect } from 'vitest'
import { computeEmployeePayroll, summarizePayrollRun, FEE_RULES_VERSION } from './payrollCalculation'
import { payrollVerificationBlocks } from './payrollBooking'

// Lönens verifikationer måste alltid balansera, oavsett lönearter (2026-12-06:
// nettoavdrag saknades i verifikationen, så debet blev större än kredit).
const EMP = { firstName: 'Anna', ssn: '198503150000', salaryForm: 'manadslon', monthlySalary: 32000, employmentRate: 100, vacationRule: 'sammaloneregeln', taxTable: { year: '2026', tabellnr: '33', kolumn: 1 } }
const HOURLY = { firstName: 'Ola', ssn: '199001010000', salaryForm: 'timlon', hourlyRate: 187.35, vacationRule: 'procentregeln', taxTable: { year: '2026', tabellnr: '32', kolumn: 1 } }

const sum = (rows, side) => Math.round(rows.reduce((s, r) => s + (Number(r[side]) || 0), 0) * 100) / 100
const blocksFor = (rowsIn, period = '2026-11') => {
  const computedRows = rowsIn.map(([emp, extra]) => {
    const row = { employeeId: emp.firstName, period, feeRules: FEE_RULES_VERSION, ...extra }
    return { row, computed: computeEmployeePayroll(emp, row) }
  })
  const totals = summarizePayrollRun(computedRows.map(r => r.computed))
  return payrollVerificationBlocks({ computedRows, totals, period })
}

const CASES = {
  'bara grundlön': [[EMP, {}]],
  'löneutmätning': [[EMP, { lines: [{ payTypeId: 'garnishment', quantity: 1, rate: 2000 }] }]],
  'övrigt nettoavdrag med ören': [[EMP, { lines: [{ payTypeId: 'net_deduction_other', quantity: 1, rate: 1234.56 }] }]],
  'gammalt nettoavdrag på raden': [[EMP, { netDeduction: 500 }]],
  'skattefri milersättning': [[EMP, { lines: [{ payTypeId: 'mileage', quantity: 12.5, rate: 25 }] }]],
  'timlön med ören': [[HOURLY, { hoursWorked: 97.5 }]],
  'två anställda blandat': [
    [EMP, { lines: [{ payTypeId: 'garnishment', quantity: 1, rate: 1500 }, { payTypeId: 'net_deduction_other', quantity: 1, rate: 333.33 }] }],
    [HOURLY, { hoursWorked: 40, netDeduction: 100 }],
  ],
}

describe('lönens verifikationer balanserar', () => {
  for (const [name, rows] of Object.entries(CASES)) {
    it(name, () => {
      const { block1, block2, block3 } = blocksFor(rows)
      for (const b of [block1, block2, block3]) expect(sum(b, 'debet')).toBeCloseTo(sum(b, 'kredit'), 2)
    })
  }
  it('utmätning krediteras 2750, inte personalskatten', () => {
    const { block1 } = blocksFor(CASES['löneutmätning'])
    expect(block1.find(r => r.account === '2750')?.kredit).toBe(2000)
  })
})
