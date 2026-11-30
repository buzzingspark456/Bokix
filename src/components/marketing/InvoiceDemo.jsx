import React, { useEffect, useRef, useState } from 'react';
import { Check, Send, FileText } from '../icons';

// ── Så ser en faktura ut i Bokix (2026-11-30) ───────────────────────────
// Användaren: visa hur man gör en faktura och hur PDF:en ser ut, och att den
// skickas som PDF. Till vänster fylls fakturan i, till höger byggs PDF:en upp
// samtidigt. Spelas när den syns, börjar om efter en paus. Belopp: 20 h × 740
// = 14 800, material 1 200, netto 16 000, moms 25 % 4 000, att betala 20 000.

const STEPS = 7; // 0 tom, 1 kund, 2 rad 1, 3 rad 2, 4 summor, 5 skickar, 6 skickad
const TICK = 1100;

export default function InvoiceDemo() {
  const [step, setStep] = useState(0);
  const [run, setRun] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined' || !('IntersectionObserver' in window)) { setStep(6); return undefined; }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setStep(6); return undefined; }
    const io = new IntersectionObserver(([e]) => setRun(e.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!run) return undefined;
    const t = setTimeout(() => setStep(s => (s + 1) % STEPS), step === STEPS - 1 ? 2600 : TICK);
    return () => clearTimeout(t);
  }, [run, step]);

  const has = (n) => step >= n;
  return (
    <div className="ivd" ref={ref} aria-label="Exempel: en faktura fylls i och skickas som PDF" role="img">
      <style>{IVD_CSS}</style>
      <div className="ivd-form">
        <div className="ivd-bar"><b>Ny faktura</b><span className="ivd-no">1043</span></div>
        <div className="ivd-grid">
          <label>Kund<span className={'ivd-field' + (has(1) ? ' is-on' : '')}>{has(1) ? 'Ekhagen Bygg AB' : 'Välj kund'}</span></label>
          <label>Förfallodatum<span className={'ivd-field' + (has(1) ? ' is-on' : '')}>{has(1) ? '2026-12-29 · 30 dagar' : '–'}</span></label>
        </div>
        <div className="ivd-rows">
          <div className="ivd-rh"><span>Benämning</span><span>Antal</span><span>Pris</span></div>
          <div className={'ivd-row' + (has(2) ? ' is-on' : '')}><span>Konsulttimme</span><span>20 h</span><span>740,00</span></div>
          <div className={'ivd-row' + (has(3) ? ' is-on' : '')}><span>Material</span><span>1 st</span><span>1 200,00</span></div>
          {!has(3) && <div className="ivd-row is-ghost"><span>+ Lägg till rad</span></div>}
        </div>
        <div className={'ivd-sum' + (has(4) ? ' is-on' : '')}><span>Att betala</span><b>{has(4) ? '20 000,00 kr' : '0,00 kr'}</b></div>
        <button type="button" tabIndex={-1} className={'ivd-send' + (step === 5 ? ' is-press' : '') + (has(6) ? ' is-done' : '')}>
          {has(6) ? <><Check size={15} /> Skickad som PDF</> : <><Send size={15} /> Skicka som PDF</>}
        </button>
      </div>

      <div className="ivd-paper-wrap">
        <div className={'ivd-paper' + (has(5) ? ' is-fly' : '')}>
          <div className="ivd-ph">
            <span className="ivd-logo">D</span>
            <div><b>Ditt Företag AB</b><small>Storgatan 4, 903 26 Umeå</small></div>
            <span className="ivd-title">FAKTURA</span>
          </div>
          <div className="ivd-meta">
            <div><small>Fakturanummer</small><b>1043</b></div>
            <div><small>Förfallodatum</small><b className={has(1) ? 'is-on' : ''}>{has(1) ? '2026-12-29' : ''}</b></div>
            <div><small>Kund</small><b className={has(1) ? 'is-on' : ''}>{has(1) ? 'Ekhagen Bygg AB' : ''}</b></div>
          </div>
          <div className="ivd-plines">
            <div className={'ivd-pl' + (has(2) ? ' is-on' : '')}><span>Konsulttimme, 20 h</span><b>14 800,00</b></div>
            <div className={'ivd-pl' + (has(3) ? ' is-on' : '')}><span>Material</span><b>1 200,00</b></div>
          </div>
          <div className={'ivd-ptot' + (has(4) ? ' is-on' : '')}>
            <div><span>Netto</span><span>16 000,00</span></div>
            <div><span>Moms 25 %</span><span>4 000,00</span></div>
            <div className="ivd-pay"><span>Att betala</span><b>20 000,00 kr</b></div>
          </div>
          <div className="ivd-pf">Bankgiro 123-4567 · OCR 104337 · Godkänd för F-skatt</div>
          <span className="ivd-pdf"><FileText size={13} /> PDF</span>
        </div>
        <div className={'ivd-toast' + (has(6) ? ' is-on' : '')}><Check size={14} /> Skickad till Ekhagen Bygg AB från din e-post</div>
      </div>
    </div>
  );
}

