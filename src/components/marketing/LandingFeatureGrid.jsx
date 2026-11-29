import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Reveal } from './MarketingLayout';
import { Receipt, FileText, Percent, Wallet, FileCheck, Briefcase, Package, BarChart3, Plus } from '../icons';

// ── Startsidans funktionsrutnät ─────────────────────────────────────────
// Det första man ser efter hjälten. Ersätter de pastellfärgade korten och
// sexkortsrutnätet (2026-10-17, "ser lite AI ut"): ETT rutnät, vita kort med
// tunn kant, och i varje stor ruta ett utsnitt som ser ut som appen gör i dag
// (konton, statusetiketter, momsrutor, lönebesked) i stället för gråa streck.
// Färg bara där appen själv har färg: grönt för klart, gult för ditt val.
// Siffrorna hänger ihop: 32 000 kr i lön ger 7 040 kr i skatt (tabell 33),
// momsen 59 125 − 9 199 = 49 926. Inga kontonummer (2026-11-21): rutnätet
// står under "Byggt för dig som inte är ekonom".
// 2026-11-29: samma stil som nya hjälten. Korten har en mjuk grå yta utan
// kant, utsnitten är vita kort som svävar, och varje rubrik har en vit
// ikonbricka med svart ikon (vit ikon på mörk bricka i mörkt läge).
// Varje kort har en egen liten animation när det kommer in i bild (Bokix
// väljer svaret på kvittot, fakturan blir betald, momsen räknas upp,
// lönebeskedet fylls i, staplarna växer). Klick på ett kort fäller ut en
// kort förklaring. Allt står still vid
// minskad rörelse.

