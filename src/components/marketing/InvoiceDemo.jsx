import React, { useEffect, useRef, useState } from 'react';
import { Check, Send, FileText, Mail } from '../icons';

// ── Fakturan och hur den blir till (2026-11-30) ─────────────────────────
// Användaren: en riktig faktura, inte en enkel lapp, och en riktig animation
// av hur fakturan görs. InvoicePaper är fakturan som kunden får (används även
// i fakPdf-mockupen). InvoiceDemo skriver in kund och rader, PDF:en byggs upp
// bredvid och skickas. Belopp: 20 h × 740 = 14 800, material 1 200, netto
// 16 000, moms 25 % 4 000, att betala 20 000.

const fmt = (n) => n.toLocaleString('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Fakturan som kunden får. `level`: 0 tom, 1 kund, 2 rad 1, 3 rad 2, 4 summor. */
export function InvoicePaper({ level = 4, sent = false }) {
  const on = (n) => (level >= n ? ' is-on' : '');
  return (
    <div className="ivp">
      <style>{IVP_CSS}</style>
      <div className="ivp-top">
        <div className="ivp-co"><span className="ivp-logo">D</span><span><b>Ditt Företag AB</b><small>Storgatan 4 · 903 26 Umeå</small></span></div>
        <div className="ivp-head"><b>Faktura</b><small>Nr 1043</small></div>
      </div>
      <div className="ivp-cols">
        <div className={'ivp-to' + on(1)}>
          <small>Fakturaadress</small>
          <b>Ekhagen Bygg AB</b>
          <span>Att: Lars Ek</span>
          <span>Ekhagsvägen 4</span>
          <span>903 30 Umeå</span>
        </div>
        <dl className="ivp-meta">
          <div><dt>Fakturadatum</dt><dd>2026-11-29</dd></div>
          <div><dt>Förfallodatum</dt><dd className={on(1)}>2026-12-29</dd></div>
          <div><dt>Villkor</dt><dd className={on(1)}>30 dagar netto</dd></div>
          <div><dt>Er referens</dt><dd className={on(1)}>Lars Ek</dd></div>
          <div><dt>Vår referens</dt><dd>Anna Lind</dd></div>
        </dl>
      </div>
      <div className="ivp-table">
        <div className="ivp-th"><span>Beskrivning</span><span>Antal</span><span>À-pris</span><span>Belopp</span></div>
        <div className={'ivp-tr' + on(2)}><span>Konsulttimme</span><span>20 h</span><span>740,00</span><span>14 800,00</span></div>
        <div className={'ivp-tr' + on(3)}><span>Material</span><span>1 st</span><span>1 200,00</span><span>1 200,00</span></div>
      </div>
      <div className={'ivp-sum' + on(4)}>
        <div><span>Netto</span><span>16 000,00</span></div>
        <div><span>Moms 25 %</span><span>4 000,00</span></div>
        <div className="ivp-total"><span>Att betala</span><b>20 000,00 SEK</b></div>
      </div>
      <div className={'ivp-pay' + on(4)}>
        <div><small>Bankgiro</small><b>123-4567</b></div>
        <div><small>OCR</small><b>104337</b></div>
        <div><small>Förfallodag</small><b>2026-12-29</b></div>
        <div><small>Att betala</small><b>20 000,00 kr</b></div>
      </div>
      <div className="ivp-foot">
        <span><b>Ditt Företag AB</b>Storgatan 4, 903 26 Umeå</span>
        <span><b>Org.nr</b>559123-4567</span>
        <span><b>Momsreg.nr</b>SE559123456701</span>
        <span><b>Godkänd för F-skatt</b>anna@dittforetag.se</span>
      </div>
      {sent && <span className="ivp-stamp"><Check size={12} /> Skickad</span>}
    </div>
  );
}

// Tidslinjen i tiondels sekunder.
const T = { cust: 6, custDone: 20, r1: 24, r1q: 38, r1p: 44, r2: 54, r2q: 66, r2p: 70, sum: 80, press: 92, fly: 96, sent: 102, end: 140 };
const typed = (text, t, start, speed = 1) => text.slice(0, Math.max(0, Math.min(text.length, Math.floor((t - start) * speed))));

export default function InvoiceDemo() {
  const [t, setT] = useState(0);
  const [run, setRun] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined' || !('IntersectionObserver' in window) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setT(T.sent + 1); return undefined; }
    const io = new IntersectionObserver(([e]) => setRun(e.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!run) return undefined;
    const id = setInterval(() => setT(v => (v >= T.end ? 0 : v + 1)), 100);
    return () => clearInterval(id);
  }, [run]);

  const level = t >= T.sum ? 4 : t >= T.r2p ? 3 : t >= T.r1p ? 2 : t >= T.custDone ? 1 : 0;
  const cust = typed('Ekhagen Bygg AB', t, T.cust, 1.2);
  const suggest = t >= T.cust + 4 && t < T.custDone;
  const focus = t < T.custDone ? 'cust' : t < T.r1q ? 'r1' : t < T.r1p ? 'r1q' : t < T.r2 ? 'r1p' : t < T.r2q ? 'r2' : t < T.r2p ? 'r2q' : t < T.sum ? 'r2p' : null;
  // Summan med moms räknas upp när en rad blir klar: 14 800 × 1,25 = 18 500, sedan 20 000.
  const total = t >= T.r2p ? 20000 : t >= T.r1p ? 18500 : 0;
  const pressed = t >= T.press && t < T.fly;
  const flying = t >= T.fly && t < T.sent;
  const sent = t >= T.sent;
  const caret = (k) => (focus === k ? <i className="ivd-caret" /> : null);

  return (
    <div className="ivd" ref={ref} role="img" aria-label="Exempel: en faktura fylls i, blir en PDF och skickas till kunden">
      <style>{IVD_CSS}</style>
      <div className="ivd-form">
        <div className="ivd-bar"><b>Ny faktura</b><span className={'ivd-status' + (sent ? ' is-sent' : '')}>{sent ? 'Skickad' : 'Utkast'}</span></div>
        <div className="ivd-field-wrap">
          <small>Kund</small>
          <span className={'ivd-field' + (focus === 'cust' ? ' is-focus' : '') + (cust ? ' is-on' : '')}>{cust || <em>Sök kund eller org.nr</em>}{caret('cust')}</span>
          {suggest && (
            <span className="ivd-suggest"><b>Ekhagen Bygg AB</b><small>556677-1234 · Ekhagsvägen 4, Umeå</small></span>
          )}
        </div>
        <div className="ivd-two">
          <div className="ivd-field-wrap"><small>Förfallodatum</small><span className={'ivd-field' + (level >= 1 ? ' is-on' : '')}>{level >= 1 ? '2026-12-29' : '–'}</span></div>
          <div className="ivd-field-wrap"><small>Villkor</small><span className={'ivd-field' + (level >= 1 ? ' is-on' : '')}>{level >= 1 ? '30 dagar' : '–'}</span></div>
        </div>
        <div className="ivd-rows">
          <div className="ivd-rh"><span>Benämning</span><span>Antal</span><span>À-pris</span></div>
          {t >= T.r1 && (
            <div className="ivd-row">
              <span className={focus === 'r1' ? 'is-focus' : ''}>{typed('Konsulttimme', t, T.r1, 1.2)}{caret('r1')}</span>
              <span className={focus === 'r1q' ? 'is-focus' : ''}>{t >= T.r1q ? '20 h' : ''}{caret('r1q')}</span>
              <span className={focus === 'r1p' ? 'is-focus' : ''}>{t >= T.r1p ? '740,00' : ''}{caret('r1p')}</span>
            </div>
          )}
          {t >= T.r2 && (
            <div className="ivd-row">
              <span className={focus === 'r2' ? 'is-focus' : ''}>{typed('Material', t, T.r2, 1.2)}{caret('r2')}</span>
              <span className={focus === 'r2q' ? 'is-focus' : ''}>{t >= T.r2q ? '1 st' : ''}{caret('r2q')}</span>
              <span className={focus === 'r2p' ? 'is-focus' : ''}>{t >= T.r2p ? '1 200,00' : ''}{caret('r2p')}</span>
            </div>
          )}
          <div className="ivd-row is-add"><span>+ Lägg till rad</span></div>
        </div>
        <div className="ivd-sum"><span>Att betala</span><b>{fmt(total)} kr</b></div>
        <div className={'ivd-send' + (pressed ? ' is-press' : '') + (sent ? ' is-done' : '')}>
          {sent ? <><Check size={15} /> Skickad som PDF</> : <><Send size={15} /> Skicka som PDF</>}
        </div>
      </div>

      <div className="ivd-right">
        <div className={'ivd-paper' + (flying ? ' is-fly' : '') + (sent ? ' is-sent' : '')}>
          <InvoicePaper level={level} sent={sent} />
          <span className="ivd-pdf"><FileText size={12} /> Faktura-1043.pdf</span>
        </div>
        <div className={'ivd-mail' + (sent ? ' is-on' : '')}>
          <span className="ivd-mail-ico"><Mail size={15} /></span>
          <span><b>Till lars@ekhagen.se</b><small>Från anna@dittforetag.se · PDF bifogad</small></span>
          <Check size={16} className="ivd-mail-ok" />
        </div>
      </div>
    </div>
  );
}

