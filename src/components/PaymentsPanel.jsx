// Stripe och Zettle (2026-12-02). Ersätter flikarna i Granskning: en panel
// med listan till vänster och posten till höger, som Mejl i Underlag. Öppnas
// från Att göra på startsidan och från Bank.
//
// Zettle-köpen samlas till dagsavslut (utils/zettleLedger.js), Stripe bokförs
// per transaktion (utils/stripeLedger.js). Inget bokförs utan att användaren
// godkänner; "Bokför alla säkra" tar bara poster där allt kommer från Stripe
// eller Zettle.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Check, CheckCircle2, ChevronLeft, RotateCcw, Paperclip, Landmark, CreditCard, Receipt } from './icons';
import { AccountSearch } from './shared/SearchInputs';
import { confirmDialog } from './shared/ConfirmDialog';
import { supabase } from '../supabaseClient';
import { t } from '../i18n';
import { REVENUE_ACCOUNTS, VAT_ACCOUNTS } from './AccountsData';
import { categorizeStripeItem, buildStripeVerification, isSafeStripeItem } from '../utils/stripeLedger';
import {
  groupZettleQueue, isSafeZettleEntry, summarizeZettleDay, buildZettleDayVerification, buildZettleFinanceVerification,
  zettleEntryItems, guessVatRate, isCertainZettleVat, VAT_RATES,
} from '../utils/zettleLedger';
import { summarizeOnslipDay, isSafeOnslipItem, buildOnslipVerification, unknownOnslipPayments, isBalanced } from '../utils/onslipLedger';
import { uploadFileToStorage } from '../utils/fileUpload';
import { numberFormat } from '../utils/intlCache';

const kr = (v) => numberFormat('sv-SE', { style: 'currency', currency: 'SEK', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v) || 0);
const krShort = (v) => numberFormat('sv-SE', { style: 'currency', currency: 'SEK', maximumFractionDigits: 0 }).format(Number(v) || 0);
const money = (v, currency) => numberFormat('sv-SE', { style: 'currency', currency: (currency || 'sek').toUpperCase(), maximumFractionDigits: 2 }).format(Number(v) || 0);
const dayLabel = (iso) => {
  if (!iso) return '';
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' });
};
const stripeDate = (item) => String(item.created_at_stripe || '').slice(0, 10);

/** Stripe-raderna som poster: säkra, val eller för hand. */
function stripeEntries(items) {
  return items.map(item => {
    const cat = categorizeStripeItem(item);
    return { key: `s:${item.id}`, kind: 'stripe', cat, item, date: stripeDate(item), safe: isSafeStripeItem(item), manual: cat === 'manual' };
  }).sort((a, b) => b.date.localeCompare(a.date));
}

