import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Reveal } from './MarketingLayout';
import { InvoicePaper, InvoiceForm } from './InvoiceDemo';
// Samma ikoner som appens sidomeny (App.jsx), så startsidan och appen ser likadana ut.
import {
  BookOpen, Briefcase, Package, ClipboardList, Landmark, ArrowRight, Check, Send, CreditCard, Lock, Server, Fingerprint, Database,
  NavCustomerInvoicesIcon, NavSupplierInvoicesIcon, NavTaxesIcon, NavPayrollIcon, NavQuotesIcon, NavReportsIcon,
  NavUnderlagIcon, Mail, Paperclip, Search, Download, AlarmClock, Percent, FileCheck, ClipboardCheck,
} from '../icons';
import type { IconProps } from '../icons';

// ── Startsidans funktioner: ikonrad + visning (2026-11-29) ──────────────
// Det första man ser efter hjälten. En rad med åtta ikonbrickor i hjältens
// stil (vit bricka, svart ikon, gungar sakta) fungerar som flikar. Under
// raden står en stor yta: rubrik, en mening och tre korta punkter till
// vänster, och till höger ett appfönster där en liten händelse spelas upp
// steg för steg (kvittot läses av, fakturan skickas och betalas, momsrutorna
// fylls i, lönekörningen bockas av, offerten blir faktura osv.).
// Raden bläddrar själv framåt var sjunde sekund (tunt streck under varje
// bricka, det valda fylls) tills besökaren klickar själv; den står still när
// musen är över ytan, när ytan inte syns och vid minskad rörelse.
// Utsnitten ser ut som appen gör i dag. Färg bara där appen själv har färg:
// grönt för klart, gult för ditt val. Siffrorna hänger ihop: 32 000 kr i lön
// ger 7 040 kr i skatt (tabell 33); momsen 236 500 × 25 % = 59 125,
// 59 125 − 9 199 = 49 926; projektet 96 000 − 53 200 = 42 800.

const AUTO_MS = 7000;

