import React, { useEffect, useRef, useState } from 'react';
import { Check, Download, Send, Landmark, Lock } from '../icons';
import type { IconProps } from '../icons';

// ── Lönebeskedet som appen gör (2026-11-30) ─────────────────────────────
// Användaren: visa ett riktigt lönebesked som vi gör, och att det tas ut som
// PDF eller skickas. Samma upplägg som utils/payslipExport.js: arbetsgivare
// och anställd, faktarad, tabell Löneart/Antal/Enhet/À-pris/Belopp, Att betala
// ut, semester och hittills i år, meddelande, arbetsgivarens kostnader och
// sidfot. Siffror: 38 500 − 8 039 = 30 461; avgift 31,42 % = 12 097;
// semesteravsättning 5 472; i år 11 × 38 500 = 423 500, skatt 88 429,
// netto 335 071. Mejlade lönebesked är lösenordsskyddade (fyra sista i personnr).

const T = { r1: 4, r2: 9, r3: 13, net: 17, cost: 24, dl: 32, send: 42, sent: 46, agi: 52, pay: 57, end: 100 };
const fmt = (n: number) => n.toLocaleString('sv-SE');

function useTimeline(end: number, done: number): [number, React.RefObject<HTMLDivElement | null>] {
  const [t, setT] = useState(0);
  const [run, setRun] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined' || !('IntersectionObserver' in window) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setT(done); return undefined; }
    const io = new IntersectionObserver(([e]) => setRun(e.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, [done]);
  useEffect(() => {
    if (!run) return undefined;
    const id = setInterval(() => setT(v => (v >= end ? 0 : v + 1)), 100);
    return () => clearInterval(id);
  }, [run, end]);
  return [t, ref];
}

const count = (to: number, t: number, start: number, len = 8) => Math.round(to * Math.max(0, Math.min(1, (t - start) / len)));

export default function PayslipDemo() {
  const [t, ref] = useTimeline(T.end, T.pay + 1);
  const on = (n: number) => (t >= n ? ' is-on' : '');
  return (
    <div className="psd" ref={ref} role="img" aria-label="Exempel: ett lönebesked från Bokix byggs upp och skickas som lösenordsskyddad PDF">
      <style>{PSD_CSS}</style>
      <div className="psp">
        <div className="psp-top">
          <div className="psp-co"><b>Ditt Företag AB</b></div>
          <div className="psp-head"><b>Lönebesked</b><small>Period 2026-11</small></div>
        </div>
        <div className="psp-parties">
          <div><small>Arbetsgivare</small><b>Ditt Företag AB</b><span>Storgatan 4</span><span>903 26 Umeå</span><span>Org.nr 559123-4567</span></div>
          <div><small>Anställd</small><b>Johanna Exempel</b><span>Ekvägen 12</span><span>903 31 Umeå</span><span>Personnr 19900415-1234</span></div>
        </div>
        <div className="psp-facts">
          <div><small>Period</small><b>2026-11</b></div>
          <div><small>Utbetalning</small><b>2026-11-25</b></div>
          <div><small>Skatt</small><b>Tabell 33, kol 1</b></div>
          <div><small>Konto</small><b>···· 4821</b></div>
        </div>
        <div className="psp-table">
          <div className="psp-th"><span>Löneart</span><span>Antal</span><span>Enhet</span><span>À-pris</span><span>Belopp</span></div>
          <div className={'psp-tr' + on(T.r1)}><span>Månadslön</span><span /><span /><span /><span>38 500,00</span></div>
          <div className={'psp-tr is-sum' + on(T.r2)}><span>Bruttolön</span><span /><span /><span /><span>38 500,00</span></div>
          <div className={'psp-tr' + on(T.r3)}><span>Skatteavdrag</span><span /><span /><span /><span>−8 039,00</span></div>
        </div>
        <div className={'psp-net' + on(T.net)}>
          <span><b>Att betala ut</b><small>Utbetalas 2026-11-25 till konto ···· 4821</small></span>
          <b className="psp-net-sum">{fmt(count(30461, t, T.net, 6))},00 kr</b>
        </div>
        <div className="psp-boxes">
          <div><b>Semester 2026/2027</b><p className="is-strong"><span>Betalda dagar kvar</span><span>18 dagar</span></p><p><span>Intjänade</span><span>25 dagar</span></p><p><span>Uttagna</span><span>7 dagar</span></p></div>
          <div><b>Hittills i år (2026)</b><p className="is-strong"><span>Bruttolön</span><span>423 500,00 kr</span></p><p><span>Skatteavdrag</span><span>88 429,00 kr</span></p><p><span>Utbetalt netto</span><span>335 071,00 kr</span></p></div>
        </div>
        <div className="psp-msg"><b>Meddelande</b><span>Tack för en bra höst! Julbordet är den 13 december.</span></div>
        <p className="psp-cost">Arbetsgivarens kostnader, dras inte från lönen: arbetsgivaravgifter 12 097,00 kr, semesteravsättning 5 472,00 kr.</p>
        <div className="psp-foot"><span>Ditt Företag AB · Storgatan 4, 903 26 Umeå · Org.nr 559123-4567 · anna@dittforetag.se</span><span>Bokix</span></div>
        {t >= T.sent && <span className="psp-stamp"><Check size={12} /> Skickat</span>}
      </div>

      <div className="psd-side">
        <div className={'psd-cost' + on(T.cost)}>
          <div className="psd-cost-h">Kostnad för företaget</div>
          <div className="psd-cr"><span>Bruttolön</span><span>38 500 kr</span></div>
          <div className="psd-cr"><span>Arbetsgivaravgift 31,42 %</span><span>12 097 kr</span></div>
          <div className="psd-cr"><span>Semesterlön och avgift</span><span>5 472 kr</span></div>
          <div className="psd-cr is-total"><span>Totalt</span><b>{fmt(count(56069, t, T.cost + 2, 8))} kr</b></div>
        </div>
        <div className={'psd-act' + on(T.cost)}>
          <div className="psd-act-h"><b>Lönebesked november</b><small>Johanna Exempel</small></div>
          <div className="psd-btns">
            <span className={'psd-btn is-ghost' + (t >= T.dl && t < T.dl + 4 ? ' is-press' : '')}><Download size={15} /> Ladda ner PDF</span>
            <span className={'psd-btn' + (t >= T.send && t < T.sent ? ' is-press' : '') + (t >= T.sent ? ' is-done' : '')}>{t >= T.sent ? <><Check size={15} /> Skickat</> : <><Send size={15} /> Skicka</>}</span>
          </div>
          <div className={'psd-note' + (t >= T.sent ? ' is-on' : '')}><Lock size={13} /> Mejlat till Johanna som PDF, skyddad med de fyra sista siffrorna i personnumret.</div>
        </div>
        <div className="psd-files">
          {([[T.agi, Send, 'AGI-fil', 'Till Skatteverket senast 12 december'], [T.pay, Landmark, 'Betalfil', 'Läses in i banken till den 25:e']] satisfies [number, React.ComponentType<IconProps>, string, string][]).map(([at, Icon, name, sub]) => (
            <div key={name} className={'psd-file' + (t >= at ? ' is-on' : '')}>
              <span className="psd-fico"><Icon size={15} /></span>
              <span><b>{name}</b><small>{sub}</small></span>
              <Check size={16} className="psd-ok" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const PSD_CSS = `
.psd { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr); gap: 36px; align-items: center; text-align: left; }
.psp { position: relative; background: #fff; color: #17211b; border-radius: 6px; padding: 26px 26px 14px; font-size: 10.5px; line-height: 1.4; box-shadow: 0 1px 2px rgba(0,0,0,.06), 0 34px 70px -30px rgba(11,40,25,0.45); transform: rotate(-0.8deg); }
.psp small { display: block; font-size: 8px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase; color: #8a968e; margin-bottom: 3px; }
.psp-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding-bottom: 14px; border-bottom: 1px solid #e3e8e4; }
.psp-co { display: flex; align-items: center; gap: 9px; } .psp-co b { font-size: 14px; }
.psp-logo { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; font-size: 14px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #0ea5e9, #14b8a6 50%, #84cc16); }
.psp-head { text-align: right; } .psp-head b { display: block; font-size: 18px; letter-spacing: -0.01em; } .psp-head small { text-transform: none; letter-spacing: 0; font-weight: 500; font-size: 9.5px; margin: 0; }
.psp-parties { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; padding: 12px 0; }
.psp-parties b { display: block; font-size: 11px; } .psp-parties span { display: block; color: #4c5a51; font-size: 9.5px; }
.psp-facts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; padding: 9px 12px; border-radius: 6px; background: #f3f5f3; }
.psp-facts b { font-size: 10px; }
.psp-table { margin-top: 12px; }
.psp-th, .psp-tr { display: grid; grid-template-columns: 2fr .6fr .6fr .8fr 1fr; gap: 6px; padding: 6px 8px; }
.psp-th { font-size: 8.5px; font-weight: 700; color: #8a968e; background: #f3f5f3; }
.psp-th span:nth-child(2), .psp-th span:nth-child(4), .psp-th span:nth-child(5), .psp-tr span:nth-child(2), .psp-tr span:nth-child(4), .psp-tr span:nth-child(5) { text-align: right; }
.psp-tr { opacity: 0; transform: translateY(4px); transition: opacity .35s, transform .35s; }
.psp-tr.is-on { opacity: 1; transform: none; }
.psp-tr.is-sum { border-top: 1px solid #e3e8e4; font-weight: 700; }
.psp-net { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 10px; padding: 10px 14px; border-radius: 8px; border: 1px solid #cfe3d6; background: #eef7f1; opacity: .3; transition: opacity .4s; }
.psp-net.is-on { opacity: 1; }
.psp-net b { display: block; font-size: 12px; } .psp-net small { text-transform: none; letter-spacing: 0; font-weight: 500; font-size: 9px; margin: 2px 0 0; color: #7a877e; }
.psp-net-sum { font-size: 17px !important; font-variant-numeric: tabular-nums; }
.psp-boxes { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }
.psp-boxes > div { padding: 10px 12px; border: 1px solid #e3e8e4; border-radius: 8px; }
.psp-boxes b { display: block; font-size: 10px; margin-bottom: 5px; }
.psp-boxes p { display: flex; justify-content: space-between; margin: 0; padding: 2px 0; font-size: 9px; color: #7a877e; }
.psp-boxes p.is-strong { color: #17211b; font-weight: 700; }
.psp-msg { margin-top: 10px; padding: 9px 12px; border-radius: 8px; background: #f3f5f3; font-size: 9.5px; }
.psp-msg b { display: block; font-size: 9px; margin-bottom: 2px; }
.psp-cost { margin: 10px 0 0; font-size: 8.5px; color: #7a877e; }
.psp-foot { display: flex; justify-content: space-between; gap: 10px; margin-top: 10px; padding-top: 7px; border-top: 1px solid #e3e8e4; font-size: 7.5px; color: #8a968e; }
.psp-stamp { position: absolute; left: 38%; top: 318px; display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; border: 2px solid #0b6329; border-radius: 6px; font-size: 11px; font-weight: 800; color: #0b6329; background: rgba(255,255,255,.9); transform: rotate(-8deg); animation: pspStamp .35s cubic-bezier(.2,1.6,.4,1) both; }
@keyframes pspStamp { from { opacity: 0; transform: rotate(-8deg) scale(1.6); } to { opacity: 1; transform: rotate(-8deg) scale(1); } }
.psd-side { display: grid; gap: 14px; }
.psd-cost, .psd-act { padding: 18px 20px; border-radius: 16px; background: #fff; color: #17211b; box-shadow: 0 24px 50px -30px rgba(11,40,25,0.4); opacity: .35; transform: translateY(6px); transition: opacity .4s, transform .4s; }
.psd-cost.is-on, .psd-act.is-on { opacity: 1; transform: none; }
.psd-cost-h { font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #6b7a70; margin-bottom: 8px; }
.psd-cr { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13px; color: #3f4d44; border-top: 1px solid #eef1ef; }
.psd-cr:first-of-type { border-top: 0; }
.psd-cr.is-total { margin-top: 4px; padding-top: 10px; border-top: 2px solid #17211b; color: #17211b; font-size: 14px; }
.psd-cr.is-total b { font-size: 18px; font-variant-numeric: tabular-nums; }
.psd-act-h b { display: block; font-size: 14px; } .psd-act-h small { display: block; font-size: 12px; color: #6b7a70; }
.psd-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; }
.psd-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 40px; border-radius: 10px; font-size: 13.5px; font-weight: 700; color: #fff; background: #0b6329; border: 1.5px solid #0b6329; transition: transform .12s ease, background .3s, box-shadow .3s; }
.psd-btn.is-ghost { color: #17211b; background: #fff; border-color: #d6ddd8; }
.psd-btn.is-press { transform: scale(.95); box-shadow: 0 0 0 5px rgba(11,99,41,.15); }
.psd-btn.is-done { background: #12301e; border-color: #12301e; }
.psd-note { display: flex; gap: 7px; align-items: flex-start; margin-top: 10px; font-size: 12px; line-height: 1.4; color: #0b6329; opacity: 0; max-height: 0; overflow: hidden; transition: opacity .35s, max-height .35s; }
.psd-note.is-on { opacity: 1; max-height: 60px; }
.psd-note svg { flex: none; margin-top: 2px; }
.psd-files { display: grid; gap: 8px; }
.psd-file { display: flex; align-items: center; gap: 12px; padding: 11px 14px; border-radius: 14px; background: #fff; color: #17211b; box-shadow: 0 16px 34px -24px rgba(11,40,25,0.4); opacity: 0; transform: translateX(10px); transition: opacity .35s, transform .35s; }
.psd-file.is-on { opacity: 1; transform: none; }
.psd-file b { display: block; font-size: 13px; } .psd-file small { display: block; font-size: 11.5px; color: #6b7a70; }
.psd-fico { display: grid; place-items: center; flex: none; width: 32px; height: 32px; border-radius: 10px; color: #0b6329; background: #e3f4e8; }
.psd-ok { margin-left: auto; flex: none; color: #0b6329; }
@media (max-width: 960px) { .psd { grid-template-columns: 1fr; } .psp { transform: none; } }
@media (max-width: 560px) { .psp-facts { grid-template-columns: repeat(2, 1fr); } .psp-boxes, .psp-parties { grid-template-columns: 1fr; } }
@media (prefers-reduced-motion: reduce) { .psd * { transition: none !important; animation: none !important; } }
`;
