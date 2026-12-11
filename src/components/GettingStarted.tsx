import React, { useState } from 'react';
import { Check, ChevronRight, X, Minus, Rocket } from './icons';
import type { IconProps } from './icons';
import { t } from '../i18n';

// Kom igång som panel (2026-11-27, efter Bokios lista som grundaren gillade).
// Stegen är desamma som den befintliga Kom igång-listan (dashboard/GetStarted.jsx,
// buildSteps: väg Från noll eller Flytta in, plan och dolda flikar räknas in),
// bara visade som en panel: nere till höger på dator, kan fällas ihop till en
// liten knapp; ett kort överst på startsidan på telefon. Stäng = samma som
// Dölj i den gamla listan.

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* privat läge */ } },
};

export interface StartStep { id: string; done?: boolean; icon?: React.ComponentType<IconProps>; title?: React.ReactNode; [key: string]: unknown }

interface GettingStartedProps {
  companyId?: string | null;
  steps: StartStep[];
  isDone?: (s: StartStep) => boolean;
  onGo: (s: StartStep) => void;
  onClose?: () => void;
  onTour?: () => void;
  title?: string;
}

export default function GettingStarted({ companyId, steps, isDone = (s) => s.done as boolean, onGo, onClose, onTour, title }: GettingStartedProps) {
  const miniKey = `bokix.komIgang.mini.${companyId || 'default'}`;
  const [mini, setMini] = useState(() => store.get(miniKey) === '1');
  const done = steps.filter(isDone).length;
  if (!steps.length || done === steps.length) return null;
  const setMinimized = (v: boolean) => { setMini(v); store.set(miniKey, v ? '1' : null); };
  const next = steps.find(s => !isDone(s));

  if (mini) {
    return (
      // Liten rund knapp (2026-12-05, som Bokios): stör inte, ringen visar hur långt man kommit.
      <button type="button" className="kig-fab" onClick={() => setMinimized(false)} aria-label={`${t('gettingStarted.open')} (${done}/${steps.length})`} title={t('gettingStarted.open')} style={{ '--p': done / steps.length } as React.CSSProperties}>
        <Rocket size={22} aria-hidden="true" />
        <span className="kig-fab-badge">{done}/{steps.length}</span>
      </button>
    );
  }

  return (
    <section className="kig" aria-label={title as string}>
      <div className="kig-band">
        <header className="kig-head">
          <div>
            {/* Lugnare (2026-12-05): bara rubriken, inget företagsnamn eller förklaring. */}
            <h2>{title}</h2>
          </div>
          <span className="kig-head-actions">
            <button type="button" className="kig-icon kig-min" onClick={() => setMinimized(true)} title={t('gettingStarted.minimize')} aria-label={t('gettingStarted.minimize')}><Minus size={16} /></button>
            {onClose && <button type="button" className="kig-icon" onClick={onClose} title={t('gettingStarted.close')} aria-label={t('gettingStarted.close')}><X size={16} /></button>}
          </span>
        </header>
        <div className="kig-meter">
          <div className="kig-progress" aria-hidden="true"><i style={{ width: `${(done / steps.length) * 100}%` }} /></div>
          <span className="kig-count">{t('gettingStarted.count', { done, total: steps.length })}</span>
        </div>
      </div>
      {/* Strukturerad som Att göra (2026-12-05): det som är kvar som kort,
          det som är klart ihopfällt på en rad, så att panelen inte skrollar. */}
      <div className="kig-body">
        <ul className="kig-cards">
          {steps.map(s => {
            const Icon = s.icon;
            const ok = isDone(s);
            const isNext = next?.id === s.id;
            return (
              <li key={s.id}>
                <button type="button" className={`kig-card${ok ? ' is-done' : ''}${isNext ? ' is-next' : ''}`} onClick={() => onGo?.(s)}>
                  <span className="kig-card-ic" aria-label={ok ? t('gettingStarted.done') : undefined}>{ok ? <Check size={14} /> : Icon && <Icon size={14} />}</span>
                  <span className="kig-card-text"><b>{s.title}</b></span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      {onTour && (
        <footer className="kig-foot">
          <button type="button" onClick={onTour}>{t('gettingStarted.tour')}</button>
        </footer>
      )}
    </section>
  );
}