const CSS = `
  .fx { max-width: 1180px; margin: 0 auto; text-align: left; }

  /* Ikonraden */
  .fx-tabs { display: flex; gap: 2px; margin: 0 auto 26px; padding: 14px 4px 4px; overflow-x: auto; scrollbar-width: none; }
  .fx-tabs::-webkit-scrollbar { display: none; }
  .fx-tab:first-child { margin-left: auto; } .fx-tab:last-child { margin-right: auto; }
  .fx-tab { position: relative; display: flex; flex-direction: column; align-items: center; gap: 10px; flex: 0 0 auto; min-width: 70px; padding: 0 9px 14px;
    background: none; border: 0; cursor: pointer; font-family: inherit; color: var(--mkt-muted); }
  .fx-tab:focus-visible { outline: none; }
  .fx-tab:focus-visible .fx-ico { outline: 2px solid var(--mkt-accent-green-fg); outline-offset: 3px; }
  .fx-ico { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 16px; color: #111a14; background: #ffffff;
    border: 1px solid rgba(17, 26, 20, 0.08); box-shadow: 0 14px 28px -16px rgba(10, 30, 20, 0.35);
    transform: rotate(var(--r)); animation: fxBob var(--d) ease-in-out infinite; animation-delay: var(--dl);
    transition: background 0.25s ease, color 0.25s ease, box-shadow 0.25s ease; }
  html[data-theme="dark"] #lp-root .fx-ico { color: #f3f6f2; background: #1a2a1f; border-color: rgba(255, 255, 255, 0.1); box-shadow: 0 14px 28px -16px rgba(0, 0, 0, 0.8); }
  .fx-tab:hover .fx-ico { box-shadow: 0 20px 34px -16px rgba(10, 30, 20, 0.45); }
  .fx-tab.on .fx-ico { background: #111a14; color: #ffffff; animation: fxLift 0.45s cubic-bezier(.2,1.4,.4,1) both; box-shadow: 0 22px 36px -16px rgba(10, 30, 20, 0.55); }
  html[data-theme="dark"] #lp-root .fx-tab.on .fx-ico { background: #f3f6f2; color: #111a14; }
  .fx-label { font-size: 13px; font-weight: 600; line-height: 1.25; text-align: center; white-space: nowrap; transition: color 0.2s ease; }
  .fx-tab:hover .fx-label, .fx-tab.on .fx-label { color: var(--mkt-ink); }
  .fx-prog { position: absolute; left: 9px; right: 9px; bottom: 0; height: 2px; border-radius: 2px; background: var(--mkt-border-soft); overflow: hidden; }
  .fx-prog span { display: block; height: 100%; width: 100%; border-radius: 2px; background: var(--mkt-ink); transform-origin: left; transform: scaleX(0); }
  .fx.auto .fx-tab.on .fx-prog span { animation: fxProg ${AUTO_MS}ms linear both; }
  .fx.auto.paused .fx-tab.on .fx-prog span { animation-play-state: paused; }
  @media (hover: hover) { .fx.auto:hover .fx-tab.on .fx-prog span { animation-play-state: paused; } }
  .fx:not(.auto) .fx-tab.on .fx-prog span { transform: scaleX(1); }

  /* Fyra områden: bredare flikar, delarna som små knappar under (2026-11-30). */
  .fx-tabs { gap: 28px; }
  .fx-tab { min-width: 120px; padding-left: 14px; padding-right: 14px; }
  .fx-label { font-size: 15px; }
  .fx-prog { left: 14px; right: 14px; }
  .fx-subs { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin: -8px auto 26px; }
  .fx-sub { padding: 7px 14px; border-radius: 999px; font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; color: var(--mkt-muted); background: transparent; border: 1px solid var(--mkt-card-border); transition: color .2s, background .2s, border-color .2s; }
  .fx-sub:hover { color: var(--mkt-ink); border-color: var(--mkt-ink-soft); }
  .fx-sub.on { color: var(--mkt-ink); background: var(--mkt-card-bg); border-color: var(--mkt-ink); }
  .fx-sub:focus-visible { outline: 2px solid var(--mkt-accent-green-fg); outline-offset: 2px; }
  @media (max-width: 640px) { .fx-tabs { gap: 4px; } .fx-tab { min-width: 84px; padding-left: 6px; padding-right: 6px; } .fx-label { font-size: 13px; white-space: normal; } .fx-subs { justify-content: flex-start; margin-top: -4px; } }

  @keyframes fxBob {
    0%, 100% { transform: translate(0, 0) rotate(var(--r)); }
    33% { transform: translate(3px, -6px) rotate(calc(var(--r) * -0.6)); }
    66% { transform: translate(-3px, -3px) rotate(calc(var(--r) * 0.4)); }
  }
  @keyframes fxLift { 0% { transform: translateY(0) scale(1); } 60% { transform: translateY(-8px) scale(1.1); } 100% { transform: translateY(-6px) scale(1.06); } }
  @keyframes fxProg { from { transform: scaleX(0); } to { transform: scaleX(1); } }

  /* Tonade kanter när raden rullar i sidled */
  .fx-tabs-wrap { position: relative; }
  .fx-tabs-wrap.fl .fx-tabs { -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 56px); mask-image: linear-gradient(90deg, transparent 0, #000 56px); }
  .fx-tabs-wrap.fr .fx-tabs { -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 56px), transparent 100%); mask-image: linear-gradient(90deg, #000 calc(100% - 56px), transparent 100%); }
  .fx-tabs-wrap.fl.fr .fx-tabs { -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 56px, #000 calc(100% - 56px), transparent 100%); mask-image: linear-gradient(90deg, transparent 0, #000 56px, #000 calc(100% - 56px), transparent 100%); }
  /* Visningen */
  .fx-stage { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 48px; align-items: center; min-height: 460px;
    border-radius: 28px; padding: 48px 52px; overflow: hidden; position: relative;
    /* Mjuk grön yta, samma som /funktioner (2026-11-30). */
    background: radial-gradient(60% 70% at 15% 15%, rgba(255,255,255,0.7), transparent 70%), radial-gradient(55% 60% at 88% 90%, rgba(183,228,199,0.85), transparent 70%), linear-gradient(140deg, #e9f5ec 0%, #d8eedf 55%, #c9e7d3 100%); }
  html[data-theme="dark"] #lp-root .fx-stage { background: radial-gradient(60% 70% at 15% 15%, rgba(110,231,160,0.08), transparent 70%), radial-gradient(55% 60% at 88% 90%, rgba(63,191,108,0.14), transparent 70%), linear-gradient(140deg, #14261a 0%, #17301f 55%, #1a3824 100%); border: 1px solid rgba(255,255,255,0.05); }
  /* Svagt prickmönster bakom fönstret, samma som hjälten. */
  .fx-stage::before { content: ''; position: absolute; top: 0; right: 0; bottom: 0; width: 62%; pointer-events: none; opacity: 0.5;
    background-image: radial-gradient(circle, rgba(17,26,20,0.16) 1.4px, transparent 1.8px); background-size: 24px 24px;
    -webkit-mask-image: radial-gradient(ellipse 70% 70% at 60% 50%, #000 0%, transparent 75%); mask-image: radial-gradient(ellipse 70% 70% at 60% 50%, #000 0%, transparent 75%); }
  html[data-theme="dark"] #lp-root .fx-stage::before { background-image: radial-gradient(circle, rgba(255,255,255,0.12) 1.4px, transparent 1.8px); }
  .fx-copy { position: relative; animation: fxCopyIn 0.5s cubic-bezier(.2,.8,.2,1) both; }
  .fx-kicker { display: inline-grid; place-items: center; width: 44px; height: 44px; border-radius: 13px; margin-bottom: 18px; color: #111a14; background: #ffffff;
    border: 1px solid rgba(17, 26, 20, 0.07); box-shadow: 0 10px 22px -14px rgba(10, 30, 20, 0.4); }
  html[data-theme="dark"] #lp-root .fx-kicker { color: #f3f6f2; background: #1f3226; border-color: rgba(255,255,255,0.1); box-shadow: none; }
  .fx-title { font-size: 30px; font-weight: 700; color: var(--mkt-ink); letter-spacing: -0.02em; line-height: 1.15; margin: 0 0 12px; }
  .fx-desc { font-size: 17px; color: var(--mkt-ink-soft); line-height: 1.55; margin: 0 0 22px; }
  .fx-points { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
  .fx-points li { display: flex; align-items: flex-start; gap: 11px; font-size: 15px; line-height: 1.45; color: var(--mkt-ink-soft); animation: fgLine 0.45s ease both; }
  .fx-points .fx-ck { flex-shrink: 0; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; margin-top: -1px;
    background: var(--mkt-accent-green-soft); color: var(--mkt-accent-green-fg); }
  .fx-note { font-size: 13.5px; color: var(--mkt-muted); margin: 16px 0 0; }
  .fx-link { display: inline-flex; align-items: center; gap: 6px; margin-top: 22px; font-weight: 700; font-size: 14.5px; color: var(--mkt-accent-green-fg); text-decoration: none; }
  .fx-link svg { transition: transform 0.2s ease; }
  .fx-link:hover svg { transform: translateX(3px); }
  .fx-scene { position: relative; animation: fxSceneIn 0.6s cubic-bezier(.2,.8,.2,1) 0.05s both; }
  @keyframes fxCopyIn { from { opacity: 0; transform: translateX(-14px); } to { opacity: 1; transform: none; } }
  @keyframes fxSceneIn { from { opacity: 0; transform: translateY(18px) scale(0.97); } to { opacity: 1; transform: none; } }

  /* ── Appmockupen (efter de nya sidorna i appen) ── */
  .ap-win { position: relative; background: var(--mkt-card-bg); border: 1px solid rgba(17, 26, 20, 0.08); border-radius: 16px; max-width: 560px; margin: 0 auto; overflow: hidden;
    box-shadow: 0 30px 60px -36px rgba(15, 30, 20, 0.5), 0 2px 6px -3px rgba(15, 30, 20, 0.08); font-size: 12px; color: var(--mkt-ink); }
  html[data-theme="dark"] #lp-root .ap-win { background: #17251b; border-color: rgba(255,255,255,0.08); box-shadow: 0 30px 60px -36px rgba(0,0,0,0.85); }
  .ap-win:has(.ap-toast) { padding-bottom: 54px; }
  .ap-search svg { flex-shrink: 0; }
  .ap-head { display: flex; align-items: center; gap: 14px; padding: 0 14px; height: 46px; border-bottom: 1px solid var(--mkt-border-soft); }
  .ap-title { font-size: 13.5px; font-weight: 800; white-space: nowrap; }
  .ap-tabs { display: flex; gap: 12px; align-self: stretch; }
  .ap-tabs span { display: flex; align-items: center; font-size: 11.5px; color: var(--mkt-muted); white-space: nowrap; border-bottom: 2px solid transparent; }
  .ap-tabs span.on { color: var(--mkt-ink); font-weight: 700; border-bottom-color: #0b6329; }
  html[data-theme="dark"] #lp-root .ap-tabs span.on { border-bottom-color: #3fc063; }
  .ap-actions { margin-left: auto; display: flex; gap: 6px; }
  .ap-btn { display: inline-flex; align-items: center; gap: 5px; padding: 6px 10px; border-radius: 7px; background: #0b6329; color: #fff; font-size: 11px; font-weight: 700; white-space: nowrap; }
  .ap-btn.ghost { background: var(--mkt-card-bg); color: var(--mkt-ink); border: 1px solid var(--mkt-border-soft); }
  html[data-theme="dark"] #lp-root .ap-btn { background: #1f8a43; }
  html[data-theme="dark"] #lp-root .ap-btn.ghost { background: transparent; }
  .ap-bar { display: flex; align-items: center; gap: 8px; padding: 9px 14px; border-bottom: 1px solid var(--mkt-border-soft); }
  .ap-search { display: inline-flex; align-items: center; gap: 6px; flex: 1; min-width: 0; max-width: 170px; padding: 6px 10px; border: 1px solid var(--mkt-border-soft); border-radius: 999px; color: var(--mkt-muted); font-size: 11px; white-space: nowrap; overflow: hidden; }
  .ap-seg { display: inline-flex; gap: 2px; padding: 3px; border-radius: 999px; background: var(--mkt-ivory); overflow: hidden; }
  html[data-theme="dark"] #lp-root .ap-seg { background: rgba(255,255,255,0.05); }
  .ap-seg span { display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: 999px; font-size: 10.5px; font-weight: 600; color: var(--mkt-ink-soft); white-space: nowrap; }
  .ap-seg span.on { background: #111a14; color: #fff; }
  html[data-theme="dark"] #lp-root .ap-seg span.on { background: #f3f6f2; color: #111a14; }
  .ap-seg em, .ap-chips em { font-style: normal; font-size: 9.5px; min-width: 15px; height: 15px; padding: 0 4px; border-radius: 999px; display: inline-grid; place-items: center; background: rgba(17,26,20,0.08); }
  .ap-seg span.on em { background: rgba(255,255,255,0.22); }
  html[data-theme="dark"] #lp-root .ap-seg span.on em { background: rgba(0,0,0,0.12); }
  .ap-seg .dot { width: 6px; height: 6px; border-radius: 50%; }
  .dot.y { background: #e8b923; } .dot.r { background: #d93636; } .dot.g { background: #16803a; }
  .ap-chips { display: inline-flex; gap: 4px; overflow: hidden; }
  .ap-chips span { display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: 999px; font-size: 10.5px; font-weight: 700; white-space: nowrap; }
  .ap-chips .all { border: 1.5px solid var(--mkt-ink); }
  .ap-chips .y { background: #f6c945; color: #3a2a00; } .ap-chips .r { background: #d93636; color: #fff; } .ap-chips .g { background: #16803a; color: #fff; }
  .ap-chips .r em, .ap-chips .g em { background: rgba(255,255,255,0.25); }

  .ap-tr { display: flex; align-items: center; gap: 8px; padding: 0 14px; min-height: 38px; border-bottom: 1px solid var(--mkt-border-soft); font-size: 11.5px; }
  .ap-tr:last-child { border-bottom: 0; }
  .ap-th { min-height: 30px; font-size: 9.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--mkt-muted); }
  .ap-tr > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .w0 { flex: 0 0 18px; } .w1 { flex: 1; } .w2 { flex: 2; } .w3 { flex: 3; } .w4 { flex: 4; } .w5 { flex: 5; }
  .ap-tr .r { text-align: right; display: flex; justify-content: flex-end; }
  .ap-tr .b, .ap-tr b { font-weight: 700; }
  .ap-tr small { display: block; font-size: 10px; color: var(--mkt-muted); font-weight: 500; }
  .ap-tr small.dark { color: var(--mkt-ink-soft); font-weight: 600; }
  .ap-tr .date { font-variant-numeric: tabular-nums; letter-spacing: 0.03em; color: var(--mkt-ink-soft); }
  .ap-tr .muted { color: var(--mkt-muted); }
  .ap-tr .pos { color: #16803a; }
  .ap-tr .red { color: #a11d2a; font-weight: 800; }
  html[data-theme="dark"] #lp-root .ap-tr .pos { color: #4fd17a; }
  html[data-theme="dark"] #lp-root .ap-tr .red { color: #ff8a8a; }
  .ap-tr.new { background: color-mix(in srgb, var(--mkt-accent-green-soft) 55%, transparent); }
  .ap-tr.total { background: var(--mkt-ivory); }
  html[data-theme="dark"] #lp-root .ap-tr.total { background: rgba(255,255,255,0.04); }
  .ap-tr.t-y { background: #fcf0c4; } .ap-tr.t-g { background: #c9f5d6; } .ap-tr.t-r { background: #fad6d6; } .ap-tr.t-n { background: #f1f3f2; }
  html[data-theme="dark"] #lp-root .ap-tr.t-y { background: rgba(240, 190, 60, 0.14); }
  html[data-theme="dark"] #lp-root .ap-tr.t-g { background: rgba(60, 200, 110, 0.13); }
  html[data-theme="dark"] #lp-root .ap-tr.t-r { background: rgba(230, 70, 70, 0.15); }
  html[data-theme="dark"] #lp-root .ap-tr.t-n { background: rgba(255,255,255,0.03); }
  .ap-cell { display: inline-flex; align-items: center; gap: 8px; min-width: 0; max-width: 100%; }
  .ap-cell > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .ap-av { flex-shrink: 0; width: 24px; height: 24px; border-radius: 7px; display: grid; place-items: center; font-weight: 800; font-size: 11px; background: var(--mkt-ivory); color: var(--mkt-ink-soft); }
  html[data-theme="dark"] #lp-root .ap-av { background: rgba(255,255,255,0.06); }
  .ap-src { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; font-size: 9.5px; font-weight: 700; padding: 2px 6px; border-radius: 999px; background: var(--mkt-ivory); color: var(--mkt-ink-soft); }
  .pdot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; } .pdot.g { background: #16803a; } .pdot.b { background: #2d9cdb; }

  /* Statusetiketter som i appen */
  .ap-pill { display: inline-flex; align-items: center; justify-content: center; gap: 3px; min-width: 72px; padding: 3px 9px; border-radius: 999px; font-size: 10px; font-weight: 700; white-space: nowrap; }
  .ap-pill.paid { background: #0f6b2f; color: #fff; }
  .ap-pill.unpaid { background: #f6c945; color: #3a2a00; }
  .ap-pill.late { background: #d93636; color: #fff; }
  .ap-pill.draft { background: var(--mkt-card-bg); border: 1px solid var(--mkt-border-soft); color: var(--mkt-ink); }
  .ap-pill.new { background: var(--mkt-card-bg); border: 1px solid #3b6fd8; color: #2a5bc4; }
  html[data-theme="dark"] #lp-root .ap-pill.paid { background: #1f8a43; }
  html[data-theme="dark"] #lp-root .ap-pill.draft, html[data-theme="dark"] #lp-root .ap-pill.new { background: transparent; }
  html[data-theme="dark"] #lp-root .ap-pill.new { color: #8fb2ff; border-color: #6d93ea; }
  .ap-tag { display: inline-flex; align-items: center; padding: 2px 7px; border-radius: 5px; font-size: 10px; font-weight: 700; white-space: nowrap; }
  .ap-tag.ok { background: #dff3dc; color: #1d5c2a; }
  .ap-tag.warn { background: #fbe9d6; color: #7a4a12; }
  html[data-theme="dark"] #lp-root .ap-tag.ok { background: rgba(80, 200, 110, 0.16); color: #7fdc9b; }
  html[data-theme="dark"] #lp-root .ap-tag.warn { background: rgba(245, 158, 11, 0.16); color: #f0b429; }
  .ap-link { color: #16803a; font-weight: 700; font-size: 11px; }
  .ap-swap { display: inline-grid; justify-items: end; }
  .ap-swap > * { grid-area: 1 / 1; }

  .ap-foot { display: flex; justify-content: space-between; gap: 10px; padding: 9px 14px; font-size: 11px; color: var(--mkt-muted); background: var(--mkt-ivory); border-top: 1px solid var(--mkt-border-soft); }
  .ap-foot b { color: var(--mkt-ink); }
  html[data-theme="dark"] #lp-root .ap-foot { background: rgba(255,255,255,0.03); }
  .ap-toast { position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); display: inline-flex; align-items: center; gap: 7px; padding: 8px 13px; border-radius: 10px; background: #111a14; color: #fff; font-size: 11.5px; font-weight: 600; white-space: nowrap; box-shadow: 0 16px 30px -14px rgba(0,0,0,0.5); }
  html[data-theme="dark"] #lp-root .ap-toast { background: #f3f6f2; color: #111a14; }
  :is(.fx-stage.play, .mk-play) .ap-toast.fg-pop { animation-name: apToast; }
  @keyframes apToast { from { opacity: 0; transform: translate(-50%, 10px); } to { opacity: 1; transform: translate(-50%, 0); } }
  .ap-soon { display: flex; align-items: center; gap: 8px; padding: 10px 14px; font-size: 11.5px; font-weight: 600; background: var(--mkt-ivory); border-top: 1px solid var(--mkt-border-soft); }
  .ap-soon .ap-tag { margin-left: auto; }
  html[data-theme="dark"] #lp-root .ap-soon { background: rgba(255,255,255,0.03); }
  .ap-shim { position: absolute; right: 0; width: 46px; height: 10px; border-radius: 4px; background: linear-gradient(90deg, var(--mkt-border-soft), var(--mkt-ivory), var(--mkt-border-soft)); background-size: 200% 100%; animation: apShim 1s linear infinite; }
  .w2.r.b { position: relative; align-items: center; }
  :is(.fx-stage:not(.play), .mk:not(.mk-play)) .ap-shim { display: none; }
  :is(.fx-stage.play, .mk-play) .ap-shim { animation: apShim 1s linear infinite, fgOut 0.2s ease var(--d) forwards; }
  @keyframes apShim { from { background-position: 200% 0; } to { background-position: 0 0; } }
  .ap-files { display: flex; flex-wrap: wrap; gap: 6px; padding: 12px 14px; border-top: 1px solid var(--mkt-border-soft); }
  .fg-file { display: inline-flex; align-items: center; gap: 7px; font-size: 11px; font-weight: 700; color: var(--mkt-ink); background: var(--mkt-card-bg); border: 1px solid var(--mkt-border-soft); border-radius: 8px; padding: 6px 10px; }
  .fg-file i { font-style: normal; font-size: 9.5px; font-weight: 800; color: var(--mkt-accent-green-fg); border: 1px solid currentColor; border-radius: 4px; padding: 1px 4px; }
  html[data-theme="dark"] #lp-root .fg-file { background: transparent; }

  /* Verifikationen */
  .ap-back { font-size: 11px; font-weight: 700; color: var(--mkt-ink-soft); white-space: nowrap; }
  .ap-sec { padding: 12px 14px; border-bottom: 1px solid var(--mkt-border-soft); }
  .ap-sec:last-child { border-bottom: 0; padding-bottom: 6px; }
  .ap-sh { font-size: 11.5px; font-weight: 800; margin-bottom: 8px; }
  .ap-sec .ap-tr { padding: 0 6px; min-height: 30px; }
  .ap-doc { display: flex; align-items: center; gap: 12px; padding: 8px; border: 1px solid var(--mkt-border-soft); border-radius: 10px; font-size: 11.5px; }
  .ap-doc small { display: block; font-size: 10px; color: var(--mkt-muted); margin-top: 2px; }
  .ap-thumb { flex-shrink: 0; width: 44px; height: 56px; display: grid; align-content: start; gap: 3px; padding: 5px; border-radius: 4px; background: #fffdf8; border: 1px solid #ece6d8; color: #2a2a2a; transform: rotate(-3deg); box-shadow: 0 6px 12px -8px rgba(0,0,0,0.4); }
  .ap-thumb b { font-size: 4.5px; line-height: 1.2; text-align: center; letter-spacing: 0.04em; }
  .ap-thumb i { display: block; height: 2px; background: #d9d4c8; border-radius: 2px; } .ap-thumb i.short { width: 60%; }
  .ap-thumb em { font-style: normal; font-size: 6px; font-weight: 800; text-align: right; margin-top: 2px; }
  .ap-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; }
  .ap-grid2 small { display: block; font-size: 10px; color: var(--mkt-muted); }
  .ap-grid2 b { font-size: 11.5px; } .ap-grid2 .span2 { grid-column: span 2; }

  /* Ny faktura: summering */
  .ap-sum { display: grid; grid-template-columns: auto auto; justify-content: end; gap: 4px 24px; padding: 12px 14px; font-size: 11.5px; color: var(--mkt-ink-soft); border-top: 1px solid var(--mkt-border-soft); }
  .ap-sum b { text-align: right; color: var(--mkt-ink); font-variant-numeric: tabular-nums; }
  .ap-sum .big { font-size: 14px; font-weight: 800; color: var(--mkt-ink); padding-top: 4px; }
  .ap-sec .date, .ap-grid2 .date { font-variant-numeric: tabular-nums; }

  /* Fakturan som kunden får */
  .ap-paper { max-width: 440px; margin: 0 auto; background: #fff; color: #1c2420; border-radius: 6px; padding: 26px 26px 18px; font-size: 11.5px;
    box-shadow: 0 30px 60px -36px rgba(15, 30, 20, 0.55), 0 2px 6px -3px rgba(15, 30, 20, 0.1); }
  .ap-ph { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; }
  .ap-ph small { display: block; font-size: 10px; color: #6b7280; }
  .ap-plogo { width: 32px; height: 32px; border-radius: 8px; background: #0b6329; color: #fff; display: grid; place-items: center; font-weight: 800; font-size: 15px; flex-shrink: 0; }
  .ap-ptitle { margin-left: auto; font-size: 18px; font-weight: 800; letter-spacing: -0.01em; }
  .ap-pmeta { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; padding: 10px 0; border-top: 1px solid #eee; border-bottom: 1px solid #eee; margin-bottom: 14px; }
  .ap-pmeta small, .ap-pto small { display: block; font-size: 9.5px; color: #6b7280; }
  .ap-pmeta b { font-variant-numeric: tabular-nums; }
  .ap-pto { margin-bottom: 14px; display: grid; gap: 1px; }
  .ap-prow { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px solid #f0f0f0; font-variant-numeric: tabular-nums; }
  .ap-ptotal { display: flex; justify-content: space-between; align-items: center; padding: 12px 0; font-size: 14px; font-weight: 800; }
  .ap-pay { display: flex; align-items: center; justify-content: center; gap: 7px; padding: 9px; border-radius: 8px; background: #111a14; color: #fff; font-weight: 700; font-size: 12px; margin-bottom: 14px; }
  .ap-pfoot { font-size: 9.5px; color: #6b7280; text-align: center; border-top: 1px solid #eee; padding-top: 10px; }

  /* Att göra (appens startsida) */
  .ap-todo-win { padding: 14px 14px 10px; }
  .ap-todo-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
  .ap-todo-head b { font-size: 15px; font-weight: 800; }
  .ap-todo-head em { font-style: normal; font-size: 10.5px; font-weight: 700; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; display: inline-grid; place-items: center; background: var(--mkt-ivory); }
  .ap-todo-head span { margin-left: auto; font-size: 11px; font-weight: 600; color: var(--mkt-ink-soft); }
  .ap-todo-sec { font-size: 9.5px; font-weight: 800; letter-spacing: 0.07em; text-transform: uppercase; color: var(--mkt-muted); margin: 10px 2px 6px; }
  .ap-todocard { display: flex; align-items: center; gap: 12px; padding: 10px 12px; margin-bottom: 6px; border: 1px solid var(--mkt-border-soft); border-radius: 10px; }
  .ap-todocard .txt { flex: 1; min-width: 0; display: grid; gap: 1px; font-size: 11px; color: var(--mkt-ink-soft); }
  .ap-todocard small { font-size: 10px; color: var(--mkt-muted); }
  .ap-todocard b { font-size: 12.5px; color: var(--mkt-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ap-todocard .red { color: #b42318; }
  html[data-theme="dark"] #lp-root .ap-todocard .red { color: #ff8a8a; }
  .ap-todocard .ico { flex-shrink: 0; width: 32px; height: 32px; border-radius: 9px; display: grid; place-items: center; }
  .ap-todocard .ico.r { background: #fde8e8; color: #c0392b; } .ap-todocard .ico.y { background: #fbefd5; color: #8a5300; } .ap-todocard .ico.g { background: #dff3dc; color: #1d5c2a; }
  html[data-theme="dark"] #lp-root .ap-todocard .ico.r { background: rgba(230,70,70,0.16); color: #ff8a8a; }
  html[data-theme="dark"] #lp-root .ap-todocard .ico.y { background: rgba(245,158,11,0.16); color: #f0b429; }
  html[data-theme="dark"] #lp-root .ap-todocard .ico.g { background: rgba(80,200,110,0.16); color: #7fdc9b; }

  /* Att göra och dokument */
  .ap-todo { min-height: 50px; }
  .ap-date { flex: 0 0 38px; height: 34px; display: grid; place-items: center; border: 1px solid var(--mkt-border-soft); border-radius: 8px; font-size: 10px; font-weight: 800; color: var(--mkt-ink); }
  .ap-doc2 { margin: 10px 14px; padding: 14px; border: 1px solid var(--mkt-border-soft); border-radius: 10px; font-size: 11.5px; }
  .ap-doc2 small { display: block; color: var(--mkt-muted); font-size: 10.5px; }
  .ap-doc2 .ap-prow { border-color: var(--mkt-border-soft); }

  /* Mejl: lista + läsvy */
  .ap-mail { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); min-height: 250px; }
  .ap-mlist { border-right: 1px solid var(--mkt-border-soft); padding: 12px 0; }
  .ap-mtitle { font-size: 14px; font-weight: 800; padding: 0 14px 8px; }
  .ap-mtabs { display: flex; gap: 4px; padding: 0 12px 10px; border-bottom: 1px solid var(--mkt-border-soft); }
  .ap-mtabs span { font-size: 10.5px; padding: 3px 8px; border-radius: 6px; color: var(--mkt-muted); }
  .ap-mtabs span.on { background: var(--mkt-ivory); color: var(--mkt-ink); font-weight: 700; }
  .ap-mitem { position: relative; display: grid; gap: 1px; padding: 9px 14px 9px 22px; border-bottom: 1px solid var(--mkt-border-soft); font-size: 11.5px; }
  .ap-mitem small { color: var(--mkt-muted); font-size: 10.5px; }
  .ap-mitem.sel { background: color-mix(in srgb, var(--mkt-accent-green-soft) 55%, transparent); }
  .ap-mitem .unread { position: absolute; left: 9px; top: 14px; width: 7px; height: 7px; border-radius: 50%; background: #2a6fdb; }
  .ap-att { position: absolute; right: 12px; top: 10px; display: inline-flex; align-items: center; gap: 3px; font-size: 9.5px; font-weight: 700; color: var(--mkt-ink-soft); padding: 2px 6px; border: 1px solid var(--mkt-border-soft); border-radius: 6px; }
  .ap-mview { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 14px; }
  .ap-mfrom { align-self: stretch; display: grid; font-size: 12px; } .ap-mfrom small { color: var(--mkt-muted); font-size: 10.5px; }
  .ap-pdf { width: 130px; display: grid; gap: 6px; padding: 12px; border: 1px solid var(--mkt-border-soft); border-radius: 8px; background: #fff; color: #1c2420; box-shadow: 0 10px 22px -16px rgba(0,0,0,0.4); }
  .ap-pdf span { font-size: 9px; font-weight: 800; letter-spacing: 0.08em; color: #6b7568; }
  .ap-pdf i { display: block; height: 5px; border-radius: 3px; background: #e7ebe8; } .ap-pdf i.short { width: 60%; }
  .ap-pdf b { font-size: 12px; text-align: right; }

  /* Moms: underrubrik, steg och rutor */
  .ap-sub { display: grid; gap: 2px; padding: 12px 14px; background: var(--mkt-ivory); border-bottom: 1px solid var(--mkt-border-soft); }
  .ap-sub b { font-size: 13px; } .ap-sub small { font-size: 10.5px; color: var(--mkt-ink-soft); }
  html[data-theme="dark"] #lp-root .ap-sub { background: rgba(255,255,255,0.03); }
  .ap-steps { display: flex; justify-content: space-between; padding: 12px 14px 6px; }
  .ap-step { display: flex; flex-direction: column; align-items: center; gap: 4px; font-size: 10px; color: var(--mkt-muted); font-weight: 600; }
  .ap-step .dot { position: relative; width: 22px; height: 22px; border-radius: 50%; background: var(--mkt-ivory); display: grid; place-items: center; font-size: 10px; font-weight: 700; color: var(--mkt-muted); }
  .ap-step .dot em { font-style: normal; }
  .ap-step .dot .ok { position: absolute; inset: 0; border-radius: 50%; background: #0f6b2f; color: #fff; display: grid; place-items: center; }
  :is(.fx-stage.play, .mk-play) .ap-step .dot .ok { animation: fgPop 0.4s cubic-bezier(.2,1.4,.4,1) both; animation-delay: var(--d); }
  .ap-box { margin: 6px 14px 14px; border: 1px solid var(--mkt-border-soft); border-radius: 10px; overflow: hidden; }

  /* Projekt och rapporter: nyckeltal */
  .ap-kpis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 12px 14px; border: 1px solid var(--mkt-border-soft); border-radius: 10px; overflow: hidden; }
  .ap-kpis.four { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .ap-kpis > div { padding: 10px 12px; border-left: 1px solid var(--mkt-border-soft); min-width: 0; }
  .ap-kpis > div:first-child { border-left: 0; }
  .ap-kpis small { display: block; font-size: 10px; color: var(--mkt-muted); margin-bottom: 3px; }
  .ap-kpis b { font-size: 16px; font-weight: 800; white-space: nowrap; }
  .fg-bar { display: block; height: 5px; border-radius: 5px; background: var(--mkt-border-soft); overflow: hidden; margin-top: 6px; }
  .fg-bar span { display: block; height: 100%; border-radius: 5px; background: #0f6b2f; }
  .fg-bar.low span { background: #d99a1e; }
  html[data-theme="dark"] #lp-root .fg-bar span { background: #3fc063; }
  .ap-chart { padding: 6px 14px 14px; }
  /* Översikten som appens startsida (2026-11-30). */
  .sd { width: 100%; max-width: 640px; margin: 0 auto; padding: 14px; border-radius: 16px; background: #f4f6f4; color: var(--mkt-ink); box-shadow: 0 30px 60px -28px rgba(11, 60, 30, 0.35); text-align: left; }
  html[data-theme="dark"] #lp-root .sd { background: #101a14; }
  .sd-hello { text-align: center; font-family: Georgia, 'Times New Roman', serif; font-size: 16px; font-weight: 700; margin: 2px 0 10px; }
  .sd-grid { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 10px; align-items: start; }
  .sd-card { background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); border-radius: 12px; padding: 11px 12px; }
  .sd-side { display: grid; gap: 10px; }
  .sd-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 8px; }
  .sd-top b { display: block; font-size: 12px; } .sd-top small { display: block; font-size: 9.5px; color: var(--mkt-muted); }
  .sd-seg { display: inline-flex; padding: 2px; border-radius: 7px; background: var(--mkt-ivory); }
  .sd-seg i { font-style: normal; font-size: 9px; padding: 2px 6px; border-radius: 5px; color: var(--mkt-muted); }
  .sd-seg i.on { background: var(--mkt-card-bg); color: var(--mkt-ink); font-weight: 700; }
  .sd-count { font-size: 9px; font-weight: 700; padding: 1px 6px; border-radius: 999px; background: var(--mkt-ivory); color: var(--mkt-muted); }
  .sd-kpis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
  .sd-kpis > div { padding: 7px 8px; border-radius: 8px; background: var(--mkt-ivory); min-width: 0; }
  .sd-kpis small, .sd-out small { display: flex; align-items: center; gap: 4px; font-size: 9px; font-weight: 700; color: var(--mkt-ink-soft); }
  .sd-kpis b { display: block; margin: 3px 0 1px; font-size: 13px; font-weight: 800; white-space: nowrap; }
  .sd-kpis em, .sd-out em { display: block; font-style: normal; font-size: 8.5px; color: var(--mkt-muted); }
  .sd i.g, .sd i.b, .sd i.r { display: inline-block; width: 6px; height: 6px; border-radius: 50%; }
  .sd i.g { background: #1f8f4e; } .sd i.b { background: #2f6fe4; } .sd i.r { background: #e5534b; }
  .sd-chart-h { display: flex; justify-content: space-between; align-items: center; margin: 10px 0 4px; }
  .sd-chart-h b { font-size: 11px; }
  .sd-legend { display: inline-flex; align-items: center; gap: 4px; font-size: 8.5px; color: var(--mkt-muted); }
  .sd-legend i.r { margin-left: 6px; }
  .sd-chart { position: relative; display: grid; grid-template-columns: repeat(11, 1fr); gap: 5px; height: 132px; padding-bottom: 12px; }
  .sd-zero { position: absolute; left: 0; right: 0; top: calc(50% - 6px); height: 1px; background: var(--mkt-border-soft); }
  .sd-col { position: relative; height: 100%; }
  .sd-col span { position: absolute; left: 18%; right: 18%; border-radius: 2px; }
  .sd-up { bottom: calc(50% + 6px); background: #2f6fe4; transform-origin: bottom; }
  .sd-dn { top: calc(50% - 6px); background: #e5534b; transform-origin: top; }
  .sd-col em { position: absolute; bottom: -2px; left: 0; right: 0; text-align: center; font-style: normal; font-size: 7.5px; color: var(--mkt-muted); }
  :is(.fx-stage.play, .mk-play) .sd-col span { animation: fgRise 0.7s cubic-bezier(.2,.8,.2,1) both; }
  .sd-grp { display: block; margin: 6px 0 3px; font-size: 8px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--mkt-muted); }
  .sd-task { display: flex; align-items: center; gap: 6px; padding: 7px 8px; border-radius: 9px; border: 1px solid var(--mkt-card-border); }
  .sd-task small { display: block; font-size: 8px; color: var(--mkt-muted); }
  .sd-task b { display: block; font-size: 10px; line-height: 1.3; }
  .sd-task em { display: block; font-style: normal; font-size: 8.5px; color: var(--mkt-muted); }
  .sd-task.late em { color: #b4462f; }
  .sd-task > i { margin-left: auto; flex: none; width: 18px; height: 18px; border-radius: 6px; background: #fde8e6; }
  .sd-task.warn > i { background: #fdf0d8; } .sd-task.ok > i { background: #e3f4e8; }
  .sd-out-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .sd-out b { display: block; margin: 3px 0 1px; font-size: 13px; font-weight: 800; }
  @media (max-width: 560px) { .sd-grid { grid-template-columns: 1fr; } .sd-kpis b { font-size: 12px; } }
  .ap-hello { padding: 12px 14px 0; } .ap-hello b { display: block; font-size: 14px; } .ap-hello small { font-size: 10.5px; color: var(--mkt-muted); }
  .ap-delta { display: inline-block; margin-top: 3px; padding: 1px 6px; border-radius: 999px; font-size: 9.5px; font-weight: 800; color: #0b6329; background: #e3f4e8; }
  html[data-theme="dark"] #lp-root .ap-delta { color: #6ee7a0; background: rgba(63,191,108,.16); }
  .ap-split { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 4px; align-items: start; }
  .ap-split .ap-bars { height: 110px; }
  .ap-todo { padding: 6px 14px 14px 4px; }
  .ap-todo .ap-sh { padding: 0 0 6px; }
  .ap-todo-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 0; border-top: 1px solid var(--mkt-border-soft); }
  .ap-todo-row b { display: block; font-size: 11px; } .ap-todo-row small { display: block; font-size: 9.5px; color: var(--mkt-muted); }
  .ap-invoice { width: 100%; max-width: 520px; margin: 0 auto; }
  .ap-invoice-form { max-width: 600px; }
  @media (max-width: 560px) { .ap-split { grid-template-columns: 1fr; } .ap-todo { padding-left: 14px; } }
  .ap-legend { display: flex; gap: 12px; font-size: 10.5px; color: var(--mkt-muted); margin-bottom: 8px; }
  .ap-legend i { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 4px; }
  .ap-legend .in, .ap-bars .in { background: #2f6fe4; } .ap-legend .out, .ap-bars .out { background: #e5534b; }
  .ap-bars { display: flex; align-items: flex-end; gap: 14px; height: 120px; }
  .ap-bars div { flex: 1; display: flex; align-items: flex-end; justify-content: center; gap: 3px; height: 100%; position: relative; padding-bottom: 16px; }
  .ap-bars span { width: 38%; border-radius: 3px 3px 0 0; transform-origin: bottom; }
  .ap-bars em { position: absolute; bottom: 0; font-style: normal; font-size: 10px; color: var(--mkt-muted); }
  :is(.fx-stage.play, .mk-play) .ap-bars span { animation: fgRise 0.8s cubic-bezier(.2,.8,.2,1) both; }

  /* Bockrutor */
  .fg-cb { position: relative; display: block; width: 15px; height: 15px; border-radius: 4px; border: 1.5px solid #b9c2bc; background: var(--mkt-card-bg); }
  .fg-cb span { position: absolute; inset: -1.5px; border-radius: 4px; background: #111a14; color: #fff; display: grid; place-items: center; }
  html[data-theme="dark"] #lp-root .fg-cb span { background: #f3f6f2; color: #111a14; }

  /* Raden byter färg till grön (betald, accepterad, fakturerad). */
  :is(.fx-stage.play, .mk-play) .ap-tr.to-g { animation: apToG 0.5s ease var(--d2) forwards; }
  @keyframes apToG { to { background: #c9f5d6; } }
  html[data-theme="dark"] #lp-root :is(.fx-stage.play, .mk-play) .ap-tr.to-g { animation-name: apToGDark; }
  @keyframes apToGDark { to { background: rgba(60, 200, 110, 0.13); } }

  /* Tidslinjen: varje del dyker upp vid sin tid (--d). Ytan monteras om per flik. */
  :is(.fx-stage.play, .mk-play) .fg-in { animation: fgLine 0.5s ease both; animation-delay: var(--d, 0.3s); }
  :is(.fx-stage.play, .mk-play) .fg-pop { animation: fgPop 0.5s cubic-bezier(.2,1.4,.4,1) both; animation-delay: var(--d, 0.9s); }
  :is(.fx-stage.play, .mk-play) .fg-out { animation: fgOut 0.3s ease both; animation-delay: var(--d, 0.9s); }
  :is(.fx-stage.play, .mk-play) .fg-bar span { animation: fgGrow 1.2s cubic-bezier(.2,.8,.2,1) both; animation-delay: var(--d, 0.4s); }
  :is(.fx-stage.play, .mk-play) .fg-chart span { transform-origin: bottom; animation: fgRise 0.8s cubic-bezier(.2,.8,.2,1) both; }
  :is(.fx-stage.play, .mk-play) .fg-scan { animation: fgScan 1.3s ease-in-out 0.4s 2 both; }
  :is(.fx-stage.play, .mk-play) .fg-chip.pick { animation: fgPick 0.4s ease both; animation-delay: var(--d, 3s); }
  :is(.fx-stage.play, .mk-play) .fg-press { animation: fgPress 0.5s ease both; animation-delay: var(--d, 1.2s); }
  :is(.fx-stage.play, .mk-play) .fg-cb span { animation: fgPop 0.35s cubic-bezier(.2,1.4,.4,1) both; animation-delay: var(--d, 0.5s); }
  :is(.fx-stage.play, .mk-play) .fg-step .dot span { animation: fgPop 0.4s cubic-bezier(.2,1.4,.4,1) both; animation-delay: var(--d, 0.5s); }
  :is(.fx-stage.play, .mk-play) .fx-points li { animation-delay: var(--d, 0.2s); }
  @keyframes fgPick { from { background: var(--mkt-card-bg); border-color: var(--mkt-border-soft); color: var(--mkt-ink); } to { border-color: var(--mkt-accent-green-fg); background: var(--mkt-accent-green-soft); color: var(--mkt-accent-green-fg); } }
  @keyframes fgPop { 0% { opacity: 0; transform: scale(0.6); } 100% { opacity: 1; transform: scale(1); } }
  @keyframes fgOut { from { opacity: 1; } to { opacity: 0; transform: scale(0.85); } }
  @keyframes fgLine { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  @keyframes fgGrow { from { width: 0; } }
  @keyframes fgRise { from { transform: scaleY(0); } to { transform: scaleY(1); } }
  @keyframes fgScan { 0% { top: -30px; } 100% { top: 100%; } }
  @keyframes fgPress { 0% { transform: scale(1); } 40% { transform: scale(0.95); filter: brightness(1.4); } 100% { transform: scale(1); } }
  :is(.fx-stage.play, .mk-play) .fg-popout { animation: fgPop 0.5s cubic-bezier(.2,1.4,.4,1) var(--d) both, fgOut 0.3s ease var(--d2) forwards; }
  :is(.fx-stage.play, .mk-play) .fg-stamp.fg-pop { animation-name: fgStamp; }
  @keyframes fgStamp { 0% { opacity: 0; transform: rotate(-10deg) scale(1.8); } 100% { opacity: 1; transform: rotate(-10deg) scale(1); } }

  @media (prefers-reduced-motion: reduce) {
    .fx-ico, .fx-tab.on .fx-ico, .fx-copy, .fx-scene, .fx-points li,
    :is(.fx-stage.play, .mk-play) .fg-in, :is(.fx-stage.play, .mk-play) .fg-pop, :is(.fx-stage.play, .mk-play) .fg-bar span, :is(.fx-stage.play, .mk-play) .fg-chart span,
    :is(.fx-stage.play, .mk-play) .fg-scan, :is(.fx-stage.play, .mk-play) .fg-chip.pick, :is(.fx-stage.play, .mk-play) .fg-press, :is(.fx-stage.play, .mk-play) .fg-step .dot span, :is(.fx-stage.play, .mk-play) .fg-cb span { animation: none; }
    :is(.fx-stage.play, .mk-play) .fg-out, :is(.fx-stage.play, .mk-play) .fg-popout { animation: none; opacity: 0; }
    .fx-tab.on .fx-ico { transform: translateY(-4px); }
  }

  @media (max-width: 960px) {
    .fx-stage { grid-template-columns: minmax(0, 1fr); gap: 30px; padding: 34px 28px; min-height: 0; }
    .fx-stage::before { width: 100%; top: 40%; }
  }
  @media (max-width: 900px) {
    /* Raden rullar i sidled på smal skärm. */
    .fx-tabs { position: relative; scroll-snap-type: x mandatory; margin: 0 -20px 18px; padding: 14px 20px 4px; }
    .fx-tab { scroll-snap-align: center; }
    .fx-ico { width: 48px; height: 48px; border-radius: 15px; }
  }
  @media (max-width: 560px) {
    .fx-stage { padding: 26px 16px; border-radius: 22px; }
    .ap-win .mh { display: none; }
    .ap-tabs span:not(.on) { display: none; }
    .ap-btn.ghost { display: none; }
    .ap-head { gap: 10px; padding: 0 12px; }
    .ap-tr { padding: 0 10px; gap: 6px; }
    .ap-seg span:nth-child(n+3) { display: none; }
    .ap-chips span:nth-child(n+3) { display: none; }
    .ap-mail { grid-template-columns: minmax(0, 1fr); }
    .ap-mview { border-top: 1px solid var(--mkt-border-soft); }
    .ap-kpis.four { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .ap-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .ap-pill { min-width: 0; }
    .ap-pmeta { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .ap-paper { padding: 20px 16px 14px; }
    .ap-toast { white-space: normal; width: calc(100% - 24px); justify-content: center; text-align: center; }
    .fx-title { font-size: 24px; }
    .fx-desc { font-size: 15.5px; margin-bottom: 18px; }
    .fx-points li { font-size: 14.5px; }
    .fg-body { padding: 12px; }
    .fg-split { grid-template-columns: minmax(0, 1fr); gap: 14px; }
    /* Mer utzoomat i mobilen (användaren 2026-12-01). */
    .fx-stage { padding: 22px 14px 20px; gap: 22px; border-radius: 20px; }
    .fx-kicker { width: 38px; height: 38px; border-radius: 11px; margin-bottom: 12px; }
    .fx-kicker svg { width: 18px; height: 18px; }
    .fx-title { font-size: 21px; margin-bottom: 8px; }
    .fx-desc { font-size: 14.5px; margin-bottom: 14px; }
    .fx-points { gap: 9px; }
    .fx-points li { font-size: 13.5px; gap: 9px; }
    .fx-points .fx-ck { width: 20px; height: 20px; }
    .fx-note { font-size: 12.5px; margin-top: 12px; }
    .fx-link { margin-top: 16px; font-size: 14px; }
    .fx-scene { zoom: 0.88; }
    .fg-receipt { width: 100%; max-width: 230px; margin: 4px auto 0; }
    .fg-field { font-size: 11.5px; padding: 7px 8px; }
    .fg-chips { margin-left: 0; }
    .fg-steps { flex-direction: column; }
    .fg-kpis { grid-template-columns: 1fr 1fr; }
    .fg-kpi:last-child { grid-column: span 2; }
    .fg-big { font-size: 28px; }
    .fg-stamp { top: 90px; right: 30%; }
  }
  @media (max-width: 640px) {
    /* Alla fyra områden får plats utan att raden rullar. */
    .fx-tabs { gap: 0; margin: 0 0 14px; padding: 10px 0 4px; scroll-snap-type: none; }
    .fx-tab, .fx-tab:first-child, .fx-tab:last-child { flex: 1 1 0; min-width: 0; margin: 0; padding: 0 2px 11px; gap: 8px; }
    .fx-ico { width: 42px; height: 42px; border-radius: 13px; }
    .fx-ico svg { width: 20px; height: 20px; }
    .fx-label { font-size: 12px; }
    .fx-prog { left: 8px; right: 8px; }
    /* Alla delar synliga på en gång, centrerade på två rader (användaren 2026-12-01). */
    .fx-subs { flex-wrap: wrap; justify-content: center; gap: 6px 5px; margin: 0 auto 16px; padding: 0; }
    .fx-sub { flex: 0 0 auto; padding: 5px 11px; font-size: 12.5px; }
  }
  /* Laptop: som 82 % zoom. Stor skärm (PC) behåller full storlek (användaren 2026-12-01). */
  @media (min-width: 961px) and (max-width: 1599px), (min-width: 961px) and (max-height: 880px) {
    .fx { zoom: 0.82; }
  }
`;

