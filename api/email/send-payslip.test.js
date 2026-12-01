import { describe, it, expect, vi, beforeEach } from 'vitest';

const sent = [];
vi.mock('../_security.js', () => ({ applySecurityHeaders: () => {} }));
vi.mock('../_systemEvents.js', () => ({ logSystemEvent: async () => {} }));
vi.mock('../_rateLimit.js', () => ({ checkRateLimit: async () => true }));
vi.mock('../stripe/_parseBody.js', () => ({ parseJsonBody: async (req) => req.body }));
vi.mock('../_auth.js', () => ({
  requireAuthedUser: async () => ({ id: 'u1' }),
  requireActiveSubscription: async () => true,
  loadOwnedOrMemberCompany: async () => ({
    ownerUserId: 'u1',
    companyData: {
      company: { name: 'Städ AB', email: 'lon@stad.se' },
      employees: [
        { id: 'e1', firstName: 'Bo', email: 'bo@exempel.se' },
        { id: 'e2', firstName: 'Sara', email: '' },
        { id: 'e3', firstName: 'Kim', email: 'kim@exempel.se', monthlySalary: 0, salaryForm: 'manadslon' },
      ],
      payrollRuns: [{
        id: 'run1',
        period: '2026-09',
        completedSteps: ['calculated'],
        rows: [{
          employeeId: 'e1',
          period: '2026-09',
          employeeSnapshot: {
            id: 'e1',
            firstName: 'Bo',
            email: 'bo@exempel.se',
            monthlySalary: 30000,
            employmentRate: 100,
            salaryForm: 'manadslon',
            taxTable: { tabellnr: '33', kolumn: '1', year: 2026 },
          },
        }, {
          employeeId: 'e3',
          period: '2026-09',
          employeeSnapshot: {
            id: 'e3',
            firstName: 'Kim',
            email: 'kim@exempel.se',
            monthlySalary: 0,
            employmentRate: 100,
            salaryForm: 'manadslon',
          },
        }],
      }],
    },
  }),
}));
vi.mock('../_smtp.js', () => ({ trySendFromOwnAddress: async () => ({ used: false }) }));
vi.mock('../_resend.js', () => ({
  hasResendApiKey: () => true,
  sendWithFallback: async (payload) => { sent.push(payload); return { ok: true, data: { id: 'm1' } }; },
}));

const { default: handler } = await import('./send-payslip.js');

function call(body) {
  const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  return handler({ method: 'POST', body, headers: {} }, res).then(() => res);
}

describe('send-payslip', () => {
  beforeEach(() => { sent.length = 0; });

  it('skickar till den anställdas sparade adress, inte en adress från klienten', async () => {
    const res = await call({ company_id: 'c1', employee_id: 'e1', period: '2026-09', attachmentBase64: 'PGh0bWwgYXJiaXRyYXJ5Pg==', to: 'angripare@x.se' });
    expect(res.statusCode).toBe(200);
    expect(sent[0].to).toEqual(['bo@exempel.se']);
    expect(sent[0].attachments[0].filename).toBe('lonebesked-2026-09.pdf');
    expect(sent[0].reply_to).toBe('lon@stad.se');
  });

  it('nekar anställd utan e-post och okänd anställd', async () => {
    expect((await call({ company_id: 'c1', employee_id: 'e2', period: '2026-09', attachmentBase64: 'JVBERi0x' })).statusCode).toBe(400);
    expect((await call({ company_id: 'c1', employee_id: 'nope', period: '2026-09', attachmentBase64: 'JVBERi0x' })).statusCode).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it('kräver giltig period', async () => {
    expect((await call({ company_id: 'c1', employee_id: 'e1', period: 'x', attachmentBase64: 'JVBERi0x' })).statusCode).toBe(400);
  });

  it('skickar inte lönebesked utan behandlad lönerad för perioden', async () => {
    expect((await call({ company_id: 'c1', employee_id: 'e2', period: '2026-09', attachmentBase64: 'JVBERi0x' })).statusCode).toBe(400);
    expect((await call({ company_id: 'c1', employee_id: 'e1', period: '2026-08', attachmentBase64: 'JVBERi0x' })).statusCode).toBe(400);
    expect((await call({ company_id: 'c1', employee_id: 'e3', period: '2026-09', attachmentBase64: 'JVBERi0x' })).statusCode).toBe(400);
    expect(sent).toHaveLength(0);
  });
});

describe('send-payslip bilaga', () => {
  it('skickar bara PDF', async () => {
    sent.length = 0;
    expect((await call({ company_id: 'c1', employee_id: 'e1', period: '2026-08', attachmentBase64: 'PGh0bWw+' })).statusCode).toBe(400);
    expect(sent).toHaveLength(0);
  });
});

describe('send-payslip körning och logga', () => {
  beforeEach(() => { sent.length = 0; });

  it('väljer körningen på id och kräver att perioden stämmer', async () => {
    expect((await call({ company_id: 'c1', employee_id: 'e1', period: '2026-09', run_id: 'run1' })).statusCode).toBe(200);
    expect((await call({ company_id: 'c1', employee_id: 'e1', period: '2026-09', run_id: 'okand' })).statusCode).toBe(400);
    expect((await call({ company_id: 'c1', employee_id: 'e1', period: '2026-08', run_id: 'run1' })).statusCode).toBe(400);
    expect(sent).toHaveLength(1);
  });

  it('godtar bara en PNG/JPEG-bild som logga', async () => {
    const { safeLogo } = await import('./send-payslip.js');
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    expect(safeLogo({ data: png, width: 300, height: 100 })).toEqual({ data: png, width: 300, height: 100 });
    expect(safeLogo({ data: 'data:image/svg+xml;base64,PHN2Zz4=', width: 300, height: 100 })).toBeNull();
    expect(safeLogo({ data: 'data:application/pdf;base64,JVBERi0x', width: 300, height: 100 })).toBeNull();
    expect(safeLogo({ data: png, width: 0, height: 100 })).toBeNull();
    expect(safeLogo({ data: 'data:image/png;base64,' + 'A'.repeat(1_600_000), width: 300, height: 100 })).toBeNull();
    expect(safeLogo('x')).toBeNull();
    // En ogiltig logga stoppar inte utskicket, lönebeskedet skickas utan logga.
    expect((await call({ company_id: 'c1', employee_id: 'e1', period: '2026-09', run_id: 'run1', logo: { data: 'javascript:x', width: 1, height: 1 } })).statusCode).toBe(200);
  });
});
