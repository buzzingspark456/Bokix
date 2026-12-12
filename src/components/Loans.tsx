import React, { useMemo, useState } from 'react';
import { Plus, CheckCircle2 } from './icons';
import ListTable from './shared/ListTable';
import { confirmDialog } from './shared/ConfirmDialog';
import { LOAN_DEFAULTS, loanSchedule, loanBalance, pendingLoanPayments, buildLoanPaymentVerification, buildLoanReceiptVerification } from '../utils/loans';
import { numberFormat } from '../utils/intlCache';
import type { Loan } from '../utils/loans';
import type { NewVerification } from '../utils/ledgerTypes';
import type { FiscalYearLock } from '../utils/fiscalYear';
import type { Account, CompanySettings, Verification } from '../types/domain';

type LoanForm = Loan & { lender: string; startDate: string; loanAccount: string; bookReceipt?: boolean };
type LoansCompany = Omit<CompanySettings, 'loans' | 'lockedFiscalYears'> & { loans?: Loan[]; lockedFiscalYears?: Record<string, FiscalYearLock> | null };

// Lån (2026-11-28), flik under Bokföring bredvid Tillgångar (slås på under
// Inställningar → Funktioner). Sparas på företaget (company.loans). Månadens
// ränta och amortering bokförs med ett klick (utils/loans.js).

const fmt = (v: number | null | undefined) => numberFormat('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v || 0);
const pad = (n: number) => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `loan_${Date.now()}_${Math.random().toString(36).slice(2)}`);
const empty = (): LoanForm => ({ lender: '', startDate: todayIso(), principal: '', interestRate: '', monthlyAmortization: '', paymentDay: 25, loanAccount: LOAN_DEFAULTS.loanAccount, bookReceipt: true });

interface LoansProps {
  company: LoansCompany | null | undefined;
  accounts?: Account[];
  verifications?: Verification[];
  onAddVerification: (v: NewVerification) => void;
  setCompanyInfo: (company: LoansCompany) => void;
}