// Räknar upp till beloppet när utsnittet visas (svensk tusenavgränsning).
function CountUp({ to, suffix = '', prefix = '', delay = 0 }: { to: number; suffix?: string; prefix?: string; delay?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const fmt = (v: number) => `${prefix}${v.toLocaleString('sv-SE')}${suffix}`;
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined' || !('IntersectionObserver' in window)) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    el.textContent = fmt(0);
    let raf = 0; let timer: ReturnType<typeof setTimeout> | 0 = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      timer = setTimeout(() => {
        const start = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / 1300);
          el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - t, 3))));
          if (t < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      }, delay);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); clearTimeout(timer); cancelAnimationFrame(raf); el.textContent = fmt(to); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to, suffix, prefix, delay]);
  return <span ref={ref}>{fmt(to)}</span>;
}

const d = (s: number): React.CSSProperties => ({ '--d': `${s}s` });

type Node = React.ReactNode;

// ── Mockups av appens nya sidor (2026-11-29) ────────────────────────────
// Ritade efter de riktiga sidorna (Underlag, Kundfakturor, Bank, Order …):
// sidhuvud med flikar och grön knapp, sökfält och segmenterat filter,
// tabell med versala kolumnrubriker, tonade rader och samma statusetiketter.
// Inga skärmdumpar, allt är HTML så det blir skarpt och följer temat.

