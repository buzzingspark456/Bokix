import React, { useMemo } from 'react';
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme';
import { resolveChartPalette, type ChartColorPrefs } from '../../utils/chartPalette';
import type { IconProps } from '../icons';

/**
 * Startsidans stil för arbetsytorna (Projekt, Tidrapportering, Lager,
 * Prissättning), 2026-10-17: en panel med rubrik och knappar till höger,
 * och inuti mjuka grå rutor där färgen bara är en liten prick framför
 * etiketten (.dash-kpi-card i index.css, samma som Resultat/Intäkter/
 * Kostnader på startsidan). Färgerna är desamma som i startsidans diagram.
 */
interface PanelProps { title?: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode; className?: string }

export function Panel({ title, sub, actions, children, className = '' }: PanelProps) {
  return (
    <section className={`wsp ${className}`}>
      {(title || actions) && (
        <div className="wsp-head">
          <div style={{ minWidth: 0 }}>
            {title && <h2 className="wsp-title">{title}</h2>}
            {sub && <p className="wsp-sub">{sub}</p>}
          </div>
          {actions && <div className="ws-card-actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

interface KpiProps { dot?: string; label?: React.ReactNode; value?: React.ReactNode; sub?: React.ReactNode; negative?: boolean; children?: React.ReactNode }

export function Kpi({ dot, label, value, sub, negative = false, children }: KpiProps) {
  return (
    <div className={`dash-kpi-card${negative ? ' is-negative' : ''}`}>
      <span className="dash-kpi-card-label">{dot && <i className="dash-kpi-dot" style={{ background: dot }} aria-hidden="true" />}{label}</span>
      <span className="dash-kpi-card-value">{value}</span>
      {sub != null && <span className="dash-kpi-card-sub">{sub}</span>}
      {children}
    </div>
  );
}

export function KpiGrid({ children }: { children?: React.ReactNode }) {
  return <div className="wsp-kpis">{children}</div>;
}

/** Startsidans färger (intäkt blå, kostnad korall, resultat grönt), följer temat och företagets val. */
export function usePalette(company?: { reportDisplay?: { colors?: ChartColorPrefs | null } | null } | null | undefined) {
  const dark = useIsDarkTheme();
  return useMemo(() => resolveChartPalette(company?.reportDisplay?.colors, { dark }), [company?.reportDisplay?.colors, dark]);
}

/**
 * En sak att göra som en smal rad (2026-11-21): ikon, vad det gäller, en
 * kort detalj och knappen till höger. Ersätter de stora Att göra-korten på
 * Periodiseringar och Tillgångar.
 */
interface TaskRowProps {
  icon?: React.ComponentType<IconProps>;
  title?: React.ReactNode;
  detail?: React.ReactNode;
  tone?: string;
  onClick?: () => void;
  children?: React.ReactNode;
}

export function TaskRow({ icon: Icon, title, detail, tone = 'warn', onClick, children }: TaskRowProps) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} className={`ws-task ws-task--${tone}`} onClick={onClick}>
      {Icon && <span className="ws-task-ic" aria-hidden="true"><Icon size={16} /></span>}
      <span className="ws-task-text">
        <strong>{title}</strong>
        {detail && <small>{detail}</small>}
      </span>
      {children && <span className="ws-task-actions" onClick={e => e.stopPropagation()}>{children}</span>}
    </Tag>
  );
}

/** Rubrikrad ovanför en lista inne i en panel: antal till vänster, filter till höger. */
export function ListBar({ title, children }: { title?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="ws-listbar">
      <span className="ws-listbar-title">{title}</span>
      {children}
    </div>
  );
}

/**
 * Översikten överst på en arbetsyta (2026-11-22): en ram med 2–4 siffror,
 * den första lite större. En cell kan ha en mätare (0–1), en ton (warn, bad,
 * ok) och kan vara klickbar (filtrerar listan under). Samma på Projekt,
 * Lager, Periodiseringar och Tillgångar.
 */
/** En siffra i översikten. meter 0–1, tone 'warn', 'bad' eller 'ok'. */
export interface OverviewItem {
  key?: string;
  label?: React.ReactNode;
  value?: React.ReactNode;
  sub?: React.ReactNode;
  meter?: number | null;
  tone?: string;
  active?: boolean;
  onClick?: () => void;
}

export function Overview({ items }: { items: Array<OverviewItem | null | false | undefined> }) {
  const list = items.filter(Boolean) as OverviewItem[];
  return (
    <div className="ov" style={{ '--ov-n': list.length } as React.CSSProperties}>
      {list.map((it, i) => {
        const Tag = it.onClick ? 'button' : 'div';
        return (
          <Tag
            key={it.key || i}
            type={it.onClick ? 'button' : undefined}
            className={`ov-cell${it.tone ? ` is-${it.tone}` : ''}${it.active ? ' on' : ''}`}
            onClick={it.onClick}
            aria-pressed={it.onClick ? Boolean(it.active) : undefined}
          >
            <span className="ov-label">{it.label}</span>
            <span className="ov-value">{it.value}</span>
            {it.meter != null && <span className="ov-meter" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(1, it.meter)) * 100}%` }} /></span>}
            {it.sub && <span className="ov-sub">{it.sub}</span>}
          </Tag>
        );
      })}
    </div>
  );
}
