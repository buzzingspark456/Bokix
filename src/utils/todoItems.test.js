import { describe, it, expect } from 'vitest';
import { buildTodoItems } from './todoItems';

const t = (key, vars) => (vars ? `${key} ${JSON.stringify(vars)}` : key);
const today = new Date('2026-10-10T10:00:00');
const base = { t, today, company: { orgNr: '5566778899', address: 'Gatan 1', bankgiro: '123-4567', vatRegistered: true, fiscalYear: '2026-01-01' } };
const kinds = (items) => items.map(i => i.kind);
// Ett etablerat företag (inga Kom igång-rader).
const established = Array.from({ length: 30 }, (_, i) => ({ id: `v${i}`, date: '2026-09-01', rows: [] }));

describe('buildTodoItems', () => {
  it('förfallen faktura öppnar just den fakturan', () => {
    const items = buildTodoItems({ ...base, verifications: established, invoices: [{ id: 'f1', status: 'sent', dueDate: '2026-10-01', invoiceNumber: 7, amount: 100 }] });
    const row = items.find(i => i.kind === 'overdue_invoices');
    expect(row.target).toEqual({ tab: 'invoices', action: { type: 'open_invoice', payload: { id: 'f1' } } });
    expect(row.sev).toBe('danger');
  });

  it('leverantörsfaktura som förfaller inom tre dagar, men inte en betald eller långt fram', () => {
    const expenses = [
      { id: 'l1', type: 'supplier_invoice', status: 'unpaid', dueDate: '2026-10-12', amount: 500, costAccount: '4010' },
      { id: 'l2', type: 'supplier_invoice', status: 'paid', dueDate: '2026-10-11', amount: 500, costAccount: '4010' },
      { id: 'l3', type: 'supplier_invoice', status: 'unpaid', dueDate: '2026-11-30', amount: 500, costAccount: '4010' },
    ];
    const row = buildTodoItems({ ...base, verifications: established, expenses }).find(i => i.kind === 'supplier_due');
    expect(row.target).toEqual({ tab: 'supplier_invoices', action: { type: 'view_supplier_invoice', payload: { id: 'l1' } } });
    expect(row.sev).toBe('warning');
  });

  it('banktransaktioner, anställda utan skattetabell och AGI', () => {
    const items = buildTodoItems({
      ...base, verifications: established,
      bankTransactions: [{ id: 'b1', status: 'unmatched' }, { id: 'b2', status: 'booked' }],
      employees: [{ id: 'e1', firstName: 'Bo', lastName: 'Berg', taxTable: { tabellnr: '' } }, { id: 'e2', taxTable: { tabellnr: '33' } }],
      payrollRuns: [{ id: 'r1', period: '2026-09', completedSteps: ['calculated', 'booked'] }],
    });
    expect(kinds(items)).toEqual(expect.arrayContaining(['bank_unmatched', 'employees_tax', 'agi_deadline']));
    expect(items.find(i => i.kind === 'employees_tax').title).toContain('Bo Berg');
  });

  it('AGI-raden öppnar uppgiftspanelen med månadens period', () => {
    const items = buildTodoItems({
      ...base, verifications: established,
      payrollRuns: [{ id: 'r1', period: '2026-09', completedSteps: ['calculated', 'booked'] }],
    });
    const row = items.find(i => i.kind === 'agi_deadline');
    expect(row.target).toEqual({ tab: 'taxes_agi' });
    expect(row.task).toMatchObject({ type: 'agi', key: '2026-09', booked: true, amount: 0 });
  });

  it('AGI-beloppet tas ur lönens bokförda verifikationer', () => {
    const items = buildTodoItems({
      ...base,
      verifications: [...established,
        { id: 'p1', date: '2026-09-25', source: 'payroll', sourceId: 'r1_lon', rows: [{ account: '7210', debet: 40000 }, { account: '2710', kredit: 10000 }, { account: '1930', kredit: 30000 }] },
        { id: 'p2', date: '2026-09-25', source: 'payroll', sourceId: 'r1_agifter', rows: [{ account: '7510', debet: 12568 }, { account: '2731', kredit: 12568 }] }],
      payrollRuns: [{ id: 'r1', period: '2026-09', completedSteps: ['calculated', 'booked'] }],
    });
    expect(items.find(i => i.kind === 'agi_deadline').task).toMatchObject({ tax: 10000, employerFee: 12568, amount: 22568 });
  });

  it('AGI syns inte när den är inlämnad', () => {
    const items = buildTodoItems({
      ...base, verifications: established,
      payrollRuns: [{ id: 'r1', period: '2026-09', completedSteps: ['booked'] }],
      agiReports: [{ period: '2026-09', status: 'submitted' }],
    });
    expect(kinds(items)).not.toContain('agi_deadline');
  });

  it('förra året ej stängt, men inte när det är låst', () => {
    const verifications = [...established, { id: 'old', date: '2025-05-01', rows: [] }];
    expect(kinds(buildTodoItems({ ...base, verifications }))).toContain('year_end');
    const locked = { ...base.company, lockedFiscalYears: { 2025: { lockedAt: 'x' } } };
    expect(kinds(buildTodoItems({ ...base, company: locked, verifications }))).not.toContain('year_end');
  });

  it('gömda sidor ger inga rader', () => {
    const items = buildTodoItems({ ...base, verifications: established, hiddenNavIds: ['payroll'], employees: [{ id: 'e1', taxTable: {} }] });
    expect(kinds(items)).not.toContain('employees_tax');
  });

  it('dolda rader försvinner och försenat står först', () => {
    const args = { ...base, verifications: established, invoices: [{ id: 'f1', status: 'sent', dueDate: '2026-10-01', amount: 100 }, { id: 'f2', status: 'draft' }] };
    const all = buildTodoItems(args);
    expect(all[0].kind).toBe('overdue_invoices');
    const hidden = buildTodoItems({ ...args, dismissedKeys: new Set([all[0].dismissKey]) });
    expect(kinds(hidden)).not.toContain('overdue_invoices');
  });

  it('nytt konto får Kom igång-rader', () => {
    const items = buildTodoItems({ t, today, company: {} });
    expect(kinds(items)).toEqual(['start_company', 'start_receipt', 'start_invoice']);
  });
it("inkomstdeklaration och årsredovisning för förra året, de sista 30 dagarna och tills de är inlämnade", () => {
    const july = new Date("2026-07-15T10:00:00");
    const lastYear = Array.from({ length: 30 }, (_, i) => ({ id: "p" + i, date: "2025-06-01", rows: [] }));
    const company = { ...base.company, lockedFiscalYears: { 2025: true } };
    const items = buildTodoItems({ ...base, today: july, company, verifications: [...lastYear, ...established] });
    expect(kinds(items)).toEqual(expect.arrayContaining(["income_declaration", "annual_report"]));
    expect(items.find(i => i.kind === "annual_report").daysLeft).toBe(16);
    const filed = { ...company, taxFilings: { "ink:2025": { at: "2026-07-01" }, "ar:2025": { at: "2026-07-01" } } };
    expect(kinds(buildTodoItems({ ...base, today: july, company: filed, verifications: [...lastYear, ...established] }))).not.toEqual(expect.arrayContaining(["income_declaration"]));
    // I mars är båda fristerna mer än 30 dagar bort.
    const march = new Date("2026-03-15T10:00:00");
    expect(kinds(buildTodoItems({ ...base, today: march, company, verifications: [...lastYear, ...established] }))).not.toEqual(expect.arrayContaining(["income_declaration", "annual_report"]));
  });
});