const CSS = `
  .fg { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; max-width: 1180px; margin: 0 auto; text-align: left; }
  .fg-tile { grid-column: span 6; background: #f4f6f3; border: 1px solid transparent; border-radius: 26px; overflow: hidden; display: flex; flex-direction: column; transition: transform 0.3s ease, box-shadow 0.3s ease; }
  .fg-tile:hover { transform: translateY(-3px); box-shadow: 0 26px 50px -34px rgba(15, 30, 20, 0.4); }
  html[data-theme="dark"] #lp-root .fg-tile { background: #16241a; border-color: rgba(255,255,255,0.05); }
  .fg-ico { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; margin-bottom: 16px; color: #111a14; background: #ffffff;
    border: 1px solid rgba(17, 26, 20, 0.07); box-shadow: 0 10px 22px -14px rgba(10, 30, 20, 0.4); }
  html[data-theme="dark"] #lp-root .fg-ico { color: #f3f6f2; background: #1f3226; border-color: rgba(255,255,255,0.1); box-shadow: none; }
  .fg-small .fg-ico { width: 34px; height: 34px; border-radius: 10px; margin-bottom: 12px; }
  .fg-w7 { grid-column: span 7; } .fg-w5 { grid-column: span 5; } .fg-w3 { grid-column: span 3; }
  .fg-text { padding: 28px 30px 0; }
  .fg-title { font-size: 20px; font-weight: 700; color: var(--mkt-ink); letter-spacing: -0.01em; margin: 0 0 6px; }
  .fg-desc { font-size: 15px; color: var(--mkt-muted); line-height: 1.55; margin: 0; max-width: 46ch; }
  .fg-art { margin-top: auto; padding: 24px 30px 30px; }
  .fg-small .fg-text { padding: 22px 22px 0; }
  .fg-small .fg-title { font-size: 16.5px; }
  .fg-small .fg-desc { font-size: 14px; }
  .fg-small .fg-art { padding: 18px 22px 22px; }

  /* Utsnitten: samma uttryck som appen, vita rader på en ljus platta som
     sticker upp ur kortets underkant. */
  .fg-plate { background: var(--mkt-card-bg); border: 1px solid rgba(17, 26, 20, 0.06); border-radius: 18px; padding: 16px;
    box-shadow: 0 24px 44px -30px rgba(15, 30, 20, 0.45), 0 2px 6px -3px rgba(15, 30, 20, 0.08); }
  html[data-theme="dark"] #lp-root .fg-plate { background: #1b2c20; border-color: rgba(255,255,255,0.07); box-shadow: 0 24px 44px -30px rgba(0,0,0,0.8); }
  .fg-plate .fg-row, .fg-plate .fg-ask, .fg-plate .fg-slip { background: transparent; }
  .fg-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 10px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-border-soft); border-radius: 10px; padding: 10px 12px; margin-bottom: 8px; }
  .fg-row:last-child { margin-bottom: 0; }
  .fg-row-main { min-width: 0; }
  .fg-row-title { font-size: 13.5px; font-weight: 700; color: var(--mkt-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .fg-row-sub { font-size: 12px; color: var(--mkt-muted); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .fg-num { font-variant-numeric: tabular-nums; font-weight: 700; color: var(--mkt-ink); font-size: 13.5px; white-space: nowrap; }
  .fg-pill { display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; white-space: nowrap; }
  .fg-ok { background: var(--mkt-accent-green-soft); color: var(--mkt-accent-green-fg); }
  .fg-wait { background: #fbefd5; color: #8a5300; }
  html[data-theme="dark"] #lp-root .fg-wait { background: rgba(245, 158, 11, 0.18); color: #f0b429; }
  .fg-right { display: flex; align-items: center; gap: 10px; }

  .fg-paper { background: #fff; color: #1c2420; border-radius: 14px; box-shadow: 0 -1px 0 rgba(0,0,0,0.04), 0 18px 40px -22px rgba(15, 23, 42, 0.45); padding: 16px 18px 6px; max-width: 360px; margin: 0 auto; font-size: 12px; }
  .fg-paper-head { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px; }
  .fg-logo { width: 26px; height: 26px; border-radius: 7px; background: #0b6329; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 13px; }
  .fg-paper-row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #eee; }
  .fg-paper-total { display: flex; justify-content: space-between; align-items: center; padding: 10px 0 12px; font-weight: 800; font-size: 14px; }
  .fg-paper-sub { color: #6b7280; }
  /* Mörkt läge: fakturan i kortets egna mörka färger i stället för ett lysande vitt papper. */
  html[data-theme="dark"] #lp-root .fg-paper { background: #1d2f23; color: #eef3ea; border: 1px solid rgba(255,255,255,0.08); box-shadow: 0 18px 40px -22px rgba(0, 0, 0, 0.7); }
  html[data-theme="dark"] #lp-root .fg-paper-row { border-color: rgba(255,255,255,0.08); }
  html[data-theme="dark"] #lp-root .fg-paper-sub { color: #a9baa9; }
  html[data-theme="dark"] #lp-root .fg-logo { background: #2f9e4f; }
  html[data-theme="dark"] #lp-root .fg-paybtn { background: #f3f6f2; color: #111a14; }
  .fg-paybtn { display: inline-flex; align-items: center; justify-content: center; width: 100%; padding: 8px; border-radius: 8px; background: #111a14; color: #fff; font-weight: 700; font-size: 12px; margin-bottom: 12px; }

  .fg-box { display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 9px 12px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-border-soft); border-radius: 10px; margin-bottom: 6px; font-size: 13px; color: var(--mkt-ink); }
  .fg-box b { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; color: var(--mkt-muted); font-weight: 700; }
  .fg-box.sum { border-color: var(--mkt-accent-green-fg); }
  .fg-file { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; color: var(--mkt-ink); background: var(--mkt-card-bg); border: 1px solid var(--mkt-border-soft); border-radius: 9px; padding: 7px 11px; }
  .fg-file i { font-style: normal; font-size: 10px; font-weight: 800; color: var(--mkt-accent-green-fg); border: 1px solid currentColor; border-radius: 4px; padding: 1px 4px; }

  .fg-slip { display: grid; gap: 10px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-border-soft); border-radius: 12px; padding: 14px 16px; }
  .fg-slip-line { display: flex; justify-content: space-between; font-size: 13px; color: var(--mkt-ink-soft); }
  .fg-slip-line.total { border-top: 1px solid var(--mkt-border-soft); padding-top: 10px; font-weight: 800; color: var(--mkt-ink); font-size: 14.5px; }
  .fg-tags { display: flex; gap: 6px; flex-wrap: wrap; }

  .fg-mini { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; color: var(--mkt-ink); background: var(--mkt-card-bg); border: 1px solid rgba(17, 26, 20, 0.06); border-radius: 12px; padding: 11px 12px;
    box-shadow: 0 16px 30px -22px rgba(15, 30, 20, 0.45); }
  html[data-theme="dark"] #lp-root .fg-mini { background: #1b2c20; border-color: rgba(255,255,255,0.07); box-shadow: none; }
  .fg-mini-head { display: flex; justify-content: space-between; gap: 8px; }
  .fg-mini-head span:first-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .fg-bar { height: 6px; border-radius: 6px; background: var(--mkt-border-soft); overflow: hidden; margin-top: 7px; }
  .fg-bar span { display: block; height: 100%; border-radius: 6px; background: var(--mkt-accent-green-fg); }
  .fg-bars { display: flex; align-items: flex-end; gap: 5px; height: 38px; }
  .fg-bars span { flex: 1; border-radius: 4px 4px 0 0; background: var(--mkt-accent-green-fg); opacity: 0.85; }

  /* Bokix frågar (Bokföring): ett kvitto från en ny butik och svarsknappar. */
  .fg-ask { background: var(--mkt-card-bg); border: 1px solid var(--mkt-border-soft); border-radius: 12px; padding: 14px; margin-top: 8px; }
  .fg-ask-q { display: flex; align-items: center; gap: 9px; font-size: 14px; font-weight: 700; color: var(--mkt-ink); }
  .fg-ask-dot { width: 22px; height: 22px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; background: #fbefd5; color: #8a5300; font-size: 13px; font-weight: 800; }
  html[data-theme="dark"] #lp-root .fg-ask-dot { background: rgba(245, 158, 11, 0.18); color: #f0b429; }
  .fg-ask-sub { font-size: 12.5px; color: var(--mkt-muted); margin: 4px 0 12px 31px; }
  .fg-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-left: 31px; }
  .fg-chip { font-size: 12.5px; font-weight: 600; padding: 6px 11px; border-radius: 999px; border: 1px solid var(--mkt-border-soft); color: var(--mkt-ink); background: var(--mkt-card-bg); }
  .fg-chip.on { border-color: var(--mkt-accent-green-fg); background: var(--mkt-accent-green-soft); color: var(--mkt-accent-green-fg); }
  .fg-note { display: flex; align-items: center; gap: 7px; margin-top: 12px; font-size: 12.5px; font-weight: 600; color: var(--mkt-accent-green-fg); }
  .fg-big { font-size: 34px; font-weight: 800; letter-spacing: -0.02em; color: var(--mkt-ink); font-variant-numeric: tabular-nums; line-height: 1.1; }
  .fg-big-sub { font-size: 13px; color: var(--mkt-muted); margin: 6px 0 14px; }

  /* Klickbart kort: plus uppe till höger, utfällbar förklaring nertill. */
  .fg-tile { position: relative; cursor: pointer; }
  .fg-tile:focus-visible { outline: 2px solid var(--mkt-accent-green-fg); outline-offset: 3px; }
  .fg-plus { position: absolute; top: 22px; right: 22px; width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center;
    color: var(--mkt-ink); background: var(--mkt-card-bg); border: 1px solid rgba(17, 26, 20, 0.08); transition: transform 0.35s cubic-bezier(.2,.8,.2,1), background 0.2s; z-index: 3; }
  html[data-theme="dark"] #lp-root .fg-plus { background: #1f3226; border-color: rgba(255,255,255,0.1); }
  .fg-tile:hover .fg-plus { background: var(--mkt-ink); color: var(--mkt-card-bg); }
  .fg-tile.open .fg-plus { transform: rotate(45deg); background: var(--mkt-ink); color: var(--mkt-card-bg); }
  .fg-more { position: absolute; left: 12px; right: 12px; bottom: 12px; z-index: 2; padding: 18px 20px; border-radius: 18px;
    background: var(--mkt-card-bg); border: 1px solid rgba(17, 26, 20, 0.08); box-shadow: 0 24px 50px -24px rgba(15, 30, 20, 0.45);
    font-size: 14.5px; line-height: 1.6; color: var(--mkt-ink-soft);
    opacity: 0; transform: translateY(14px); pointer-events: none; transition: opacity 0.3s ease, transform 0.35s cubic-bezier(.2,.8,.2,1); }
  html[data-theme="dark"] #lp-root .fg-more { background: #1f3226; border-color: rgba(255,255,255,0.1); box-shadow: 0 24px 50px -24px rgba(0,0,0,0.8); }
  .fg-tile.open .fg-more { opacity: 1; transform: none; pointer-events: auto; }
  .fg-more a { display: inline-flex; align-items: center; gap: 5px; margin-top: 8px; font-weight: 700; font-size: 13.5px; color: var(--mkt-accent-green-fg); text-decoration: none; }
  .fg-small .fg-more { font-size: 13px; padding: 14px 15px; left: 8px; right: 8px; bottom: 8px; }
  .fg-small .fg-plus { top: 16px; right: 16px; width: 28px; height: 28px; }

  /* Animationer när kortet kommer in i bild (Reveal sätter .lp-in). */
  .fg-chip.pick { transition: background 0.3s, border-color 0.3s, color 0.3s; }
  .fg-tile.lp-in .fg-chip.pick { animation: fgPick 0.4s ease 1.4s both; }
  .fg-tile.lp-in .fg-pop { animation: fgPop 0.5s cubic-bezier(.2,1.4,.4,1) both; animation-delay: var(--d, 0.9s); }
  .fg-tile.lp-in .fg-line { animation: fgLine 0.5s ease both; animation-delay: var(--d, 0.3s); }
  .fg-tile.lp-in .fg-bar span { animation: fgGrow 1.2s cubic-bezier(.2,.8,.2,1) 0.5s both; }
  .fg-tile.lp-in .fg-bars span { transform-origin: bottom; animation: fgRise 0.8s cubic-bezier(.2,.8,.2,1) both; }
  .fg-tile.lp-in .fg-paybtn { animation: fgPay 0.6s ease 0.6s both; }
  @keyframes fgPick { from { background: var(--mkt-card-bg); border-color: var(--mkt-border-soft); color: var(--mkt-ink); } to { border-color: var(--mkt-accent-green-fg); background: var(--mkt-accent-green-soft); color: var(--mkt-accent-green-fg); } }
  @keyframes fgPop { 0% { opacity: 0; transform: scale(0.6); } 100% { opacity: 1; transform: scale(1); } }
  @keyframes fgLine { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  @keyframes fgGrow { from { width: 0; } }
  @keyframes fgRise { from { transform: scaleY(0); } to { transform: scaleY(1); } }
  @keyframes fgPay { 0% { filter: brightness(1); } 50% { filter: brightness(1.35); } 100% { filter: brightness(1); } }
  @media (prefers-reduced-motion: reduce) {
    .fg-tile.lp-in .fg-chip.pick, .fg-tile.lp-in .fg-pop, .fg-tile.lp-in .fg-line, .fg-tile.lp-in .fg-bar span, .fg-tile.lp-in .fg-bars span, .fg-tile.lp-in .fg-paybtn { animation: none; }
    .fg-chip.pick { border-color: var(--mkt-accent-green-fg); background: var(--mkt-accent-green-soft); color: var(--mkt-accent-green-fg); }
  }

  @media (max-width: 900px) {
    .fg-w7, .fg-w5, .fg-tile { grid-column: span 12; }
    .fg-w3 { grid-column: span 6; }
  }
  @media (max-width: 560px) {
    .fg { gap: 12px; }
    .fg-text { padding: 22px 20px 0; }
    .fg-art { padding: 20px 16px 0; }
    .fg-title { font-size: 18.5px; }
    .fg-desc { font-size: 14.5px; }
    .fg-w3 { grid-column: span 6; }
    .fg-small .fg-text { padding: 18px 16px 0; }
    .fg-small .fg-title { font-size: 15.5px; }
    .fg-small .fg-desc { font-size: 13px; }
    .fg-small .fg-art { padding: 14px 14px 16px; }
    .fg-mini { flex-direction: column; align-items: flex-start; gap: 6px; }
    .fg-mini-head { flex-direction: column; gap: 2px; }
    .fg-row { grid-template-columns: minmax(0, 1fr); gap: 6px; }
    .fg-row-title, .fg-row-sub { white-space: normal; }
    .fg-right { justify-content: space-between; }
  }
`;

