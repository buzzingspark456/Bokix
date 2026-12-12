// Den gamla versionen som kunderna ser tills den nya (Inventory.jsx) släpps för alla.
// Bara admin får den nya, se newUnderlagOn i App.jsx (2026-11-22).
import React, { useMemo, useState, useEffect } from 'react';
import { lockedPeriodFor } from '../utils/fiscalYear';
import { Plus, Trash2, X, Search, Truck, AlertTriangle, Inbox, Download } from './icons';
import { confirmDialog } from './shared/ConfirmDialog';
import { Panel, Kpi, KpiGrid, usePalette } from './shared/Workspace';
import {
  STOCK_ACCOUNT_KINDS, valuateInventory, ledgerBalanceAt, buildInventoryVerification, deriveInvoiceMovements, findPurchaseLines,
} from '../utils/inventory';
import { downloadInventoryListPdf, downloadInventoryListCsv } from '../utils/inventoryListPdf';
import { t as tr } from '../i18n';
import { numberFormat } from '../utils/intlCache';
import './workspace.css';
import type { Article, Invoice, Verification } from '../types/domain';
import type { PurchaseLine } from '../utils/inventory';
import type { Move, Good, InventorySettings, InventoryCompany, SetInventoryCompany, StockRow, MovementForm } from './Inventory';

const fmt = (v: unknown) => numberFormat('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format((v || 0) as number);
const fmtKr = (v: number) => `${numberFormat('sv-SE', { maximumFractionDigits: 0 }).format(Math.round(v || 0))} kr`;
const fmtQty = (v: unknown) => numberFormat('sv-SE', { maximumFractionDigits: 2 }).format((v || 0) as number);
const pad = (n: number) => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `mv_${Date.now()}_${Math.random().toString(36).slice(2)}`);
// Klara färger för staplar och prickar (statusfärgernas textvarianter blir bruna i ljust läge).
const AMBER = '#f0a830';
const formatShort = (iso: string | undefined) => { if (!iso) return ''; const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' }); };

const MOVEMENT_TYPES = [
  { id: 'in', label: tr('lager.typeIn'), hint: tr('lager.typeInHint') },
  { id: 'out', label: tr('lager.typeOut'), hint: tr('lager.typeOutHint') },
  { id: 'count', label: tr('lager.typeCount'), hint: tr('lager.typeCountHint') },
];
// Orsak vid uttag, som i Shopify och Stocky. Påverkar inte värderingen,
// men syns i historiken så att svinn går att följa upp.
const OUT_REASONS = ['sale', 'shrink', 'damaged', 'own_use', 'return_supplier', 'other'];
const movementLabel = (m: Move) => {
  if (m.source === 'invoice') return m.type === 'in' ? tr('ui.retur_kreditfaktura') : tr('ui.sald_pa_faktura');
  const base = MOVEMENT_TYPES.find(t => t.id === m.type)?.label;
  return m.type === 'out' && m.reason ? `${base} · ${tr(`lager.reason_${m.reason}`)}` : base;
};

/** Saldot över tid för en vara, som punkter (datum, antal) för en liten kurva. */
function stockHistory(movements: Move[], articleId: string) {
  const list = movements.filter(m => m.articleId === articleId).slice()
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)));
  let qty = 0;
  const points: { date: string | undefined; qty: number }[] = [];
  list.forEach(m => {
    const q = Number(m.qty) || 0;
    if (m.type === 'in') qty += q;
    else if (m.type === 'out') qty = Math.max(0, qty - q);
    else if (m.type === 'count') qty = q;
    if (points.length && points[points.length - 1].date === m.date) points[points.length - 1].qty = qty;
    else points.push({ date: m.date, qty });
  });
  return points;
}

function Sparkline({ points, color, min }: { points: { date: string | undefined; qty: number }[]; color: string; min: number }) {
  if (points.length < 2) return null;
  const w = 100, h = 40;
  const max = Math.max(1, ...points.map(p => p.qty), min || 0);
  // Trappsteg: saldot ligger kvar tills nästa händelse. Tidsaxeln är riktiga dagar.
  const day = (iso: string | undefined) => new Date(iso!).getTime();
  const t0 = day(points[0].date), t1 = Math.max(day(points[points.length - 1].date), day(new Date().toISOString().slice(0, 10)));
  const X = (iso: string | undefined) => (t1 > t0 ? ((day(iso) - t0) / (t1 - t0)) * w : 0);
  const Y = (qty: number) => h - (qty / max) * (h - 4) - 2;
  const xy: [number, number][] = [];
  points.forEach((p, i) => { if (i > 0) xy.push([X(p.date), Y(points[i - 1].qty)]); xy.push([X(p.date), Y(p.qty)]); });
  xy.push([w, Y(points[points.length - 1].qty)]);
  const line = xy.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  return (
    <svg className="lg-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,${h} ${line} ${w},${h}`} style={{ fill: color, opacity: 0.12 }} />
      <polyline points={line} style={{ fill: 'none', stroke: color, strokeWidth: 1.6, vectorEffect: 'non-scaling-stroke' }} />
      {min > 0 && <line x1="0" x2={w} y1={h - (min / max) * (h - 4) - 2} y2={h - (min / max) * (h - 4) - 2} style={{ stroke: AMBER, strokeDasharray: '3 3', strokeWidth: 1, vectorEffect: 'non-scaling-stroke' }} />}
    </svg>
  );
}

/**
 * Lager — flik under Artiklar (2026-10-17), byggd efter Fortnox Lager,
 * Shopify och Sortly i Bokix startsidestil:
 *  - filterrad under sidhuvudet: Alla / I lager / Lågt / Slut och sök
 *  - överblick i grå rutor: lagervärde, varor, lågt lager, slut
 *  - varje vara som en ruta med saldo, stapel mot beställningspunkten och status
 *  - en egen sida (från höger) per vara: saldo över tid, beställningspunkt,
 *    snabbknappar, FIFO-partier och alla händelser med orsak
 * Beställningspunkterna sparas i inventorySettings.reorderPoints. Räkningen
 * (FIFO/vägt genomsnitt, lägsta värdets princip) ligger i utils/inventory.js.
 */