const IVP_CSS = `
.ivp { position: relative; width: 100%; background: #fff; color: #17211b; border-radius: 4px; padding: 22px 22px 14px; font-size: 10px; line-height: 1.4; box-shadow: 0 1px 2px rgba(0,0,0,.06), 0 30px 60px -30px rgba(11,40,25,0.45); text-align: left; }
.ivp b { font-weight: 700; }
.ivp-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
.ivp-co { display: flex; align-items: center; gap: 9px; }
.ivp-co b { display: block; font-size: 12px; } .ivp-co small { display: block; font-size: 9px; color: #7a877e; }
.ivp-logo { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; font-size: 14px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #0ea5e9, #14b8a6 50%, #84cc16); }
.ivp-head { text-align: right; } .ivp-head b { display: block; font-size: 19px; letter-spacing: -0.01em; } .ivp-head small { font-size: 9.5px; color: #7a877e; }
.ivp-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; padding: 12px 0; border-top: 1px solid #e8ece9; border-bottom: 1px solid #e8ece9; margin-bottom: 12px; }
.ivp-to small, .ivp-pay small { display: block; font-size: 8px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: #8a968e; margin-bottom: 3px; }
.ivp-to b, .ivp-to span { display: block; opacity: 0; transition: opacity .35s ease; }
.ivp-to b { font-size: 11px; }
.ivp-to.is-on b, .ivp-to.is-on span { opacity: 1; }
.ivp-to span { color: #4c5a51; }
.ivp-meta { margin: 0; display: grid; gap: 3px; }
.ivp-meta div { display: flex; justify-content: space-between; gap: 8px; }
.ivp-meta dt { color: #7a877e; } .ivp-meta dd { margin: 0; font-weight: 600; opacity: 1; transition: opacity .35s; }
.ivp-meta div:nth-child(2) dd:not(.is-on), .ivp-meta div:nth-child(3) dd:not(.is-on), .ivp-meta div:nth-child(4) dd:not(.is-on) { opacity: 0; }
.ivp-table { margin-bottom: 10px; }
.ivp-th, .ivp-tr { display: grid; grid-template-columns: 2fr .7fr .9fr 1fr; gap: 6px; padding: 6px 8px; }
.ivp-th { font-size: 8px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #3d6b4c; background: #edf6f0; border-radius: 4px; }
.ivp-th span:not(:first-child), .ivp-tr span:not(:first-child) { text-align: right; }
.ivp-tr { border-bottom: 1px solid #eef1ef; opacity: 0; transform: translateY(4px); transition: opacity .35s ease, transform .35s ease; }
.ivp-tr.is-on { opacity: 1; transform: none; }
.ivp-tr span:last-child { font-weight: 600; }
.ivp-sum { margin-left: auto; width: 58%; display: grid; gap: 3px; opacity: 0; transition: opacity .4s; }
.ivp-sum.is-on { opacity: 1; }
.ivp-sum div { display: flex; justify-content: space-between; padding: 0 8px; color: #4c5a51; }
.ivp-total { margin-top: 3px; padding: 7px 8px !important; border-radius: 4px; background: #0b6329; color: #fff !important; font-size: 11px; }
.ivp-pay { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-top: 12px; padding: 9px 10px; border: 1px dashed #b9cfc0; border-radius: 6px; opacity: 0; transition: opacity .4s; }
.ivp-pay.is-on { opacity: 1; }
.ivp-pay b { font-size: 10px; }
.ivp-foot { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 12px; padding-top: 8px; border-top: 1px solid #e8ece9; font-size: 8px; color: #7a877e; }
.ivp-foot b { display: block; color: #4c5a51; font-size: 8px; }
.ivp-stamp { position: absolute; bottom: 118px; left: 26px; display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; border: 2px solid #0b6329; border-radius: 6px; font-size: 11px; font-weight: 800; letter-spacing: .04em; color: #0b6329; transform: rotate(-8deg); background: rgba(255,255,255,.85); animation: ivpStamp .35s cubic-bezier(.2,1.6,.4,1) both; }
@keyframes ivpStamp { from { opacity: 0; transform: rotate(-8deg) scale(1.6); } to { opacity: 1; transform: rotate(-8deg) scale(1); } }
`;