/** Onslip: en rad per dagsavslut (Z-rapport), redan summerad av Onslip. */
function onslipEntries(items) {
  return items.map(item => ({ key: `o:${item.id}`, kind: 'onslip_day', item, date: String(item.report_date || '').slice(0, 10) }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
const onslipMethodLabel = (p) => (['card', 'cash', 'swish', 'credit'].includes(p.method) ? t(`onslip.method_${p.method}`) : (p.name || t('onslip.method_other')));

function entryGroup(entry) {
  if (entry.kind === 'onslip_day') {
    if (isSafeOnslipItem(entry.item)) return 'safe';
    return Math.abs(summarizeOnslipDay(entry.item).diff) >= 1 ? 'manual' : 'choice';
  }
  if (entry.kind === 'stripe') return entry.safe ? 'safe' : entry.manual ? 'manual' : 'choice';
  if (entry.kind === 'zettle_manual') return 'manual';
  return isSafeZettleEntry(entry) ? 'safe' : 'choice';
}

function entryTitle(entry) {
  switch (entry.kind) {
    case 'zettle_day': return t('payments.dayTitle', { date: dayLabel(entry.date) });
    case 'onslip_day': return t('onslip.dayTitle', { date: dayLabel(entry.date) });
    case 'zettle_payout': return t('payments.payoutTitle');
    case 'zettle_fee': return t('payments.feeTitle');
    case 'zettle_manual': return entry.item.is_refund ? t('payments.refundTitle') : t('payments.splitTitle');
    default: return t(`payments.stripe.${entry.cat}`);
  }
}

function entryAmount(entry) {
  if (entry.kind === 'onslip_day') return summarizeOnslipDay(entry.item).sales;
  if (entry.kind === 'zettle_day') return summarizeZettleDay(entry).total;
  if (entry.kind === 'stripe') return Math.abs(Number(entry.item.amount) || 0) || Number(entry.item.platform_fee_amount) || 0;
  return Number(entry.item.amount) || 0;
}

function entrySub(entry) {
  if (entry.kind === 'onslip_day') {
    const sum = summarizeOnslipDay(entry.item);
    return t(entry.item.source === 'shopify' ? 'shopify.daySub' : 'onslip.daySub', { till: entry.item.till_name ? `${entry.item.till_name} · ` : '', n: entry.item.summary?.receipts || 0, rates: sum.vat.map(v => `${v.rate} %`).join(', ') });
  }
  if (entry.kind === 'zettle_day') {
    const sum = summarizeZettleDay(entry);
    return t('payments.daySub', { n: entry.sales.length, rates: sum.rates.map(r => `${r.rate} %`).join(', ') });
  }
  if (entry.kind === 'stripe') return [dayLabel(entry.date), entry.item.description].filter(Boolean).join(' · ');
  return dayLabel(entry.date);
}

const GROUPS = [
  ['safe', 'payments.groupSafe'],
  ['choice', 'payments.groupChoice'],
  ['manual', 'payments.groupManual'],
];

function AttachmentPicker({ file, onChange }) {
  const ref = useRef(null);
  if (file) {
    return (
      <span className="pq-file"><Paperclip size={13} /><span>{file.name}</span>
        <button type="button" onClick={() => onChange(null)} aria-label={t('ui.rq_ta_bort_underlag')}><X size={13} /></button>
      </span>
    );
  }
  return (
    <>
      <input ref={ref} type="file" accept="image/*,application/pdf" hidden onChange={e => { onChange(e.target.files?.[0] || null); e.target.value = ''; }} />
      <button type="button" className="pq-chip" onClick={() => ref.current?.click()}><Paperclip size={14} /> {t('ui.rq_lagg_till_underlag')}</button>
    </>
  );
}

/** Konteringen som tabell, så att man ser vad som bokförs innan man godkänner. */
function Booking({ rows, accounts }) {
  if (!rows?.length) return null;
  const name = (code) => accounts.find(a => a.code === code)?.name || '';
  return (
    <div className="pq-section">
      <h3>{t('payments.booking')}</h3>
      <table className="pq-table">
        <thead><tr><th>{t('payments.account')}</th><th className="num">{t('payments.debit')}</th><th className="num">{t('payments.credit')}</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td><b>{r.account}</b> {name(r.account)}</td>
              <td className="num">{r.debet ? kr(r.debet) : ''}</td>
              <td className="num">{r.kredit ? kr(r.kredit) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ZettleDayDetail({ entry, accounts, onBook, busy }) {
  const [rates, setRates] = useState({});
  const [revenue, setRevenue] = useState({});
  const [payAccounts, setPayAccounts] = useState({});
  const sum = summarizeZettleDay(entry, rates);
  const verification = buildZettleDayVerification(entry, { rates, accounts: revenue, payAccounts });
  const unsure = entry.sales.filter(s => !isCertainZettleVat(s));
  return (
    <>
      <div className="pq-facts">
        <div><span>{t('payments.sales')}</span><b>{kr(sum.total)}</b></div>
        <div><span>{t('payments.fee')}</span><b>{sum.fee ? `− ${kr(sum.fee)}` : '0 kr'}</b></div>
        <div><span>{t('payments.toBank')}</span><b>{kr(sum.toBank)}</b></div>
      </div>
      <div className="pq-section">
        <h3>{t('payments.vatPerRate')}</h3>
        <table className="pq-table">
          <thead><tr><th>{t('payments.rate')}</th><th className="num">{t('payments.gross')}</th><th className="num">{t('payments.vat')}</th><th className="num">{t('payments.net')}</th></tr></thead>
          <tbody>
            {sum.rates.map(r => (
              <tr key={r.rate}>
                <td>{r.rate} % <small>{t('payments.purchases', { n: r.count })}</small></td>
                <td className="num">{kr(r.gross)}</td><td className="num">{kr(r.vat)}</td><td className="num">{kr(r.net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="pq-note">{sum.cash > 0 ? t('payments.cardCash', { card: kr(sum.card), cash: kr(sum.cash) }) : t('payments.cardOnly', { card: kr(sum.card) })}</p>
      </div>
      {sum.other.length > 0 && (
        <div className="pq-section">
          <h3>{t('payments.otherPay')}</h3>
          <p className="pq-note">{t('payments.otherPayNote')}</p>
          {sum.other.map(o => (
            <div key={o.type} className="pq-choice">
              <span>{t(`payments.payType_${o.type}`) === `payments.payType_${o.type}` ? o.type : t(`payments.payType_${o.type}`)} · {kr(o.amount)} <small>{t('payments.purchases', { n: o.count })}</small></span>
              <div style={{ flex: 1, minWidth: 200 }}>
                <AccountSearch value={payAccounts[o.type] || o.account} onChange={v => setPayAccounts(prev => ({ ...prev, [o.type]: v }))} accounts={accounts} placeholder={t('payments.payAccount')} />
              </div>
            </div>
          ))}
        </div>
      )}
      {unsure.length > 0 && (
        <div className="pq-section">
          <h3>{t('payments.chooseVat')}</h3>
          <p className="pq-note">{t('payments.chooseVatNote')}</p>
          {unsure.map(s => (
            <div key={s.id} className="pq-choice">
              <span>{s.purchase_number ? t('payments.receiptNo', { n: s.purchase_number }) : t('payments.purchase')} · {kr(s.amount)}</span>
              <select value={rates[s.id] ?? guessVatRate(s)} onChange={e => setRates(prev => ({ ...prev, [s.id]: Number(e.target.value) }))}>
                {VAT_RATES.map(r => <option key={r} value={r}>{r} %</option>)}
              </select>
            </div>
          ))}
        </div>
      )}
      <details className="pq-more">
        <summary>{t('payments.changeRevenue')}</summary>
        {sum.rates.map(r => (
          <div key={r.rate} className="pq-choice">
            <span>{r.rate} %</span>
            <div style={{ flex: 1, minWidth: 200 }}>
              <AccountSearch value={revenue[r.rate] || REVENUE_ACCOUNTS[r.rate]} onChange={v => setRevenue(prev => ({ ...prev, [r.rate]: v }))} accounts={accounts} placeholder={t('ui.intaktskonto')} />
            </div>
          </div>
        ))}
      </details>
      <Booking rows={verification.rows} accounts={accounts} />
      <div className="pq-actions">
        <button type="button" className="pq-btn primary" disabled={busy} onClick={() => onBook(verification)}><Check size={15} /> {t('payments.approveDay')}</button>
      </div>
    </>
  );
}

function OnslipDayDetail({ entry, accounts, onBook, onHandled, busy }) {
  const item = entry.item;
  const [payAccounts, setPayAccounts] = useState({});
  const [revenue, setRevenue] = useState({});
  const sum = summarizeOnslipDay(item);
  const unknown = unknownOnslipPayments(item);
  const verification = buildOnslipVerification(item, { payAccounts, revenue });
  const balanced = isBalanced(verification);
  const offBy = Math.abs(sum.diff) >= 1;
  return (
    <>
      <div className="pq-facts">
        <div><span>{t('onslip.sales')}</span><b>{kr(sum.sales)}</b></div>
        <div><span>{t('onslip.paid')}</span><b>{kr(sum.paid)}</b></div>
        {sum.diff !== 0 && <div><span>{t('onslip.diff')}</span><b>{kr(sum.diff)}</b></div>}
      </div>
      <div className="pq-section">
        <h3>{t('payments.vatPerRate')}</h3>
        <table className="pq-table">
          <thead><tr><th>{t('payments.rate')}</th><th className="num">{t('payments.gross')}</th><th className="num">{t('payments.vat')}</th><th className="num">{t('payments.net')}</th></tr></thead>
          <tbody>
            {sum.vat.map(v => (
              <tr key={v.rate}><td>{v.rate} %</td><td className="num">{kr(v.gross)}</td><td className="num">{kr(v.vat)}</td><td className="num">{kr(v.net)}</td></tr>
            ))}
          </tbody>
        </table>
        {Number(item.summary?.returns) > 0 && <p className="pq-note">{t('onslip.returns', { amount: kr(item.summary.returns) })}</p>}
      </div>
      {/* Shopify: det som inte går att kontera säkert (utlandsförsäljning, presentkort m.m.). */}
      {(item.summary?.review || []).length > 0 && (
        <div className="pq-section">
          <h3>{t('shopify.reviewTitle')}</h3>
          {item.summary.review.map(code => <p key={code} className="pq-note">{t(`shopify.review_${code}`)}</p>)}
        </div>
      )}
      <div className="pq-section">
        <h3>{t('onslip.payments')}</h3>
        <table className="pq-table">
          <tbody>
            {sum.payments.map((p, i) => <tr key={i}><td>{onslipMethodLabel(p)}</td><td className="num">{kr(p.amount)}</td></tr>)}
          </tbody>
        </table>
      </div>
      {offBy && <p className="pq-note">{t('onslip.diffNote', { diff: kr(sum.diff) })}</p>}
      {!offBy && unknown.length > 0 && (
        <div className="pq-section">
          <h3>{t('onslip.chooseAccount')}</h3>
          <p className="pq-note">{t('onslip.chooseAccountNote')}</p>
          {unknown.map(p => (
            <div key={p.method + (p.name || '')} className="pq-choice">
              <span>{onslipMethodLabel(p)} · {kr(p.amount)}</span>
              <div style={{ flex: 1, minWidth: 200 }}>
                <AccountSearch value={payAccounts[p.method] || ''} onChange={v => setPayAccounts(prev => ({ ...prev, [p.method]: v }))} accounts={accounts} placeholder={t('payments.account')} />
              </div>
            </div>
          ))}
        </div>
      )}
      {!offBy && (
        <details className="pq-more">
          <summary>{t('payments.changeRevenue')}</summary>
          {sum.vat.map(v => (
            <div key={v.rate} className="pq-choice">
              <span>{v.rate} %</span>
              <div style={{ flex: 1, minWidth: 200 }}>
                <AccountSearch value={revenue[v.rate] || REVENUE_ACCOUNTS[v.rate]} onChange={val => setRevenue(prev => ({ ...prev, [v.rate]: val }))} accounts={accounts} placeholder={t('ui.intaktskonto')} />
              </div>
            </div>
          ))}
        </details>
      )}
      {!offBy && <Booking rows={verification.rows} accounts={accounts} />}
      {!offBy && !balanced && <p className="pq-note">{t('onslip.unbalanced')}</p>}
      <div className="pq-actions">
        {!offBy && <button type="button" className="pq-btn primary" disabled={busy || !balanced} onClick={() => onBook(verification)}><Check size={15} /> {t('payments.approveDay')}</button>}
        {offBy && <button type="button" className="pq-btn" disabled={busy} onClick={onHandled}>{t('ui.markera_som_hanterad')}</button>}
      </div>
    </>
  );
}

function ZettleSingleDetail({ entry, accounts, onBook, onHandled, busy }) {
  const item = entry.item;
  if (entry.kind === 'zettle_manual') {
    return (
      <>
        <div className="pq-facts"><div><span>{t('payments.amount')}</span><b>{money(item.amount, item.currency)}</b></div><div><span>{t('payments.vat')}</span><b>{money(item.vat_amount, item.currency)}</b></div></div>
        <p className="pq-note">{item.is_refund ? t('payments.refundNote') : t('payments.splitNote')}</p>
        <div className="pq-actions"><button type="button" className="pq-btn" disabled={busy} onClick={onHandled}>{t('ui.markera_som_hanterad')}</button></div>
      </>
    );
  }
  const verification = buildZettleFinanceVerification(item);
  return (
    <>
      <div className="pq-facts"><div><span>{t('payments.amount')}</span><b>{kr(item.amount)}</b></div></div>
      <p className="pq-note">{entry.kind === 'zettle_payout' ? t('payments.payoutNote') : t('payments.feeNote')}</p>
      <Booking rows={verification.rows} accounts={accounts} />
      <div className="pq-actions">
        <button type="button" className="pq-btn primary" disabled={busy} onClick={() => onBook(verification)}><Check size={15} /> {t('payments.approve')}</button>
        {entry.kind === 'zettle_payout' && <button type="button" className="pq-btn" disabled={busy} onClick={onHandled}>{t('ui.stripe_rq_redan_i_banken')}</button>}
      </div>
    </>
  );
}

function StripeDetail({ entry, accounts, onBook, onHandled, onOpenInvoice, lastChoice, busy }) {
  const { item, cat } = entry;
  const needsChoice = cat === 'sale' || cat === 'refund';
  const [vatRate, setVatRate] = useState(lastChoice?.vatRate ?? 25);
  const [account, setAccount] = useState(lastChoice?.account || REVENUE_ACCOUNTS[25]);
  const [file, setFile] = useState(null);
  const choice = needsChoice ? { account, vatRate, vatAccount: VAT_ACCOUNTS[vatRate] } : {};
  const verification = buildStripeVerification(item, { ...lastChoice, ...choice });
  const fee = Number(item.fee) || 0;
  const amount = Math.abs(Number(item.amount) || 0);
  return (
    <>
      <div className="pq-facts">
        <div><span>{t('payments.amount')}</span><b>{money(cat === 'platform_fee' ? item.platform_fee_amount : amount, item.currency)}</b></div>
        {fee > 0 && <div><span>{t('payments.stripeFee')}</span><b>− {kr(fee)}</b></div>}
        {(cat === 'sale' || cat === 'invoice_fee' || cat === 'invoice_paid') && <div><span>{t('payments.toBalance')}</span><b>{kr(amount - fee)}</b></div>}
      </div>
      <p className="pq-note">{t(`payments.stripeNote.${cat}`)}</p>
      {item.matched_invoice_id && onOpenInvoice && (
        <button type="button" className="pq-link" onClick={() => onOpenInvoice(item.matched_invoice_id)}><Receipt size={14} /> {t('ui.visa_fakturan')}</button>
      )}
      {needsChoice && (
        <div className="pq-section">
          <h3>{t('payments.chooseVat')}</h3>
          <div className="pq-choice">
            <select value={vatRate} onChange={e => { const r = Number(e.target.value); setVatRate(r); setAccount(REVENUE_ACCOUNTS[r]); }}>
              {VAT_RATES.map(r => <option key={r} value={r}>{r} %</option>)}
            </select>
            <div style={{ flex: 1, minWidth: 200 }}><AccountSearch value={account} onChange={setAccount} accounts={accounts} placeholder={t('ui.intaktskonto')} /></div>
          </div>
        </div>
      )}
      <Booking rows={verification?.rows} accounts={accounts} />
      <div className="pq-actions">
        {verification?.rows?.length > 0 && (
          <button type="button" className="pq-btn primary" disabled={busy || (needsChoice && !account)} onClick={() => onBook(verification, { file, choice: needsChoice ? { account, vatRate } : null })}>
            <Check size={15} /> {t('payments.approve')}
          </button>
        )}
        {(cat === 'invoice_paid' || cat === 'manual') && <button type="button" className={`pq-btn${cat === 'invoice_paid' ? ' primary' : ''}`} disabled={busy} onClick={onHandled}>{t('ui.markera_som_hanterad')}</button>}
        {cat === 'payout' && <button type="button" className="pq-btn" disabled={busy} onClick={onHandled}>{t('ui.stripe_rq_redan_i_banken')}</button>}
        {needsChoice && <AttachmentPicker file={file} onChange={setFile} />}
      </div>
    </>
  );
}

const ICON = { onslip_day: CreditCard, zettle_day: CreditCard, zettle_payout: Landmark, zettle_fee: Receipt, zettle_manual: RotateCcw };

// Bor i Bank som fliken Stripe och Zettle. `source` + `requestKey`: Att göra
// och notiser väljer källa; ny requestKey byter till den även om fliken redan
// är öppen.
export default function PaymentsPanel({ source: initialSource = 'zettle', requestKey, user, company, accounts = [], onAddVerification, onOpenInvoice, onChanged, demoStripeItems, demoZettleItems, onslipConnected = false, customConnected = false, shopifyConnected = false }) {
  const isDemo = Array.isArray(demoStripeItems) || Array.isArray(demoZettleItems);
  const hasStripe = Boolean(company?.stripeAccountId) || Array.isArray(demoStripeItems);
  const hasZettle = Boolean(company?.zettleAccessToken) || Array.isArray(demoZettleItems);
  const hasOnslip = Boolean(onslipConnected) && !isDemo;
  // Egen koppling (2026-12-05): kundens eget system, samma dagsavslut som Onslip.
  const hasCustom = Boolean(customConnected) && !isDemo;
  // Shopify (2026-12-06): ett dagsavslut per dag från webbshopens betalningar.
  const hasShopify = Boolean(shopifyConnected) && !isDemo;
  // Kopplade källor i den ordning de visas. Saknas den begärda väljs den första.
  const sources = [hasZettle && 'zettle', hasOnslip && 'onslip', hasCustom && 'custom', hasShopify && 'shopify', hasStripe && 'stripe'].filter(Boolean);
  const pickSource = (wanted) => (sources.includes(wanted) ? wanted : sources[0] || 'zettle');
  const [source, setSource] = useState(() => pickSource(initialSource));
  const [onslipItems, setOnslipItems] = useState([]);
  const [customItems, setCustomItems] = useState([]);
  const [shopifyItems, setShopifyItems] = useState([]);
  const [stripeItems, setStripeItems] = useState(demoStripeItems || []);
  const [zettleItems, setZettleItems] = useState(demoZettleItems || []);
  const [loading, setLoading] = useState(!isDemo);
  const [selectedKey, setSelectedKey] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 860);

  useEffect(() => { setSource(pickSource(initialSource)); setSelectedKey(null); }, [initialSource, requestKey, hasOnslip, hasCustom, hasShopify]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 860);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const load = async () => {
    if (isDemo || !user?.id || !company?.id) { setLoading(false); return; }
    setLoading(true);
    const pick = (table, order) => supabase.from(table).select('*').eq('user_id', user.id).eq('company_id', company.id).is('reviewed_at', null).order(order, { ascending: false });
    const [s, z, o, c, sh] = await Promise.all([
      hasStripe ? pick('stripe_ledger_events', 'created_at_stripe') : Promise.resolve({ data: [] }),
      hasZettle ? pick('zettle_ledger_events', 'created_at_zettle') : Promise.resolve({ data: [] }),
      hasOnslip ? pick('onslip_ledger_events', 'report_date').eq('source', 'onslip') : Promise.resolve({ data: [] }),
      hasCustom ? pick('onslip_ledger_events', 'report_date').eq('source', 'custom') : Promise.resolve({ data: [] }),
      hasShopify ? pick('onslip_ledger_events', 'report_date').eq('source', 'shopify') : Promise.resolve({ data: [] }),
    ]);
    setStripeItems(s.data || []);
    setZettleItems(z.data || []);
    setOnslipItems(o.data || []);
    setCustomItems(c.data || []);
    setShopifyItems(sh.data || []);
    setLoading(false);
  };
  useEffect(() => { load(); }, [user?.id, company?.id, hasOnslip, hasCustom, hasShopify]); // eslint-disable-line react-hooks/exhaustive-deps

  const zEntries = useMemo(() => groupZettleQueue(zettleItems), [zettleItems]);
  const sEntries = useMemo(() => stripeEntries(stripeItems), [stripeItems]);
  const oEntries = useMemo(() => onslipEntries(onslipItems), [onslipItems]);
  const cEntries = useMemo(() => onslipEntries(customItems), [customItems]);
  const shEntries = useMemo(() => onslipEntries(shopifyItems), [shopifyItems]);
  const entries = source === 'stripe' ? sEntries : source === 'onslip' ? oEntries : source === 'custom' ? cEntries : source === 'shopify' ? shEntries : zEntries;
  const sourceName = { zettle: 'Zettle', onslip: 'Onslip', custom: t('custom.name'), shopify: 'Shopify', stripe: 'Stripe' };
  const sourceCount = { zettle: zEntries.length, onslip: oEntries.length, custom: cEntries.length, shopify: shEntries.length, stripe: sEntries.length };
  const selected = entries.find(e => e.key === selectedKey) || (!narrow ? entries[0] : null) || null;
  const safeEntries = entries.filter(e => entryGroup(e) === 'safe');

  const choiceKey = `bokix_stripe_sale_choice_${company?.id || 'demo'}`;
  const [lastChoice, setLastChoice] = useState(() => { try { return JSON.parse(localStorage.getItem(choiceKey) || 'null'); } catch { return null; } });

  const markReviewed = async (table, ids) => {
    if (isDemo || !ids.length) return;
    await supabase.from(table).update({ reviewed_at: new Date().toISOString() }).in('id', ids);
  };
  const removeEntry = (entry) => {
    const next = entries[entries.findIndex(e => e.key === entry.key) + 1];
    if (entry.kind === 'stripe') setStripeItems(prev => prev.filter(i => i.id !== entry.item.id));
    else if (entry.kind === 'onslip_day') { setOnslipItems(prev => prev.filter(i => i.id !== entry.item.id)); setCustomItems(prev => prev.filter(i => i.id !== entry.item.id)); setShopifyItems(prev => prev.filter(i => i.id !== entry.item.id)); }
    else { const ids = new Set(zettleEntryItems(entry).map(i => i.id)); setZettleItems(prev => prev.filter(i => !ids.has(i.id))); }
    setSelectedKey(narrow ? null : next?.key || null);
    onChanged?.();
  };

  const resolve = async (entry, verification, { file, choice } = {}) => {
    setBusy(true);
    setMessage('');
    try {
      if (verification?.rows?.length) {
        const v = { ...verification };
        if (file) {
          if (isDemo || !user?.id) v.attachmentName = file.name;
          else Object.assign(v, { attachmentUrl: await uploadFileToStorage(user.id, file, 'verifications'), attachmentName: file.name, attachmentType: file.type });
        }
        onAddVerification?.(v);
      }
      if (choice) {
        const next = { ...lastChoice, ...choice };
        setLastChoice(next);
        try { localStorage.setItem(choiceKey, JSON.stringify(next)); } catch { /* bara en bekvämlighet */ }
      }
      if (entry.kind === 'stripe') await markReviewed('stripe_ledger_events', [entry.item.id]);
      else if (entry.kind === 'onslip_day') await markReviewed('onslip_ledger_events', [entry.item.id]);
      else await markReviewed('zettle_ledger_events', zettleEntryItems(entry).map(i => i.id));
      removeEntry(entry);
    } catch (error) {
      setMessage(t('ui.rq_underlag_fel', { v0: error.message || error }));
    } finally {
      setBusy(false);
    }
  };

  const bookAllSafe = async () => {
    if (!safeEntries.length) return;
    if (!isDemo && !(await confirmDialog(t('payments.bookAllConfirm', { n: safeEntries.length })))) return;
    for (const entry of safeEntries) {
      let v = null;
      if (entry.kind === 'stripe') v = buildStripeVerification(entry.item, lastChoice || {});
      else if (entry.kind === 'onslip_day') v = buildOnslipVerification(entry.item);
      else if (entry.kind === 'zettle_day') v = buildZettleDayVerification(entry);
      else v = buildZettleFinanceVerification(entry.item);
      // eslint-disable-next-line no-await-in-loop
      await resolve(entry, v);
    }
  };

  const [syncing, setSyncing] = useState(false);
  const syncStripe = async () => {
    if (isDemo || syncing || !company?.id) return;
    setSyncing(true);
    setMessage('');
    try {
      const { data: { session } = {} } = await supabase.auth.getSession();
      const res = await fetch('/api/stripe/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ company_id: company.id, action: 'sync', days: 90 }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || String(res.status));
      await load();
      setMessage(t('ui.stripe_rq_hamtade', { n: payload.count || 0 }));
    } catch (error) {
      setMessage(t('ui.stripe_rq_hamta_fel', { v0: error.message || error }));
    } finally {
      setSyncing(false);
    }
  };

  // Onslip och Shopify har samma hämta-nu: servern hämtar de senaste 30 dagarna.
  const syncOnslip = async () => {
    if (isDemo || syncing || !company?.id) return;
    const endpoint = source === 'shopify' ? '/api/shopify/callback' : '/api/onslip';
    setSyncing(true);
    setMessage('');
    try {
      const { data: { session } = {} } = await supabase.auth.getSession();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ company_id: company.id, action: 'sync' }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || String(res.status));
      await load();
      setMessage(t('onslip.synced', { n: payload.count || 0 }));
    } catch (error) {
      setMessage(t('onslip.syncFailed', { v0: error.message || error }));
    } finally {
      setSyncing(false);
    }
  };

  const showList = !narrow || !selected;
  const showReader = !narrow || Boolean(selected);

  return (
      <div className={`pq-shell mc ${narrow ? 'mc-narrow' : 'mc-wide'}`}>
        {showList && (
          <div className="mc-list">
            <div className="mc-list-head">
              {/* Två kopplade: välj med namnen. En kopplad: fliken i Bank har redan namnet. */}
              {(sources.length > 1 || ((source === 'stripe' || source === 'onslip' || source === 'shopify') && !isDemo)) && (
                <div className="mc-title">
                  {sources.length > 1 ? (
                    <div className="pq-sources" role="tablist">
                      {sources.map(id => [id, sourceName[id], sourceCount[id]]).map(([id, name, n]) => (
                        <button key={id} type="button" role="tab" aria-selected={source === id} className={source === id ? 'on' : undefined} onClick={() => { setSource(id); setSelectedKey(null); }}>
                          {name} {n > 0 && <span className="pq-count">{n}</span>}
                        </button>
                      ))}
                    </div>
                  ) : <span />}
                  {source === 'stripe' && hasStripe && !isDemo && (
                    <button type="button" className="mc-icon" onClick={syncStripe} disabled={syncing} title={t('ui.stripe_rq_hamta_nu')} aria-label={t('ui.stripe_rq_hamta_nu')}><RotateCcw size={17} className={syncing ? 'ut-spin' : undefined} /></button>
                  )}
                  {((source === 'onslip' && hasOnslip) || (source === 'shopify' && hasShopify)) && (
                    <button type="button" className="mc-icon" onClick={syncOnslip} disabled={syncing} title={t('onslip.sync')} aria-label={t('onslip.sync')}><RotateCcw size={17} className={syncing ? 'ut-spin' : undefined} /></button>
                  )}
                </div>
              )}
              {safeEntries.length > 0 && (
                <button type="button" className="pq-btn primary pq-bulk" onClick={bookAllSafe} disabled={busy}><CheckCircle2 size={15} /> {t('payments.bookAllSafe', { n: safeEntries.length })}</button>
              )}
              {message && <p className="pq-msg" role="status">{message}</p>}
            </div>
            <div className="mc-items">
              {loading ? <div className="mc-empty">{t('ui.laser_in')}</div> : entries.length === 0 ? (
                <div className="mc-empty"><CheckCircle2 size={28} color="var(--status-green-text)" /><b>{t('ui.allt_ar_genomganget')}</b><span>{t(source === 'stripe' ? 'payments.emptyStripe' : source === 'onslip' ? 'onslip.empty' : source === 'custom' ? 'custom.empty' : source === 'shopify' ? 'shopify.empty' : 'payments.emptyZettle')}</span></div>
              ) : GROUPS.map(([g, label]) => {
                const list = entries.filter(e => entryGroup(e) === g);
                if (!list.length) return null;
                return (
                  <div key={g}>
                    <div className="pq-group">{t(label)}</div>
                    {list.map(entry => {
                      const Icon = entry.kind === 'stripe' ? (entry.cat === 'payout' ? Landmark : CreditCard) : ICON[entry.kind];
                      return (
                        <button key={entry.key} type="button" className={`mc-item pq-item${selected?.key === entry.key ? ' is-open' : ''}`} onClick={() => setSelectedKey(entry.key)}>
                          <span className="mc-item-top">
                            <span className="pq-item-icon"><Icon size={15} /></span>
                            <span className="mc-item-from">{entryTitle(entry)}</span>
                            <span className="pq-item-amount">{krShort(entryAmount(entry))}</span>
                          </span>
                          <span className="mc-item-subject pq-item-sub">{entrySub(entry)}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {showReader && (
          <div className="mc-reader">
            {narrow && (
              <div className="mc-reader-bar">
                <button type="button" className="pq-back" onClick={() => setSelectedKey(null)}><ChevronLeft size={18} /> {sources.length > 1 ? t('payments.title') : sourceName[source]}</button>
              </div>
            )}
            {selected ? (
              <div className="mc-reader-scroll" key={selected.key}>
                <div>
                  <h2 className="mc-subject">{entryTitle(selected)}</h2>
                  <p className="pq-date">{entrySub(selected)}</p>
                </div>
                {selected.kind === 'onslip_day' && <OnslipDayDetail entry={selected} accounts={accounts} busy={busy} onBook={(v) => resolve(selected, v)} onHandled={() => resolve(selected, null)} />}
                {selected.kind === 'zettle_day' && <ZettleDayDetail entry={selected} accounts={accounts} busy={busy} onBook={(v) => resolve(selected, v)} />}
                {(selected.kind === 'zettle_payout' || selected.kind === 'zettle_fee' || selected.kind === 'zettle_manual') && (
                  <ZettleSingleDetail entry={selected} accounts={accounts} busy={busy} onBook={(v) => resolve(selected, v)} onHandled={() => resolve(selected, null)} />
                )}
                {selected.kind === 'stripe' && (
                  <StripeDetail entry={selected} accounts={accounts} busy={busy} lastChoice={lastChoice} onOpenInvoice={onOpenInvoice}
                    onBook={(v, extra) => resolve(selected, v, extra)} onHandled={() => resolve(selected, null)} />
                )}
              </div>
            ) : (
              <div className="mc-reader-empty">{entries.length ? t('payments.pick') : null}</div>
            )}
          </div>
        )}
      </div>
  );
}