describe('fakturor med 0 kr kvar', () => {
  it('räknas inte som förfallna', async () => {
    const { buildTodoItems } = await import('./todoItems');
    const t = (k) => k;
    const items = buildTodoItems({ t, today: new Date('2026-11-09T12:00:00'), invoices: [
      { id: 'a', status: 'sent', dueDate: '2026-10-01', amount: 0 },
      { id: 'b', status: 'sent', dueDate: '2026-10-01', amount: 500, paidAmount: 500 },
    ] });
    expect(items.some(i => i.kind === 'overdue_invoices')).toBe(false);
  });
});

describe('underlag att koppla i Att göra', async () => {
  const { buildTodoItems } = await import('./todoItems')
  const t = (k, o) => (o ? `${k}:${JSON.stringify(o)}` : k)
  it('visas när ett okopplat underlag legat över 30 dagar', () => {
    const today = new Date('2026-11-14T12:00:00Z')
    const docs = [{ id: 'd1', url: 'u', uploadedAt: '2026-10-01T10:00:00Z' }, { id: 'd2', url: 'u2', uploadedAt: '2026-11-13T10:00:00Z' }]
    const rows = buildTodoItems({ t, documents: docs, today })
    expect(rows.find(r => r.kind === 'documents_unlinked')).toMatchObject({ target: { tab: 'expenses' }, title: 'dashboard.todo.documentsOneTitle' })
    expect(buildTodoItems({ t, documents: [docs[1]], today }).some(r => r.kind === 'documents_unlinked')).toBe(false)
  })
})

