import { describe, it, expect } from 'vitest';
import { buildSteps } from './GetStarted';

// Kom igång följer bolagsform och plan (2026-12-05). hiddenNavIds och
// payrollIncluded är det App.jsx räknar fram ur planen: Solo utan lön och
// artiklar, Team med lön, Handel med lön och artiklar.
const t = (k) => k;
const base = { t, verifications: [], expenses: [], invoices: [], contacts: [], employees: [], bankTransactions: [] };
const solo = { hiddenNavIds: ['articles', 'payroll'], payrollIncluded: false };
const team = { hiddenNavIds: ['articles'], payrollIncluded: true };
const handel = { hiddenNavIds: [], payrollIncluded: true };
const ef = { orgNr: '850315-1234' };
const ab = { orgNr: '559123-4567' };
const ideell = { orgNr: '802400-1234' };
const ids = (company, plan) => buildSteps('new', { ...base, company, ...plan }).map(s => s.id).filter(id => id !== 'account' && id !== 'email');

describe('Kom igång per bolagsform och plan', () => {
  it('enskild firma med Solo: ingen lön, inga artiklar', () => {
    expect(ids(ef, solo)).toEqual(['company', 'vat', 'logo', 'receipt', 'invoice', 'bank']);
  });
  it('aktiebolag med Team: lön, inga artiklar', () => {
    expect(ids(ab, team)).toEqual(['company', 'vat', 'logo', 'receipt', 'invoice', 'bank', 'employee']);
  });
  it('aktiebolag med Handel: också artiklar', () => {
    expect(ids(ab, handel)).toEqual(['company', 'vat', 'logo', 'receipt', 'invoice', 'bank', 'employee', 'article']);
  });
  it('enskild firma med Handel: lön och artiklar', () => {
    expect(ids(ef, handel)).toEqual(['company', 'vat', 'logo', 'receipt', 'invoice', 'bank', 'employee', 'article']);
  });
  it('ideell förening: ingen momsfråga', () => {
    expect(ids(ideell, solo)).toEqual(['company', 'logo', 'receipt', 'invoice', 'bank']);
  });
  it('steg bockas av av datan', () => {
    const steps = buildSteps('new', { ...base, company: { ...ab, vatRegistered: false, logoUrl: 'https://x/logo.png' }, ...handel, articleCount: 3 });
    const done = Object.fromEntries(steps.map(s => [s.id, s.done]));
    expect(done).toMatchObject({ vat: true, logo: true, article: true, receipt: false });
  });
});
