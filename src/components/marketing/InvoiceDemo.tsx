import React, { useEffect, useRef, useState } from 'react';
import { Check, Send, FileText, Mail, Download } from '../icons';

// ── Ny faktura som i appen (2026-11-30) ─────────────────────────────────
// Användaren: visa Ny faktura och fakturan som de ser ut i appen (formuläret
// till vänster, förhandsvisningen till höger), ingen logga om ingen laddats
// upp. InvoicePaper = förhandsvisningen/PDF:en (även fakPdf-mockupen),
// InvoiceForm = formuläret (även fakNy-mockupen), InvoiceDemo = båda med en
// animation där kund och rader skrivs in och fakturan skickas via e-post.
// Belopp: 20 h × 740 = 14 800, material 1 200, netto 16 000, moms 25 % 4 000,
// att betala 20 000.

const fmt = (n: number) => n.toLocaleString('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Förhandsvisningen/PDF:en. `level`: 0 tom, 1 kund, 2 rad 1, 3 rad 2, 4 summor. */
export function InvoicePaper({ level = 4, sent = false }: { level?: number; sent?: boolean }) {
  const on = (n: number) => (level >= n ? ' is-on' : '');
  const net = level >= 3 ? 16000 : level >= 2 ? 14800 : 0;
  return (
    <div className="ivp">
      <style>{IVP_CSS}</style>
      <div className="ivp-top"><b className="ivp-co">Ditt Företag AB</b><b className="ivp-title">FAKTURA</b></div>
      <div className="ivp-cols">
        <dl className="ivp-meta">
          <div><dt>Fakturanr</dt><dd>1043</dd></div>
          <div><dt>Fakturadatum</dt><dd>2026-11-29</dd></div>
          <div><dt>Förfallodatum</dt><dd>2026-12-29</dd></div>
        </dl>
        <div className={'ivp-to' + on(1)}>
          <small>Faktureras till</small>
          {level >= 1 ? <><b>Ekhagen Bygg AB</b><span>Att: Lars Ek</span><span>Ekhagsvägen 4, 903 30 Umeå</span></> : <b className="ivp-miss">Kund saknas</b>}
        </div>
      </div>
      <div className="ivp-table">
        <div className="ivp-th"><span>Beskrivning</span><span>Antal</span><span>À-pris</span><span>Moms</span><span>Belopp</span></div>
        <div className={'ivp-tr' + on(2)}><span>Konsulttimme</span><span>20</span><span>740,00</span><span>25%</span><span>14 800,00</span></div>
        <div className={'ivp-tr' + on(3)}><span>Material</span><span>1</span><span>1 200,00</span><span>25%</span><span>1 200,00</span></div>
      </div>
      <div className="ivp-sum">
        <div><span>Netto</span><span>{fmt(net)} SEK</span></div>
        <div><span>Moms</span><span>{fmt(net * 0.25)} SEK</span></div>
        <div className="ivp-total"><span>Att betala</span><b>{fmt(net * 1.25)} SEK</b></div>
      </div>
      <div className={'ivp-pay' + on(4)}>
        <div><small>Att betala</small><b>{fmt(net * 1.25)} SEK</b></div>
        <div><small>Förfallodatum</small><b>2026-12-29</b></div>
        <div><small>Bankgiro</small><b>123-4567</b></div>
        <div><small>OCR</small><b>104337</b></div>
      </div>
      <p className="ivp-terms">Betalningsvillkor: 30 dagar</p>
      <div className="ivp-foot">
        <span><b>Företag</b>Ditt Företag AB<br />Storgatan 4, 903 26 Umeå</span>
        <span><b>Kontakt</b>090-12 34 56<br />anna@dittforetag.se</span>
        <span><b>Betalning</b>Bankgiro 123-4567</span>
        <span><b>Organisation</b>Org.nr 559123-4567<br />Godkänd för F-skatt</span>
      </div>
      {sent && <span className="ivp-stamp"><Check size={12} /> Skickad</span>}
    </div>
  );
}

/** Formuläret Ny faktura som i appen. Alla värden ifyllda om inget annat skickas in. */
/** En fakturarad i formuläret: beskrivning, antal, enhet, à-pris och summa, som text. */
type InvoiceFormRow = [description: string, qty: string, unit: string, price: string, sum: string];

export function InvoiceForm({ cust = 'Ekhagen Bygg AB', rows = [['Konsulttimme', '20', 'tim', '740,00', '14 800,00'], ['Material', '1', 'st', '1 200,00', '1 200,00']], net = 16000, focus = null, caret = () => null, suggest = false, pressed = false, sent = false, filled = true }: {
  cust?: string;
  rows?: InvoiceFormRow[];
  net?: number;
  /** Fältet med markören: 'cust' eller 'r0', 'r1' ... */
  focus?: string | null;
  caret?: (field: string) => React.ReactNode;
  suggest?: boolean;
  pressed?: boolean;
  sent?: boolean;
  filled?: boolean;
}) {
  return (
    <div className="ivf">
      <style>{IVP_CSS}</style>
      <div className="ivf-bar">
        <span className="ivf-back">← Tillbaka</span><b>Ny faktura</b>
        <span className="ivf-acts"><span className="ivf-btn">Avbryt</span><span className={'ivf-btn is-mail' + (pressed ? ' is-press' : '') + (sent ? ' is-done' : '')}>{sent ? <><Check size={12} /> Skickad</> : <><Send size={12} /> Skicka via e-post</>}</span></span>
      </div>
      <div className="ivf-body">
        <b className="ivf-h">Fakturauppgifter</b>
        <div className="ivf-grid">
          <label>Kund<span className={'ivf-in' + (focus === 'cust' ? ' is-focus' : '')}>{cust || <em>Välj kund…</em>}{caret('cust')}</span>
            {suggest && <span className="ivf-suggest"><b>Ekhagen Bygg AB</b><small>556677-1234 · Umeå</small></span>}
          </label>
          <label>Fakturadatum<span className="ivf-in">2026-11-29</span></label>
          <label>Förfallodatum<span className="ivf-in">2026-12-29</span></label>
          <label>Fakturatyp<span className="ivf-seg"><i className="on">Faktura</i><i>Kontant</i></span></label>
        </div>
        <div className="ivf-grid3">
          <label>Betalningsvillkor<span className="ivf-in">30 dagar</span></label>
          <label>Vår referens<span className="ivf-in">Anna Lind</span></label>
          <label>Er referens<span className="ivf-in">{filled || cust ? 'Lars Ek' : ''}</span></label>
        </div>
        <div className="ivf-rows-h"><b className="ivf-h">Fakturarader</b><span className="ivf-seg sm"><i className="on">Pris exkl. moms</i><i>inkl.</i></span></div>
        <div className="ivf-th"><span>Beskrivning</span><span>Antal</span><span>Enhet</span><span>À-pris</span><span>Moms</span><span>Summa</span></div>
        {rows.map((r, i) => (
          <div key={i} className="ivf-tr">
            <span className={'ivf-in' + (focus === `r${i}` ? ' is-focus' : '')}>{r[0]}{caret(`r${i}`)}</span>
            <span className="ivf-in">{r[1]}</span><span className="ivf-in">{r[2]}</span><span className="ivf-in">{r[3]}</span><span className="ivf-in">25%</span><span className="ivf-sum">{r[4]}</span>
          </div>
        ))}
        <span className="ivf-add">+ Lägg till rad</span>
        <div className="ivf-tot">
          <div><span>Netto (exkl. moms)</span><span>{fmt(net)} SEK</span></div>
          <div><span>Moms</span><span>{fmt(net * 0.25)} SEK</span></div>
          <div className="is-big"><span>Att betala</span><b>{fmt(net * 1.25)} SEK</b></div>
        </div>
      </div>
    </div>
  );
}

// Tidslinjen i tiondels sekunder.
const T = { cust: 6, custDone: 20, r1: 24, r1v: 38, r2: 44, r2v: 54, sum: 58, press: 70, sent: 76, end: 120 };
const typed = (text: string, t: number, start: number, speed = 1.2) => text.slice(0, Math.max(0, Math.min(text.length, Math.floor((t - start) * speed))));

export default function InvoiceDemo() {
  const [t, setT] = useState(0);
  const [run, setRun] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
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

  const level = t >= T.sum ? 4 : t >= T.r2v ? 3 : t >= T.r1v ? 2 : t >= T.custDone ? 1 : 0;
  const rows: InvoiceFormRow[] = [];
  if (t >= T.r1) rows.push([typed('Konsulttimme', t, T.r1), t >= T.r1v ? '20' : '', t >= T.r1v ? 'tim' : '', t >= T.r1v ? '740,00' : '', t >= T.r1v ? '14 800,00' : '0,00']);
  if (t >= T.r2) rows.push([typed('Material', t, T.r2), t >= T.r2v ? '1' : '', t >= T.r2v ? 'st' : '', t >= T.r2v ? '1 200,00' : '', t >= T.r2v ? '1 200,00' : '0,00']);
  const focus = t < T.custDone ? 'cust' : t < T.r1v ? 'r0' : t < T.r2v ? 'r1' : null;
  const net = t >= T.r2v ? 16000 : t >= T.r1v ? 14800 : 0;
  const sent = t >= T.sent;
  const caret = (k: string) => (focus === k ? <i className="ivd-caret" /> : null);

  return (
    <div className="ivd" ref={ref} role="img" aria-label="Exempel: en faktura fylls i, förhandsvisningen byggs upp och fakturan skickas via e-post som PDF">
      <style>{IVD_CSS}</style>
      <InvoiceForm cust={typed('Ekhagen Bygg AB', t, T.cust)} rows={rows} net={net} focus={focus} caret={caret} suggest={t >= T.cust + 4 && t < T.custDone} pressed={t >= T.press && t < T.sent} sent={sent} filled={false} />
      <div className="ivd-right">
        <div className="ivd-prev-bar"><span>Förhandsvisning</span><span className="ivd-prev-acts"><i><Download size={11} /> Ladda ner PDF</i></span></div>
        <div className={'ivd-paper' + (sent ? ' is-sent' : '')}>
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
.ivp { position: relative; width: 100%; background: #fff; color: #17211b; border-radius: 3px; padding: 26px 26px 16px; font-size: 9.5px; line-height: 1.45; box-shadow: 0 1px 2px rgba(0,0,0,.06), 0 30px 60px -30px rgba(11,40,25,0.45); text-align: left; }
.ivp b { font-weight: 700; }
.ivp-top { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 18px; }
.ivp-co { font-size: 12px; } .ivp-title { font-size: 18px; letter-spacing: .04em; }
.ivp-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
.ivp-meta { margin: 0; display: grid; gap: 3px; }
.ivp-meta div { display: grid; grid-template-columns: 70px 1fr; }
.ivp-meta dt { color: #7a877e; } .ivp-meta dd { margin: 0; font-weight: 700; }
.ivp-to small { display: block; font-size: 7.5px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #7a877e; margin-bottom: 4px; }
.ivp-to b { display: block; font-size: 10.5px; }
.ivp-to span { display: block; color: #4c5a51; }
.ivp-miss { color: #4c5a51; font-weight: 600 !important; }
.ivp-th, .ivp-tr { display: grid; grid-template-columns: 2.2fr .6fr .9fr .6fr 1fr; gap: 6px; padding: 6px 4px; }
.ivp-th { font-size: 8px; font-weight: 700; border-bottom: 1.5px solid #17211b; }
.ivp-th span:not(:first-child), .ivp-tr span:not(:first-child) { text-align: right; }
.ivp-tr { border-bottom: 1px solid #eef1ef; opacity: 0; transform: translateY(4px); transition: opacity .35s, transform .35s; }
.ivp-tr.is-on { opacity: 1; transform: none; }
.ivp-sum { margin: 10px 0 0 auto; width: 46%; display: grid; gap: 3px; }
.ivp-sum div { display: flex; justify-content: space-between; color: #4c5a51; }
.ivp-total { margin-top: 3px; padding-top: 5px; border-top: 1.5px solid #17211b; color: #17211b !important; font-size: 11px; }
.ivp-pay { display: grid; grid-template-columns: repeat(4, 1fr); margin-top: 14px; border: 1px solid #dfe5e1; border-radius: 4px; opacity: .35; transition: opacity .4s; }
.ivp-pay.is-on { opacity: 1; }
.ivp-pay div { padding: 7px 8px; } .ivp-pay div + div { border-left: 1px solid #dfe5e1; }
.ivp-pay small { display: block; font-size: 7.5px; color: #7a877e; } .ivp-pay b { font-size: 9.5px; }
.ivp-terms { margin: 8px 0 0; font-size: 8.5px; color: #4c5a51; }
.ivp-foot { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 26px; padding-top: 8px; border-top: 1px solid #dfe5e1; font-size: 7.5px; line-height: 1.5; color: #4c5a51; }
.ivp-foot b { display: block; color: #17211b; }
.ivp-stamp { position: absolute; bottom: 74px; right: 30px; display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; border: 2px solid #0b6329; border-radius: 6px; font-size: 11px; font-weight: 800; color: #0b6329; transform: rotate(-8deg); background: rgba(255,255,255,.9); animation: ivpStamp .35s cubic-bezier(.2,1.6,.4,1) both; }
@keyframes ivpStamp { from { opacity: 0; transform: rotate(-8deg) scale(1.6); } to { opacity: 1; transform: rotate(-8deg) scale(1); } }
.ivf { width: 100%; background: #fff; color: #17211b; border-radius: 14px; border: 1px solid rgba(17,26,20,0.08); box-shadow: 0 30px 60px -30px rgba(11,40,25,0.35); overflow: hidden; font-size: 11px; text-align: left; }
.ivf-bar { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1px solid #edf1ee; }
.ivf-back { font-size: 10px; color: #4c5a51; } .ivf-bar > b { font-size: 13px; }
.ivf-acts { margin-left: auto; display: flex; gap: 6px; }
.ivf-btn { display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 7px; border: 1px solid #dfe5e1; font-size: 10px; font-weight: 700; white-space: nowrap; transition: transform .12s, background .3s, color .3s; }
.ivf-btn.is-mail { background: #0b6329; border-color: #0b6329; color: #fff; }
.ivf-btn.is-press { transform: scale(.94); box-shadow: 0 0 0 4px rgba(11,99,41,.18); }
.ivf-btn.is-done { background: #12301e; border-color: #12301e; }
.ivf-body { padding: 12px 14px 14px; }
.ivf-h { display: block; font-size: 11px; margin-bottom: 8px; }
.ivf-grid { display: grid; grid-template-columns: 1.6fr 1fr 1fr 1.2fr; gap: 8px; margin-bottom: 8px; }
.ivf-grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
.ivf label { position: relative; display: grid; gap: 3px; font-size: 9px; font-weight: 700; color: #3f4d44; }
.ivf-in { display: flex; align-items: center; min-height: 26px; padding: 0 8px; border-radius: 6px; border: 1px solid #dfe5e1; font-size: 10px; font-weight: 500; color: #17211b; white-space: nowrap; overflow: hidden; background: #fff; transition: border-color .2s, box-shadow .2s; }
.ivf-in em { font-style: normal; color: #9aa59d; }
.ivf-in.is-focus { border-color: #0b6329; box-shadow: 0 0 0 3px rgba(11,99,41,.12); }
.ivf-seg { display: inline-flex; border: 1px solid #dfe5e1; border-radius: 6px; overflow: hidden; min-height: 26px; }
.ivf-seg i { font-style: normal; display: grid; place-items: center; padding: 0 8px; font-size: 9.5px; font-weight: 600; color: #4c5a51; }
.ivf-seg i.on { background: #0b6329; color: #fff; }
.ivf-seg.sm { min-height: 20px; } .ivf-seg.sm i { font-size: 8.5px; padding: 0 6px; }
.ivf-suggest { position: absolute; z-index: 2; top: 100%; left: 0; right: 0; margin-top: 3px; display: grid; padding: 7px 9px; border-radius: 7px; background: #fff; border: 1px solid #dfe5e1; box-shadow: 0 14px 28px -14px rgba(0,0,0,.3); font-size: 10px; animation: ivdPop .2s ease both; }
.ivf-suggest small { font-size: 9px; color: #7a877e; font-weight: 500; }
.ivf-rows-h { display: flex; justify-content: space-between; align-items: center; padding-top: 10px; border-top: 1px solid #edf1ee; }
.ivf-th, .ivf-tr { display: grid; grid-template-columns: 2.1fr .6fr .6fr .9fr .65fr .95fr; gap: 5px; align-items: center; }
.ivf-th { font-size: 8px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: #7a877e; padding: 0 2px 4px; }
.ivf-tr { margin-bottom: 5px; animation: ivdPop .25s ease both; }
.ivf-sum { text-align: right; font-weight: 700; padding: 0 6px; min-height: 26px; display: grid; align-items: center; border-radius: 6px; background: #f3f5f3; }
.ivf-add { display: inline-block; margin-top: 2px; padding: 4px 9px; border: 1px solid #dfe5e1; border-radius: 6px; font-size: 9.5px; font-weight: 700; }
.ivf-tot { margin: 10px 0 0 auto; width: 58%; padding: 9px 11px; border-radius: 8px; background: #f3f5f3; display: grid; gap: 3px; font-size: 9.5px; color: #4c5a51; }
.ivf-tot div { display: flex; justify-content: space-between; }
.ivf-tot .is-big { margin-top: 3px; padding-top: 5px; border-top: 1px solid #dfe5e1; color: #17211b; font-size: 11px; }
@keyframes ivdPop { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
`;

const IVD_CSS = `
.ivd { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.95fr); gap: 32px; align-items: center; text-align: left; }
.ivd-caret { display: inline-block; width: 1.5px; height: 12px; margin-left: 1px; background: #0b6329; animation: ivdBlink 1s steps(1) infinite; }
@keyframes ivdBlink { 50% { opacity: 0; } }
.ivd-right { position: relative; display: grid; justify-items: center; gap: 12px; }
.ivd-prev-bar { display: flex; justify-content: space-between; align-items: center; width: 100%; max-width: 440px; font-size: 11px; font-weight: 600; color: #3f4d44; }
.ivd-prev-acts i { display: inline-flex; align-items: center; gap: 4px; font-style: normal; padding: 4px 9px; border-radius: 7px; background: #fff; border: 1px solid #dfe5e1; font-size: 10px; font-weight: 700; color: #17211b; }
.ivd-paper { position: relative; width: 100%; max-width: 440px; transition: transform .5s cubic-bezier(.2,.8,.2,1); }
.ivd-paper.is-sent { transform: translateY(-4px); }
.ivd-pdf { position: absolute; top: -10px; left: 16px; display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 10.5px; font-weight: 800; color: #fff; background: #c2410c; box-shadow: 0 8px 18px -8px rgba(194,65,12,.6); }
.ivd-mail { display: flex; align-items: center; gap: 12px; width: 100%; max-width: 440px; padding: 11px 14px; border-radius: 14px; background: #fff; color: #111a14; box-shadow: 0 20px 40px -24px rgba(0,0,0,.35); opacity: 0; transform: translateY(10px); transition: opacity .4s ease, transform .4s ease; }
.ivd-mail.is-on { opacity: 1; transform: none; }
.ivd-mail b { display: block; font-size: 13px; } .ivd-mail small { display: block; font-size: 11.5px; color: #6b7a70; }
.ivd-mail-ico { display: grid; place-items: center; flex: none; width: 32px; height: 32px; border-radius: 10px; color: #0b6329; background: #e3f4e8; }
.ivd-mail-ok { margin-left: auto; flex: none; color: #0b6329; }
@media (max-width: 960px) { .ivd { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .ivd *, .ivp *, .ivf * { transition: none !important; animation: none !important; } }
`;