// Sidhuvudet: titel, flikar (understruken aktiv) och knapp till höger.
const AppWin = ({ title, tabs = [], active = 0, button, ghost, children, foot }: {
  title: Node;
  tabs?: string[];
  active?: number;
  button?: Node;
  ghost?: Node;
  children?: Node;
  foot?: Node;
}) => (
  <div className="ap-win">
    <div className="ap-head">
      <b className="ap-title">{title}</b>
      {tabs.length > 0 && (
        <span className="ap-tabs">{tabs.map((t, i) => <span key={t} className={i === active ? 'on' : undefined}>{t}</span>)}</span>
      )}
      <span className="ap-actions">
        {ghost && <span className="ap-btn ghost">{ghost}</span>}
        {button && <span className="ap-btn">{button}</span>}
      </span>
    </div>
    {children}
    {foot && <div className="ap-foot">{foot}</div>}
  </div>
);

// Sökfält + segmenterat filter (mörk vald knapp).
/** Ett filterval: etikett, antal och ev. färgprick. */
type Seg = [label: string, n?: number | null, dot?: string];
const Bar = ({ search, seg = [], on = 0 }: { search: Node; seg?: Seg[]; on?: number }) => (
  <div className="ap-bar">
    <span className="ap-search"><Search size={12} />{search}</span>
    {seg.length > 0 && (
      <span className="ap-seg">{seg.map(([label, n, dot], i) => (
        <span key={label} className={i === on ? 'on' : undefined}>{dot && <i className={`dot ${dot}`} />}{label}{n != null && <em>{n}</em>}</span>
      ))}</span>
    )}
  </div>
);

const Th = ({ cols }: { cols: [label: string, cls: string][] }) => (
  <div className="ap-tr ap-th">{cols.map(([c, cls]) => <span key={c} className={cls}>{c}</span>)}</div>
);

// Statusetikett som byts mot en annan vid tiden `at` (sekunder).
const Swap = ({ from, to, at }: { from: Node; to: Node; at: number }) => (
  <span className="ap-swap">
    <span className="fg-out" style={d(at)}>{from}</span>
    <span className="fg-pop" style={d(at + 0.05)}>{to}</span>
  </span>
);
const P = ({ k, children }: { k: string; children?: Node }) => <span className={`ap-pill ${k}`}>{children}</span>;
const Ok = ({ children }: { children?: Node }) => <span className="ap-pill paid"><Check size={10} /> {children}</span>;


// Att göra på appens startsida: rubrik med antal, avsnitt i versaler och
// kort med etikett, rubrik, en rad och en ikon till höger. Det sista kortet
// är deklarationen som gäller bolagsformen.
const TodoCard = ({ label, title, sub, icon: Icon, tone, at, red }: {
  label: string;
  title: Node;
  sub: Node;
  icon: React.ComponentType<IconProps>;
  tone: string;
  at: number;
  red?: boolean;
}) => (
  <div className="ap-todocard fg-in" style={d(at)}>
    <span className="txt"><small>{label}</small><b>{title}</b><span className={red ? 'red' : undefined}>{sub}</span></span>
    <span className={'ico ' + tone}><Icon size={16} /></span>
  </div>
);
const attGora = (decl: string) => () => (
  <div className="ap-win ap-todo-win">
    <div className="ap-todo-head"><b>Att göra</b><em>4</em><span>Minimera ⌃</span></div>
    <div className="ap-todo-sec">Kundfakturor</div>
    <TodoCard label="Visa faktura" title="Faktura 1009 till Exempelbygg AB" sub="47 500 kr · förföll för 6 dagar sedan" icon={AlarmClock} tone="r" at={0.3} red />
    <div className="ap-todo-sec">Moms och skatt</div>
    <TodoCard label="Gå till moms" title="Momsdeklaration kvartal 4" sub="34 350 kr att betala · lämnas om 75 dagar" icon={Percent} tone="y" at={0.7} />
    <TodoCard label="Fortsätt" title={decl} sub="Bokix fyller i det som går från bokföringen" icon={FileCheck} tone="y" at={1.0} />
    <div className="ap-todo-sec">Bokföring</div>
    <TodoCard label="Bokför" title="1 kvitto att bokföra" sub="Leverantör och belopp finns" icon={ClipboardCheck} tone="g" at={1.4} />
  </div>
);