function Tile({ size, title, desc, children, delay, icon: Icon, more }) {
  const small = size === 'w3';
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen(o => !o);
  return (
    <Reveal
      delay={delay}
      className={`fg-tile fg-${size}${small ? ' fg-small' : ''}${open ? ' open' : ''}`}
      role="button"
      tabIndex={0}
      aria-expanded={open}
      onClick={toggle}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }}
    >
      <span className="fg-plus" aria-hidden="true"><Plus size={small ? 14 : 16} /></span>
      <div className="fg-text">
        {Icon && <span className="fg-ico" aria-hidden="true"><Icon size={small ? 17 : 19} /></span>}
        <h3 className="fg-title">{title}</h3>
        <p className="fg-desc">{desc}</p>
      </div>
      <div className="fg-art" aria-hidden="true">{children}</div>
      {more && (
        <div className="fg-more" aria-hidden={!open}>
          {more}
        </div>
      )}
    </Reveal>
  );
}

// Räknar upp till beloppet när det kommer in i bild (svensk tusenavgränsning).
function CountUp({ to, suffix = '' }) {
  const ref = useRef(null);
  const fmt = (v) => `${v.toLocaleString('sv-SE')}${suffix}`;
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined' || !('IntersectionObserver' in window)) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    el.textContent = fmt(0);
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / 1400);
        el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - t, 3))));
        if (t < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); el.textContent = fmt(to); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to, suffix]);
  return <span ref={ref}>{fmt(to)}</span>;
}

