import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Settings2, type IconProps } from '../icons';
import { t } from '../../i18n';

// Listans inställningar (2026-11-24), samma panel som artikellistan: knappar
// för sidans vanligaste åtgärder (import, export, ny), synliga kolumner,
// radstorlek, sidbredd och rader per sida. Valen sparas per webbläsare och
// lista (bara bekvämlighet).
export const PAGE_SIZES = [25, 50, 100, 0];

// Sidbredd (Smal/Bred) är gemensam för alla sidor sedan 2026-12-05: väljer
// man Smal i en lista gäller det överallt. Sparas i PAGE_WIDTH_KEY.
export const PAGE_WIDTH_KEY = 'bokix.pageWidth';
// defaultWidth: Artiklar och lager är breda som standard (2026-12-09), många
// kolumner. Ett eget sparat val (Smal eller Bred) gäller alltid före.
export type PageWidth = 'narrow' | 'wide';

export function readPageWidth(fallback?: unknown, defaultWidth = 'narrow'): PageWidth {
  try {
    const v = localStorage.getItem(PAGE_WIDTH_KEY);
    if (v === 'narrow' || v === 'wide') return v;
  } catch { /* privat läge */ }
  // Smal är standard för alla sedan 2026-12-06. Äldre sparade värden per
  // lista (fallback) räknas inte: där stod oftast bara gamla förvalet Bred.
  void fallback;
  return defaultWidth === 'wide' ? 'wide' : 'narrow';
}
export function writePageWidth(w: string) {
  try { localStorage.setItem(PAGE_WIDTH_KEY, w === 'narrow' ? 'narrow' : 'wide'); } catch { /* privat läge */ }
  try { window.dispatchEvent(new CustomEvent('bokix:pagewidth', { detail: w })); } catch { /* gammal webbläsare */ }
}
/** Sidbredden för sidor utan egna listinställningar (Rapporter, Skatt m.fl.). */
export function usePageWidth() {
  const [w, setW] = useState(() => readPageWidth());
  useEffect(() => {
    const on = (e: Event) => setW((e as CustomEvent).detail === 'narrow' ? 'narrow' : 'wide');
    window.addEventListener('bokix:pagewidth', on);
    return () => window.removeEventListener('bokix:pagewidth', on);
  }, []);
  return w;
}

/** En listas sparade val: synliga kolumner, täthet, sidbredd och rader per sida. */
export interface ListPrefs {
  cols: Record<string, boolean>;
  density: 'normal' | 'compact';
  width: PageWidth;
  pageSize: number;
}
export type ListPrefsPatch = Partial<Omit<ListPrefs, 'cols'>> & { cols?: Record<string, boolean> };

export function useListPrefs(storageKey: string, defaultCols: Record<string, boolean>) {
  const load = (): ListPrefs => {
    const base: ListPrefs = { cols: { ...defaultCols }, density: 'normal', width: readPageWidth(), pageSize: 50 };
    try {
      const v = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (v && typeof v === 'object') {
        return {
          cols: { ...defaultCols, ...(v.cols || {}) },
          density: v.density === 'compact' ? 'compact' : 'normal',
          width: readPageWidth(v.width),
          pageSize: PAGE_SIZES.includes(v.pageSize) ? v.pageSize : 50,
        };
      }
    } catch { /* privat läge */ }
    return base;
  };
  const [prefs, setPrefs] = useState(load);
  const update = (patch: ListPrefsPatch) => setPrefs(prev => {
    const next = { ...prev, ...patch, cols: { ...prev.cols, ...(patch.cols || {}) } };
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* privat läge */ }
    if (patch.width) writePageWidth(patch.width);
    return next;
  });
  return [prefs, update] as const;
}

export function ListSettingsButton({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" className={`ar-gear ${className}`} onClick={onClick} title={t('artSet.title')} aria-label={t('artSet.title')}>
      <Settings2 size={16} />
    </button>
  );
}

/**
 * actions: [{ key, label, icon: Icon, onClick, disabled? }]
 * columns: [{ key, label, icon: Icon }]
 * listOptions: false när sidan inte är en lista, då visas bara åtgärderna.
 * showPerPage: false när listan inte delas upp i sidor (t.ex. lönekörningarna).
 * note: en rad information överst, t.ex. nästa verifikationsnummer.
 * sections: [{ key, title, options: [[value, label]], value, onChange }] egna val
 *   i samma knappstil som radstorleken (t.ex. Lista/Grupperat i Bokföring).
 */