const SCENES: Record<string, () => React.JSX.Element> = {
  // Bokföring: själva verifikationen, som den ser ut i appen. Kvittot från
  // Kontorsbutiken (712 kr, varav moms 142,40) blir kontorsmateriel, moms och
  // betalning från företagskontot, och debet och kredit går jämnt ut.
  bok: () => (
    <div className="ap-win">
      <div className="ap-head">
        <span className="ap-back">← Tillbaka</span>
        <b className="ap-title">Verifikation A035</b>
        <span className="ap-tag ok fg-pop" style={d(2.3)}>Bokförd</span>
        <span className="ap-actions"><span className="ap-btn ghost">Rätta</span></span>
      </div>
      <div className="ap-sec">
        <div className="ap-sh">Underlag</div>
        <div className="ap-doc fg-in" style={d(0.3)}>
          <span className="ap-thumb"><b>KONTORS-<br />BUTIKEN</b><i /><i /><i className="short" /><em>712,00</em></span>
          <span><b>Kvitto Kontorsbutiken.jpg</b><small>Avläst: 27 nov 2026 · 712,00 kr · moms 142,40 kr</small></span>
        </div>
      </div>
      <div className="ap-sec ap-grid2">
        <div><small>Datum</small><b>2026-11-27</b></div>
        <div><small>Verifikationsnummer</small><b>A035</b></div>
        <div className="span2"><small>Beskrivning</small><b>Kontorsmaterial, Kontorsbutiken</b></div>
      </div>
      <div className="ap-sec">
        <div className="ap-sh">Konton</div>
        <div className="ap-tr ap-th"><span className="w1">Konto</span><span className="w4">Kontonamn</span><span className="w2 r">Debet</span><span className="w2 r">Kredit</span></div>
        {[['6110', 'Kontorsmateriel', '569,60', ''], ['2641', 'Ingående moms', '142,40', ''], ['1930', 'Företagskonto', '', '712,00']].map(([k, n, de, kr], i) => (
          <div key={k} className="ap-tr fg-in" style={d(0.8 + i * 0.35)}><span className="w1 b">{k}</span><span className="w4">{n}</span><span className="w2 r">{de}</span><span className="w2 r">{kr}</span></div>
        ))}
        <div className="ap-tr total fg-in" style={d(1.9)}><span className="w1 b">Summa</span><span className="w4"><span className="ap-tag ok fg-pop" style={d(2.1)}><Check size={10} /> Går jämnt ut</span></span><span className="w2 r b">712,00</span><span className="w2 r b">712,00</span></div>
      </div>
    </div>
  ),

  // Underlag: nya underlag läses av (beloppet fylls i) och väntar på konto.
  underlag: () => (
    <AppWin title="Underlag" tabs={['Underlag · 3', 'Mejl', 'Saknas']} button="Ladda upp underlag">
      <Bar search="Sök bland underlag" seg={[['Alla', 3], ['Kvitton', 2], ['Fakturor', 1]]} />
      <Th cols={[['Underlag', 'w4'], ['Belopp', 'w2 r'], ['Från', 'w2 mh'], ['Status', 'w3 r']]} />
      {([['K', 'Kaffebaren', 'Kvitto', '80 kr', 'App', 0.9, 1.4], ['T', 'Telia', 'Faktura', '499 kr', 'Mejl', 1.3, 1.8], ['K', 'Kontorsbutiken', 'Kvitto', '712 kr', 'App', 1.7, 2.2]] satisfies [string, string, string, string, string, number, number][]).map(([l, n, typ, amt, from, at, st], i) => (
        <div key={n} className="ap-tr fg-in" style={d(0.2 + i * 0.15)}>
          <span className="w4"><span className="ap-cell"><span className="ap-av">{l}</span><span><b>{n}</b><small>{typ}</small></span></span></span>
          <span className="w2 r b"><span className="ap-shim" style={d(at)} /><span className="fg-pop" style={d(at)}>{amt}</span></span>
          <span className="w2 mh muted">{from}</span>
          <span className="w3 r">{i === 2 ? <Swap from={<span className="ap-tag warn">Välj konto</span>} to={<span className="ap-tag ok">Som förra gången</span>} at={st + 0.6} /> : <span className="ap-tag warn fg-pop" style={d(st)}>Välj konto</span>}</span>
        </div>
      ))}
    </AppWin>
  ),

  // Mejl: inkorgen till vänster, det valda mejlet till höger, bilagan sparas som underlag.
  mejl: () => (
    <AppWin title="Underlag" tabs={['Underlag', 'Mejl', 'Saknas']} active={1}>
      <div className="ap-mail">
        <div className="ap-mlist">
          <div className="ap-mtitle">Mejl</div>
          <span className="ap-mtabs"><span className="on">Alla</span><span>Olästa</span><span>Att bokföra</span></span>
          <div className="ap-mitem sel fg-in" style={d(0.4)}><i className="unread fg-out" style={d(1.6)} /><b>Telia</b><small>Din faktura för november</small><span className="ap-att"><Paperclip size={10} /> PDF</span></div>
          <div className="ap-mitem"><b>Kaffebaren</b><small>Kvitto på ditt köp</small><span className="ap-att"><Paperclip size={10} /> JPG</span></div>
          <div className="ap-mitem"><b>Kontorsbutiken</b><small>Orderbekräftelse</small></div>
        </div>
        <div className="ap-mview fg-in" style={d(1.0)}>
          <div className="ap-mfrom"><b>Telia</b><small>till företaget · i dag 09:12</small></div>
          <div className="ap-pdf"><span>FAKTURA</span><i /><i /><i className="short" /><b>499,00 kr</b></div>
          <Swap from={<span className="ap-btn">Spara som underlag</span>} to={<span className="ap-pill paid"><Check size={10} /> Sparad i Underlag</span>} at={2.4} />
        </div>
      </div>
    </AppWin>
  ),

  // Kundfakturor: den obetalda blir betald, raden byter färg.
  fak: () => (
    <AppWin title="Kundfakturor" button="+ Skapa faktura" foot={<><span>4 fakturor</span><span><b>Summa SEK 269 500,00</b></span></>}>
      <div className="ap-bar">
        <span className="ap-search"><Search size={12} />Fakturanr eller kund</span>
        <span className="ap-chips"><span className="all">Alla <em>4</em></span><span className="y">Obetald <em>1</em></span><span className="r">Förfallen <em>1</em></span><span className="g">Betald <em>2</em></span></span>
      </div>
      <Th cols={[['Nr', 'w1'], ['Kund', 'w3'], ['Förfallodatum', 'w2 mh'], ['Belopp', 'w2 r'], ['Status', 'w2 r']]} />
      <div className="ap-tr t-y to-g" style={{ '--d2': '2.2s' }}>
        <span className="w1 b">1012</span><span className="w3">Ekhagen Bygg AB</span><span className="w2 mh date">2026-12-29</span><span className="w2 r b">18 500,00</span>
        <span className="w2 r"><Swap from={<P k="unpaid">Obetald</P>} to={<Ok>Betald</Ok>} at={2.2} /></span>
      </div>
      <div className="ap-tr t-r"><span className="w1 b">1009</span><span className="w3">Exempelbygg AB</span><span className="w2 mh date">2026-11-23</span><span className="w2 r b">47 500,00</span><span className="w2 r"><P k="late">Förfallen</P></span></div>
      <div className="ap-tr t-g"><span className="w1 b">1011</span><span className="w3">Testfastigheter AB</span><span className="w2 mh date">2026-12-24</span><span className="w2 r b">72 500,00</span><span className="w2 r"><Ok>Betald</Ok></span></div>
      <div className="ap-tr t-g"><span className="w1 b">1008</span><span className="w3">Testdesign AB</span><span className="w2 mh date">2026-11-29</span><span className="w2 r b">131 000,00</span><span className="w2 r"><Ok>Betald</Ok></span></div>
      <div className="ap-toast fg-pop" style={d(2.7)}><Check size={13} /> Betalningen bokförd mot fakturan</div>
    </AppWin>
  ),

  // Leverantörsfakturor: bocka för de obetalda och ta ut en betalfil.
  lev: () => (
    <AppWin title="Leverantörsfakturor" tabs={['Fakturor', 'Leverantörer']} ghost={<span className="fg-press" style={d(1.9)}>Betalfil</span>} button="+ Ny">
      <Bar search="Fakturanr eller leverantör" seg={[['Alla', 3], ['Obetald', 3, 'y']]} />
      <Th cols={[['', 'w0'], ['Leverantör', 'w3'], ['Förfallodatum', 'w2 mh'], ['Belopp', 'w2 r'], ['Status', 'w2 r']]} />
      {([['Telia', '2026-11-28', '499 kr', 0.6], ['Fastighets AB Norra', '2026-11-30', '8 900 kr', 0.9], ['Grossisten', '2026-12-02', '3 240 kr', 1.2]] satisfies [string, string, string, number][]).map(([n, dt, amt, at]) => (
        <div key={n} className="ap-tr t-y">
          <span className="w0"><span className="fg-cb"><span style={d(at)}><Check size={11} /></span></span></span>
          <span className="w3 b">{n}</span><span className="w2 mh date">{dt}</span><span className="w2 r b">{amt}</span><span className="w2 r"><P k="unpaid">Obetald</P></span>
        </div>
      ))}
      <div className="ap-toast fg-pop" style={d(2.4)}><Download size={13} /> Betalfil till banken · 3 fakturor · 12 639 kr</div>
    </AppWin>
  ),

  // Bank: inlästa rader matchas en i taget.
  bank: () => (
    <AppWin title="Bank" tabs={['Transaktioner', 'Kontroll mot banken']} button="Importera transaktioner">
      <Bar search="Sök text, belopp" seg={[['Alla', 3], ['Ej hanterade', 0], ['Matchade', 3]]} on={0} />
      <Th cols={[['Datum', 'w2 mh'], ['Beskrivning', 'w4'], ['Belopp', 'w3 r'], ['Status', 'w2 r']]} />
      {([['2026-11-27', 'Ekhagen Bygg AB', 'Mot faktura 1042', '+18 500,00', true, 0.9], ['2026-11-27', 'Kortköp KAFFEBAREN', 'Mot kvitto', '−80,00', false, 1.4], ['2026-11-28', 'Telia', 'Mot leverantörsfaktura', '−499,00', false, 1.9]] satisfies [string, string, string, string, boolean, number][]).map(([dt, n, sub, amt, inc, at]) => (
        <div key={n} className="ap-tr">
          <span className="w2 mh date">{dt}</span>
          <span className="w4"><span className="ap-cell"><span><b className="n">{n}</b><small className="fg-in" style={d(at)}>{sub}</small></span></span></span>
          <span className={`w3 r b ${inc ? 'pos' : ''}`}>{amt} kr</span>
          <span className="w2 r"><Swap from={<span className="ap-tag warn">Ej hanterad</span>} to={<span className="ap-tag ok">Matchad</span>} at={at} /></span>
        </div>
      ))}
    </AppWin>
  ),

  // Moms: stegen går framåt och rutorna fylls i.
  moms: () => (
    <AppWin title="Skatt och bokslut" tabs={['Översikt', 'Moms', 'Bokslut']} active={1}>
      <div className="ap-sub"><b>Momsdeklaration kvartal 3 2026</b><small>Lämnas och betalas senast 12 november</small></div>
      <div className="ap-steps">
        {['Kontrollera', 'Granska', 'Bokför', 'Lämna in'].map((s, i) => (
          <span key={s} className="ap-step"><span className="dot"><em>{i + 1}</em><span className="ok" style={d(0.4 + i * 0.7)}><Check size={10} /></span></span>{s}</span>
        ))}
      </div>
      <div className="ap-box">
        <Th cols={[['Ruta', 'w1'], ['Betydelse', 'w5'], ['Belopp', 'w2 r']]} />
        {[['05', 'Momspliktig försäljning', '236 500 kr'], ['10', 'Utgående moms, 25 %', '59 125 kr'], ['48', 'Ingående moms att dra av', '9 199 kr']].map(([r, t, a], i) => (
          <div key={r} className="ap-tr fg-in" style={d(0.6 + i * 0.25)}><span className="w1 b">{r}</span><span className="w5">{t}</span><span className="w2 r b">{a}</span></div>
        ))}
        <div className="ap-tr total fg-in" style={d(1.5)}><span className="w1 b">49</span><span className="w5">Moms att betala</span><span className="w2 r red"><CountUp to={49926} suffix=" kr" delay={1500} /></span></div>
      </div>
    </AppWin>
  ),

  // Lön: novembers lönekörning blir klar, beloppen fylls i.
  lon: () => (
    <AppWin title="Anställda och lön" tabs={['Lönekörningar', 'Anställda']} button="+ Ny lönekörning">
      <Th cols={[['Månad', 'w2'], ['Lön före skatt', 'w3 r'], ['Utbetalning', 'w3 r mh'], ['Status', 'w3 r']]} />
      <div className="ap-tr new">
        <span className="w2 b">November</span>
        <span className="w3 r b"><span className="fg-pop" style={d(0.8)}>70 500 kr</span></span>
        <span className="w3 r mh"><span className="fg-pop" style={d(1.2)}>53 840 kr</span></span>
        <span className="w3 r"><Swap from={<span className="ap-link">Skapa lönekörning</span>} to={<span className="ap-tag ok">Klar</span>} at={1.8} /></span>
      </div>
      {[['Oktober', '70 500 kr', '53 840 kr'], ['September', '70 500 kr', '53 840 kr']].map(([m, a, b]) => (
        <div key={m} className="ap-tr"><span className="w2 b">{m}</span><span className="w3 r b">{a}</span><span className="w3 r mh">{b}</span><span className="w3 r"><span className="ap-tag ok">Klar</span></span></div>
      ))}
      <div className="ap-files">
        <span className="fg-file fg-pop" style={d(2.3)}><i>PDF</i> Lönebesked</span>
        <span className="fg-file fg-pop" style={d(2.5)}><i>XML</i> Arbetsgivardeklaration</span>
        <span className="fg-file fg-pop" style={d(2.7)}><i>FIL</i> Betalfil</span>
      </div>
    </AppWin>
  ),

  // Offerter: offerten accepteras och raden blir grön.
  off: () => (
    <AppWin title="Offerter" button="+ Ny offert">
      <Bar search="Sök offert eller kund" seg={[['Alla', 3], ['Utkast', 1], ['Väntar på svar', 1], ['Accepterad', 1]]} />
      <Th cols={[['Offertnr', 'w2'], ['Kund', 'w3'], ['Status', 'w3'], ['Belopp', 'w2 r']]} />
      <div className="ap-tr t-y to-g" style={{ '--d2': '1.6s' }}>
        <span className="w2 b">O-1003</span><span className="w3">Villa Ekhagen</span>
        <span className="w3"><Swap from={<P k="unpaid">Väntar på svar</P>} to={<P k="paid">Accepterad</P>} at={1.6} /></span><span className="w2 r b">24 500 kr</span>
      </div>
      <div className="ap-tr t-g"><span className="w2 b">O-1002</span><span className="w3">Testfastigheter AB</span><span className="w3"><P k="paid">Accepterad</P></span><span className="w2 r b">80 000 kr</span></div>
      <div className="ap-tr t-n"><span className="w2 b">O-1004</span><span className="w3">Exempelredovisning AB</span><span className="w3"><P k="draft">Utkast</P></span><span className="w2 r b">35 625 kr</span></div>
      <div className="ap-toast fg-pop" style={d(2.4)}><ArrowRight size={13} /> Gjord till faktura 1043, samma rader</div>
    </AppWin>
  ),

  // Order: levererat räknas upp och ordern blir fakturerad.
  order: () => (
    <AppWin title="Order" button="+ Ny order">
      <Bar search="Sök ordernr" seg={[['Alla', 3], ['Försenade', 0, 'r'], ['Att fakturera', 0, 'y'], ['Fakturerade', 2, 'g']]} />
      <Th cols={[['Nr', 'w1'], ['Kund', 'w3'], ['Levererat', 'w2 mh'], ['Belopp', 'w2 r'], ['', 'w2 r']]} />
      <div className="ap-tr to-g" style={{ '--d2': '2.4s' }}>
        <span className="w1">1009</span><span className="w3"><b>Café Hörnet</b><small>2 rader</small></span>
        <span className="w2 mh small"><Swap from={<span>0 av 15</span>} to={<span>15 av 15</span>} at={1.2} /></span>
        <span className="w2 r b">2 135 kr</span>
        <span className="w2 r"><span className="ap-swap">
          <span className="fg-out" style={d(1.2)}><P k="new">Ny</P></span>
          <span className="fg-popout" style={{ ...d(1.25), '--d2': '2.35s' }}><P k="unpaid">Att fakturera</P></span>
          <span className="fg-pop" style={d(2.4)}><Ok>Fakturerad</Ok></span>
        </span></span>
      </div>
      <div className="ap-tr t-g"><span className="w1">1004</span><span className="w3"><b>Exempelbygg AB</b><small>1 rad</small></span><span className="w2 mh small">1 av 1</span><span className="w2 r b">55 200 kr</span><span className="w2 r"><Ok>Fakturerad</Ok></span></div>
      <div className="ap-tr t-g"><span className="w1">1003</span><span className="w3"><b>Testdesign AB</b><small>2 rader</small></span><span className="w2 mh small">14 av 14</span><span className="w2 r b">34 600 kr</span><span className="w2 r"><Ok>Fakturerad</Ok></span></div>
    </AppWin>
  ),

  // Projekt: nyckeltalen räknas upp och tidsstaplarna växer.
  proj: () => (
    <AppWin title="Projekt och tid" tabs={['Projekt', 'Tidrapportering']} button="+ Nytt projekt">
      <div className="ap-kpis">
        <div><small>Att fakturera</small><b><CountUp to={39150} suffix=" kr" delay={300} /></b></div>
        <div><small>Nedlagd tid</small><b>71 h</b><span className="fg-bar"><span style={{ width: '68%', ...d(0.5) }} /></span></div>
        <div className="mh"><small>Resultat</small><b><CountUp to={93200} suffix=" kr" delay={500} /></b></div>
      </div>
      <Th cols={[['Projekt', 'w3'], ['Tid', 'w3'], ['Resultat', 'w2 r'], ['', 'w1 r']]} />
      {([['Kontorsflytt', '1001 · Exempelbygg AB', '36 av 60 h', '60%', '38 000 kr', 0.8, 'g'], ['Varumärkespaket', '1002 · Testdesign AB', '35 av 45 h', '78%', '55 200 kr', 1.1, 'b']] satisfies [string, string, string, string, string, number, string][]).map(([n, sub, t, w, res, at, dot]) => (
        <div key={n} className="ap-tr fg-in" style={d(at - 0.4)}>
          <span className="w3"><span className="ap-cell"><i className={`pdot ${dot}`} /><span><b>{n}</b><small>{sub}</small></span></span></span>
          <span className="w3"><small className="dark">{t}</small><span className="fg-bar"><span style={{ width: w, ...d(at) }} /></span></span>
          <span className="w2 r b">{res}</span><span className="w1 r"><span className="ap-tag ok">Pågår</span></span>
        </div>
      ))}
    </AppWin>
  ),

  // Lager: saldo per vara, en vara under beställningspunkten.
  lager: () => (
    <AppWin title="Artiklar och lager" tabs={['Artiklar', 'Lager', 'Prissättning']} active={1} button="+ Ny artikel">
      <Bar search="Sök artikel" seg={[['Alla', 3], ['Lågt', 1, 'y'], ['Slut', 0, 'r']]} />
      <Th cols={[['Artikelnr', 'w2 mh'], ['Benämning', 'w3'], ['Saldo', 'w3'], ['Värde', 'w2 r']]} />
      {([['KB-1', 'Kaffebönor 1 kg', 18, '45%', '3 420 kr', false, 0.3], ['FI-100', 'Filter 100-pack', 4, '10%', '196 kr', true, 0.6], ['MU-1', 'Muggar', 64, '80%', '8 864 kr', false, 0.9]] satisfies [string, string, number, string, string, boolean, number][]).map(([nr, n, q, w, v, low, at]) => (
        <div key={nr} className="ap-tr fg-in" style={d(at - 0.2)}>
          <span className="w2 mh date">{nr}</span><span className="w3 b">{n}</span>
          <span className="w3"><span className="ap-cell"><small className="dark">{q} st</small>{low && <span className="ap-tag warn fg-pop" style={d(1.5)}>Lågt</span>}</span><span className={`fg-bar${low ? ' low' : ''}`}><span style={{ width: w, ...d(at) }} /></span></span>
          <span className="w2 r b">{v}</span>
        </div>
      ))}
      <div className="ap-foot"><span>3 varor</span><span><b>Lagervärde <CountUp to={12480} suffix=" kr" delay={300} /></b></span></div>
    </AppWin>
  ),

  // Rapporter: nyckeltal överst och staplar för intäkter och utgifter.
  rap: () => (
    <AppWin title="Rapporter" tabs={['Översikt', 'Resultaträkning', 'Balansräkning']} ghost="Skriv ut / PDF">
      <div className="ap-kpis four">
        <div><small>Omsättning</small><b>612 tkr</b></div>
        <div><small>Resultat</small><b><CountUp to={184} suffix=" tkr" delay={300} /></b></div>
        <div className="mh"><small>Kassalikviditet</small><b>172 %</b></div>
        <div className="mh"><small>Kostnader</small><b>428 tkr</b></div>
      </div>
      <div className="ap-chart">
        <div className="ap-legend"><span><i className="in" /> Intäkter</span><span><i className="out" /> Utgifter</span></div>
        <div className="ap-bars">
          {([['jul', 52, 30], ['aug', 60, 34], ['sep', 55, 40], ['okt', 72, 44], ['nov', 68, 41], ['dec', 90, 52]] satisfies [string, number, number][]).map(([m, a, b], i) => (
            <div key={m}><span className="in" style={{ height: `${a}%`, animationDelay: `${0.5 + i * 0.1}s` }} /><span className="out" style={{ height: `${b}%`, animationDelay: `${0.55 + i * 0.1}s` }} /><em>{m}</em></div>
          ))}
        </div>
      </div>
    </AppWin>
  ),

  // ── Fakturering (/faktureringsprogram) ──
  // Ny faktura: kund, datum och rader; summan räknas medan raderna fylls i.
  // 20 h × 740 = 14 800, material 1 200, netto 16 000, moms 4 000, totalt 20 000.
  // Ny faktura som i appen (InvoiceDemo.jsx, 2026-11-30).
  fakNy: () => (
    <div className="ap-invoice ap-invoice-form fg-in" style={d(0.1)}><InvoiceForm /></div>
  ),

  // Fakturan som kunden får, som en riktig faktura (2026-11-30): InvoiceDemo.jsx.
  fakPdf: () => (
    <div className="ap-invoice fg-in" style={d(0.1)}><InvoicePaper level={4} /></div>
  ),

  // Kunder: en ny kund läggs till med uppgifterna från organisationsnumret.
  kunder: () => (
    <AppWin title="Kunder" button="+ Ny kund">
      <Bar search="Sök kund eller org.nr" seg={[['Alla', 4], ['Företag', 3], ['Privat', 1]]} />
      <Th cols={[['Namn', 'w4'], ['Org.nr', 'w3 mh'], ['Obetalt', 'w2 r']]} />
      <div className="ap-tr new fg-in" style={d(0.5)}>
        <span className="w4"><span className="ap-cell"><span className="ap-av">C</span><span><b>Café Hörnet AB</b><small className="fg-in" style={d(1.1)}>Kungsgatan 12, Umeå</small></span></span></span>
        <span className="w3 mh date">559214-8830</span>
        <span className="w2 r"><span className="ap-tag ok fg-pop" style={d(1.4)}>Hämtat</span></span>
      </div>
      {[['E', 'Ekhagen Bygg AB', '556677-1234', '20 000 kr'], ['T', 'Testdesign AB', '559001-4455', '–'], ['A', 'Anna Lind', 'Privatperson', '4 900 kr']].map(([l, n, o, ob]) => (
        <div key={n} className="ap-tr">
          <span className="w4"><span className="ap-cell"><span className="ap-av">{l}</span><b>{n}</b></span></span>
          <span className="w3 mh date">{o}</span><span className="w2 r b">{ob}</span>
        </div>
      ))}
    </AppWin>
  ),

  // ── Lön (/lon) ──
  // Lönekörningen: stegen bockas av och varje anställds lön räknas.
  // Arbetsgivaravgift 31,42 % av 70 500 = 22 151.
  lonKorning: () => (
    <AppWin title="Lönekörning november" button={<span className="fg-press" style={d(2.6)}>Bokför</span>}>
      <div className="ap-steps">
        {['Anställda', 'Lön', 'Granska', 'Bokför'].map((st, i) => (
          <span key={st} className="ap-step"><span className="dot"><em>{i + 1}</em><span className="ok" style={d(0.4 + i * 0.7)}><Check size={10} /></span></span>{st}</span>
        ))}
      </div>
      <Th cols={[['Anställd', 'w4'], ['Brutto', 'w2 r'], ['Skatt', 'w2 r mh'], ['Netto', 'w2 r']]} />
      <div className="ap-tr fg-in" style={d(0.6)}><span className="w4"><b>Johanna Exempel</b><small>Månadslön · tabell 33</small></span><span className="w2 r b">32 000</span><span className="w2 r mh">−7 040</span><span className="w2 r b">24 960</span></div>
      <div className="ap-tr fg-in" style={d(1.0)}><span className="w4"><span className="ap-cell"><span><b>Oskar Test</b><small>Månadslön · tabell 33</small></span><span className="ap-src fg-pop" style={d(1.6)}>+ Traktamente</span></span></span><span className="w2 r b">38 500</span><span className="w2 r mh">−9 362</span><span className="w2 r b">29 428</span></div>
      <div className="ap-foot"><span>Arbetsgivaravgift 22 151 kr</span><span><b>Utbetalas 25 nov</b></span></div>
    </AppWin>
  ),

  // Semester: intjänade, uttagna och kvarvarande dagar per anställd.
  semester: () => (
    <AppWin title="Anställda och lön" tabs={['Lönekörningar', 'Anställda', 'Semester']} active={2}>
      <Th cols={[['Anställd', 'w3'], ['Kvar', 'w3'], ['Uttagna', 'w2 r mh'], ['Skuld', 'w2 r']]} />
      {([['Johanna Exempel', 18, '72%', 7, '23 400 kr', 0.4], ['Oskar Test', 13, '52%', 12, '19 800 kr', 0.7]] satisfies [string, number, string, number, string, number][]).map(([n, kvar, w, ut, sk, at]) => (
        <div key={n} className="ap-tr fg-in" style={d(at - 0.2)}>
          <span className="w3 b">{n}</span>
          <span className="w3"><small className="dark">{kvar} av 25 dagar</small><span className="fg-bar"><span style={{ width: w, ...d(at) }} /></span></span>
          <span className="w2 r mh">{ut} dagar</span><span className="w2 r b">{sk}</span>
        </div>
      ))}
      <div className="ap-foot"><span>Sparade dagar flyttas till nästa år</span><span><b>Semesterskuld 43 200 kr</b></span></div>
    </AppWin>
  ),

  // Den anställde: anställning, lön, skattetabell och bankkonto.
  anstalld: () => (
    <div className="ap-win">
      <div className="ap-head">
        <span className="ap-back">← Anställda</span>
        <b className="ap-title">Johanna Exempel</b>
        <span className="ap-tag ok">Aktiv</span>
      </div>
      <div className="ap-sec ap-grid2">
        <div className="fg-in" style={d(0.2)}><small>Anställd sedan</small><b className="date">2025-05-01</b></div>
        <div className="fg-in" style={d(0.3)}><small>Anställning</small><b>Tillsvidare, heltid</b></div>
        <div className="fg-in" style={d(0.4)}><small>Månadslön</small><b>32 000 kr</b></div>
        <div className="fg-in" style={d(0.5)}><small>Skattetabell</small><b>33, kolumn 1</b></div>
        <div className="fg-in" style={d(0.6)}><small>Bankkonto för lönen</small><b>Swedbank ···· 4821</b></div>
        <div className="fg-in" style={d(0.7)}><small>Semester</small><b>18 dagar kvar</b></div>
      </div>
      <div className="ap-sec">
        <div className="ap-sh">Senaste lönebesked</div>
        {[['November 2026', '24 960 kr'], ['Oktober 2026', '24 960 kr']].map(([m, a], i) => (
          <div key={m} className="ap-tr fg-in" style={d(0.9 + i * 0.2)}><span className="w4"><span className="ap-cell"><span className="fg-file" style={{ padding: '3px 7px' }}><i>PDF</i></span><b>{m}</b></span></span><span className="w2 r b">{a}</span></div>
        ))}
      </div>
    </div>
  ),

  // ── Lager och artiklar (/bokforingsprogram-med-lager) ──
  // Prissättning: marginal mot målet 40 %. (189−110)/189 = 42 %, (39−28)/39 = 28 %,
  // (139−72)/139 = 48 %; förslaget 47 kr ger (47−28)/47 = 40 %.
  prissattning: () => (
    <AppWin title="Artiklar och lager" tabs={['Artiklar', 'Lager', 'Prissättning']} active={2}>
      <div className="ap-bar"><span className="ap-search"><Search size={12} />Sök artikel</span><span className="ap-tag ok">Målmarginal 40 %</span></div>
      <Th cols={[['Artikel', 'w4'], ['Inköp', 'w2 r mh'], ['Pris', 'w2 r'], ['Marginal', 'w3 r']]} />
      {([['Kaffebönor 1 kg', '110,00', '189,00', '42 %', false, 0.3], ['Filter 100-pack', '28,00', '39,00', '28 %', true, 0.6], ['Muggar', '72,00', '139,00', '48 %', false, 0.9]] satisfies [string, string, string, string, boolean, number][]).map(([n, ink, pr, mg, low, at]) => (
        <div key={n} className={'ap-tr fg-in' + (low ? ' t-y' : '')} style={d(at - 0.1)}>
          <span className="w4"><b>{n}</b>{low && <small className="fg-in" style={d(1.6)}>Förslag: 47 kr ger 40 %</small>}</span>
          <span className="w2 r mh">{ink}</span><span className="w2 r b">{pr}</span>
          <span className="w3 r"><span className={'ap-tag fg-pop ' + (low ? 'warn' : 'ok')} style={d(at + 0.4)}>{low ? mg + ' · under målet' : mg}</span></span>
        </div>
      ))}
    </AppWin>
  ),

  // Artikelregistret: varor och tjänster med pris, inköpspris och täckningsgrad.
  artiklar: () => (
    <AppWin title="Artiklar och lager" tabs={['Artiklar', 'Lager', 'Prissättning']} button="+ Ny artikel">
      <Bar search="Sök artikelnr eller EAN" seg={[['Alla', 4], ['Varor', 3], ['Tjänster', 1]]} />
      <Th cols={[['Artikelnr', 'w2 mh'], ['Benämning', 'w4'], ['Utpris', 'w2 r'], ['Inköpspris', 'w2 r mh'], ['TG', 'w1 r']]} />
      {[['KB-1', 'Kaffebönor 1 kg', 'EAN 7350012345678', '189,00', '110,00', '42 %'], ['FI-100', 'Filter 100-pack', 'Vara', '39,00', '28,00', '28 %'], ['MU-1', 'Muggar', 'Vara', '139,00', '72,00', '48 %'], ['K-100', 'Konsulttimme', 'Tjänst', '950,00', '–', '–']].map(([nr, n, sub, ut, ink, tg], i) => (
        <div key={nr} className="ap-tr fg-in" style={d(0.2 + i * 0.15)}>
          <span className="w2 mh date">{nr}</span><span className="w4"><b>{n}</b><small>{sub}</small></span>
          <span className="w2 r b">{ut}</span><span className="w2 r mh">{ink}</span><span className="w1 r"><span className="ap-tag ok">{tg}</span></span>
        </div>
      ))}
    </AppWin>
  ),

  // ── Bolagsformssidorna ──
  // Översikt (startsidan i appen): 676 200 − 220 400 − 123 967 = 331 833.
  // Översikt som appens startsida (2026-11-30): Hur det går med nyckeltal och
  // speglade staplar (intäkter upp, kostnader ned), Att göra och Utestående.
  // 676 200 − 344 367 = 331 833, marginal 49 %, kostnader 51 % av intäkterna.
  start: () => (
    <div className="sd">
      <div className="sd-hello fg-in" style={d(0.05)}>God morgon, Anna</div>
      <div className="sd-grid">
        <div className="sd-card sd-main">
          <div className="sd-top"><span><b>Hur det går</b><small>1 jan.–30 nov. 2026</small></span><span className="sd-seg"><i className="on">I år</i><i>12 mån</i></span></div>
          <div className="sd-kpis">
            <div><small><i className="g" />Resultat</small><b><CountUp to={331833} suffix=" kr" delay={250} /></b><em>Marginal 49 %</em></div>
            <div><small><i className="b" />Intäkter</small><b><CountUp to={676200} suffix=" kr" delay={350} /></b><em>Snitt 61 473 kr/mån</em></div>
            <div className="mh"><small><i className="r" />Kostnader</small><b><CountUp to={344367} suffix=" kr" delay={450} /></b><em>51 % av intäkterna</em></div>
          </div>
          <div className="sd-chart-h"><b>Utveckling</b><span className="sd-legend"><i className="b" /> Intäkter <i className="r" /> Kostnader</span></div>
          <div className="sd-chart">
            <span className="sd-zero" />
            {([['jan', 40, 22], ['feb', 46, 25], ['mar', 52, 26], ['apr', 55, 28], ['maj', 58, 29], ['jun', 62, 30], ['jul', 48, 27], ['aug', 70, 46], ['sep', 74, 44], ['okt', 80, 47], ['nov', 88, 50]] satisfies [string, number, number][]).map(([m, up, dn], i) => (
              <div key={m} className="sd-col">
                <span className="sd-up" style={{ height: `${up / 2}%`, animationDelay: `${0.35 + i * 0.06}s` }} />
                <span className="sd-dn" style={{ height: `${dn / 2}%`, animationDelay: `${0.45 + i * 0.06}s` }} />
                <em>{m}</em>
              </div>
            ))}
          </div>
        </div>
        <div className="sd-side">
          <div className="sd-card">
            <div className="sd-top"><span><b>Att göra</b></span><span className="sd-count">3</span></div>
            {[['Kundfakturor', 'Visa faktura', 'Faktura 1009 till Exempelbygg AB', '47 500 kr · förföll för 6 dagar sedan', 'late'], ['Moms och skatt', 'Gå till Skatt och bokslut', 'Momsdeklaration kvartal 4', 'Om 74 dagar', 'warn'], ['Bokföring', 'Bokför', '2 kvitton att bokföra', 'Leverantör och belopp finns', 'ok']].map(([grp, kick, t, sub, k], i) => (
              <div key={t} className="sd-todo fg-in" style={d(0.6 + i * 0.22)}>
                <small className="sd-grp">{grp}</small>
                <div className={'sd-task ' + k}><span><small>{kick}</small><b>{t}</b><em>{sub}</em></span><i /></div>
              </div>
            ))}
          </div>
          <div className="sd-card sd-out fg-in" style={d(1.3)}>
            <div className="sd-top"><span><b>Utestående</b></span></div>
            <div className="sd-out-row"><div><small><i className="b" />Att få in</small><b>116 500 kr</b><em>2 fakturor · 1 förfallen</em></div><div><small><i className="r" />Att betala</small><b>4 250 kr</b><em>1 faktura</em></div></div>
          </div>
        </div>
      </div>
    </div>
  ),

  // Resultaträkningen att visa styrelsen: 331 833 / 676 200 = 49 %.
  resultat: () => (
    <AppWin title="Rapporter" tabs={['Översikt', 'Resultaträkning', 'Balansräkning']} active={1} ghost="Skriv ut / PDF">
      <div className="ap-sub"><b>Resultaträkning 1 jan–29 nov 2026</b><small>Resultatet är 49 % av intäkterna, 12 % bättre än förra året.</small></div>
      {[['Nettoomsättning', '676 200'], ['Övriga externa kostnader', '−220 400'], ['Personalkostnader', '−123 967']].map(([t, a], i) => (
        <div key={t} className="ap-tr fg-in" style={d(0.3 + i * 0.2)}><span className="w5">{t}</span><span className="w2 r b">{a}</span></div>
      ))}
      <div className="ap-tr total fg-in" style={d(1.0)}><span className="w5 b">Rörelseresultat</span><span className="w2 r b"><CountUp to={331833} delay={1000} /></span></div>
    </AppWin>
  ),

  // Anläggningsregistret: tre tillgångar, avskrivning per månad och bokfört värde.
  anl: () => (
    <AppWin title="Anläggningstillgångar" button="+ Ny tillgång">
      <Th cols={[['Tillgång', 'w4'], ['Anskaffat', 'w2 r mh'], ['Per månad', 'w2 r'], ['Bokfört värde', 'w2 r']]} />
      {([['Dator', 'Datorer · 36 mån', '24 000', '667', 16000], ['Kontorsmöbler', 'Inventarier · 60 mån', '36 000', '600', 28800], ['Skrivare', 'Inventarier · 36 mån', '15 000', '417', 11250]] satisfies [string, string, string, string, number][]).map(([n, sub, a, m, v], i) => (
        <div key={n} className="ap-tr fg-in" style={d(0.3 + i * 0.2)}>
          <span className="w4"><b>{n}</b><small>{sub}</small></span>
          <span className="w2 r mh">{a}</span>
          <span className="w2 r">{m}</span>
          <span className="w2 r b"><CountUp to={v} delay={500 + i * 200} /></span>
        </div>
      ))}
      <div className="ap-foot"><span>Avskrivning november</span><span><b>1 684 kr</b> <span className="ap-tag ok fg-pop" style={d(1.4)}>Bokför alla</span></span></div>
    </AppWin>
  ),

  // Månadens avskrivningar i en verifikation: 667 + 1 017 = 1 684.
  anlVer: () => (
    <AppWin title="Verifikation H11" tabs={['Bokförd']} ghost="Rätta">
      <div className="ap-sub"><b>Avskrivningar november 2026</b><small>Bokförd från anläggningsregistret med ett klick.</small></div>
      <Th cols={[['Konto', 'w1'], ['Kontonamn', 'w4'], ['Debet', 'w2 r'], ['Kredit', 'w2 r']]} />
      {[['7835', 'Avskrivningar på datorer', '667,00', ''], ['1259', 'Ack. avskrivningar datorer', '', '667,00'], ['7832', 'Avskrivningar på inventarier', '1 017,00', ''], ['1229', 'Ack. avskrivningar inventarier', '', '1 017,00']].map(([k, n, db, kr], i) => (
        <div key={k} className="ap-tr fg-in" style={d(0.3 + i * 0.15)}><span className="w1 b">{k}</span><span className="w4">{n}</span><span className="w2 r">{db}</span><span className="w2 r">{kr}</span></div>
      ))}
      <div className="ap-tr total fg-in" style={d(1.0)}><span className="w1 b">Summa</span><span className="w4"><span className="ap-tag ok">Går jämnt ut</span></span><span className="w2 r b">1 684,00</span><span className="w2 r b">1 684,00</span></div>
    </AppWin>
  ),

  attgora: attGora('Inkomstdeklaration 2'),
  attgoraEf: attGora('NE-bilaga'),
  attgoraIdeell: attGora('Inkomstdeklaration 3'),

  // NE-bilagan: 412 000 − 58 300 − 74 900 = 278 800.
  ne: () => (
    <AppWin title="Skatt och bokslut" tabs={['Översikt', 'Moms', 'Bokslut']} active={2}>
      <div className="ap-sub"><b>NE-bilaga 2026</b><small>Förifylld ur bokföringen. Skriv över ett fält om något är fel.</small></div>
      {[['R1', 'Försäljning och utfört arbete', '412 000'], ['R5', 'Varor, material och tjänster', '−58 300'], ['R6', 'Övriga externa kostnader', '−74 900']].map(([r, t, a], i) => (
        <div key={r} className="ap-tr fg-in" style={d(0.3 + i * 0.25)}><span className="w1 b">{r}</span><span className="w5">{t}</span><span className="w2 r b">{a}</span></div>
      ))}
      <div className="ap-tr total fg-in" style={d(1.1)}><span className="w1 b">R11</span><span className="w5 b">Årets bokföringsmässiga resultat</span><span className="w2 r b"><CountUp to={278800} delay={1100} /></span></div>
      <div className="ap-files"><span className="fg-file fg-pop" style={d(1.8)}><i>SRU</i> Fil till Skatteverket</span><span className="fg-file fg-pop" style={d(2.0)}><i>PDF</i> Att kontrollera</span></div>
    </AppWin>
  ),

  // INK2: 1 240 000 − 310 000 − 640 000 = 290 000, skatt 20,6 % = 59 740.
  ink2: () => (
    <AppWin title="Skatt och bokslut" tabs={['Översikt', 'Moms', 'Bokslut']} active={2}>
      <div className="ap-steps">
        {['Räkenskapsschema', 'Justeringar', 'Huvudblankett'].map((st, i) => (
          <span key={st} className="ap-step"><span className="dot"><em>{i + 1}</em><span className="ok" style={d(0.4 + i * 0.6)}><Check size={10} /></span></span>{st}</span>
        ))}
      </div>
      <div className="ap-box">
        {[['3.1', 'Nettoomsättning', '1 240 000'], ['3.5', 'Övriga externa kostnader', '−310 000'], ['3.8', 'Personalkostnader', '−640 000']].map(([r, t, a], i) => (
          <div key={r} className="ap-tr fg-in" style={d(0.5 + i * 0.2)}><span className="w1 b">{r}</span><span className="w5">{t}</span><span className="w2 r b">{a}</span></div>
        ))}
        <div className="ap-tr total fg-in" style={d(1.2)}><span className="w1 b"></span><span className="w5 b">Resultat före skatt</span><span className="w2 r b">290 000</span></div>
        <div className="ap-tr fg-in" style={d(1.5)}><span className="w1 b"></span><span className="w5">Bolagsskatt 20,6 %</span><span className="w2 r red">59 740</span></div>
      </div>
      <div className="ap-files"><span className="fg-file fg-pop" style={d(2.0)}><i>SRU</i> INK2 till Skatteverket</span></div>
    </AppWin>
  ),

  // Årsredovisning K2: 120 000 + 230 260 = 350 260; 100 000 utdelas, 250 260 balanseras.
  arsred: () => (
    <AppWin title="Skatt och bokslut" tabs={['Översikt', 'Moms', 'Bokslut']} active={2}>
      <div className="ap-steps">
        {['Förvaltning', 'Resultat', 'Balans', 'Underskrift'].map((st, i) => (
          <span key={st} className="ap-step"><span className="dot"><em>{i + 1}</em><span className="ok" style={d(0.3 + i * 0.5)}><Check size={10} /></span></span>{st}</span>
        ))}
      </div>
      <div className="ap-doc2 fg-in" style={d(0.6)}>
        <b>Årsredovisning för Ditt Företag AB</b><small>Räkenskapsåret 2026 · K2</small>
        <div className="ap-sh" style={{ marginTop: 10 }}>Förslag till vinstdisposition</div>
        {[['Balanserat resultat', '120 000'], ['Årets resultat', '230 260'], ['Utdelas till aktieägarna', '100 000'], ['Balanseras i ny räkning', '250 260']].map(([t, a], i) => (
          <div key={t} className="ap-prow fg-in" style={d(1.0 + i * 0.2)}><span>{t}</span><span>{a}</span></div>
        ))}
      </div>
      <div className="ap-files"><span className="fg-file fg-pop" style={d(2.2)}><i>PDF</i> Att skriva under</span></div>
    </AppWin>
  ),

  // Handelsbolag: resultatet 420 000 delas lika på två delägare.
  delagare: () => (
    <AppWin title="Skatt och bokslut" tabs={['Översikt', 'Delägare', 'Bokslut']} active={1}>
      <Th cols={[['Delägare', 'w3'], ['Andel', 'w1 r'], ['Resultat', 'w2 r'], ['Uttag', 'w2 r mh']]} />
      {([['Anna Lind', '50 %', '210 000', '160 000', 0.3], ['Erik Berg', '50 %', '210 000', '145 000', 0.6]] satisfies [string, string, string, string, number][]).map(([n, a, r, u, at]) => (
        <div key={n} className="ap-tr fg-in" style={d(at)}><span className="w3"><b>{n}</b><small>Egen kontoserie</small></span><span className="w1 r">{a}</span><span className="w2 r b">{r}</span><span className="w2 r mh">{u}</span></div>
      ))}
      <div className="ap-foot"><span>Bokförs när året låses</span><span><b>Årets resultat 420 000</b></span></div>
      <div className="ap-files"><span className="fg-file fg-pop" style={d(1.4)}><i>N3A</i> Underlag Anna Lind</span><span className="fg-file fg-pop" style={d(1.6)}><i>N3A</i> Underlag Erik Berg</span></div>
    </AppWin>
  ),

  // INK4: 980 000 − 560 000 = 420 000, samma som delägarna delar på.
  ink4: () => (
    <AppWin title="Skatt och bokslut" tabs={['Översikt', 'Delägare', 'Bokslut']} active={2}>
      <div className="ap-steps">
        {['INK4R', 'INK4S', 'INK4DU'].map((st, i) => (
          <span key={st} className="ap-step"><span className="dot"><em>{i + 1}</em><span className="ok" style={d(0.4 + i * 0.6)}><Check size={10} /></span></span>{st}</span>
        ))}
      </div>
      <div className="ap-box">
        {[['Nettoomsättning', '980 000'], ['Kostnader', '−560 000']].map(([t, a], i) => (
          <div key={t} className="ap-tr fg-in" style={d(0.5 + i * 0.2)}><span className="w5">{t}</span><span className="w2 r b">{a}</span></div>
        ))}
        <div className="ap-tr total fg-in" style={d(1.0)}><span className="w5 b">Bolagets resultat</span><span className="w2 r b">420 000</span></div>
        <div className="ap-tr fg-in" style={d(1.3)}><span className="w5">Delägare: Anna Lind 50 %, Erik Berg 50 %</span><span className="w2 r"><span className="ap-tag ok">Klar</span></span></div>
      </div>
      <div className="ap-files"><span className="fg-file fg-pop" style={d(2.0)}><i>SRU</i> INK4 till Skatteverket</span></div>
    </AppWin>
  ),

  // Ideell förening: några frågor, sedan de bilagor som gäller.
  ink3: () => (
    <AppWin title="Skatt och bokslut" tabs={['Översikt', 'Bokslut']} active={1}>
      <div className="ap-sub"><b>Inkomstdeklaration 3</b><small>Svara på frågorna, så tar Bokix fram bilagorna som gäller er.</small></div>
      {([['Är föreningen allmännyttig?', 'Ja', 0.3], ['Har föreningen skattepliktig verksamhet?', 'Nej', 0.6], ['Har föreningen fastigheter?', 'Nej', 0.9]] satisfies [string, string, number][]).map(([q, a, at]) => (
        <div key={q} className="ap-tr fg-in" style={d(at)}><span className="w5">{q}</span><span className="w2 r"><span className="ap-tag ok">{a}</span></span></div>
      ))}
      <div className="ap-files"><span className="fg-file fg-pop" style={d(1.5)}><i>SRU</i> Särskild uppgift (INK3SUF)</span></div>
    </AppWin>
  ),
};

