import React, { useEffect, useState } from 'react';
import { subscriptionCardAction } from '../stripeApi';

// Avläsningar (kvitton och leverantörsfakturor) per månad och köp av fler
// (2026-11-28; X av N använda sedan 2026-12-05). Planens gräns
// (Solo 100, Team 300, Handel 1 000) plus det som köpts den här månaden.
// Köpet läggs på nästa faktura och gäller direkt (api/stripe/_ocrTopups.js).
interface OcrUsage { plan?: string | null; planName?: string; limit?: number; extra?: number; used?: number; reads?: number; price?: number }

export default function OcrTopupCard({ companyKey = '' }: { companyKey?: string }) {
  const [info, setInfo] = useState<OcrUsage | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    subscriptionCardAction('ocr-usage', (companyKey || null) as null).then(r => alive && setInfo(r)).catch(() => alive && setInfo({ plan: null }));
    return () => { alive = false; };
  }, [companyKey]);

  // Köpknappen bara när gränsen faktiskt har nåtts den här månaden
  // (ocrCloud.js sparar det när servern svarar plan_quota), när räknaren
  // visar att allt är använt, eller när det redan köpts extra.
  const reachedLocal = (() => { try { return localStorage.getItem(`bokix.ocrQuota.${companyKey || '-'}`) === new Date().toISOString().slice(0, 7); } catch { return false; } })();
  if (!info?.plan || !info.limit) return null;
  const total = info.limit + (info.extra || 0);
  const used = typeof info.used === 'number' ? Math.min(info.used, total) : null;
  const reached = reachedLocal || (used !== null && used >= total);
  // Utan räknare (äldre server) visas kortet bara som förut.
  if (used === null && !reached && !info.extra) return null;
  const showBuy = reached || Boolean(info.extra);
  const buy = async () => {
    if (!window.confirm(`Köpa ${info.reads} extra avläsningar för ${info.price} kr? Beloppet läggs på nästa faktura och avläsningarna gäller resten av månaden.`)) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await subscriptionCardAction('ocr-topup', (companyKey || null) as null);
      setInfo(i => ({ ...i, extra: (r as OcrUsage).extra }));
      setNote({ ok: true, text: `Klart. ${info.reads} extra avläsningar gäller nu, ${info.price} kr läggs på nästa faktura.` });
    } catch (err) {
      setNote({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ocr-topup">
      <div className="ocr-topup-main">
        <div>
          <h4>Avläsningar</h4>
          {used !== null
            ? <p><b>{used.toLocaleString('sv-SE')} av {total.toLocaleString('sv-SE')}</b> använda den här månaden i {info.planName}{info.extra ? ` (varav ${info.extra.toLocaleString('sv-SE')} köpta)` : ''}. Räknas om den 1:a.</p>
            : <p><b>{total.toLocaleString('sv-SE')}</b> per månad i {info.planName}{info.extra ? ` (varav ${info.extra.toLocaleString('sv-SE')} köpta den här månaden)` : ''}. Räknas om den 1:a.</p>}
          {used !== null && <div className="ocr-topup-bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={used} style={{ height: '6px', borderRadius: '3px', background: 'var(--border)', overflow: 'hidden', marginTop: '6px', maxWidth: '280px' }}><div style={{ width: `${Math.round(used / total * 100)}%`, height: '100%', background: used >= total ? 'var(--status-amber-text)' : 'var(--accent, #0b6329)' }} /></div>}
        </div>
        {showBuy && <button type="button" className="ocr-topup-btn" onClick={buy} disabled={busy}>{busy ? 'Köper …' : `Köp ${info.reads} till för ${info.price} kr`}</button>}
      </div>
      <p className="ocr-topup-small">Kvitton och leverantörsfakturor som läses av räknas. När avläsningarna tar slut sparas underlaget ändå, du fyller bara i det själv.</p>
      {note && <p className={note.ok ? 'ocr-topup-ok' : 'ocr-topup-err'}>{note.text}</p>}
    </div>
  );
}