const Row = ({ title, sub, amount, pill, wait }) => (
  <div className="fg-row">
    <div className="fg-row-main">
      <div className="fg-row-title">{title}</div>
      <div className="fg-row-sub">{sub}</div>
    </div>
    <div className="fg-right">
      <span className="fg-num">{amount}</span>
      <span className={`fg-pill fg-pop ${wait ? 'fg-wait' : 'fg-ok'}`} style={{ '--d': '0.5s' }}>{pill}</span>
    </div>
  </div>
);

/** `items` från content/marketing/landing.js (features.items), i ordning:
 * bokföring, fakturor, moms, lön, offerter, projekt, lager, rapporter. */
export default function LandingFeatureGrid({ items }) {
  const [bok, fak, moms, lon, off, proj, lager, rap] = items;
  return (
    <>
      <style>{CSS}</style>
      <div className="fg">
        <Tile size="w7" title={bok.title} desc={bok.desc} icon={Receipt} delay={0} more="Fota kvittot eller ladda upp det. Bokix läser av datum, belopp och moms. Känner Bokix igen butiken föreslås samma sak som förra gången, annars frågar Bokix. Kvittot sparas i sju år.">
          <div className="fg-plate">
            <Row title="Kvitto · Kontorsbutiken" sub="Kontorsmaterial, som förra gången" amount="712 kr" pill="Klart" />
            <div className="fg-ask">
              <div className="fg-ask-q"><span className="fg-ask-dot">?</span>Kvitto från Kaffebaren, 80 kr. Vad var det?</div>
              <div className="fg-ask-sub">Ny butik, så Bokix frågar i stället för att gissa.</div>
              <div className="fg-chips">
                <span className="fg-chip pick">Fika med kund</span>
                <span className="fg-chip">Personalfika</span>
                <span className="fg-chip">Privat</span>
              </div>
            </div>
          </div>
        </Tile>

        <Tile size="w5" title={fak.title} desc={fak.desc} icon={FileText} delay={80} more="Fakturan skickas från din egen Gmail eller annan e-post. Kunden kan betala med kort, och när betalningen kommer in bokförs den av sig själv. Påminnelser och kreditfakturor finns också.">
          <div className="fg-paper">
            <div className="fg-paper-head">
              <div style={{ display: 'flex', gap: '9px', alignItems: 'center' }}>
                <span className="fg-logo">D</span>
                <div><div style={{ fontWeight: 800 }}>Ditt Företag AB</div><div className="fg-paper-sub">Faktura 1042</div></div>
              </div>
              <span className="fg-pill fg-ok fg-pop" style={{ '--d': '1.2s' }}>Betald</span>
            </div>
            <div className="fg-paper-row"><span>Konsulttimmar, 20 h</span><span>14 800,00</span></div>
            <div className="fg-paper-row"><span>Moms 25 %</span><span>3 700,00</span></div>
            <div className="fg-paper-total"><span>Att betala</span><span>18 500,00 kr</span></div>
            <div className="fg-paybtn">Betalt med kort</div>
            <div className="fg-note" style={{ margin: '0 0 10px' }}>✓ Bokförd av sig själv</div>
          </div>
        </Tile>

        <Tile size="w5" title={moms.title} desc={moms.desc} icon={Percent} delay={0} more="Momsrutorna fylls i ur bokföringen och filen laddar du upp hos Skatteverket. Vid årets slut tar Bokix fram bokslut, inkomstdeklaration och årsredovisning på samma sätt.">
          <div className="fg-plate">
            <div className="fg-big-sub" style={{ margin: '0 0 4px' }}>Moms att betala, juli–september</div>
            <div className="fg-big"><CountUp to={49926} suffix=" kr" /></div>
            <div className="fg-big-sub">Räknat ur allt du bokfört under kvartalet.</div>
            <div className="fg-file fg-pop" style={{ '--d': '1.6s' }}><i>FIL</i> Klar att lämna in</div>
          </div>
        </Tile>

        <Tile size="w7" title={lon.title} desc={lon.desc} icon={Wallet} delay={80} more="Skatten räknas med Skatteverkets tabeller, och semestersaldot följer med på lönebeskedet. Du får lönebesked som PDF, arbetsgivardeklarationen som fil och en betalfil till banken.">
          <div className="fg-plate">
            <div className="fg-slip">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 700, fontSize: '13.5px', color: 'var(--mkt-ink)' }}>Lönebesked · Johanna Exempel</span>
                <span className="fg-pill fg-ok fg-pop" style={{ '--d': '1.3s' }}>Klar</span>
              </div>
              <div className="fg-slip-line fg-line" style={{ '--d': '0.3s' }}><span>Bruttolön</span><span className="fg-num">32 000,00</span></div>
              <div className="fg-slip-line fg-line" style={{ '--d': '0.55s' }}><span>Skatt</span><span className="fg-num">−7 040,00</span></div>
              <div className="fg-slip-line total fg-line" style={{ '--d': '0.8s' }}><span>Utbetalas</span><span className="fg-num">24 960,00</span></div>
              <div className="fg-tags">
                <span className="fg-file" style={{ margin: 0 }}><i>PDF</i> Lönebesked</span>
                <span className="fg-file" style={{ margin: 0 }}><i>FIL</i> Till Skatteverket</span>
                <span className="fg-file" style={{ margin: 0 }}><i>FIL</i> Till banken</span>
              </div>
            </div>
          </div>
        </Tile>

        <Tile size="w3" title={off.title} desc={off.desc} icon={FileCheck} delay={0} more="Skicka offerten från Bokix. När kunden har accepterat gör du om den till en faktura med ett klick.">
          <div className="fg-mini"><span>Offert O-1042</span><span className="fg-pill fg-ok fg-pop" style={{ '--d': '0.9s' }}>Accepterad</span></div>
        </Tile>
        <Tile size="w3" title={proj.title} desc={proj.desc} icon={Briefcase} delay={60} more="Koppla intäkter, kostnader och tid till ett projekt och se vad varje uppdrag ger.">
          <div className="fg-mini" style={{ display: 'block' }}>
            <div className="fg-mini-head"><span>Villa Ekhagen</span><span className="fg-num" style={{ fontSize: '12.5px' }}>+42 800</span></div>
            <div className="fg-bar"><span style={{ width: '68%' }} /></div>
          </div>
        </Tile>
        <Tile size="w3" title={lager.title} desc={lager.desc} icon={Package} delay={120} more="Antal och värde per vara och en lista till inventeringen. Lager ingår i Handel.">
          <div className="fg-mini" style={{ display: 'block' }}>
            <div className="fg-mini-head"><span>Kaffebönor 1 kg</span><span className="fg-num" style={{ fontSize: '12.5px' }}>18 st</span></div>
            <div className="fg-bar"><span style={{ width: '36%' }} /></div>
          </div>
        </Tile>
        <Tile size="w3" title={rap.title} desc={rap.desc} icon={BarChart3} delay={180} more="Resultat- och balansräkning, huvudbok och nyckeltal för valfri period, som PDF när du vill.">
          <div className="fg-mini" style={{ display: 'block' }}>
            <div className="fg-bars">{[42, 55, 48, 66, 61, 82].map((h, i) => <span key={i} style={{ height: `${h}%`, animationDelay: `${0.4 + i * 0.1}s` }} />)}</div>
          </div>
        </Tile>
      </div>
    </>
  );
}