/** En knapp överst i panelen (import, export, ny). */
export interface ListSettingsAction { key: string; label: React.ReactNode; icon?: React.ComponentType<IconProps>; onClick: () => void; disabled?: boolean }
/** En kolumn som kan slås av och på. */
export interface ListSettingsColumn { key: string; label: React.ReactNode; icon?: React.ComponentType<IconProps> }
/** En egen sektion med knappar att välja mellan. */
export interface ListSettingsSection { key: string; title: React.ReactNode; options: [unknown, React.ReactNode][]; value: unknown; onChange: (value: unknown) => void }

interface ListSettingsProps {
  open: boolean;
  onClose: () => void;
  actions?: ListSettingsAction[];
  columns?: ListSettingsColumn[];
  prefs: ListPrefs;
  onChange: (patch: ListPrefsPatch) => void;
  showWidth?: boolean;
  listOptions?: boolean;
  showPerPage?: boolean;
  note?: React.ReactNode;
  sections?: ListSettingsSection[];
}

export default function ListSettings({ open, onClose, actions = [], columns = [], prefs, onChange, showWidth = true, listOptions = true, showPerPage = true, note = null, sections = [] }: ListSettingsProps) {
  if (!open) return null;
  // I en portal (2026-11-25): Smal sidbredd centrerade annars panelen med sidan.
  return createPortal(
    <div className="ar-set-overlay" onClick={onClose}>
      <aside className="ar-set" onClick={e => e.stopPropagation()} aria-label={t('artSet.title')}>
        <div className="ar-set-head">
          <h2>{t('artSet.title')}</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label={t('ui.stang')}><X size={18} /></button>
        </div>
        {note && <div className="ar-set-sec ar-set-note">{note}</div>}
        {actions.length > 0 && (
          <div className="ar-set-sec ar-set-btns">
            {actions.map(({ key, label, icon: Icon, onClick, disabled }) => (
              <button key={key} type="button" disabled={disabled} onClick={() => { onClose(); onClick(); }}>{Icon && <Icon size={14} />} {label}</button>
            ))}
          </div>
        )}
        {columns.length > 0 && (
          <div className="ar-set-sec">
            <h3>{t('artSet.columns')}</h3>
            {columns.map(({ key, label, icon: Icon }) => (
              <label key={key} className="ar-switch">
                <span className="ar-switch-label">{Icon && <Icon size={16} aria-hidden="true" />}{label}</span>
                <input type="checkbox" checked={Boolean(prefs.cols[key])} onChange={e => onChange({ cols: { [key]: e.target.checked } })} />
                <i aria-hidden="true" />
              </label>
            ))}
          </div>
        )}
        {sections.map(sec => (
          <div key={sec.key} className="ar-set-sec">
            <h3>{sec.title}</h3>
            <div className="ar-set-seg">
              {sec.options.map(([v, label]) => (
                <button key={String(v)} type="button" className={sec.value === v ? 'on' : ''} onClick={() => sec.onChange(v)}>{label}</button>
              ))}
            </div>
          </div>
        ))}
        {listOptions && (<>
        <div className={`ar-set-sec${showWidth ? ' ar-set-two' : ''}`}>
          <div>
            <h3>{t('artSet.rowSize')}</h3>
            <div className="ar-set-seg">
              {[['compact', t('artSet.compact')], ['normal', t('artSet.normal')]].map(([k, label]) => (
                <button key={k} type="button" className={prefs.density === k ? 'on' : ''} onClick={() => onChange({ density: k })}>{label}</button>
              ))}
            </div>
          </div>
          {showWidth && (
            <div>
              <h3>{t('artSet.width')}</h3>
              <div className="ar-set-seg">
                {[['narrow', t('artSet.narrow')], ['wide', t('artSet.wide')]].map(([k, label]) => (
                  <button key={k} type="button" className={prefs.width === k ? 'on' : ''} onClick={() => onChange({ width: k })}>{label}</button>
                ))}
              </div>
            </div>
          )}
        </div>
        {showPerPage && (
        <div className="ar-set-sec">
          <h3>{t('artSet.perPage')}</h3>
          <div className="ar-set-seg">
            {PAGE_SIZES.map(n => (
              <button key={n} type="button" className={prefs.pageSize === n ? 'on' : ''} onClick={() => onChange({ pageSize: n })}>{n || t('artReg.perPageAll')}</button>
            ))}
          </div>
        </div>
        )}
        </>)}
      </aside>
    </div>,
    document.body,
  );
}
