import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink } from './icons';
import { ossQuarters, buildOssReport, fetchEcbSekRate, toEur } from '../utils/ossReport';
import { t } from '../i18n';
import type { CompanySettings, Verification } from '../types/domain';

type TaxFilings = Record<string, { at: string }>;
type OssCompany = CompanySettings & { taxFilings?: TaxFilings };
interface EcbState { state: 'idle' | 'open' | 'loading' | 'ok' | 'missing' | 'error'; rate: number | null; date: string | null }

const card: React.CSSProperties = { background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '12px', padding: '20px' };
const num = (v: unknown, d = 2) => (Number(v) || 0).toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d });
const th: React.CSSProperties = { padding: '8px 10px', textAlign: 'left', fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', borderBottom: '1px solid var(--border)' };
const td: React.CSSProperties = { padding: '9px 10px', fontSize: '13.5px', color: 'var(--text-main)', borderBottom: '1px solid var(--border-light)' };
const r: React.CSSProperties = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };

/**
 * OSS-sammanställning, flik under Skatt → Moms (2026-12-08). Försäljning till
 * konsumenter i andra EU-länder per land och sats, i kronor och i euro med
 * ECB:s kurs, att föra över till OSS-deklarationen hos Skatteverket.
 */
export default function OssReport({ company, verifications = [], setCompanyInfo }: { company: OssCompany | null | undefined; verifications?: Verification[]; setCompanyInfo?: (update: (prev: OssCompany) => OssCompany) => void }) {
  const quarters = useMemo(() => ossQuarters(verifications), [verifications]);
  const [code, setCode] = useState(quarters[0]?.code || '');
  const quarter = quarters.find(q => q.code === code) || quarters[0] || null;
  const report = useMemo(() => buildOssReport(verifications, quarter), [verifications, quarter]);
  const [ecb, setEcb] = useState<EcbState>({ state: 'idle', rate: null, date: null });

  useEffect(() => {
    if (!quarter) return undefined;
    let alive = true;
    const today = new Date().toISOString().slice(0, 10);
    // Kursen finns först när kvartalet är slut.
    if (quarter.end >= today) { setEcb({ state: 'open', rate: null, date: null }); return undefined; }
    setEcb({ state: 'loading', rate: null, date: null });
    fetchEcbSekRate(quarter.end)
      .then(o => { if (alive) setEcb(o ? { state: 'ok', rate: o.value, date: o.date } : { state: 'missing', rate: null, date: null }); })
      .catch(() => { if (alive) setEcb({ state: 'error', rate: null, date: null }); });
    return () => { alive = false; };
  }, [quarter?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  const filedKey = quarter ? `oss:${quarter.code}` : null;
  const filedAt = filedKey ? company?.taxFilings?.[filedKey]?.at : null;
  const toggleFiled = () => filedKey && setCompanyInfo?.(prev => {
    const next = { ...(prev.taxFilings || {}) };
    if (next[filedKey]) delete next[filedKey]; else next[filedKey] = { at: new Date().toISOString() };
    return { ...prev, taxFilings: next };
  });

  if (!quarter) {
    return <div style={{ padding: '24px' }}><p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '14px' }}>{t('oss.empty')}</p></div>;
  }

  const eur = (v: number) => (ecb.rate ? num(toEur(v, ecb.rate)) : '–');
  return (
    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '980px' }}>
      <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--text-secondary)', maxWidth: '720px', lineHeight: 1.55 }}>{t('oss.intro')}</p>

      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
        <select value={quarter.code} onChange={e => setCode(e.target.value)} style={{ height: '36px', padding: '0 12px', border: '1px solid var(--border)', borderRadius: '9px', background: 'var(--bg-card)', color: 'var(--text-main)', fontFamily: 'inherit', fontSize: '14px' }}>
          {quarters.map(q => <option key={q.code} value={q.code}>{t('oss.quarter', { q: q.q, year: q.year })}</option>)}
        </select>
        <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t('oss.deadline', { date: quarter.deadline })}</span>
      </div>

      <div style={card}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={th}>{t('oss.country')}</th>
              <th style={th}>{t('oss.rate')}</th>
              <th style={{ ...th, ...r }}>{t('oss.netSek')}</th>
              <th style={{ ...th, ...r }}>{t('oss.vatSek')}</th>
              <th style={{ ...th, ...r }}>{t('oss.netEur')}</th>
              <th style={{ ...th, ...r }}>{t('oss.vatEur')}</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map(row => (
              <tr key={`${row.country}${row.rate}`}>
                <td style={td}>{row.country}</td>
                <td style={td}>{num(row.rate, row.rate % 1 ? 1 : 0)} %</td>
                <td style={{ ...td, ...r }}>{num(row.net)}</td>
                <td style={{ ...td, ...r }}>{num(row.vat)}</td>
                <td style={{ ...td, ...r }}>{eur(row.net)}</td>
                <td style={{ ...td, ...r }}>{eur(row.vat)}</td>
              </tr>
            ))}
            <tr>
              <td style={{ ...td, fontWeight: 700, borderBottom: 'none' }} colSpan={2}>{t('oss.total')}</td>
              <td style={{ ...td, ...r, fontWeight: 700, borderBottom: 'none' }}>{num(report.net)}</td>
              <td style={{ ...td, ...r, fontWeight: 700, borderBottom: 'none' }}>{num(report.vat)}</td>
              <td style={{ ...td, ...r, fontWeight: 700, borderBottom: 'none' }}>{eur(report.net)}</td>
              <td style={{ ...td, ...r, fontWeight: 700, borderBottom: 'none' }}>{eur(report.vat)}</td>
            </tr>
          </tbody>
        </table>
        <p style={{ margin: '12px 0 0', fontSize: '12.5px', color: 'var(--text-muted)' }}>
          {ecb.state === 'ok' && t('oss.rateOk', { rate: num(ecb.rate, 4), date: ecb.date })}
          {ecb.state === 'loading' && t('oss.rateLoading')}
          {ecb.state === 'open' && t('oss.rateOpen')}
          {(ecb.state === 'error' || ecb.state === 'missing') && t('oss.rateError')}
        </p>
      </div>

      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
        <a href="https://www.skatteverket.se/foretag/moms/saljavarorochtjanster/forsaljningtillandraeulander/ossochioss.4.676f4884175c97df4192a06.html" target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13.5px', fontWeight: 600, color: 'var(--accent-text)' }}>
          {t('oss.skv')} <ExternalLink size={13} />
        </a>
        <button type="button" onClick={toggleFiled} style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 16px', borderRadius: '8px', fontSize: '13.5px', fontWeight: 600, cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)' }}>
          {filedAt ? <><CheckCircle2 size={14} /> {t('oss.filed', { date: filedAt.slice(0, 10) })}</> : t('oss.markFiled')}
        </button>
      </div>
    </div>
  );
}