export default function Loans({ company, accounts = [], verifications = [], onAddVerification, setCompanyInfo }: LoansProps) {
  const loans = useMemo(() => company?.loans || [], [company?.loans]);
  const [form, setForm] = useState<LoanForm | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Loan['id'] | null>(null);
  const thisMonth = todayIso().slice(0, 7);
  const pending = pendingLoanPayments(loans, verifications, thisMonth, company?.lockedFiscalYears);
  const totalDebt = loans.filter(l => !l.closedAt).reduce((s, l) => s + loanBalance(l, verifications), 0);
  const accountName = (code: string) => accounts.find(a => a.code === code)?.name || '';

  const saveLoans = (next: Loan[]) => setCompanyInfo({ ...company, loans: next });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const principal = Number(form!.principal);
    if (!form!.lender.trim()) return setError('Ange långivaren.');
    if (!(principal > 0)) return setError('Ange lånebeloppet.');
    const loan = { id: form!.id || newId(), lender: form!.lender.trim(), startDate: form!.startDate, principal, interestRate: Number(form!.interestRate) || 0, monthlyAmortization: Number(form!.monthlyAmortization) || 0, paymentDay: Number(form!.paymentDay) || 25, loanAccount: form!.loanAccount || LOAN_DEFAULTS.loanAccount };
    if (form!.id) saveLoans(loans.map(l => (l.id === form!.id ? { ...l, ...loan } : l)));
    else {
      saveLoans([...loans, loan]);
      if (form!.bookReceipt) onAddVerification(buildLoanReceiptVerification(loan));
    }
    setForm(null);
  };
  const bookAll = async () => {
    if (!(await confirmDialog(`Bokföra ${pending.items.length} ${pending.items.length === 1 ? 'betalning' : 'betalningar'} på ${fmt(pending.total)} kr (ränta och amortering)?`))) return;
    pending.items.forEach(({ loan, row }) => onAddVerification(buildLoanPaymentVerification(loan, row)));
  };
  const closeLoan = async (l: Loan) => {
    if (!(await confirmDialog(`Markera lånet från ${l.lender} som avslutat? Inga fler betalningar föreslås.`))) return;
    saveLoans(loans.map(x => (x.id === l.id ? { ...x, closedAt: todayIso() } : x)));
  };
  const field = (k: keyof LoanForm & string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className="fp-label">{label}</label><input className="fp-input" value={(form![k] as string | number) ?? ''} onChange={e => setForm(f => ({ ...f!, [k]: e.target.value }))} {...props} /></div>
  );

  return (
    <div className="fp-page">
      <section className={`fp-strip${pending.items.length ? ' warn' : ''}`}>
        <div>
          <div className="fp-strip-title">{pending.items.length ? `${pending.items.length} lånebetalningar att bokföra (${fmt(pending.total)} kr)` : 'Lån'}</div>
          <div className="fp-strip-sub">Ränta och amortering bokförs varje månad: debet {LOAN_DEFAULTS.interestAccount} och lånekontot, kredit {LOAN_DEFAULTS.bankAccount}. Bankens ränta kan skilja några kronor, ändra verifikationen om den gör det.</div>
        </div>
        {!form && (
          <div className="fp-actions">
            {pending.items.length > 0 && <button type="button" className="agi-btn primary" onClick={bookAll}><CheckCircle2 size={15} /> Bokför</button>}
            <button type="button" className={`agi-btn${pending.items.length ? '' : ' primary'}`} onClick={() => setForm(empty())}><Plus size={15} /> Nytt lån</button>
          </div>
        )}
      </section>

      <div className="fp-stats">
        <div className="fp-stat"><div className="fp-stat-label">Skuld i dag</div><div className="fp-stat-value">{fmt(totalDebt)} kr</div></div>
        <div className="fp-stat"><div className="fp-stat-label">Lån</div><div className="fp-stat-value">{loans.filter(l => !l.closedAt).length}</div></div>
        <div className="fp-stat"><div className="fp-stat-label">Att bokföra</div><div className="fp-stat-value">{fmt(pending.total)} kr</div></div>
      </div>

      {form && (
        <form onSubmit={submit} className="fp-section">
          <h3 className="fp-title">{form.id ? 'Ändra lån' : 'Nytt lån'}</h3>
          <div className="fp-fields">
            <div className="fp-grid-2">
              {field('lender', 'Långivare')}
              {field('startDate', 'Utbetalt', { type: 'date' })}
              {field('principal', 'Lånebelopp (kr)', { type: 'number', min: 0, step: '0.01' })}
              {field('interestRate', 'Årsränta (%)', { type: 'number', min: 0, step: '0.01' })}
              {field('monthlyAmortization', 'Amortering per månad (kr)', { type: 'number', min: 0, step: '0.01' })}
              {field('paymentDay', 'Betalningsdag i månaden', { type: 'number', min: 1, max: 31 })}
              <div>
                <label className="fp-label">Lånekonto</label>
                <select className="fp-input" value={form.loanAccount} onChange={e => setForm(f => ({ ...f!, loanAccount: e.target.value }))}>
                  {['2350', '2840', '2393'].map(c => <option key={c} value={c}>{c} {accountName(c)}</option>)}
                </select>
              </div>
            </div>
            {!form.id && (
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5, color: 'var(--text-secondary)' }}>
                <input type="checkbox" checked={form.bookReceipt} onChange={e => setForm(f => ({ ...f!, bookReceipt: e.target.checked }))} />
                Bokför att lånet betalades ut till {LOAN_DEFAULTS.bankAccount} (stäng av om det redan är bokfört)
              </label>
            )}
            {error && <p style={{ fontSize: 13, color: 'var(--status-red-text)', margin: 0 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="agi-btn primary">Spara</button>
              <button type="button" className="agi-btn" onClick={() => { setForm(null); setError(''); }}>Avbryt</button>
            </div>
          </div>
        </form>
      )}

      <div className="fp-section">
        <h3 className="fp-title">Lån</h3>
        {loans.length === 0 ? (
          <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: 0 }}>Inga lån än. Lägg in ett banklån eller ett lån från ägaren, så räknas räntan och amorteringen ut och bokförs varje månad.</p>
        ) : (
          <ListTable
            rows={loans}
            rowKey={l => l.id!}
            isExpanded={l => open === l.id}
            onRowClick={l => setOpen(o => (o === l.id ? null : l.id))}
            renderExpanded={l => (
              <div style={{ padding: '8px 16px 16px' }}>
                <ListTable
                  rows={loanSchedule(l).slice(0, 24)}
                  rowKey={r => r.month}
                  columns={[
                    { key: 'date', label: 'Betalas', render: r => r.date },
                    { key: 'interest', label: 'Ränta', align: 'right', render: r => `${fmt(r.interest)} kr` },
                    { key: 'amortization', label: 'Amortering', align: 'right', render: r => `${fmt(r.amortization)} kr` },
                    { key: 'total', label: 'Summa', align: 'right', render: r => `${fmt(r.total)} kr` },
                    { key: 'remaining', label: 'Kvar efter', align: 'right', render: r => `${fmt(r.remaining)} kr` },
                  ]}
                />
              </div>
            )}
            columns={[
              { key: 'lender', label: 'Långivare', render: l => <span><b>{l.lender}</b>{l.closedAt ? <span style={{ fontSize: 12, color: 'var(--text-muted)' }}> · avslutat</span> : null}</span> },
              { key: 'rate', label: 'Ränta', align: 'right', render: l => `${l.interestRate || 0} %` },
              { key: 'amort', label: 'Amortering/mån', align: 'right', render: l => `${fmt(l.monthlyAmortization as number)} kr` },
              { key: 'balance', label: 'Skuld', align: 'right', render: l => `${fmt(loanBalance(l, verifications))} kr` },
              { key: 'act', label: '', align: 'right', render: l => (
                <span style={{ display: 'inline-flex', gap: 6 }} onClick={e => e.stopPropagation()}>
                  <button type="button" className="agi-btn" onClick={() => setForm({ ...empty(), ...l, bookReceipt: false } as LoanForm)}>Ändra</button>
                  {!l.closedAt && <button type="button" className="agi-btn" onClick={() => closeLoan(l)}>Avsluta</button>}
                </span>
              ) },
            ]}
          />
        )}
      </div>
    </div>
  );
}