// ── Bolagsformerna: fem kort i samma stil som rutnätet ovan ─────────────
// Ersätter den rullande raden med färgade prickar. Varje kort säger vad
// Bokix tar fram just för den bolagsformen. Kort med egen sida är länkar.
const ORG_CSS = `
  .og { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; max-width: 1180px; margin: 0 auto; text-align: left; }
  .og-card { display: flex; flex-direction: column; gap: 10px; padding: 20px 20px 18px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); border-radius: 18px; text-decoration: none; color: inherit; transition: transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease; }
  a.og-card:hover { transform: translateY(-2px); box-shadow: 0 22px 44px -30px rgba(15, 23, 42, 0.35); border-color: var(--mkt-accent-green-fg); }
  .og-name { font-size: 16.5px; font-weight: 700; color: var(--mkt-ink); line-height: 1.3; }
  .og-docs { display: flex; flex-wrap: wrap; gap: 6px; }
  .og-doc { font-size: 12px; font-weight: 700; color: var(--mkt-ink-soft); background: var(--mkt-ivory); border: 1px solid var(--mkt-border-soft); border-radius: 7px; padding: 3px 8px; white-space: nowrap; }
  .og-more { margin-top: auto; padding-top: 6px; font-size: 13px; font-weight: 700; color: var(--mkt-accent-green-fg); }
  @media (max-width: 1000px) { .og { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 560px) {
    .og { grid-template-columns: 1fr; gap: 10px; }
    .og-card { flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; padding: 16px 18px; }
    .og-name { width: 100%; }
    .og-more { margin: 0; padding: 0; }
  }
`;