describe('order i Att göra', () => {
  const today = new Date('2026-11-25T12:00:00');
  const order = (over = {}) => ({ id: 'o1', number: '1001', customerName: 'Kund AB', date: '2026-11-20', rows: [{ key: 'a', description: 'Stol', qty: 2, unitPrice: 100, vatRate: 25, delivered: 0, invoiced: 0 }], ...over });
  const run = (orders, extra = {}) => buildTodoItems({ t, today, company: { salesOrders: orders }, ...extra });

  it('visar försenad order att leverera med länk till ordern', () => {
    const row = run([order({ deliveryDate: '2026-11-22' })]).find(i => i.kind === 'orders_deliver');
    expect(row.late).toBe(true);
    expect(row.target).toEqual({ tab: 'orders', action: { type: 'open_order', payload: { id: 'o1' } } });
  });

  it('visar levererad order att fakturera med belopp inkl. moms', () => {
    const delivered = order({ rows: [{ key: 'a', description: 'Stol', qty: 2, unitPrice: 100, vatRate: 25, delivered: 2, invoiced: 0 }] });
    const items = run([delivered]);
    expect(items.find(i => i.kind === 'orders_deliver')).toBeUndefined();
    expect(items.find(i => i.kind === 'orders_invoice').detail).toContain('250');
  });

  it('visas inte när Order är dold i menyn', () => {
    expect(run([order()], { hiddenNavIds: ['orders'] }).some(i => i.group === 'orders')).toBe(false);
  });
});