const IVD_CSS = `
.ivd { display: grid; grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr); gap: 40px; align-items: center; text-align: left; }
.ivd-form { background: #fff; color: #111a14; border-radius: 18px; border: 1px solid rgba(17,26,20,0.07); box-shadow: 0 30px 60px -30px rgba(11,40,25,0.35); padding: 20px 22px 22px; }
.ivd-bar { display: flex; align-items: center; justify-content: space-between; padding-bottom: 14px; margin-bottom: 14px; border-bottom: 1px solid #edf1ee; font-size: 15px; }
.ivd-status { font-size: 11.5px; font-weight: 700; color: #6b7a70; background: #f1f4f1; padding: 3px 10px; border-radius: 999px; transition: background .3s, color .3s; }
.ivd-status.is-sent { color: #0b6329; background: #e3f4e8; }
.ivd-field-wrap { position: relative; display: grid; gap: 6px; margin-bottom: 12px; }
.ivd-field-wrap small { font-size: 11.5px; font-weight: 600; color: #6b7a70; }
.ivd-two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.ivd-field { display: flex; align-items: center; min-height: 40px; padding: 0 12px; border-radius: 10px; border: 1px solid #e3e8e4; font-size: 13.5px; font-weight: 600; white-space: nowrap; overflow: hidden; color: #111a14; transition: border-color .25s, box-shadow .25s, background .25s; }
.ivd-field em { font-style: normal; font-weight: 500; color: #a3ada6; }
.ivd-field.is-focus { border-color: #0b6329; box-shadow: 0 0 0 3px rgba(11,99,41,.12); }
.ivd-field.is-on:not(.is-focus) { background: #f7faf8; }
.ivd-suggest { position: absolute; z-index: 2; top: 100%; left: 0; right: 0; margin-top: 4px; display: grid; gap: 1px; padding: 10px 12px; border-radius: 10px; background: #fff; border: 1px solid #e3e8e4; box-shadow: 0 16px 30px -16px rgba(0,0,0,.3); font-size: 12.5px; animation: ivdPop .2s ease both; }
.ivd-suggest small { color: #7a877e; font-size: 11px; }
@keyframes ivdPop { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
.ivd-caret { display: inline-block; width: 1.5px; height: 15px; margin-left: 1px; background: #0b6329; vertical-align: -2px; animation: ivdBlink 1s steps(1) infinite; }
@keyframes ivdBlink { 50% { opacity: 0; } }
.ivd-rows { border: 1px solid #edf1ee; border-radius: 12px; overflow: hidden; margin-top: 4px; }
.ivd-rh, .ivd-row { display: grid; grid-template-columns: 1.6fr .7fr .9fr; gap: 8px; padding: 10px 12px; font-size: 13px; }
.ivd-rh { font-size: 10.5px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: #8a968e; background: #f7f9f7; }
.ivd-rh span:not(:first-child), .ivd-row span:not(:first-child) { text-align: right; }
.ivd-row { border-top: 1px solid #edf1ee; font-weight: 600; min-height: 38px; animation: ivdPop .25s ease both; }
.ivd-row span { white-space: nowrap; }
.ivd-row span.is-focus { color: #0b6329; }
.ivd-row.is-add { grid-template-columns: 1fr; color: #0b6329; font-weight: 700; animation: none; }
.ivd-sum { display: flex; justify-content: space-between; align-items: baseline; margin: 16px 2px; font-size: 13.5px; color: #5b6b60; }
.ivd-sum b { font-size: 21px; color: #111a14; font-variant-numeric: tabular-nums; }
.ivd-send { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 46px; border-radius: 12px; font-size: 14.5px; font-weight: 700; color: #fff; background: #0b6329; transition: transform .12s ease, background .3s, box-shadow .3s; box-shadow: 0 10px 22px -12px rgba(11,99,41,.7); }
.ivd-send.is-press { transform: scale(.95); background: #094f21; box-shadow: 0 0 0 6px rgba(11,99,41,.18); }
.ivd-send.is-done { background: #12301e; }
.ivd-right { position: relative; display: grid; justify-items: center; gap: 16px; }
.ivd-paper { position: relative; width: 100%; max-width: 440px; transform: rotate(1.2deg); transition: transform .5s cubic-bezier(.2,.8,.2,1), opacity .4s; }
.ivd-paper.is-fly { transform: rotate(0deg) translate(18px, -14px) scale(.96); }
.ivd-paper.is-sent { transform: rotate(0deg); }
.ivd-pdf { position: absolute; top: -12px; left: 18px; display: inline-flex; align-items: center; gap: 5px; padding: 5px 11px; border-radius: 999px; font-size: 11px; font-weight: 800; color: #fff; background: #c2410c; box-shadow: 0 8px 18px -8px rgba(194,65,12,.6); }
.ivd-mail { display: flex; align-items: center; gap: 12px; width: 100%; max-width: 440px; padding: 12px 14px; border-radius: 14px; background: #fff; color: #111a14; box-shadow: 0 20px 40px -24px rgba(0,0,0,.35); opacity: 0; transform: translateY(10px); transition: opacity .4s ease, transform .4s ease; }
.ivd-mail.is-on { opacity: 1; transform: none; }
.ivd-mail b { display: block; font-size: 13px; } .ivd-mail small { display: block; font-size: 11.5px; color: #6b7a70; }
.ivd-mail-ico { display: grid; place-items: center; flex: none; width: 34px; height: 34px; border-radius: 10px; color: #0b6329; background: #e3f4e8; }
.ivd-mail-ok { margin-left: auto; flex: none; color: #0b6329; }
@media (max-width: 900px) { .ivd { grid-template-columns: 1fr; gap: 36px; } .ivd-paper { max-width: 400px; } }
@media (prefers-reduced-motion: reduce) { .ivd *, .ivp * { transition: none !important; animation: none !important; } }
`;