// Ordning som features.items i content/marketing/landing.js. Används även av /funktioner.
export const META = [
  { key: 'bok', icon: BookOpen, points: ['Läser av datum, belopp och moms från ett foto eller en PDF', 'Samma butik får samma konto som förra gången', 'Kvittot sparas i sju år, som lagen kräver'] },
  { key: 'underlag', icon: NavUnderlagIcon, points: ['Kvitton, fakturor och dokument på samma ställe', 'Koppla till en verifikation eller spara som dokument', 'Inget bokförs utan att du har sett det'] },
  { key: 'mejl', icon: Mail, points: ['En egen adress att skicka kvitton och fakturor till', 'Mejl utan bilaga sparas som PDF', 'Läs och sortera som i ett mejlprogram, även på telefonen'] },
  { key: 'fak', icon: NavCustomerInvoicesIcon, to: '/faktureringsprogram', points: ['Skickas från din egen Gmail eller annan e-post', 'Betalningen bokförs mot fakturan när den kommer in', 'Påminnelser och kreditfakturor när det behövs'] },
  { key: 'lev', icon: NavSupplierInvoicesIcon, points: ['Se vad som ska betalas och när', 'En betalfil till banken för flera fakturor på en gång', 'Betalningen bokförs när den syns på kontoutdraget'] },
  { key: 'bank', icon: Landmark, to: '/koppla-bank', points: ['Läs in kontoutdraget från din internetbank', 'Inbetalningar matchas mot fakturor, utbetalningar mot leverantörsfakturor och kvitton', 'Du lämnar aldrig ut någon bankinloggning'] },
  { key: 'moms', icon: NavTaxesIcon, points: ['Momsrutorna fylls i ur det du har bokfört', 'En fil att ladda upp hos Skatteverket', 'Vid årets slut: bokslut och inkomstdeklaration'] },
  { key: 'lon', icon: NavPayrollIcon, to: '/lon', points: ['Skatten räknas med Skatteverkets tabeller', 'Semestersaldot följer med på lönebeskedet', 'Arbetsgivardeklaration som fil och betalfil till banken'] },
  { key: 'off', icon: NavQuotesIcon, points: ['Skicka offerten direkt från Bokix', 'Gör om en accepterad offert till en faktura med ett klick', 'Raderna och priserna följer med'] },
  { key: 'order', icon: ClipboardList, points: ['En accepterad offert blir en order', 'Se vad som ska levereras, är levererat och fakturerat', 'Orderbekräftelse och följesedel som PDF, faktura med ett klick'], note: 'Order ingår i Handel, som kommer snart.' },
  { key: 'proj', icon: Briefcase, points: ['Koppla intäkter och kostnader till ett projekt', 'Logga tid per uppdrag', 'Se vad varje uppdrag ger'] },
  { key: 'lager', icon: Package, to: '/bokforingsprogram-med-lager', points: ['Antal och värde per vara', 'Varor under beställningspunkten markeras', 'En lista att räkna av vid inventeringen'], note: 'Lager ingår i Handel, som kommer snart.' },
  { key: 'rap', icon: NavReportsIcon, points: ['Resultat- och balansräkning', 'Huvudbok och nyckeltal', 'Valfri period, som PDF när du vill'] },
];

