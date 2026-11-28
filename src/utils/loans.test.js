import { describe, it, expect } from 'vitest';
import { loanSchedule, loanBalance, pendingLoanPayments, buildLoanPaymentVerification, buildLoanReceiptVerification } from './loans.js';

const loan = { id: 'l1', lender: 'Banken', startDate: '2026-01-15', principal: 120000, interestRate: 6, monthlyAmortization: 2000, paymentDay: 25 };

describe('lån', () => {
  it('betalplan: ränta på kvarvarande skuld, amortering, sista betalningen', () => {
    const s = loanSchedule(loan);
    expect(s[0]).toEqual({ month: '2026-02', date: '2026-02-25', interest: 600, amortization: 2000, total: 2600, remaining: 118000 });
    expect(s[1].interest).toBe(590);
    expect(s.length).toBe(60);
    expect(s[59].remaining).toBe(0);
  });

  it('betalningsdag efter månadens sista flyttas till sista dagen', () => {
    expect(loanSchedule({ ...loan, paymentDay: 31 })[0].date).toBe('2026-02-28');
  });

  it('verifikation: debet ränta och lån, kredit bank, går jämnt ut', () => {
    const v = buildLoanPaymentVerification(loan, loanSchedule(loan)[0]);
    expect(v.rows).toEqual([{ account: '8410', debet: 600, kredit: 0 }, { account: '2350', debet: 2000, kredit: 0 }, { account: '1930', debet: 0, kredit: 2600 }]);
    expect(v.sourceId).toBe('loan_l1_2026-02');
  });

  it('väntande betalningar och skulden efter bokförda', () => {
    const booked = [{ source: 'loan_payment', sourceId: 'loan_l1_2026-02' }];
    const p = pendingLoanPayments([loan], booked, '2026-04');
    expect(p.items.map(i => i.row.month)).toEqual(['2026-03', '2026-04']);
    expect(loanBalance(loan, booked)).toBe(118000);
  });

  it('låst år hoppas över', () => {
    const p = pendingLoanPayments([loan], [], '2026-03', { 2026: { start: '2026-01-01', end: '2026-12-31' } });
    expect(p.items).toEqual([]);
    expect(p.blockedByLock).toBe(2);
  });

  it('lånet tas emot: debet bank, kredit lån', () => {
    expect(buildLoanReceiptVerification(loan).rows).toEqual([{ account: '1930', debet: 120000, kredit: 0 }, { account: '2350', debet: 0, kredit: 120000 }]);
  });
});
