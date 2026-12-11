import React, { useMemo, useState } from 'react';
import ChipFilter from './shared/ChipFilter';
import { salesMargin } from '../utils/inventory';
import type { Article, StockMovement } from '../utils/inventory';
import { t as tr } from '../i18n';
import { numberFormat } from '../utils/intlCache';

// Verklig marginal på det som sålts (2026-12-08): intäkt utan moms minus
// varukostnad enligt lagrets värdering (FIFO eller snittpris).
const fmtKr = (v: number | null | undefined) => `${numberFormat('sv-SE', { maximumFractionDigits: 0 }).format(Math.round(v || 0))} kr`;
const fmtQty = (v: number | null | undefined) => numberFormat('sv-SE', { maximumFractionDigits: 2 }).format(v || 0);
const fmtPct = (v: number | null | undefined) => (v == null ? '–' : `${String(v).replace('.', ',')} %`);
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function marginPeriod(id: string, now = new Date()): { from: string | null; to: string | null } {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (id === 'month') return { from: iso(new Date(y, m, 1)), to: iso(now) };
  if (id === 'last') return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (id === 'year') return { from: `${y}-01-01`, to: iso(now) };
  return { from: null, to: null };
}

const channelName = (c: string) => (c === 'invoice' ? tr('lager.marginInvoices') : c === 'shopify' ? 'Shopify' : c);

export default function InventoryMargin({ articles, movements, method, onOpen }: { articles: Article[] | null | undefined; movements: StockMovement[] | null | undefined; method?: string; onOpen?: (articleId: unknown) => void }) {
  const [period, setPeriod] = useState('month');
  const range = marginPeriod(period);
  const result = useMemo(
    () => salesMargin({ articles, movements, method, ...range }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [articles, movements, method, range.from, range.to],
  );
  const { total, channels, rows } = result;

  return (
    <div className="mg-view">
      <div className="mg-top">
        <ChipFilter label={tr('lager.marginPeriod')} value={period} onChange={setPeriod}
          items={[['month', tr('lager.marginMonth')], ['last', tr('lager.marginLast')], ['year', tr('lager.marginYear')], ['all', tr('accr.filterAll')]]} />
      </div>
      {rows.length === 0 ? (
        <p className="ws-hint" style={{ padding: '16px 0' }}>{tr('lager.marginNone')}</p>
      ) : (
        <>
          <div className="lg-kpis lg-kpis--plain">
            <div className="lg-kpi"><span className="lg-kpi-label">{tr('lager.marginRevenue')}</span><strong className="lg-kpi-val">{fmtKr(total.revenue)}</strong></div>
            <div className="lg-kpi"><span className="lg-kpi-label">{tr('lager.marginCost')}</span><strong className="lg-kpi-val">{fmtKr(total.cost)}</strong></div>
            <div className="lg-kpi is-value"><span className="lg-kpi-label">{tr('lager.marginProfit')}</span><strong className="lg-kpi-val">{fmtKr(total.profit)} <small>{fmtPct(total.pct)}</small></strong></div>
          </div>
          {channels.length > 1 && (
            <div className="mg-channels">
              {channels.map(c => (
                <div key={c.channel} className="mg-channel">
                  <span>{channelName(c.channel)}</span>
                  <span className="r">{fmtKr(c.revenue)}</span>
                  <span className="r mg-muted">{fmtPct(c.pct)}</span>
                </div>
              ))}
            </div>
          )}
          {total.unpriced > 0 && <p className="ws-hint">{tr('lager.marginUnpriced', { n: fmtQty(total.unpriced) })}</p>}
          <div className="lg-tbl">
            <div className="ar-table-wrap">
              <table className="ar-table">
                <thead>
                  <tr>
                    <th>{tr('ui.vara')}</th>
                    <th className="r">{tr('lager.marginSold')}</th>
                    <th className="r ar-hide-md">{tr('lager.marginRevenue')}</th>
                    <th className="r ar-hide-md">{tr('lager.marginCost')}</th>
                    <th className="r">{tr('lager.marginProfit')}</th>
                    <th className="r">{tr('lager.marginPct')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.articleId as string} onClick={() => onOpen?.(r.articleId)}>
                      <td className="ar-name"><strong>{r.name}</strong>{r.articleNumber && <small>{r.articleNumber}</small>}</td>
                      <td className="r">{fmtQty(r.qty)}</td>
                      <td className="r ar-hide-md">{fmtKr(r.revenue)}</td>
                      <td className="r ar-hide-md ar-muted">{fmtKr(r.cost)}</td>
                      <td className={`r ar-price${r.profit < 0 ? ' mg-neg' : ''}`}>{fmtKr(r.profit)}</td>
                      <td className={`r${r.pct != null && r.pct < 0 ? ' mg-neg' : ''}`}>{fmtPct(r.pct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