// Fyra områden i stället för tretton flikar (användaren 2026-11-30, som Spiris).
// Varje område bläddrar igenom sina delar; flikraden visar bara områdena.
export const FEATURE_GROUPS = [
  { key: 'bokforing', label: 'Bokföring', icon: BookOpen, keys: ['bok', 'underlag', 'mejl', 'bank', 'moms', 'rap'] },
  { key: 'fakturering', label: 'Fakturering', icon: NavCustomerInvoicesIcon, keys: ['fak', 'off', 'lev'] },
  { key: 'lon', label: 'Lön', icon: NavPayrollIcon, keys: ['lon'] },
  { key: 'handel', label: 'Projekt och lager', icon: Package, keys: ['proj', 'order', 'lager'] },
];
const ORDER = FEATURE_GROUPS.flatMap(g => g.keys.map(k => META.findIndex(m => m.key === k)));
const groupOf = (metaIdx: number) => FEATURE_GROUPS.findIndex(g => g.keys.includes(META[metaIdx].key));

// Gungningen: olika lutning och takt per bricka så de aldrig går i takt.
const BOB = [[-6, 6.2], [5, 7.1], [-4, 6.8], [7, 7.6], [-7, 6.5], [4, 7.3], [-5, 6.9], [6, 7.8], [-3, 6.6], [5, 7.4], [-6, 7.0], [4, 6.4], [-5, 7.5]];

