import React, { useState } from 'react';
import { CheckCircle2, ChevronRight } from './icons';
import { t } from '../i18n';
import { numberFormat } from '../utils/intlCache';
import type { computeCorporateTax } from '../utils/corporateTax';

const kr = (v: number | null | undefined) => `${numberFormat('sv-SE').format(Math.round(v || 0))} kr`;
const signed = (v: number) => (v < 0 ? `− ${kr(-v)}` : `+ ${kr(v)}`);
const pct = (rate: number) => (Math.round(rate * 10000) / 100).toLocaleString('sv-SE');

/**
 * Steget Beräkna bolagsskatt i årsbokslutet (Taxes.jsx). Visar hur skatten
 * räknats, från resultatet före skatt via deklarationens justeringar till
 * skatten, och bokför skillnaden mot det som redan är bokfört med ett
 * klick. Särskild löneskatt på pensionskostnader bokförs i samma klick och
 * en avsättning till periodiseringsfond kan göras först. Uträkningen finns
 * i utils/corporateTax.js.
 */
interface CorporateTaxStepProps {
  calc: ReturnType<typeof computeCorporateTax> | null;
  isLocked: boolean;
  yearEnded: boolean;
  onBook: () => void;
  onBookFund: (amount: number) => void;
  onOpenInk2: () => void;
}

export default function CorporateTaxStep({ calc, isLocked, yearEnded, onBook, onBookFund, onOpenInk2 }: CorporateTaxStepProps) {
  const [fundAmount, setFundAmount] = useState('');
  if (!calc) return null;
  const { slp, fund } = calc;
  const done = calc.done;
  const row = (label: React.ReactNode, value: React.ReactNode, strong = false) => (
    <div className={`ctax-row${strong ? ' strong' : ''}`}>
      <span>{label}</span><span className="ctax-amount">{value}</span>
    </div>
  );
  const fundValue = Math.min(Number(fundAmount) || 0, fund.available);
  const showSlp = slp.base > 0 || slp.booked !== 0;
  return (
    <div className="ctax">
      <div className="ctax-table">
        {row(t('corpTax.resultBeforeTax'), kr(calc.resultBeforeTax))}
        {calc.lines.map(l => <React.Fragment key={l.key}>{row(`${l.row} ${l.label}`, signed(l.amount))}</React.Fragment>)}
        {row(calc.surplus >= 0 ? t('corpTax.surplus') : t('corpTax.deficit'), kr(Math.abs(calc.surplus)), true)}
        {calc.surplus > 0 && row(t('corpTax.base'), kr(calc.base))}
        {row(t('corpTax.tax', { rate: pct(calc.rate) }), kr(calc.tax), true)}
        {row(t('corpTax.booked'), kr(calc.bookedTax))}
        {Math.abs(calc.toBook) >= 1 && row(calc.toBook > 0 ? t('corpTax.toBook') : t('corpTax.toReverse'), kr(Math.abs(calc.toBook)), true)}
      </div>

      {showSlp && (
        <div className="ctax-table">
          {row(t('corpTax.slpBase'), kr(slp.base))}
          {row(t('corpTax.slpTax', { rate: pct(slp.rate) }), kr(slp.tax), true)}
          {row(t('corpTax.slpBooked'), kr(slp.booked))}
        </div>
      )}

      {calc.surplus < 0 && <p className="stepflow-text">{t('corpTax.deficitText', { amount: kr(calc.deficit) })}</p>}
      {!yearEnded && !isLocked && <p className="fp-hint" style={{ marginBottom: 10 }}>{t('corpTax.notEnded')}</p>}

      {!isLocked && (fund.available > 0 || fund.booked > 0) && (
        <div className="ctax-fund">
          <div className="ctax-fund-title">{t('corpTax.fundTitle')}</div>
          <p className="fp-hint" style={{ marginTop: 2 }}>
            {fund.booked > 0 ? t('corpTax.fundBooked', { amount: kr(fund.booked), account: fund.account }) + ' ' : ''}
            {fund.available > 0 ? t('corpTax.fundText', { amount: kr(fund.available) }) : ''}
          </p>
          {fund.available > 0 && (
            <div className="ctax-fund-form">
              <input
                type="number" min="0" step="1" inputMode="numeric" className="fp-input" style={{ maxWidth: 170 }}
                value={fundAmount} placeholder={String(fund.available)} aria-label={t('corpTax.fundTitle')}
                onChange={e => setFundAmount(e.target.value)}
              />
              <button type="button" className="agi-btn" onClick={() => setFundAmount(String(fund.available))}>{t('corpTax.fundMax')}</button>
              <button type="button" className="agi-btn" disabled={!(fundValue > 0)} onClick={() => { onBookFund(fundValue); setFundAmount(''); }}>
                {t('corpTax.fundBtn', { amount: kr(fundValue) })}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="fp-actions">
        {done ? (
          <span className="agi-pill ok"><CheckCircle2 size={14} /> {calc.tax > 0 || slp.tax > 0 ? t('corpTax.isBooked') : t('corpTax.noTax')}</span>
        ) : !isLocked && (
          <button type="button" className="agi-btn primary" onClick={onBook}>
            {calc.toBook < 0 || slp.toBook < 0
              ? t('corpTax.reverseBtn', { amount: kr(Math.abs(calc.toBook + slp.toBook)) })
              : t('corpTax.bookBtn', { amount: kr(calc.toBook + slp.toBook) })}
          </button>
        )}
        {onOpenInk2 && <button type="button" className="agi-btn" onClick={onOpenInk2}>{t('corpTax.adjust')} <ChevronRight size={15} /></button>}
      </div>
      <p className="fp-hint" style={{ marginTop: 12 }}>{t('corpTax.footnote')}</p>
    </div>
  );
}
