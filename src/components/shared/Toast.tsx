import React, { useEffect, useRef } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from '../icons';
import { BRAND } from '../../utils/brandColors';
import { t } from '../../i18n';
import { haptic } from '../../utils/haptics';

const VARIANTS = {
  success: { bg: BRAND.greenLight, color: BRAND.greenDark, Icon: CheckCircle2 },
  error: { bg: BRAND.redBg, color: BRAND.redText, Icon: AlertCircle },
  info: { bg: BRAND.amberBg, color: BRAND.amberText, Icon: Info },
};

// Liten, självstängande notis uppe till höger — ersätter alert()-popups för
// sånt som bara ska bekräftas, inte aktivt kvitteras (t.ex. "Stripe är nu
// anslutet till Bokix" efter en OAuth-redirect). Native alert() blockerar
// hela sidan tills man klickar OK, vilket bland annat är varför appen ser ut
// att stå still bakom rutan på en långsam nätverksanslutning — en notis som
// bara glider in och försvinner av sig själv stör aldrig på samma sätt.
//
// Monteras en gång i App.jsx (samma "en instans utanför/vid sidan av
// huvudinnehållet"-mönster som CookieBanner/HelpDrawer), styrd av ett enda
// { message, variant } | null-state — se stripe_connect/bank_connect-
// useEffects.
// `action`: valfri { label, onClick } — en genväg direkt i notisen (t.ex.
// "Visa i Granskning →" efter en lyckad Stripe/Zettle-anslutning). Utan
// den lämnade en ren bekräftelsetext ("Stripe är nu anslutet") användaren
// att själv gissa VAR de nya transaktionerna dyker upp — kundönskemål:
// visa vägen dit direkt i samma andetag som bekräftelsen, inte bara att
// det lyckades. Klick på åtgärden stänger notisen själv (samma onClose),
// anroparen behöver inte göra det manuellt i sin egen handler.
interface ToastProps {
  message?: React.ReactNode;
  variant?: string;
  /** En genväg direkt i notisen, t.ex. Visa i Granskning. */
  action?: { label: React.ReactNode; onClick: () => void; noArrow?: boolean } | null;
  onClose: () => void;
  duration?: number;
}

export default function Toast({ message, variant = 'success', action, onClose, duration = 6000 }: ToastProps) {
  // Senaste onClose i en ref: App.jsx skickar en ny funktion vid varje
  // omritning, och tidtagningen ska inte börja om för det (då kunde en
  // notis stå kvar hur länge som helst).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!message) return undefined;
    // Ett litet tick i telefonen när något sparats, som i en app.
    if (variant === 'success') haptic('success');
    const timer = setTimeout(() => onCloseRef.current?.(), duration);
    return () => clearTimeout(timer);
  }, [message, duration]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!message) return null;
  const { bg, color, Icon } = VARIANTS[variant as keyof typeof VARIANTS] || VARIANTS.info;

  return (
    <div
      role="status"
      aria-live="polite"
      className="app-toast"
      style={{
        position: 'fixed', top: '20px', right: '20px', zIndex: 3000,
        maxWidth: '380px', width: 'calc(100% - 40px)',
        background: 'var(--bg-card)', borderRadius: '12px', boxShadow: '0 12px 32px rgba(15,23,42,0.18)',
        border: '1px solid var(--border)', overflow: 'hidden',
        animation: 'slideInFromRight 0.25s ease-out',
        display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '14px 16px', boxSizing: 'border-box',
      }}
    >
      <div style={{ width: 30, height: 30, borderRadius: '50%', background: bg, color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={16} />
      </div>
      <div style={{ flex: 1, paddingTop: '5px' }}>
        <div style={{ fontSize: '13.5px', color: 'var(--text-main)', lineHeight: 1.5 }}>{message}</div>
        {action && (
          <button
            onClick={() => { action.onClick(); onClose(); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', marginTop: '8px', padding: 0, background: 'none', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 700, color, fontFamily: 'inherit' }}
          >
            {action.label}{action.noArrow ? '' : ' →'}
          </button>
        )}
      </div>
      <button
        onClick={onClose}
        aria-label={t('ui.stang')}
        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: '4px', marginTop: '2px', flexShrink: 0 }}
      >
        <X size={15} />
      </button>
    </div>
  );
}