// ── Mockupen för sig, för andra sidor (/funktioner m.fl.) ──────────────
// <MockupStyles /> en gång per sida, sedan <FeatureMockup name="fak" /> där
// den behövs. Animationen spelas när mockupen kommer in i bild.
const MK_CSS = `.mk:not(.mk-play) :is(.fg-in, .fg-pop, .fg-popout) { opacity: 0; }`;
export function MockupStyles() { return <style>{CSS + MK_CSS}</style>; }
export function FeatureMockup({ name }: { name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [play, setPlay] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined' || !('IntersectionObserver' in window)) { setPlay(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setPlay(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const Scene = SCENES[name];
  if (!Scene) return null;
  // data-mk: prerender hittar vyn och lägger dess bildfil i bildsitemapen (content/marketing/mockupImages.js).
  return <div ref={ref} className={play ? 'mk mk-play' : 'mk'} data-mk={name} aria-hidden="true"><Scene /></div>;
}

/** `items` från content/marketing/landing.js (features.items). */
/** En rad ur content/marketing/landing.js (features.items). */
export interface FeatureItem { title?: string; desc?: string }

export default function LandingFeatureGrid({ items }: { items: FeatureItem[] }) {
  const [active, setActive] = useState(ORDER[0]);
  const next = () => setActive((a) => ORDER[(ORDER.indexOf(a) + 1) % ORDER.length]);
  const [auto, setAuto] = useState(false);
  const [seen, setSeen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Spela utsnitten och starta bläddringen först när ytan syns.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof window === 'undefined' || !('IntersectionObserver' in window)) { setSeen(true); return undefined; }
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      setSeen(true);
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) setAuto(true);
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Timern står still när ytan inte syns (man har skrollat förbi).
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof window === 'undefined' || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Tonade kanter när det finns mer att rulla åt det hållet (raden bläddrar själv).
  const [edges, setEdges] = useState({ l: false, r: false });
  useEffect(() => {
    const row = tabsRef.current;
    if (!row) return undefined;
    const upd = () => setEdges({ l: row.scrollLeft > 4, r: row.scrollLeft + row.clientWidth < row.scrollWidth - 4 });
    upd();
    row.addEventListener('scroll', upd, { passive: true });
    window.addEventListener('resize', upd);
    return () => { row.removeEventListener('scroll', upd); window.removeEventListener('resize', upd); };
  }, []);

  // Håll den valda brickan synlig i raden när den rullar i sidled (mobil).
  useEffect(() => {
    const row = tabsRef.current; const tab = tabRefs.current[groupOf(active)];
    if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
    row.scrollTo({ left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2, behavior: 'smooth' });
  }, [active]);

  const choose = (i: number, focus?: boolean) => {
    setAuto(false);
    setActive(i);
    if (focus) tabRefs.current[groupOf(i)]?.focus();
  };
  // Ett område väljs med sin första del.
  const chooseGroup = (g: number, focus?: boolean) => choose(META.findIndex(m => m.key === FEATURE_GROUPS[g].keys[0]), focus);
  const onKey = (e: React.KeyboardEvent) => {
    const n = FEATURE_GROUPS.length; const g = groupOf(active);
    if (e.key === 'ArrowRight') { e.preventDefault(); chooseGroup((g + 1) % n, true); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); chooseGroup((g - 1 + n) % n, true); }
    if (e.key === 'Home') { e.preventDefault(); chooseGroup(0, true); }
    if (e.key === 'End') { e.preventDefault(); chooseGroup(n - 1, true); }
  };
  const activeGroup = FEATURE_GROUPS[groupOf(active)];

  const meta = META[active];
  const item: FeatureItem = items[active] || {};
  const Scene = SCENES[meta.key];
  const Icon = meta.icon;

  return (
    <>
      <style>{CSS}</style>
      {/* Ingen Reveal här: raden och visningen ska synas direkt (användaren 2026-11-29). */}
        <div className={`fx${auto ? ' auto' : ''}${inView ? '' : ' paused'}`} ref={rootRef}>
          <div className={`fx-tabs-wrap${edges.l ? ' fl' : ''}${edges.r ? ' fr' : ''}`}>
          <div className="fx-tabs" ref={tabsRef} role="tablist" aria-label="Funktioner i Bokix" onKeyDown={onKey}>
            {FEATURE_GROUPS.map((g, i) => {
              const TabIcon = g.icon;
              const on = g === activeGroup;
              return (
                <button
                  key={g.key}
                  ref={(el) => { tabRefs.current[i] = el; }}
                  type="button"
                  role="tab"
                  id={`fx-tab-${g.key}`}
                  aria-selected={on}
                  aria-controls="fx-panel"
                  tabIndex={on ? 0 : -1}
                  className={`fx-tab${on ? ' on' : ''}`}
                  onClick={() => chooseGroup(i)}
                >
                  <span className="fx-ico" style={{ '--r': `${BOB[i][0]}deg`, '--d': `${BOB[i][1]}s`, '--dl': `${-i * 0.9}s` }} aria-hidden="true">
                    <TabIcon size={24} />
                  </span>
                  <span className="fx-label">{g.label}</span>
                  <span className="fx-prog" aria-hidden="true">
                    {on && <span key={active} onAnimationEnd={next} />}
                  </span>
                </button>
              );
            })}
          </div>
          </div>
          {activeGroup.keys.length > 1 && (
            <div className="fx-subs" role="group" aria-label={`Delar i ${activeGroup.label}`}>
              {activeGroup.keys.map(k => {
                const idx = META.findIndex(m => m.key === k);
                return <button key={k} type="button" className={`fx-sub${idx === active ? ' on' : ''}`} aria-pressed={idx === active} onClick={() => choose(idx)}>{items[idx]?.title}</button>;
              })}
            </div>
          )}

          <div
            key={meta.key}
            id="fx-panel"
            role="tabpanel"
            aria-labelledby={`fx-tab-${meta.key}`}
            className={`fx-stage${seen ? ' play' : ''}`}
          >
            <div className="fx-copy">
              <span className="fx-kicker" aria-hidden="true"><Icon size={21} /></span>
              <h3 className="fx-title">{item.title}</h3>
              <p className="fx-desc">{item.desc}</p>
              <ul className="fx-points">
                {meta.points.map((pt, i) => (
                  <li key={pt} style={d(0.25 + i * 0.12)}><span className="fx-ck" aria-hidden="true"><Check size={13} /></span>{pt}</li>
                ))}
              </ul>
              {meta.note && <p className="fx-note">{meta.note}</p>}
              {meta.to && (
                <Link to={meta.to} className="fx-link">Läs mer om {String(item.title || '').toLowerCase()} <ArrowRight size={15} /></Link>
              )}
            </div>
            {/* data-mk-tabs: alla vyer i flikarna, för bildsitemapen (scripts/prerender.mjs). */}
            <div className="fx-scene" aria-hidden="true" data-mk-tabs={META.map(m => m.key).join(" ")}>
              <Scene />
            </div>
          </div>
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

export function OrgTypeCards({ links = {}, moreLabel = 'Läs mer' }: { links?: Record<string, string>; moreLabel?: string }) {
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

// ── Kopplingarna: fyra kort i samma stil som funktionerna ovan (2026-11-29) ──
// Logga på vit platta, vad man får i en mening och en liten händelse som
// dyker upp när kortet syns (Reveal sätter .lp-in). Bara riktiga kopplingar:
// Stripe och Zettle (Anslut i Inställningar), Bolagsverket (uppslag på
// organisationsnummer) och Skatteverkets filformat (laddas upp på skatteverket.se).
const CONN_CSS = `
  .cx { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px; max-width: 1180px; margin: 0 auto; text-align: left; }
  .cx > * { min-width: 0; }
  .cx-card { position: relative; min-width: 0; display: flex; flex-direction: column; height: 100%; background: #f4f6f3; border-radius: 24px; padding: 22px 20px 20px; transition: transform 0.3s ease, box-shadow 0.3s ease; }
  .cx-card:hover { transform: translateY(-3px); box-shadow: 0 26px 50px -34px rgba(15, 30, 20, 0.4); }
  html[data-theme="dark"] #lp-root .cx-card { background: #16241a; border: 1px solid rgba(255,255,255,0.05); }
  .cx-logo { display: flex; align-items: center; justify-content: center; height: 64px; padding: 0 16px; border-radius: 16px; align-self: flex-start; min-width: 64px;
    background: #ffffff; border: 1px solid rgba(17, 26, 20, 0.07); box-shadow: 0 12px 24px -16px rgba(10, 30, 20, 0.4); margin-bottom: 20px; }
  /* Mörkt läge: mörk platta, så att loggornas mörka versioner (vit text) syns. */
  html[data-theme="dark"] #lp-root .cx-logo { background: #1f3226; border-color: rgba(255,255,255,0.1); box-shadow: none; }
  .cx-kind { font-size: 12.5px; font-weight: 600; color: var(--mkt-muted); margin-bottom: 4px; }
  .cx-title { font-size: 18px; font-weight: 700; color: var(--mkt-ink); letter-spacing: -0.01em; margin: 0 0 8px; }
  .cx-text { font-size: 14.5px; line-height: 1.55; color: var(--mkt-ink-soft); margin: 0; }
  /* En bock uppe till höger som dyker upp när kortet syns. */
  .cx-check { position: absolute; top: 20px; right: 20px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--mkt-accent-green-soft); color: var(--mkt-accent-green-fg); }
  .lp-in .cx-check { animation: fgPop 0.45s cubic-bezier(.2,1.4,.4,1) both; animation-delay: var(--d, 0.6s); }
  @keyframes fgPop { 0% { opacity: 0; transform: scale(0.6); } 100% { opacity: 1; transform: scale(1); } }
  /* Kommande kopplingar (Shopify, WooCommerce) */
  .cx-soon { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px; margin: 22px auto 0; max-width: 1180px; }
  .cx-soon-q { display: inline-flex; align-items: center; gap: 8px; margin-left: 4px; }
  .cx-soon-label { font-size: 14.5px; font-weight: 600; color: var(--mkt-ink-soft); margin-right: 4px; }
  @media (max-width: 600px) { .cx-soon-label { flex-basis: 100%; text-align: center; margin: 0 0 2px; } }
  .cx-soon-ask { display: inline-flex; align-items: center; gap: 5px; font-size: 14.5px; font-weight: 700; color: var(--mkt-accent-green-fg); text-decoration: none; }
  .cx-soon-ask svg { transition: transform 0.2s ease; }
  .cx-soon-ask:hover svg { transform: translateX(3px); }
  .cx-soon-chip { display: inline-flex; align-items: center; gap: 8px; padding: 8px 16px 8px 13px; border-radius: 999px; font-size: 14px; font-weight: 700; color: var(--mkt-ink);
    background: var(--mkt-card-bg); border: 1px dashed rgba(17, 26, 20, 0.2); }
  html[data-theme="dark"] #lp-root .cx-soon-chip { background: #1b2c20; border-color: rgba(255,255,255,0.18); }
  .cx-soon-chip .fg-pill { display: inline-flex; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: #fbefd5; color: #8a5300; }
  html[data-theme="dark"] #lp-root .cx-soon-chip .fg-pill { background: rgba(245, 158, 11, 0.18); color: #f0b429; }
  @media (prefers-reduced-motion: reduce) { .lp-in .cx-check { animation: none; } }
  @media (max-width: 1180px) { .cx { grid-template-columns: repeat(6, minmax(0, 1fr)); } .cx > * { grid-column: span 2; } .cx > :nth-child(n+4) { grid-column: span 3; } }
  @media (max-width: 820px) { .cx { grid-template-columns: repeat(2, minmax(0, 1fr)); } .cx > *, .cx > :nth-child(n+4) { grid-column: auto; } .cx > :last-child { grid-column: span 2; } }
  @media (max-width: 600px) { .cx { grid-template-columns: minmax(0, 1fr); gap: 12px; } .cx > :last-child { grid-column: auto; } .cx-card { padding: 20px 18px 18px; border-radius: 20px; } }
`;

/** `items`: [{ key, Logo, logoHeight, title, text }]; `soon`: namn på kommande kopplingar. */
export function ConnectionCards({ items, soon = [], soonLabel }: {
  items: { key: string; Logo: React.ComponentType<{ height?: number }> | React.ComponentType<{ height?: number | string }>; logoHeight?: number | string; title: React.ReactNode; text: React.ReactNode }[];
  soon?: { name: string; Logo: React.ComponentType<{ height?: number }> | React.ComponentType<{ height?: number | string }> }[];
  soonLabel?: React.ReactNode;
}) {
  return (
    <>
      <style>{CONN_CSS}</style>
      <div className="cx">
        {items.map((it, i) => (
          <Reveal key={it.key} delay={i * 70} style={{ display: 'flex' }}>
            <div className="cx-card" style={{ flex: 1 }}>
              <span className="cx-logo">{/* Höjden som text (30px) går bara till loggor som tar text; Gmail och Shopify får tal. */}<it.Logo height={it.logoHeight as number} /></span>
              <h3 className="cx-title">{it.title}</h3>
              <p className="cx-text">{it.text}</p>
              <span className="cx-check" style={{ '--d': `${0.5 + i * 0.15}s` }} aria-hidden="true"><Check size={15} /></span>
            </div>
          </Reveal>
        ))}
      </div>
      {soon.length > 0 && (
        <Reveal delay={200}>
          <div className="cx-soon">
            {soonLabel && <span className="cx-soon-label">{soonLabel}</span>}
            {soon.map((n) => ( // { name, Logo }
              <span key={n.name} className="cx-soon-chip"><n.Logo height={18} />{n.name}</span>
            ))}
          </div>
        </Reveal>
      )}
    </>
  );
}

// ── Säkerhet i korthet (2026-11-29) ─────────────────────────────────────
// Fyra fakta, samma som /sakerhet säger (SecurityPage.jsx FACTS/CLOCKS och
// passkeys). En rad var, ikonbricka som i funktionsraden.
const SEC_CSS = `
  .sx { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; max-width: 1180px; margin: 0 auto; text-align: left; }
  .sx-card { height: 100%; background: var(--mkt-card-bg); border: 1px solid rgba(17, 26, 20, 0.06); border-radius: 22px; padding: 22px 20px; box-shadow: 0 20px 40px -32px rgba(15, 30, 20, 0.35); }
  html[data-theme="dark"] #lp-root .sx-card { background: #1b2c20; border-color: rgba(255,255,255,0.07); box-shadow: none; }
  .sx-ico { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 13px; margin-bottom: 16px; color: #ffffff; background: #111a14; }
  html[data-theme="dark"] #lp-root .sx-ico { color: #111a14; background: #f3f6f2; }
  .sx-title { font-size: 16.5px; font-weight: 700; color: var(--mkt-ink); margin: 0 0 6px; }
  .sx-text { font-size: 14.5px; line-height: 1.5; color: var(--mkt-muted); margin: 0; }
  @media (max-width: 1000px) { .sx { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 520px) { .sx { grid-template-columns: minmax(0, 1fr); gap: 10px; } .sx-card { display: grid; grid-template-columns: 42px minmax(0, 1fr); gap: 0 14px; padding: 18px; } .sx-ico { margin: 0; grid-row: span 2; } }
`;

const SEC_FACTS = [
  { icon: Lock, title: 'Krypterad', text: 'HTTPS hela vägen, och datan är krypterad i databasen.' },
  { icon: Server, title: 'Lagras i Sverige', text: 'Databasen och dina kvitton ligger i Stockholm.' },
  { icon: Fingerprint, title: 'Säker inloggning', text: 'Tvåfaktor med app, eller logga in med Face ID.' },
  { icon: Database, title: 'Sparas i sju år', text: 'Som lagen kräver, även om du säger upp abonnemanget.' },
];

export function SecurityFacts() {
  return (
    <>
      <style>{SEC_CSS}</style>
      <div className="sx">
        {SEC_FACTS.map((f, i) => {
          const I = f.icon;
          return (
            <Reveal key={f.title} delay={i * 70} style={{ display: 'flex' }}>
              <div className="sx-card" style={{ flex: 1 }}>
                <span className="sx-ico" aria-hidden="true"><I size={20} /></span>
                <h3 className="sx-title">{f.title}</h3>
                <p className="sx-text">{f.text}</p>
              </div>
            </Reveal>
          );
        })}
      </div>
    </>
  );
}