export const ORG_TYPE_CARDS = [
  { name: 'Enskild firma', docs: ['NE-bilaga', 'Egenavgifter'] },
  { name: 'Aktiebolag (AB)', docs: ['INK2', 'Årsredovisning K2'] },
  { name: 'Handelsbolag / KB', docs: ['INK4', 'Bilaga per delägare'] },
  { name: 'Ekonomisk förening', docs: ['INK2', 'Årsredovisning'] },
  { name: 'Ideell förening / stiftelse', docs: ['INK3', 'Årsbokslut'] },
];

export function OrgTypeCards({ links = {}, moreLabel = 'Läs mer' }) {
  return (
    <>
      <style>{ORG_CSS}</style>
      <div className="og">
        {ORG_TYPE_CARDS.map((card, i) => {
          const body = (
            <>
              <span className="og-name">{card.name}</span>
              <span className="og-docs">{card.docs.map(doc => <span key={doc} className="og-doc">{doc}</span>)}</span>
              {links[card.name] && <span className="og-more">{moreLabel} →</span>}
            </>
          );
          return (
            <Reveal key={card.name} delay={i * 60} style={{ display: 'flex' }}>
              {links[card.name]
                ? <Link to={links[card.name]} className="og-card" style={{ flex: 1 }}>{body}</Link>
                : <div className="og-card" style={{ flex: 1 }}>{body}</div>}
            </Reveal>
          );
        })}
      </div>
    </>
  );
}