export default function Inventory({ articles = [], invoices = [], expenses = [], company, verifications = [], onAddVerification, setCompanyInfo, onAddArticle }: {
  articles?: Article[]; invoices?: Invoice[]; expenses?: NonNullable<Parameters<typeof findPurchaseLines>[0]['expenses']>;
  company: InventoryCompany | null | undefined; verifications?: Verification[];
  onAddVerification: (ver: NonNullable<ReturnType<typeof buildInventoryVerification>>) => void;
  setCompanyInfo: SetInventoryCompany; onAddArticle?: () => void;
  channelDays?: unknown; channelAvailable?: boolean; marginOn?: boolean;
}) {
  const manualMovements = useMemo(() => (company?.stockMovements || []) as Move[], [company?.stockMovements]);
  const settings: InventorySettings & { method: string; accountKind: string; lowestValue: boolean; stockFromInvoices: boolean; stockFromInvoicesSince: string | null; reorderPoints: Record<string, unknown> } = { method: 'avg', accountKind: 'handelsvaror', lowestValue: true, stockFromInvoices: false, stockFromInvoicesSince: '', reorderPoints: {}, ...(company?.inventorySettings || {}) };
  // Lagerutgångar ur fakturor räknas fram här och sparas aldrig, så en ändrad
  // eller raderad faktura ger rätt saldo direkt (se deriveInvoiceMovements).
  const invoiceMovements = useMemo(
    () => (settings.stockFromInvoices ? deriveInvoiceMovements({ invoices, articles, movements: manualMovements, since: settings.stockFromInvoicesSince || null }) : []),
    [settings.stockFromInvoices, settings.stockFromInvoicesSince, invoices, articles, manualMovements],
  );
  const movements = useMemo(() => [...manualMovements, ...invoiceMovements] as Move[], [manualMovements, invoiceMovements]);
  // Högsta saldot per vara i ett svep, inte alla händelser per rad (10 000 varor).
  const peakQty = useMemo(() => {
    const byArticle = new Map<string, Move[]>();
    for (const m of movements) { if (!m.articleId) continue; const l = byArticle.get(m.articleId); if (l) l.push(m); else byArticle.set(m.articleId, [m]); }
    const peaks = new Map<string, number>();
    for (const [id, list] of byArticle) peaks.set(id, Math.max(0, ...stockHistory(list, id).map(p => p.qty)));
    return peaks;
  }, [movements]);
  const lockedFor = (date: string) => lockedPeriodFor(date, company?.lockedFiscalYears);
  const goods = articles.filter(a => a.type === 'vara' && a.id) as Good[];
  const palette = usePalette(company);

  const [form, setForm] = useState<MovementForm | null>(null);
  const [error, setError] = useState('');
  const [closingDate, setClosingDate] = useState(`${new Date().getFullYear()}-12-31`);
  const [message, setMessage] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [purchaseDraft, setPurchaseDraft] = useState<Record<string, { articleId: string; qty: string }>>({});
  const [countSheet, setCountSheet] = useState<{ date: string; counts: Record<string, string> } | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  // 100 varor åt gången (10 000 varor, 2026-11-26), Visa fler hämtar nästa hundra.
  const [limit, setLimit] = useState(100);

  useEffect(() => {
    if (!detailId) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDetailId(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailId]);

  const setSetting = (patch: InventorySettings) => setCompanyInfo(prev => ({ ...prev, inventorySettings: { ...settings, ...(prev.inventorySettings || {}), ...patch } }));
  const saveMovements = (next: Move[]) => setCompanyInfo(prev => ({ ...prev, stockMovements: next }));
  const toggleFromInvoices = (on: boolean) => setSetting({ stockFromInvoices: on, stockFromInvoicesSince: on ? (settings.stockFromInvoicesSince || todayIso()) : settings.stockFromInvoicesSince });
  const setReorderPoint = (articleId: string, value: string) => {
    const next = { ...(settings.reorderPoints || {}) };
    if (value === '' || !(Number(value) > 0)) delete next[articleId];
    else next[articleId] = Number(value);
    setSetting({ reorderPoints: next });
  };

  const valuation = useMemo(
    () => valuateInventory({ articles, movements, method: settings.method, asOf: closingDate, applyLowestValue: settings.lowestValue }),
    [articles, movements, settings.method, settings.lowestValue, closingDate],
  );
  const kind = STOCK_ACCOUNT_KINDS.find(k => k.id === settings.accountKind) || STOCK_ACCOUNT_KINDS[0];
  const ledgerBalance = ledgerBalanceAt(verifications, kind.stockAccount, closingDate);
  const closing = buildInventoryVerification({
    date: closingDate, closingValue: valuation.bookValue, ledgerBalance, stockAccount: kind.stockAccount, changeAccount: kind.changeAccount,
  });
  const alreadyBooked = verifications.some(v => v.sourceId === `inventory_${closingDate}` && (v.status || 'booked') !== 'draft');
  const diff = Math.round((valuation.bookValue - ledgerBalance) * 100) / 100;

  // Alla varor syns, även de utan lagerhändelse (saldo 0), med status mot
  // beställningspunkten: slut, lågt eller i lager.
  const lineById = new Map(valuation.lines.map(l => [l.articleId, l]));
  const allRows = goods.map((g): StockRow => {
    const line = (lineById.get(g.id) || { articleId: g.id, articleNumber: g.articleNumber || '', description: g.description, qty: 0, unitCost: Number(g.purchasePrice) || 0, costValue: 0, bookValue: 0, writeDown: 0, shortfall: 0, layers: [] }) as StockRow;
    const min = Number(settings.reorderPoints?.[g.id]) || 0;
    const status = line.qty <= 0 ? 'out' : min > 0 && line.qty <= min ? 'low' : 'ok';
    return { ...line, min, status, salePrice: Number(g.unitPrice) || 0, unit: g.unit || tr('ui.st') };
  });
  const order: Record<string, number> = { low: 0, out: 1, ok: 2 };
  const q = search.trim().toLowerCase();
  const rows = allRows
    .filter(r => filter === 'all' || r.status === filter)
    .filter(r => !q || r.description.toLowerCase().includes(q) || (r.articleNumber || '').toLowerCase().includes(q))
    .sort((a, b) => order[a.status] - order[b.status] || a.description.localeCompare(b.description, 'sv'));
  const count = (s: string) => allRows.filter(r => r.status === s).length;
  const lowRows = allRows.filter(r => r.status === 'low');
  const issueRows = allRows.filter(r => r.shortfall > 0);
  // Inköp av varor ur leverantörsfakturor och kvitton som inte finns i lagret
  // än: från första lagerhändelsen, eller årets början om lagret är nytt.
  const firstMovement = manualMovements.map(m => m.date).filter(Boolean).sort()[0];
  const purchasesSince = settings.purchasesSince || firstMovement || `${new Date().getFullYear()}-01-01`;
  const purchases = useMemo(
    () => (goods.length ? findPurchaseLines({ expenses, articles, movements: manualMovements, ignored: settings.ignoredPurchases || [], since: purchasesSince }) : []),
    [expenses, articles, manualMovements, settings.ignoredPurchases, purchasesSince, goods.length],
  );
  const draftFor = (line: PurchaseLine) => purchaseDraft[line.key] || { articleId: (line.suggestedArticleId || '') as string, qty: '' };
  const setDraft = (line: PurchaseLine, patch: Partial<{ articleId: string; qty: string }>) => setPurchaseDraft(d => ({ ...d, [line.key]: { ...draftFor(line), ...patch } }));
  const receivePurchase = (line: PurchaseLine) => {
    const d = draftFor(line);
    const qty = Number(String(d.qty).replace(',', '.'));
    if (!d.articleId || !(qty > 0)) return;
    saveMovements([...manualMovements, {
      id: newId(), articleId: d.articleId, type: 'in', date: line.date, qty,
      unitCost: Math.round((line.net / qty) * 100) / 100, purchaseKey: line.key,
      note: [line.supplier, line.reference].filter(Boolean).join(' ') || undefined,
    }]);
  };
  const ignorePurchase = (line: PurchaseLine) => setSetting({ ignoredPurchases: [...(settings.ignoredPurchases || []), line.key] });

  // Inventering av alla varor på en gång: räknat antal per vara blir en
  // inventeringshändelse där det skiljer sig från saldot.
  const openCountSheet = () => setCountSheet({ date: todayIso(), counts: {} });
  const saveCountSheet = () => {
    const added: Move[] = [];
    allRows.forEach(r => {
      const raw = countSheet!.counts[r.articleId];
      if (raw === undefined || raw === '') return;
      const counted = Number(String(raw).replace(',', '.'));
      if (!(counted >= 0) || counted === r.qty) return;
      added.push({ id: newId(), articleId: r.articleId, type: 'count', date: countSheet!.date, qty: counted, note: tr('lager.countSheetNote') });
    });
    if (added.length) saveMovements([...manualMovements, ...added]);
    setCountSheet(null);
    setMessage(added.length ? tr('lager.countSaved', { n: added.length }) : tr('lager.countNoChange'));
  };

  const exportLines = valuation.lines.filter(l => l.qty > 0).map(l => ({ ...l, unit: goods.find(g => g.id === l.articleId)?.unit || 'st' }));
  const exportArgs = { company, date: closingDate, methodName: settings.method === 'fifo' ? 'FIFO' : tr('lager.methodAvg'), account: kind.stockAccount, lines: exportLines, total: valuation.bookValue, writeDown: valuation.writeDown };
  const inStock = allRows.filter(r => r.qty > 0);
  const totalUnits = inStock.reduce((s, r) => s + r.qty, 0);
  const detail = detailId ? allRows.find(r => r.articleId === detailId) : null;
  // Värdet per vara för fördelningsstapeln: de fyra största, resten som Övriga.
  const byValue = allRows.filter(r => r.bookValue > 0).sort((x, y) => y.bookValue - x.bookValue);
  const partColors = [palette.profit, palette.income, palette.costBar, '#a78bfa'];
  const valueParts = byValue.slice(0, 4).map((r, i) => ({ id: r.articleId, name: r.description, value: r.bookValue, color: partColors[i] }));
  if (byValue.length > 4) valueParts.push({ id: '__rest', name: tr('lager.others', { n: byValue.length - 4 }), value: byValue.slice(4).reduce((sum, r) => sum + r.bookValue, 0), color: 'var(--text-muted)' });

  const startMovement = (type: string, articleId?: string) => {
    const id = articleId || goods[0]?.id || '';
    setForm({ articleId: id, type, date: todayIso(), qty: '', unitCost: (goods.find(g => g.id === id)?.purchasePrice ?? '') as number | string, reason: 'sale', note: '' });
    setError('');
  };

  const saveMovement = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(form!.qty);
    if (!form!.articleId) return setError(tr('ui.valj_en_vara'));
    if (!(form!.type === 'count' ? qty >= 0 && form!.qty !== '' : qty > 0)) return setError(tr('ui.ange_ett_antal'));
    if (form!.type === 'in' && !(Number(form!.unitCost) >= 0 && form!.unitCost !== '')) return setError(tr('ui.ange_inkopspris_per_enhet'));
    saveMovements([...manualMovements, {
      id: newId(), articleId: form!.articleId, type: form!.type, date: form!.date, qty,
      unitCost: form!.type === 'in' ? Number(form!.unitCost) : undefined,
      reason: form!.type === 'out' ? form!.reason : undefined,
      note: form!.note.trim() || undefined,
    }]);
    setForm(null); setError('');
  };

  const removeMovement = async (m: Move) => {
    if (!(await confirmDialog(tr('ui.ta_bort_lagerhandelsen_varderingen_raknas_om')))) return;
    saveMovements(manualMovements.filter(x => x.id !== m.id));
  };

  const bookClosing = async () => {
    if (!closing) return;
    if (lockedFor(closingDate)) return setMessage(tr('ui.rakenskapsaret_ar_last', { v0: lockedFor(closingDate) }));
    if (!(await confirmDialog(tr('ui.bokfor_lagerjustering_kr_pa', { v0: closing.rows[0].debet ? '+' : '−', v1: fmt(Math.abs(diff)), stockAccount: kind.stockAccount })))) return;
    onAddVerification(closing);
    setMessage(tr('ui.lagerjusteringen_ar_bokford'));
  };

  const methodName = settings.method === 'fifo' ? tr('lager.methodFifo') : tr('lager.methodAvg');
  const statusPill = (r: StockRow) => (r.shortfall > 0
    ? <span className="agi-pill warn" title={tr('ui.fler_uttag_an_inleveranser_registrerade')}>{tr('lager.check')}</span>
    : r.status === 'out' ? <span className="agi-pill late">{tr('lager.outOfStock')}</span>
    : r.status === 'low' ? <span className="agi-pill warn">{tr('lager.low')}</span>
    : <span className="agi-pill ok">{tr('lager.inStockPill')}</span>);
  const barColor = (r: StockRow) => (r.status === 'out' ? palette.loss : r.status === 'low' ? AMBER : palette.profit);
  // Stapeln: saldot mot beställningspunkten (två gånger den = full stapel).
  // Utan beställningspunkt mot det högsta saldot varan haft.
  const barPct = (r: StockRow) => {
    const top = r.min > 0 ? r.min * 2 : Math.max(r.qty, peakQty.get(r.articleId) || 0, 1); // högsta saldot, räknat i ett svep (2026-11-26)
    return Math.max(0, Math.min(100, (r.qty / top) * 100));
  };
  const initial = (name: string | undefined) => (name || '?').trim().charAt(0).toUpperCase();

  return (
    <>

      <div className="ws-page">
        <Panel title={tr('ui.lager')} sub={tr('lager.overviewSub', { date: closingDate, method: methodName, account: kind.stockAccount })}
          actions={<>
            {goods.length > 0 && <button type="button" className="agi-btn" onClick={() => setListOpen(true)}><Download size={14} /> {tr('lager.countList')}</button>}
            <button type="button" className="agi-btn" onClick={() => setShowSettings(true)}>{tr('lager.settings')}</button>
          </>}>
          <div className="lg-hero">
            {/* Lagervärdet stort, och hur det fördelar sig på varorna. */}
            <div className="lg-hero-value">
              <span className="dash-kpi-card-label"><i className="dash-kpi-dot" style={{ background: palette.profit }} aria-hidden="true" />{tr('lager.stockValue')}</span>
              <span className="lg-hero-amount">{fmtKr(valuation.bookValue)}</span>
              <span className="dash-kpi-card-sub">{valuation.writeDown >= 1 ? tr('lager.afterWriteDown', { kr: fmtKr(valuation.writeDown) }) : tr('lager.unitsIn', { n: fmtQty(totalUnits), items: inStock.length })}</span>
              {valueParts.length > 0 && <>
                <div className="lg-split" aria-hidden="true">
                  {valueParts.map(v => <span key={v.id} style={{ flexGrow: v.value, background: v.color }} title={`${v.name}: ${fmtKr(v.value)}`} />)}
                </div>
                <ul className="lg-legend">
                  {valueParts.map(v => (
                    <li key={v.id}><i style={{ background: v.color }} aria-hidden="true" /><span>{v.name}</span><b>{fmtKr(v.value)}</b></li>
                  ))}
                </ul>
              </>}
            </div>
            {/* Lagerhälsa: hur många varor som finns, är låga eller slut. */}
            <div className="lg-hero-health">
              <span className="dash-kpi-card-label">{tr('lager.health')}</span>
              <div className="lg-health-bar" aria-hidden="true">
                {count('ok') > 0 && <span style={{ flexGrow: count('ok'), background: palette.profit }} />}
                {count('low') > 0 && <span style={{ flexGrow: count('low'), background: AMBER }} />}
                {count('out') > 0 && <span style={{ flexGrow: count('out'), background: palette.loss }} />}
              </div>
              <ul className="lg-health-list">
                {[['ok', tr('lager.inStockPill'), palette.profit], ['low', tr('lager.lowStock'), AMBER], ['out', tr('lager.outOfStock'), palette.loss]].map(([id, label, color]) => (
                  <li key={id}>
                    <button type="button" className={filter === id ? 'on' : ''} onClick={() => setFilter(filter === id ? 'all' : id)}>
                      <i style={{ background: color }} aria-hidden="true" /><span>{label}</span><b>{count(id)}</b>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {(purchases.length > 0 || lowRows.length > 0 || issueRows.length > 0 || (valuation.lines.length > 0 && closing && !alreadyBooked)) && (
            <div className="lg-todo">
              <div className="lg-todo-title">{tr('lager.todo')}</div>
              {purchases.length > 0 && (
                <button type="button" className="dash-today-btn dash-today-btn--brand lg-todo-row" onClick={() => setPurchaseOpen(true)}>
                  <span className="dash-today-lines">
                    <span className="dash-today-kicker">{tr('lager.purchasesKicker')}</span>
                    <span className="dash-today-title">{purchases.length === 1 ? tr('lager.purchasesOne') : tr('lager.purchasesMany', { n: purchases.length })}</span>
                    <span className="dash-today-detail">{tr('lager.purchasesDetail')}</span>
                  </span>
                  <span className="dash-today-ic" aria-hidden="true"><Inbox size={20} /></span>
                </button>
              )}
              {issueRows.map(r => (
                <button key={`issue-${r.articleId}`} type="button" className="dash-today-btn dash-today-btn--warn lg-todo-row" onClick={() => setDetailId(r.articleId)}>
                  <span className="dash-today-lines">
                    <span className="dash-today-kicker">{tr('lager.check')}</span>
                    <span className="dash-today-title">{r.description}</span>
                    <span className="dash-today-detail">{tr('lager.shortfall', { n: fmtQty(r.shortfall) })}</span>
                  </span>
                  <span className="dash-today-ic" aria-hidden="true"><AlertTriangle size={20} /></span>
                </button>
              ))}
              {lowRows.map(r => (
                <button key={r.articleId} type="button" className="dash-today-btn dash-today-btn--warn lg-todo-row" onClick={() => startMovement('in', r.articleId)}>
                  <span className="dash-today-lines">
                    <span className="dash-today-kicker">{tr('lager.reorder')}</span>
                    <span className="dash-today-title">{r.description}</span>
                    <span className="dash-today-detail">{tr('lager.reorderDetail', { qty: fmtQty(r.qty), min: fmtQty(r.min) })}</span>
                  </span>
                  <span className="dash-today-ic" aria-hidden="true"><Truck size={20} /></span>
                </button>
              ))}
              {valuation.lines.length > 0 && closing && !alreadyBooked && (
                <div className="dash-today-btn dash-today-btn--brand lg-todo-row" style={{ cursor: 'default' }}>
                  <span className="dash-today-lines">
                    <span className="dash-today-kicker">{tr('lager.bookKicker')}</span>
                    <span className="dash-today-title">{tr('ui.lagret_behover_justeras_med_kr', { v0: diff > 0 ? '+' : '−', v1: fmt(Math.abs(diff)) })}</span>
                    <span className="dash-today-detail">{tr('lager.ledgerVsStock', { account: kind.stockAccount, ledger: fmtKr(ledgerBalance), stock: fmtKr(valuation.bookValue) })}</span>
                  </span>
                  <input type="date" className="ws-input" style={{ width: 'auto', height: '36px' }} value={closingDate} aria-label={tr('ui.vardering_per_datum')} onChange={e => e.target.value && setClosingDate(e.target.value)} />
                  <button type="button" className="agi-btn primary" onClick={bookClosing}>{tr('lager.book')}</button>
                </div>
              )}
            </div>
          )}
          {alreadyBooked && <p className="ws-hint" style={{ marginTop: '12px' }}>{tr('ui.lagerjusteringen_per_ar_bokford', { closingDate })}</p>}
          {message && <p className="ws-hint" style={{ marginTop: '12px', color: 'var(--status-green-text)' }}>{message}</p>}
        </Panel>

        <Panel
          title={tr('lager.goods')}
          sub={goods.length === 0 ? null : filter !== 'all'
            ? <span className="lg-filter-chip">{tr('lager.showing', { what: ({ ok: tr('lager.inStockPill'), low: tr('lager.lowStock'), out: tr('lager.outOfStock') })[filter] })}<button type="button" onClick={() => setFilter('all')} aria-label={tr('lager.showAll')}><X size={13} /></button></span>
            : tr('lager.goodsSub')}
          actions={goods.length > 0 && <>
            {goods.length > 5 && (
              <div className="lg-search">
                <Search size={14} aria-hidden="true" />
                <input type="text" className="ws-input" placeholder={tr('lager.search')} value={search} onChange={e => { setSearch(e.target.value); setLimit(100); }} />
              </div>
            )}
            <button type="button" className="agi-btn" onClick={openCountSheet}>{tr('lager.typeCount')}</button>
            <button type="button" className="agi-btn" onClick={() => startMovement('out')}>{tr('lager.typeOut')}</button>
            <button type="button" className="agi-btn primary" onClick={() => startMovement('in')}><Plus size={14} /> {tr('lager.typeIn')}</button>
          </>}
        >
          {goods.length === 0 ? (
            <div className="ws-empty" style={{ padding: '28px 12px 12px' }}>
              <h3>{tr('lager.emptyTitle')}</h3>
              <p>{tr('ui.lagret_foljer_artiklar_av_typen')} <b>{tr('ui.vara')}</b>{tr('ui.lagg_till_en_vara_under_fliken_artiklar_for_att')}</p>
              <p style={{ marginTop: '-8px' }}>{tr('ui.inget_lager_varderat_annu_registrera_en_inlevera')}</p>
              {onAddArticle && <button type="button" className="agi-btn primary" onClick={onAddArticle}><Plus size={14} /> {tr('lager.addGood')}</button>}
            </div>
          ) : rows.length === 0 ? (
            <p className="ws-hint" style={{ padding: '12px 0' }}>{tr('lager.noMatch')}</p>
          ) : (
            <div className="lg-rows">
              <div className="lg-row lg-row-head" aria-hidden="true">
                <span>{tr('ui.vara')}</span><span>{tr('lager.inStock')}</span><span className="r">{tr('lager.unitCost')}</span><span className="r">{tr('ui.varde')}</span><span />
              </div>
              {rows.slice(0, limit).map(r => (
                <button key={r.articleId} type="button" className={`lg-row is-${r.status}`} style={{ '--pj': barColor(r) }} onClick={() => setDetailId(r.articleId)}>
                  <span className="lg-row-name">
                    <strong>{r.description}</strong>
                    {r.shortfall > 0
                      ? <small className="lg-issue">{tr('lager.shortfall', { n: fmtQty(r.shortfall) })}</small>
                      : (r.articleNumber || r.layers.length > 1) && <small>{[r.articleNumber, r.layers.length > 1 ? tr('lager.batchCount', { n: r.layers.length }) : null].filter(Boolean).join(' · ')}</small>}
                  </span>
                  <span className="lg-row-stock">
                    <span className="lg-row-qty"><b>{fmtQty(r.qty)}</b> {r.unit}{r.min > 0 && <small>{tr('lager.minShort', { n: fmtQty(r.min) })}</small>}</span>
                    <span className="pz-track"><span style={{ width: `${barPct(r)}%` }} />{r.min > 0 && <em style={{ left: '50%' }} />}</span>
                  </span>
                  <span className="r lg-row-num">{r.unitCost > 0 ? `${fmt(r.unitCost)} kr` : '–'}</span>
                  <span className="r lg-row-num strong">{fmtKr(r.bookValue)}</span>
                  <span className="r">{statusPill(r)}</span>
                </button>
              ))}
              {rows.length > limit && (
                <button type="button" className="agi-btn" style={{ display: 'flex', margin: '12px auto 0' }} onClick={() => setLimit(n => n + 100)}>{tr('ui.visa_fler_rader', { count: rows.length - limit })}</button>
              )}
            </div>
          )}
        </Panel>

        {settings.stockFromInvoices && (
          <p className="ws-hint">
            {tr('ui.dra_av_lagret_automatiskt_nar_jag_fakturerar')}: {invoiceMovements.length === 0
              ? tr('ui.inga_fakturarader_hittades_an_raden_maste_ha_sam')
              : tr('ui.fakturarader_raknas_med_lagg_inte_in_samma_forsa', { length: invoiceMovements.length })}
          </p>
        )}
      </div>

      {/* Varans egen sida, inglidande från höger som i Shopify och Zoho. */}
      {detail && (() => {
        const history = movements.filter(m => m.articleId === detail.articleId).sort((a, b) => String(b.date).localeCompare(String(a.date)));
        const points = stockHistory(movements, detail.articleId);
        const margin = detail.salePrice > 0 ? Math.round(((detail.salePrice - detail.unitCost) / detail.salePrice) * 1000) / 10 : null;
        return (
          <div className="lg-drawer-overlay" onClick={() => setDetailId(null)}>
            <aside className="lg-drawer" onClick={e => e.stopPropagation()} aria-label={detail.description}>
              <div className="lg-drawer-head">
                <span className="lg-avatar lg" aria-hidden="true">{initial(detail.description)}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h2 className="wsp-title" style={{ fontSize: '19px' }}>{detail.description}</h2>
                  <p className="wsp-sub">{[detail.articleNumber, methodName].filter(Boolean).join(' · ')}</p>
                </div>
                {statusPill(detail)}
                <button type="button" className="modal-close" onClick={() => setDetailId(null)} aria-label={tr('ui.stang')}><X size={18} /></button>
              </div>

              <div className="lg-drawer-body">
                {detail.shortfall > 0 && (
                  <div className="ws-notice warn">
                    <div><strong>{tr('lager.shortfall', { n: fmtQty(detail.shortfall) })}</strong><p>{tr('lager.shortfallHint')}</p></div>
                    <button type="button" className="agi-btn primary" onClick={() => startMovement('in', detail.articleId)}>{tr('lager.addReceipt')}</button>
                  </div>
                )}
                <div className="ws-card-actions">
                  <button type="button" className="agi-btn primary" onClick={() => startMovement('in', detail.articleId)}><Plus size={14} /> {tr('lager.typeIn')}</button>
                  <button type="button" className="agi-btn" onClick={() => startMovement('out', detail.articleId)}>{tr('lager.typeOut')}</button>
                  <button type="button" className="agi-btn" onClick={() => startMovement('count', detail.articleId)}>{tr('lager.typeCount')}</button>
                </div>

                <KpiGrid>
                  <Kpi dot={barColor(detail)} label={tr('lager.inStock')} value={`${fmtQty(detail.qty)} ${detail.unit}`} sub={detail.min ? tr('lager.minShort', { n: fmtQty(detail.min) }) : tr('lager.noMin')} />
                  <Kpi dot={palette.profit} label={tr('ui.varde')} value={fmtKr(detail.bookValue)} sub={tr('lager.costEach', { price: fmt(detail.unitCost) })} />
                  <Kpi dot={palette.income} label={tr('lager.salePrice')} value={`${fmt(detail.salePrice)} kr`} sub={margin != null ? tr('lager.marginIs', { n: String(margin).replace('.', ',') }) : '—'} />
                </KpiGrid>

                {points.length >= 2 && (
                  <div className="lg-chart">
                    <div className="lg-chart-head"><span>{tr('lager.stockOverTime')}</span><span>{formatShort(points[0].date)} – {formatShort(points[points.length - 1].date)}</span></div>
                    <Sparkline points={points} color={palette.income} min={detail.min} />
                  </div>
                )}

                <div className="lg-min">
                  <div>
                    <label className="ws-label" htmlFor="lg-min">{tr('lager.reorderPoint')}</label>
                    <p className="ws-hint">{tr('lager.reorderHint')}</p>
                  </div>
                  <div className="ws-input-suffix" style={{ width: '120px', flexShrink: 0 }}>
                    <input id="lg-min" type="number" min="0" className="ws-input" placeholder="0" value={detail.min || ''} onChange={e => setReorderPoint(detail.articleId, e.target.value)} />
                    <span>{detail.unit}</span>
                  </div>
                </div>

                <div className="ws-card">
                  <div className="ws-card-head">
                    <div>
                      <h3 className="ws-card-title" style={{ fontSize: '14.5px' }}>{tr('lager.batches')}</h3>
                      <p className="ws-card-sub">{settings.method === 'fifo' ? tr('lager.batchesFifo') : tr('lager.batchesAvg', { price: fmt(detail.unitCost) })}</p>
                    </div>
                  </div>
                  {detail.layers.length === 0 ? <div className="ws-rows-empty">{tr('lager.noBatches')}</div> : (
                    <ul className="ws-rows">
                      {detail.layers.map((l, i) => (
                        <li key={`${l.date}-${i}`}>
                          <span className="date">{formatShort(l.date) || '—'}</span>
                          <span className="grow">{fmtQty(l.qty)} {detail.unit} × {fmt(l.cost)} kr{i === 0 && settings.method === 'fifo' && detail.layers.length > 1 ? <span className="muted"> · {tr('lager.sellsFirst')}</span> : null}</span>
                          <span className="num">{fmtKr(l.qty * l.cost)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="ws-card">
                  <div className="ws-card-head"><h3 className="ws-card-title" style={{ fontSize: '14.5px' }}>{tr('lager.history')}</h3><span className="ws-hint">{history.length}</span></div>
                  {history.length === 0 ? <div className="ws-rows-empty">{tr('lager.noHistory')}</div> : (
                    <ul className="ws-rows">
                      {history.map(m => (
                        <li key={m.id}>
                          <span className="date">{formatShort(m.date)}</span>
                          <span className="grow">
                            {movementLabel(m)}
                            {m.source === 'invoice' && m.invoiceNumber ? <span className="muted"> · {tr('ui.faktura', { invoiceNumber: m.invoiceNumber })}</span> : null}
                            {m.note ? <span className="muted"> · {m.note}</span> : null}
                          </span>
                          <span className="num" style={{ color: m.type === 'out' ? 'var(--status-red-text)' : m.type === 'in' ? 'var(--status-green-text)' : 'var(--text-main)' }}>
                            {m.type === 'out' ? '−' : m.type === 'count' ? '= ' : '+'}{fmtQty(m.qty)}
                          </span>
                          {m.type === 'in' && m.source !== 'invoice' && <span className="muted" style={{ width: '82px', textAlign: 'right' }}>{fmt(m.unitCost)} kr</span>}
                          {m.source === 'invoice'
                            ? <span className="muted">{tr('ui.automatiskt')}</span>
                            : <button type="button" className="ws-icon-btn" title={tr('ui.ta_bort')} onClick={() => removeMovement(m)}><Trash2 size={14} /></button>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </aside>
          </div>
        );
      })()}

      {/* Inköp att lägga in: välj vara och antal, styckpriset räknas ut. */}
      {purchaseOpen && (
        <div className="modal-overlay" onClick={() => setPurchaseOpen(false)}>
          <div className="modal-content" style={{ maxWidth: '640px' }} onClick={ev => ev.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">{tr('lager.purchasesTitle')}</h2>
                <p className="wsp-sub">{tr('lager.purchasesSub')}</p>
              </div>
              <button type="button" className="modal-close" onClick={() => setPurchaseOpen(false)}><X size={18} /></button>
            </div>
            {purchases.length === 0 ? <p className="ws-hint">{tr('lager.purchasesNone')}</p> : (
              <div className="lg-purchases">
                {purchases.map(line => {
                  const d = draftFor(line);
                  const q = Number(String(d.qty).replace(',', '.'));
                  return (
                    <div key={line.key} className="lg-purchase">
                      <div className="lg-purchase-top">
                        <div style={{ minWidth: 0 }}>
                          <strong>{line.supplier || tr('lager.unknownSupplier')}{line.reference ? ` · ${line.reference}` : ''}</strong>
                          <small>{formatShort(line.date)} · {tr('lager.account', { account: line.account })}{line.text ? ` · ${line.text}` : ''}</small>
                        </div>
                        <b>{fmt(line.net)} kr</b>
                      </div>
                      <div className="lg-purchase-form">
                        <select className="ws-input" value={d.articleId} onChange={ev => setDraft(line, { articleId: ev.target.value })} aria-label={tr('ui.vara')}>
                          <option value="">{tr('lager.pickGood')}</option>
                          {goods.map(g => <option key={g.id} value={g.id}>{g.description}</option>)}
                        </select>
                        <div className="ws-input-suffix"><input className="ws-input" inputMode="decimal" placeholder={tr('ui.antal')} value={d.qty} onChange={ev => setDraft(line, { qty: ev.target.value })} /><span>{tr('ui.st')}</span></div>
                        <span className="ws-hint lg-purchase-each">{q > 0 ? tr('lager.eachPrice', { price: fmt(line.net / q) }) : ''}</span>
                        <button type="button" className="agi-btn primary" disabled={!d.articleId || !(q > 0)} onClick={() => receivePurchase(line)}>{tr('lager.receive')}</button>
                        <button type="button" className="agi-btn" onClick={() => ignorePurchase(line)}>{tr('lager.notStock')}</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Inventering av alla varor på en gång. */}
      {countSheet && (
        <div className="modal-overlay" onClick={() => setCountSheet(null)}>
          <div className="modal-content" style={{ maxWidth: '620px' }} onClick={ev => ev.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">{tr('lager.countSheetTitle')}</h2>
                <p className="wsp-sub">{tr('lager.countSheetSub')}</p>
              </div>
              <button type="button" className="modal-close" onClick={() => setCountSheet(null)}><X size={18} /></button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px', flexWrap: 'wrap' }}>
              <label className="ws-label" style={{ margin: 0 }} htmlFor="lg-count-date">{tr('ui.datum')}</label>
              <input id="lg-count-date" type="date" className="ws-input" style={{ width: 'auto' }} value={countSheet.date} onChange={ev => setCountSheet(c => ({ ...c!, date: ev.target.value }))} />
              <button type="button" className="agi-btn" style={{ marginLeft: 'auto' }} onClick={() => setCountSheet(c => ({ ...c!, counts: Object.fromEntries(allRows.map(r => [r.articleId, fmtQty(r.qty).replace(/\s/g, '')])) }))}>{tr('lager.fillBook')}</button>
            </div>
            <div className="lg-count-sheet">
              <div className="lg-count-row head"><span>{tr('ui.vara')}</span><span className="r">{tr('lager.booked')}</span><span className="r">{tr('lager.counted')}</span><span className="r">{tr('lager.diffShort')}</span></div>
              {allRows.map(r => {
                const raw = countSheet.counts[r.articleId] ?? '';
                const counted = raw === '' ? null : Number(String(raw).replace(',', '.'));
                const dlt = counted == null || Number.isNaN(counted) ? null : counted - r.qty;
                return (
                  <div key={r.articleId} className="lg-count-row">
                    <span className="ws-name-text"><strong>{r.description}</strong>{r.articleNumber && <small>{r.articleNumber}</small>}</span>
                    <span className="r">{fmtQty(r.qty)}</span>
                    <span className="r"><input className="ws-input" inputMode="decimal" placeholder="–" value={raw} onChange={ev => setCountSheet(c => ({ ...c!, counts: { ...c!.counts, [r.articleId]: ev.target.value } }))} aria-label={`${tr('lager.counted')} ${r.description}`} /></span>
                    <span className={`r lg-diff${dlt! > 0 ? ' up' : dlt! < 0 ? ' down' : ''}`}>{dlt == null ? '' : dlt === 0 ? '±0' : `${dlt > 0 ? '+' : '−'}${fmtQty(Math.abs(dlt))}`}</span>
                  </div>
                );
              })}
            </div>
            <div className="modal-footer">
              <button type="button" className="agi-btn" onClick={() => setCountSheet(null)}>{tr('ui.avbryt')}</button>
              <button type="button" className="agi-btn primary" onClick={saveCountSheet}>{tr('lager.saveCount')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Inventeringslistan som PDF eller CSV. */}
      {listOpen && (
        <div className="modal-overlay" onClick={() => setListOpen(false)}>
          <div className="modal-content" style={{ maxWidth: '460px' }} onClick={ev => ev.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{tr('lager.countList')}</h2>
              <button type="button" className="modal-close" onClick={() => setListOpen(false)}><X size={18} /></button>
            </div>
            <div className="ws-form">
              <p className="ws-hint">{tr('lager.countListHint')}</p>
              <div>
                <label className="ws-label" htmlFor="lg-list-date">{tr('ui.vardering_per_datum')}</label>
                <input id="lg-list-date" type="date" className="ws-input" value={closingDate} onChange={ev => ev.target.value && setClosingDate(ev.target.value)} />
              </div>
              <div className="lg-list-sum"><span>{(exportLines.length === 1 ? tr('lager.listSummaryOne') : tr('lager.listSummary', { n: exportLines.length }))}</span><b>{fmtKr(valuation.bookValue)}</b></div>
              <div className="modal-footer" style={{ marginTop: 0 }}>
                <button type="button" className="agi-btn" onClick={() => downloadInventoryListCsv(exportArgs)}>CSV</button>
                <button type="button" className="agi-btn primary" onClick={() => { downloadInventoryListPdf(exportArgs); }}><Download size={14} /> PDF</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lagerhändelse: tre typer som flikar, orsak vid uttag. */}
      {form && (
        <div className="modal-overlay" style={{ zIndex: 1300 }} onClick={() => setForm(null)}>
          <div className="modal-content" style={{ maxWidth: '480px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{MOVEMENT_TYPES.find(t => t.id === form.type)?.label}</h2>
              <button type="button" className="modal-close" onClick={() => setForm(null)}><X size={18} /></button>
            </div>
            <form className="ws-form" onSubmit={saveMovement}>
              <div className="ws-seg" style={{ alignSelf: 'flex-start' }}>
                {MOVEMENT_TYPES.map(t => <button key={t.id} type="button" className={form.type === t.id ? 'on' : ''} onClick={() => setForm(f => ({ ...f!, type: t.id }))}>{t.label}</button>)}
              </div>
              <p className="ws-hint" style={{ marginTop: '-6px' }}>{MOVEMENT_TYPES.find(t => t.id === form.type)?.hint}</p>
              <div>
                <label className="ws-label">{tr('ui.vara')}</label>
                <select className="ws-input" value={form.articleId} onChange={e => setForm(f => ({ ...f!, articleId: e.target.value, unitCost: goods.find(g => g.id === e.target.value)?.purchasePrice ?? f!.unitCost }))}>
                  {goods.map(g => <option key={g.id} value={g.id}>{g.description}</option>)}
                </select>
              </div>
              <div className="ws-grid2">
                <div><label className="ws-label">{tr('ui.datum')}</label><input type="date" className="ws-input" value={form.date} onChange={e => setForm(f => ({ ...f!, date: e.target.value }))} /></div>
                <div>
                  <label className="ws-label">{form.type === 'count' ? tr('lager.countedQty') : tr('ui.antal')}</label>
                  <div className="ws-input-suffix"><input type="number" step="any" min="0" className="ws-input" value={form.qty} autoFocus onChange={e => setForm(f => ({ ...f!, qty: e.target.value }))} /><span>{tr('ui.st')}</span></div>
                </div>
              </div>
              {form.type === 'in' && (
                <div>
                  <label className="ws-label">{tr('ui.inkopspris_per_enhet_kr_exkl_moms')}</label>
                  <div className="ws-input-suffix"><input type="number" step="0.01" min="0" className="ws-input" value={form.unitCost} onChange={e => setForm(f => ({ ...f!, unitCost: e.target.value }))} /><span>kr</span></div>
                </div>
              )}
              {form.type === 'out' && (
                <div>
                  <label className="ws-label">{tr('lager.reason')}</label>
                  <select className="ws-input" value={form.reason} onChange={e => setForm(f => ({ ...f!, reason: e.target.value }))}>
                    {OUT_REASONS.map(r => <option key={r} value={r}>{tr(`lager.reason_${r}`)}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="ws-label">{tr('lager.note')}</label>
                <input className="ws-input" value={form.note} placeholder={tr('lager.notePlaceholder')} onChange={e => setForm(f => ({ ...f!, note: e.target.value }))} />
              </div>
              {error && <p className="ws-hint" style={{ color: 'var(--status-red-text)' }}>{error}</p>}
              <div className="modal-footer" style={{ marginTop: 0 }}>
                <button type="button" className="agi-btn" onClick={() => setForm(null)}>{tr('ui.avbryt')}</button>
                <button type="submit" className="agi-btn primary">{tr('ui.spara')}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showSettings && (
        <div className="modal-overlay" onClick={() => setShowSettings(false)}>
          <div className="modal-content" style={{ maxWidth: '520px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{tr('lager.settings')}</h2>
              <button type="button" className="modal-close" onClick={() => setShowSettings(false)}><X size={18} /></button>
            </div>
            <div className="ws-form">
              <div>
                <label className="ws-label">{tr('ui.varderingsmetod')}</label>
                <div className="ws-choice">
                  <button type="button" className={settings.method === 'fifo' ? 'on' : ''} onClick={() => setSetting({ method: 'fifo' })}>
                    <strong>{tr('lager.methodFifo')}</strong><span>{tr('lager.methodFifoHint')}</span>
                  </button>
                  <button type="button" className={settings.method === 'avg' ? 'on' : ''} onClick={() => setSetting({ method: 'avg' })}>
                    <strong>{tr('lager.methodAvg')}</strong><span>{tr('lager.methodAvgHint')}</span>
                  </button>
                </div>
              </div>
              <div>
                <label className="ws-label">{tr('ui.lagerkonto')}</label>
                <select className="ws-input" value={settings.accountKind} onChange={e => setSetting({ accountKind: e.target.value })}>
                  {STOCK_ACCOUNT_KINDS.map(k => <option key={k.id} value={k.id}>{k.label} ({k.stockAccount})</option>)}
                </select>
              </div>
              <label className="ws-check">
                <input type="checkbox" checked={settings.lowestValue} onChange={e => setSetting({ lowestValue: e.target.checked })} />
                <span>{tr('ui.lagsta_vardets_princip_lagst_av_inkopspris_och_f')}</span>
              </label>
              <label className="ws-check">
                <input type="checkbox" checked={settings.stockFromInvoices} onChange={e => toggleFromInvoices(e.target.checked)} />
                <span>{tr('ui.dra_av_lagret_automatiskt_nar_jag_fakturerar')}<small>{tr('lager.fromInvoicesHint')}</small></span>
              </label>
              {settings.stockFromInvoices && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span className="ws-hint">{tr('ui.rakna_fakturor_fran_och_med')}</span>
                  <input type="date" className="ws-input" style={{ width: 'auto' }} value={settings.stockFromInvoicesSince as string} onChange={e => setSetting({ stockFromInvoicesSince: e.target.value })} />
                </div>
              )}
              <div className="modal-footer" style={{ marginTop: 0 }}>
                <button type="button" className="agi-btn primary" onClick={() => setShowSettings(false)}>{tr('lager.done')}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