describe('Underlag, Stripe och Zettle i Att göra (2026-12-02)', () => {
  it('kvitton med leverantör och belopp men utan konto leder till Underlag', () => {
    const expenses = [
      { id: 'e1', supplier: 'Clas Ohlson', amount: 120 },
      { id: 'e2', supplier: '', amount: 0 },
      { id: 'e3', supplier: 'Ica', amount: 50, costAccount: '5460' },
    ];
    const row = buildTodoItems({ ...base, verifications: established, expenses }).find(i => i.kind === 'receipts_unbooked');
    expect(row.target).toEqual({ tab: 'expenses' });
    expect(row.title).toBe('dashboard.todo.receiptsOneTitle');
  });

  it('all försäljning från kopplingarna blir en enda rad som öppnar listan (2026-12-06)', () => {
    const items = buildTodoItems({ ...base, verifications: established, paymentSources: { zettle: 3, zettleDays: 3, stripe: 2, shopify: 1 } });
    const rows = items.filter(i => i.kind === 'sales_pending');
    expect(rows).toHaveLength(1);
    expect(rows[0].target).toEqual({ payments: 'zettle' });
    expect(rows[0].title).toBe('dashboard.todo.salesManyTitle {"count":6,"sources":"Zettle, Shopify dashboard.todo.and Stripe"}');
  });

  it('bara dagsavslut: dagsavslut-texten', () => {
    const row = buildTodoItems({ ...base, verifications: established, paymentSources: { zettle: 2, zettleDays: 2, shopify: 3 } }).find(i => i.kind === 'sales_pending');
    expect(row.title).toBe('dashboard.todo.salesDaysTitle {"count":5,"sources":"Zettle dashboard.todo.and Shopify"}');
  });

  it('inget anslutet eller inget som väntar ger inga rader', () => {
    const items = buildTodoItems({ ...base, verifications: established, paymentSources: { zettle: null, stripe: 0 } });
    expect(kinds(items)).not.toEqual(expect.arrayContaining(['sales_pending']));
  });
});

describe('Att göra 2026-12-05: kvitto och bank som en rad, låsta datum', () => {
  const established2 = Array.from({ length: 30 }, (_, i) => ({ id: `v${i}`, date: '2026-01-01', rows: [] }))
  const base2 = { t, company: { orgNr: '5560360793', address: 'x', bankgiro: '1' }, verifications: established2, today: new Date('2026-10-15T12:00:00') }
  it('kvittot och bankraden för samma köp blir en rad', () => {
    const expenses = [
      { id: 'k1', supplier: 'Clas Ohlson', amount: 299, date: '2026-10-10' },
      { id: 'k2', supplier: 'Biltema', amount: 150, date: '2026-10-11' },
    ]
    const bankTransactions = [
      { id: 'b1', amount: -299, date: '2026-10-12', status: 'unmatched' },
      { id: 'b2', amount: -4000, date: '2026-10-12', status: 'unmatched' },
    ]
    const items = buildTodoItems({ ...base2, expenses, bankTransactions })
    expect(items.find(i => i.kind === 'receipt_bank_pair')?.title).toContain('pairOneTitle')
    expect(items.find(i => i.kind === 'receipts_unbooked')?.title).toBe('dashboard.todo.receiptsOneTitle')
    expect(items.find(i => i.kind === 'bank_unmatched')?.title).toBe('dashboard.todo.bankOneTitle')
  })
  it('ett kvitto paras bara med en bankrad, och inte över en vecka', async () => {
    const { receiptBankPairs } = await import('./todoItems')
    const pairs = receiptBankPairs(
      [{ id: 'k1', amount: 100, date: '2026-10-01' }],
      [{ id: 'b1', amount: -100, date: '2026-10-02', status: 'unmatched' }, { id: 'b2', amount: -100, date: '2026-10-03', status: 'unmatched' }, { id: 'b3', amount: -100, date: '2026-10-20', status: 'unmatched' }],
    )
    expect(pairs).toEqual([{ receiptId: 'k1', bankId: 'b1' }])
  })
  it('momsdatum går inte att dölja, andra rader gör det', () => {
    const items = buildTodoItems({ ...base2, company: { ...base2.company, vatPeriod: 'quarterly' }, invoices: [{ id: 'f1', status: 'sent', dueDate: '2026-10-01', invoiceNumber: 7, amount: 100 }] })
    const vat = items.find(i => i.kind === 'vat_deadline')
    const overdue = items.find(i => i.kind === 'overdue_invoices')
    if (vat) expect(vat.hideable).toBe(false)
    expect(overdue.hideable).toBe(true)
    const all = buildTodoItems({ ...base2, company: { ...base2.company, vatPeriod: 'quarterly' }, dismissedKeys: new Set(items.map(i => i.dismissKey)) })
    if (vat) expect(all.some(i => i.kind === 'vat_deadline')).toBe(true)
  })
})
