import { describe, it, expect } from 'vitest';
import { payoutCandidates, findSurePayoutMatches } from './bankMatching';

const payout = (id, date, net, source = 'onslip_ledger') => ({ id, date, source, description: `Utbetalning ${id}`, rows: [{ account: '1930', debet: net, kredit: 0 }, { account: '6570', debet: 10, kredit: 0 }, { account: '1686', debet: 0, kredit: net + 10 }] });

describe('bankrad mot bokförd utbetalning (2026-12-08)', () => {
  const row = { id: 'b1', date: '2026-12-07', amount: 990, status: 'unmatched' };
  it('samma belopp på 1930 inom en vecka', () => {
    const vs = [payout('v1', '2026-12-05', 990), payout('v2', '2026-11-20', 990), payout('v3', '2026-12-06', 500), { ...payout('v4', '2026-12-06', 990), source: 'bank_import' }];
    expect(payoutCandidates(row, vs).map(c => c.id)).toEqual(['v1']);
  });
  it('en redan kopplad utbetalning tas inte igen', () => {
    const vs = [payout('v1', '2026-12-05', 990)];
    const other = { id: 'b0', status: 'matched', matchedType: 'verification', matchedId: 'v1' };
    expect(payoutCandidates(row, vs, [other, row])).toEqual([]);
  });
  it('säker bara med exakt belopp och en enda kandidat', () => {
    expect(findSurePayoutMatches([row], [payout('v1', '2026-12-05', 990)])).toEqual([{ row, verificationId: 'v1' }]);
    expect(findSurePayoutMatches([row], [payout('v1', '2026-12-05', 990), payout('v2', '2026-12-08', 990, 'stripe_ledger')])).toEqual([]);
    expect(findSurePayoutMatches([row], [payout('v1', '2026-12-05', 990.5)])).toEqual([]);
  });
});
