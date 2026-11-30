import React, { useEffect, useRef, useState } from 'react';
import { Check, FileText, Send, Landmark } from '../icons';

// ── Lönebeskedet och vad lönen kostar (2026-11-30) ──────────────────────
// Användaren: lönesidans topp ska se ut som resten. Ett riktigt lönebesked
// byggs upp, bredvid räknas kostnaden för företaget och filerna tas fram.
// Samma siffror som tidigare: 38 500 − 8 039 = 30 461; arbetsgivaravgift
// 31,42 % = 12 097; semester 5 472; totalt 56 069. Elva månader i år:
// brutto 423 500, skatt 88 429.

const T = { r1: 4, r2: 10, net: 16, cost: 22, f1: 34, f2: 40, f3: 46, end: 90 };
const fmt = (n) => n.toLocaleString('sv-SE');

function useTimeline(end, done) {
  const [t, setT] = useState(0);
  const [run, setRun] = useState(false);
  const ref = useRef(null);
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

const count = (to, t, start, len = 8) => Math.round(to * Math.max(0, Math.min(1, (t - start) / len)));

export default function PayslipDemo() {
  const [t, ref] = useTimeline(T.end, T.f3 + 1);
  const on = (n) => (t >= n ? ' is-on' : '');
  const files = [
    [T.f1, FileText, 'Lönebesked.pdf', 'Mejlat till Johanna'],
    [T.f2, Send, 'AGI-fil', 'Till Skatteverket senast 12 december'],
    [T.f3, Landmark, 'Betalfil', 'Läses in i banken till den 25:e'],
  ];
  return (
    <div className="psd" ref={ref} role="img" aria-label="Exempel: ett lönebesked byggs upp, kostnaden för företaget räknas och filerna tas fram">
      <style>{PSD_CSS}</style>
      <div className="psp">
        <div className="psp-top">
          <div className="psp-co"><span className="psp-logo">D</span><span><b>Ditt Företag AB</b><small>Org.nr 559123-4567</small></span></div>
          <div className="psp-head"><b>Lönebesked</b><small>November 2026</small></div>
        </div>
        <div className="psp-info">
          <div><small>Anställd</small><b>Johanna Exempel</b></div>
          <div><small>Utbetalning</small><b>2026-11-25</b></div>
          <div><small>Skattetabell</small><b>33, kolumn 1</b></div>
          <div><small>Konto</small><b>Swedbank ···· 4821</b></div>
        </div>
        <div className="psp-table">
          <div className="psp-th"><span>Löneart</span><span>Antal</span><span>Belopp</span></div>
          <div className={'psp-tr' + on(T.r1)}><span>Månadslön</span><span>1 mån</span><span>38 500,00</span></div>
          <div className={'psp-tr' + on(T.r2)}><span>Skatteavdrag</span><span /><span>−8 039,00</span></div>
        </div>
        <div className={'psp-net' + on(T.net)}><span>Att betala ut</span><b>{fmt(count(30461, t, T.net, 6))},00 kr</b></div>
        <div className="psp-foot">
          <div><small>Semesterdagar kvar</small><b>18</b></div>
          <div><small>Brutto i år</small><b>423 500</b></div>
          <div><small>Skatt i år</small><b>88 429</b></div>
        </div>
        {t >= T.f1 && <span className="psp-stamp"><Check size={12} /> Skickat</span>}
      </div>

      <div className="psd-side">
        <div className={'psd-cost' + on(T.cost)}>
          <div className="psd-cost-h">Kostnad för företaget</div>
          <div className="psd-cr"><span>Bruttolön</span><span>38 500 kr</span></div>
          <div className="psd-cr"><span>Arbetsgivaravgift 31,42 %</span><span>12 097 kr</span></div>
          <div className="psd-cr"><span>Semesterlön och avgift</span><span>5 472 kr</span></div>
          <div className="psd-cr is-total"><span>Totalt</span><b>{fmt(count(56069, t, T.cost + 2, 8))} kr</b></div>
        </div>
        <div className="psd-files">
          {files.map(([at, Icon, name, sub]) => (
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
.psd { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr); gap: 36px; align-items: center; text-align: left; }
.psp { position: relative; background: #fff; color: #17211b; border-radius: 6px; padding: 24px 24px 16px; font-size: 11px; line-height: 1.4; box-shadow: 0 1px 2px rgba(0,0,0,.06), 0 34px 70px -30px rgba(11,40,25,0.45); transform: rotate(-1deg); }
.psp-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding-bottom: 14px; border-bottom: 2px solid #0b6329; }
.psp-co { display: flex; align-items: center; gap: 9px; }
.psp-co b { display: block; font-size: 12.5px; } .psp-co small { display: block; font-size: 9.5px; color: #7a877e; }
.psp-logo { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px; font-size: 14px; font-weight: 800; color: #fff; background: linear-gradient(135deg, #0ea5e9, #14b8a6 50%, #84cc16); }
.psp-head { text-align: right; } .psp-head b { display: block; font-size: 18px; letter-spacing: -0.01em; } .psp-head small { font-size: 10px; color: #7a877e; }
.psp-info { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; padding: 12px 0; border-bottom: 1px solid #e8ece9; }
.psp-info small, .psp-foot small { display: block; font-size: 8.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #8a968e; margin-bottom: 2px; }
.psp-info b { font-size: 10.5px; }
.psp-table { margin-top: 12px; }
.psp-th, .psp-tr { display: grid; grid-template-columns: 2fr .8fr 1fr; gap: 6px; padding: 7px 8px; }
.psp-th { font-size: 8.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #3d6b4c; background: #edf6f0; border-radius: 4px; }
.psp-th span:not(:first-child), .psp-tr span:not(:first-child) { text-align: right; }
.psp-tr { border-bottom: 1px solid #eef1ef; opacity: 0; transform: translateY(4px); transition: opacity .35s, transform .35s; }
.psp-tr.is-on { opacity: 1; transform: none; }
.psp-tr span:last-child { font-weight: 600; }
.psp-net { display: flex; justify-content: space-between; align-items: baseline; margin-top: 12px; padding: 10px 12px; border-radius: 6px; background: #0b6329; color: #fff; font-size: 12px; opacity: .25; transition: opacity .4s; }
.psp-net.is-on { opacity: 1; }
.psp-net b { font-size: 16px; font-variant-numeric: tabular-nums; }
.psp-foot { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 14px; padding-top: 10px; border-top: 1px solid #e8ece9; }
.psp-foot b { font-size: 11px; }
.psp-stamp { position: absolute; left: 36%; top: 196px; display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; border: 2px solid #0b6329; border-radius: 6px; font-size: 11px; font-weight: 800; color: #0b6329; background: rgba(255,255,255,.88); transform: rotate(-8deg); animation: pspStamp .35s cubic-bezier(.2,1.6,.4,1) both; }
@keyframes pspStamp { from { opacity: 0; transform: rotate(-8deg) scale(1.6); } to { opacity: 1; transform: rotate(-8deg) scale(1); } }
.psd-side { display: grid; gap: 14px; }
.psd-cost { padding: 18px 20px; border-radius: 16px; background: #fff; color: #17211b; box-shadow: 0 24px 50px -30px rgba(11,40,25,0.4); opacity: .35; transform: translateY(6px); transition: opacity .4s, transform .4s; }
.psd-cost.is-on { opacity: 1; transform: none; }
.psd-cost-h { font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #6b7a70; margin-bottom: 10px; }
.psd-cr { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13px; color: #3f4d44; border-top: 1px solid #eef1ef; }
.psd-cr:first-of-type { border-top: 0; }
.psd-cr.is-total { margin-top: 4px; padding-top: 10px; border-top: 2px solid #17211b; color: #17211b; font-size: 14px; }
.psd-cr.is-total b { font-size: 18px; font-variant-numeric: tabular-nums; }
.psd-files { display: grid; gap: 8px; }
.psd-file { display: flex; align-items: center; gap: 12px; padding: 11px 14px; border-radius: 14px; background: #fff; color: #17211b; box-shadow: 0 16px 34px -24px rgba(11,40,25,0.4); opacity: 0; transform: translateX(10px); transition: opacity .35s, transform .35s; }
.psd-file.is-on { opacity: 1; transform: none; }
.psd-file b { display: block; font-size: 13px; } .psd-file small { display: block; font-size: 11.5px; color: #6b7a70; }
.psd-fico { display: grid; place-items: center; flex: none; width: 32px; height: 32px; border-radius: 10px; color: #0b6329; background: #e3f4e8; }
.psd-ok { margin-left: auto; flex: none; color: #0b6329; }
@media (max-width: 900px) { .psd { grid-template-columns: 1fr; } .psp { transform: none; } .psp-info { grid-template-columns: repeat(2, 1fr); } }
@media (prefers-reduced-motion: reduce) { .psd * { transition: none !important; animation: none !important; } }
`;