const IVD_CSS = `
.ivd { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 36px; align-items: center; }
.ivd-form { background: #fff; border-radius: 18px; border: 1px solid rgba(17,26,20,0.08); box-shadow: 0 30px 60px -30px rgba(11,40,25,0.4); padding: 20px 22px 22px; color: #111a14; }
.ivd-bar { display: flex; align-items: center; justify-content: space-between; padding-bottom: 14px; border-bottom: 1px solid #edf1ee; margin-bottom: 16px; font-size: 15px; }
.ivd-no { font-size: 12px; font-weight: 700; color: #5b6b60; background: #f2f5f2; padding: 3px 9px; border-radius: 999px; }
.ivd-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
.ivd-grid label { display: grid; gap: 6px; font-size: 11.5px; font-weight: 600; color: #6b7a70; }
.ivd-field { display: block; padding: 10px 12px; border-radius: 10px; border: 1px solid #e3e8e4; font-size: 13.5px; font-weight: 600; color: #9aa59d; transition: border-color .3s, color .3s, background .3s; }
.ivd-field.is-on { color: #111a14; border-color: #0b6329; background: #f4faf6; }
.ivd-rows { border: 1px solid #edf1ee; border-radius: 12px; overflow: hidden; }
.ivd-rh, .ivd-row { display: grid; grid-template-columns: 1.6fr .7fr .9fr; gap: 8px; padding: 10px 12px; font-size: 13px; }
.ivd-rh { font-size: 10.5px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: #8a968e; background: #f7f9f7; }
.ivd-rh span:not(:first-child), .ivd-row span:not(:first-child) { text-align: right; }
.ivd-row { border-top: 1px solid #edf1ee; font-weight: 600; opacity: 0; transform: translateY(6px); transition: opacity .35s ease, transform .35s ease; }
.ivd-row.is-on { opacity: 1; transform: none; }
.ivd-row.is-ghost { opacity: 1; transform: none; color: #0b6329; font-weight: 700; grid-template-columns: 1fr; }
.ivd-sum { display: flex; justify-content: space-between; align-items: baseline; margin: 16px 2px 16px; font-size: 13.5px; color: #5b6b60; }
.ivd-sum b { font-size: 20px; color: #9aa59d; transition: color .3s; }
.ivd-sum.is-on b { color: #111a14; }
.ivd-send { width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; border: 0; border-radius: 12px; font: inherit; font-size: 14.5px; font-weight: 700; color: #fff; background: #0b6329; cursor: default; transition: transform .15s ease, background .3s; }
.ivd-send.is-press { transform: scale(.96); background: #094f21; }
.ivd-send.is-done { background: #12301e; }
.ivd-paper-wrap { position: relative; display: grid; place-items: center; }
.ivd-paper { position: relative; width: 100%; max-width: 400px; aspect-ratio: 1 / 1.25; background: #fff; border-radius: 6px; padding: 26px 26px 20px; color: #111a14; box-shadow: 0 1px 2px rgba(0,0,0,.06), 0 34px 70px -30px rgba(11,40,25,0.45); display: flex; flex-direction: column; transform: rotate(1.5deg); transition: transform .6s cubic-bezier(.2,.8,.2,1); }
.ivd-paper.is-fly { transform: rotate(0deg) translateY(-6px) scale(1.02); }
.ivd-ph { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: center; padding-bottom: 14px; border-bottom: 2px solid #0b6329; }
.ivd-logo { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; color: #fff; font-weight: 800; background: linear-gradient(135deg, #0ea5e9, #14b8a6 50%, #84cc16); }
.ivd-ph b { display: block; font-size: 12.5px; } .ivd-ph small { display: block; font-size: 9.5px; color: #7a877e; }
.ivd-title { font-size: 13px; font-weight: 800; letter-spacing: .12em; color: #0b6329; }
.ivd-meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 14px 0; }
.ivd-meta small { display: block; font-size: 8.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #8a968e; }
.ivd-meta b { display: block; min-height: 15px; font-size: 11px; opacity: 0; transition: opacity .35s; }
.ivd-meta b.is-on, .ivd-meta div:first-child b { opacity: 1; }
.ivd-plines { border-top: 1px solid #edf1ee; }
.ivd-pl { display: flex; justify-content: space-between; padding: 9px 0; border-bottom: 1px solid #edf1ee; font-size: 11px; opacity: 0; transform: translateX(-6px); transition: opacity .35s, transform .35s; }
.ivd-pl.is-on { opacity: 1; transform: none; }
.ivd-ptot { margin-top: auto; padding-top: 10px; display: grid; gap: 4px; font-size: 10.5px; color: #5b6b60; opacity: 0; transition: opacity .4s; }
.ivd-ptot.is-on { opacity: 1; }
.ivd-ptot div { display: flex; justify-content: space-between; }
.ivd-pay { margin-top: 4px; padding: 8px 10px; border-radius: 6px; background: #eef7f1; color: #111a14; font-size: 12px; }
.ivd-pf { margin-top: 12px; padding-top: 8px; border-top: 1px solid #edf1ee; font-size: 8.5px; color: #8a968e; text-align: center; }
.ivd-pdf { position: absolute; top: -10px; right: -10px; display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; color: #fff; background: #c2410c; box-shadow: 0 8px 18px -8px rgba(194,65,12,.6); }
.ivd-toast { position: absolute; bottom: -18px; left: 50%; display: inline-flex; align-items: center; gap: 7px; padding: 9px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 700; color: #fff; background: #0C1F14; white-space: nowrap; box-shadow: 0 14px 30px -14px rgba(0,0,0,.5); opacity: 0; transform: translate(-50%, 8px); transition: opacity .35s, transform .35s; }
.ivd-toast.is-on { opacity: 1; transform: translate(-50%, 0); }
@media (max-width: 860px) { .ivd { grid-template-columns: 1fr; gap: 40px; } .ivd-paper { max-width: 340px; } .ivd-toast { white-space: normal; text-align: center; width: max-content; max-width: 92%; } }
@media (prefers-reduced-motion: reduce) { .ivd * { transition: none !important; } }
`;
