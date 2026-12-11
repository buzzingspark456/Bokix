import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileText, Check } from './icons';
import { ProgramLogo } from './shared/BrandLogos';
import { MIGRATION_SOURCES } from '../utils/migrationSources';
import { t } from '../i18n';

// Flytten från ett annat program (2026-12-05): visas medan SIE-filen läses
// och medan verifikationerna sparas. En stor fil kan ta flera minuter, och
// då ska det synas att något händer: papper som flyger från det gamla
// programmet till Bokix, ett förlopp, vilket steg som pågår och hur lång
// tid det gått. Rörelsen är bara transform/opacity, så den fortsätter även
// när huvudtråden räknar.

const STAGES = ['sie_flytt_steg_las', 'sie_flytt_steg_hamta', 'sie_flytt_steg_spara'];

function formatElapsed(sec: number) {
  if (sec < 60) return t('ui.sie_flytt_sek', { s: sec });
  return t('ui.sie_flytt_min', { m: Math.floor(sec / 60), s: sec % 60 });
}

/**
 * stage: 0 läser filen, 1 hämtar konton och verifikationer, 2 sparar.
 * pct: 0–100 eller null när förloppet inte går att mäta.
 */
export default function SieMoveAnimation({ sourceId, stage = 0, pct = null, detail = '' }: { sourceId?: string | null; stage?: number; pct?: number | null; detail?: string }) {
  const [started] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(id);
  }, [started]);

  const source = (MIGRATION_SOURCES.find(s => s.id === sourceId) || null) as (typeof MIGRATION_SOURCES[number] & { logo?: string }) | null;
  const sourceName = source?.name || t('ui.sie_flytt_tidigare_program');
  const known = typeof pct === 'number' && Number.isFinite(pct);
  const shown = known ? Math.max(2, Math.min(100, Math.round(pct))) : null;

  // Hela sidan (2026-12-05), ovanpå appen och importfönstret.
  return createPortal(
    <div className="sie-move" role="status" aria-live="polite">
      <div className="sie-move-inner">
      <div className="sie-move-scene" aria-hidden="true">
        <div className="sie-move-app">
          <span className="sie-move-tile">
            {source?.logo ? <ProgramLogo src={source.logo} alt={source.name} size={34} /> : <FileText size={26} />}
          </span>
          <span className="sie-move-name">{sourceName}</span>
        </div>
        <div className="sie-move-track">
          <span className="sie-move-line" />
          {[0, 1, 2, 3].map(i => (
            <span key={i} className="sie-move-paper" style={{ animationDelay: `${i * 0.55}s` }}>
              <i /><i /><i />
            </span>
          ))}
        </div>
        <div className="sie-move-app">
          <span className="sie-move-tile sie-move-tile--bokix">
            <img src="/apple-touch-icon.png" alt="" width="40" height="40" />
          </span>
          <span className="sie-move-name">Bokix</span>
        </div>
      </div>

      <div className="sie-move-title">{stage === 0 && !source ? t('ui.sie_flytt_steg_las') : t(`ui.${STAGES[stage]}_titel`, { program: sourceName })}</div>
      <div className={`sie-move-bar${known ? '' : ' is-indeterminate'}`}>
        <span style={known ? { transform: `scaleX(${shown! / 100})` } : undefined} />
      </div>
      <div className="sie-move-meta">
        <span>{known ? `${shown} %` : detail || t('ui.sie_flytt_arbetar')}</span>
        <span>{formatElapsed(elapsed)}</span>
      </div>

      <ol className="sie-move-stages">
        {STAGES.map((key, i) => (
          <li key={key} className={i < stage ? 'is-done' : i === stage ? 'is-active' : ''}>
            <span className="sie-move-dot">{i < stage ? <Check size={11} /> : null}</span>
            {t(`ui.${key}`)}
          </li>
        ))}
      </ol>

      <p className="sie-move-hint">{elapsed >= 8 ? t('ui.sie_flytt_tips_lang') : t('ui.sie_flytt_tips')}</p>
      </div>
    </div>,
    document.body,
  );
}
