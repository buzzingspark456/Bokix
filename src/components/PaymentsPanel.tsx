// Stripe och Zettle (2026-12-02). Ersätter flikarna i Granskning: en panel
// med listan till vänster och posten till höger, som Mejl i Underlag. Öppnas
// från Att göra på startsidan och från Bank.
//
// Zettle-köpen samlas till dagsavslut (utils/zettleLedger.js), Stripe bokförs
// per transaktion (utils/stripeLedger.js). Inget bokförs utan att användaren
// godkänner; "Bokför alla säkra" tar bara poster där allt kommer från Stripe
// eller Zettle.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Check, CheckCircle2, ChevronLeft, RotateCcw, Paperclip, Landmark, CreditCard, Receipt, Info, AlertTriangle } from './icons';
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
import { summarizeOnslipDay, isSafeOnslipItem, buildOnslipVerification, unknownOnslipPayments, isBalanced, isPayoutItem, isDisputeItem, payKey, vatKey, KIND_REVENUE } from '../utils/onslipLedger';
import { uploadFileToStorage } from '../utils/fileUpload';
import { numberFormat } from '../utils/intlCache';
import type { StripeCategory, StripeItem } from '../utils/stripeLedger';
import type { ZettleEntry, ZettleItem } from '../utils/zettleLedger';
import type { OnslipItem, OnslipVat } from '../utils/onslipLedger';
import type { Account } from '../types/domain';

/** Källan raden kom från; 'custom' = Egen koppling (kassor via API). */
type Source = 'zettle' | 'onslip' | 'custom' | 'shopify' | 'stripe';
type StripeEntry = { key: string; kind: 'stripe'; cat: StripeCategory; item: StripeItem; date: string; safe: boolean; manual: boolean };
/** Ett dagsavslut från en kassa (Onslip, Egen koppling) eller en Shopify-dag, utbetalning eller tvist. */
type OnslipEntry = { key: string; kind: 'onslip_day'; item: OnslipItem; date: string };
type Entry = (ZettleEntry | StripeEntry | OnslipEntry) & { src?: Source };
/** En verifikation som en källa föreslår (stripeLedger, zettleLedger, onslipLedger). */
type LedgerVerification = { date?: string; description: string; source?: string; sourceId?: string; rows: { account: string; debet: number; kredit: number }[] };
type BookFn = (verification: LedgerVerification, payChoices?: Record<string, string>) => void;
type StripeChoiceInput = { account?: string; vatRate?: number; vatAccount?: string };
/** Konton som senast valdes per betalsätt (payKey → konto). */
type PayChoices = Record<string, string>;

interface PaymentsPanelProps {
  source?: Source;
  requestKey?: unknown;
  user?: { id?: string } | null;
  company?: { id?: string; stripeAccountId?: string; zettleAccessToken?: string; [key: string]: unknown } | null;
  accounts?: Account[];
  onAddVerification: (v: LedgerVerification) => void;
  onOpenInvoice?: (invoiceId: string) => void;
  onChanged?: () => void;
  demoStripeItems?: StripeItem[];
  demoZettleItems?: ZettleItem[];
  demoShopifyItems?: OnslipItem[];
  onslipConnected?: boolean;
  customConnected?: boolean;
  shopifyConnected?: boolean;
  companyKey?: string | null;
  autoBook?: boolean;
  onAutoBooked?: (count: number) => void;
}

const kr = (v: unknown) => numberFormat('sv-SE', { style: 'currency', currency: 'SEK', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v) || 0);
const krShort = (v: unknown) => numberFormat('sv-SE', { style: 'currency', currency: 'SEK', maximumFractionDigits: 0 }).format(Number(v) || 0);
const money = (v: unknown, currency: string | null | undefined) => numberFormat('sv-SE', { style: 'currency', currency: (currency || 'sek').toUpperCase(), maximumFractionDigits: 2 }).format(Number(v) || 0);
const dayLabel = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' });
};
const stripeDate = (item: StripeItem) => String(item.created_at_stripe || '').slice(0, 10);

/** Stripe-raderna som poster: säkra, val eller för hand. */
function stripeEntries(items: StripeItem[]): StripeEntry[] {
  return items.map((item): StripeEntry => {
    const cat = categorizeStripeItem(item);
    return { key: `s:${item.id}`, kind: 'stripe', cat, item, date: stripeDate(item), safe: isSafeStripeItem(item), manual: cat === 'manual' };
  }).sort((a, b) => b.date.localeCompare(a.date));
}

/** Onslip: en rad per dagsavslut (Z-rapport), redan summerad av Onslip. */
function onslipEntries(items: OnslipItem[]): OnslipEntry[] {
  return items.map((item): OnslipEntry => ({ key: `o:${item.id}`, kind: 'onslip_day', item, date: String(item.report_date || '').slice(0, 10) }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
const onslipMethodLabel = (p: { method?: string; name?: string | null }) => (['card', 'cash', 'swish', 'credit', 'giftcard'].includes(p.method as string) ? t(`onslip.method_${p.method}`) : (p.name || t('onslip.method_other')));

function entryGroup(entry: Entry) {
  if (entry.kind === 'onslip_day') {
    if (isSafeOnslipItem(entry.item)) return 'safe';
    return Math.abs(summarizeOnslipDay(entry.item).diff) >= 1 ? 'manual' : 'choice';
  }
  if (entry.kind === 'stripe') return entry.safe ? 'safe' : entry.manual ? 'manual' : 'choice';
  if (entry.kind === 'zettle_manual') return 'manual';
  return isSafeZettleEntry(entry) ? 'safe' : 'choice';
}

function entryTitle(entry: Entry) {
  switch (entry.kind) {
    case 'zettle_day': return t('payments.dayTitle', { date: dayLabel(entry.date) });
    case 'onslip_day': return isPayoutItem(entry.item) ? t('shopify.payoutTitle') : isDisputeItem(entry.item) ? t('shopify.disputeTitle') : t('onslip.dayTitle', { date: dayLabel(entry.date) });
    case 'zettle_payout': return t('payments.payoutTitle');
    case 'zettle_fee': return t('payments.feeTitle');
    case 'zettle_manual': return entry.item.is_refund ? t('payments.refundTitle') : t('payments.splitTitle');
    default: return t(`payments.stripe.${entry.cat}`);
  }
}

function entryAmount(entry: Entry) {
  if (entry.kind === 'onslip_day') return isPayoutItem(entry.item) ? Number(entry.item.summary!.net) || 0 : isDisputeItem(entry.item) ? -(Number(entry.item.summary!.amount) || 0) : summarizeOnslipDay(entry.item).sales;
  if (entry.kind === 'zettle_day') return summarizeZettleDay(entry).total;
  if (entry.kind === 'stripe') return Math.abs(Number(entry.item.amount) || 0) || Number(entry.item.platform_fee_amount) || 0;
  return Number(entry.item.amount) || 0;
}

const SOURCE_NAME: Record<string, string> = { zettle: 'Zettle', onslip: 'Onslip', shopify: 'Shopify', stripe: 'Stripe' };
// En färg per källa (2026-12-06), så att man ser direkt varifrån raden kom.
// Ikonen är vit på färgen, läsbar i både ljust och mörkt tema.
const SOURCE_COLOR: Record<string, string> = { zettle: '#3a55d6', onslip: '#d9572b', shopify: '#4f8a2b', stripe: '#635bff', custom: '#5b6472' };
const sourceLabel = (entry: Entry) => (entry.src === 'custom' ? ((entry as OnslipEntry).item?.till_name || t('custom.name')) : SOURCE_NAME[entry.src!] || '');

/** Raden i listan: källans namn i dess färg, sedan resten. */
function EntrySubLine({ entry }: { entry: Entry }) {
  const label = sourceLabel(entry);
  const rest = entrySubRest(entry);
  if (!label) return rest;
  return <><span className="pq-src"><span className="pq-src-dot" style={{ background: SOURCE_COLOR[entry.src!] }} />{label}</span> · {rest}</>;
}

function entrySubRest(entry: Entry) {
  if (entry.kind === 'onslip_day' && isDisputeItem(entry.item)) {
    return [dayLabel(entry.date), entry.item.summary!.order, t('shopify.disputeSub')].filter(Boolean).join(' · ');
  }
  if (entry.kind === 'onslip_day' && isPayoutItem(entry.item)) {
    return [dayLabel(entry.date), t('shopify.payoutSub', { net: kr(entry.item.summary!.net), fee: kr(entry.item.summary!.fee) })].join(' · ');
  }
  if (entry.kind === 'onslip_day') {
    const sum = summarizeOnslipDay(entry.item);
    const extra = entry.item.summary?.live ? ` · ${t('shopify.liveSub')}` : entry.item.summary?.part! > 1 ? ` · ${t('shopify.partSub')}` : '';
    // Onslip: kassans namn (flera kassor). Shopify och Egen koppling har redan namnet i källan.
    const till = entry.item.source === 'onslip' && entry.item.till_name ? `${entry.item.till_name} · ` : '';
    return t(entry.item.source === 'shopify' ? 'shopify.daySub' : 'onslip.daySub', { till, n: entry.item.summary?.receipts || 0, rates: sum.vat.map(v => `${v.rate} %`).join(', ') }) + extra;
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

function AttachmentPicker({ file, onChange }: { file: File | null; onChange: (file: File | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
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
function Booking({ rows, accounts, pending = [] }: { rows: LedgerVerification['rows'] | null | undefined; accounts: Account[]; pending?: { label: string; amount: number }[] }) {
  if (!rows?.length && !pending.length) return null;
  const name = (code: string) => accounts.find(a => a.code === code)?.name || '';
  return (
    <div className="pq-section">
      <h3>{t('payments.booking')}</h3>
      <table className="pq-table">
        <thead><tr><th>{t('payments.account')}</th><th className="num">{t('payments.debit')}</th><th className="num">{t('payments.credit')}</th></tr></thead>
        <tbody>
          {rows!.map((r, i) => (
            <tr key={i}>
              <td><b>{r.account}</b> {name(r.account)}</td>
              <td className="num">{r.debet ? kr(r.debet) : ''}</td>
              <td className="num">{r.kredit ? kr(r.kredit) : ''}</td>
            </tr>
          ))}
          {/* Betalsätt utan valt konto: raden finns, kontot saknas än. */}
          {pending.map((p, i) => (
            <tr key={`p${i}`} className="pq-pending">
              <td>{t('payments.pickAccountFor', { name: p.label })}</td>
              <td className="num">{p.amount > 0 ? kr(p.amount) : ''}</td>
              <td className="num">{p.amount < 0 ? kr(-p.amount) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Kontot som senast valdes för ett betalsätt, om det finns i kontoplanen. */
const knownChoices = (remembered: PayChoices | null | undefined, accounts: Account[] | null | undefined): PayChoices => {
  const ok = new Set((accounts || []).map(a => String(a.code ?? '')));
  return Object.fromEntries(Object.entries(remembered || {}).filter(([, v]) => v && (!ok.size || ok.has(String(v)))));
};

function ZettleDayDetail({ entry, accounts, onBook, busy, remembered }: { entry: Extract<Entry, { kind: 'zettle_day' }>; accounts: Account[]; onBook: BookFn; busy: boolean; remembered: PayChoices }) {
  const [rates, setRates] = useState<Record<string, number>>({});
  const [revenue, setRevenue] = useState<Record<string, string>>({});
  const [payAccounts, setPayAccounts] = useState(() => knownChoices(remembered, accounts));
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
        {sum.giftcards > 0 && <p className="pq-note">{t('payments.giftcardsSold', { amount: kr(sum.giftcards) })}</p>}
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
              <select value={rates[s.id!] ?? guessVatRate(s)} onChange={e => setRates(prev => ({ ...prev, [s.id!]: Number(e.target.value) }))}>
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
        <button type="button" className="pq-btn primary" disabled={busy || !isBalanced(verification)} onClick={() => onBook(verification, Object.fromEntries(sum.other.filter(o => payAccounts[o.type]).map(o => [o.type, payAccounts[o.type]])))}><Check size={15} /> {t('payments.approveDay')}</button>
      </div>
    </>
  );
}

function ShopifyPayoutDetail({ entry, accounts, onBook, onHandled, busy }: { entry: OnslipEntry; accounts: Account[]; onBook: BookFn; onHandled: () => void; busy: boolean }) {
  const s = entry.item.summary || {};
  const verification = buildOnslipVerification(entry.item);
  return (
    <>
      <div className="pq-facts">
        <div><span>{t('shopify.payoutGross')}</span><b>{kr(s.gross)}</b></div>
        <div><span>{t('shopify.payoutFee')}</span><b>{s.fee ? `− ${kr(s.fee)}` : '0 kr'}</b></div>
        <div><span>{t('shopify.payoutNet')}</span><b>{kr(s.net)}</b></div>
      </div>
      <p className="pq-note">{t('shopify.payoutNote')}</p>
      {Number(s.adjustments) !== 0 && s.adjustments != null && <p className="pq-note">{t('shopify.payoutAdjustments', { amount: kr(s.adjustments) })}</p>}
      {(s.review || []).length > 0 && (
        <div className="pq-section">
          <h3>{t('shopify.reviewTitle')}</h3>
          {s.review!.map(code => <p key={code} className="pq-note">{t(`shopify.review_${code}`)}</p>)}
        </div>
      )}
      <Booking rows={verification.rows} accounts={accounts} />
      <div className="pq-actions">
        <button type="button" className="pq-btn primary" disabled={busy || !isBalanced(verification)} onClick={() => onBook(verification)}><Check size={15} /> {t('payments.approve')}</button>
        <button type="button" className="pq-btn" disabled={busy} onClick={onHandled}>{t('ui.stripe_rq_redan_i_banken')}</button>
      </div>
    </>
  );
}

/** Förlorad chargeback: kundförlust mot 1686. */
function ShopifyDisputeDetail({ entry, accounts, onBook, onHandled, busy }: { entry: OnslipEntry; accounts: Account[]; onBook: BookFn; onHandled: () => void; busy: boolean }) {
  const s = entry.item.summary || {};
  const [loss, setLoss] = useState('6351');
  const verification = buildOnslipVerification(entry.item, { revenue: { loss } });
  const reason = s.reason ? t(`shopify.disputeReason_${s.reason}`) : '';
  return (
    <>
      <div className="pq-facts">
        <div><span>{t('shopify.disputeAmount')}</span><b>{kr(s.amount)}</b></div>
        {s.order && <div><span>{t('shopify.disputeOrder')}</span><b>{s.order}</b></div>}
      </div>
      <div className="pq-callout">
        <Info size={16} />
        <div>
          <p>{t('shopify.disputeNote')}</p>
          {reason && !reason.startsWith('shopify.') && <p>{t('shopify.disputeReason', { reason })}</p>}
        </div>
      </div>
      {s.currency && s.currency !== 'SEK' && (
        <div className="pq-callout warn"><AlertTriangle size={16} /><div><p>{t('shopify.disputeCurrency', { currency: s.currency })}</p></div></div>
      )}
      <details className="pq-more">
        <summary>{t('shopify.disputeChangeAccount')}</summary>
        <div className="pq-choice"><span>{t('shopify.disputeLossAccount')}</span><div className="pq-choice-field"><AccountSearch value={loss} onChange={setLoss} accounts={accounts} placeholder={t('payments.account')} /></div></div>
      </details>
      <Booking rows={verification.rows} accounts={accounts} />
      <div className="pq-actions">
        <button type="button" className="pq-btn primary" disabled={busy || !isBalanced(verification) || (s.currency && s.currency !== 'SEK') as boolean} onClick={() => onBook(verification)}><Check size={15} /> {t('payments.approve')}</button>
        <button type="button" className="pq-btn" disabled={busy} onClick={onHandled}>{t('ui.markera_som_hanterad')}</button>
      </div>
    </>
  );
}

// Snabbval för ett okänt betalsätt (manuell betalning m.m.): användaren väljer, Bokix gissar inte.
const QUICK_PAY = [
  { code: '1930', label: 'payments.quickBank' },
  { code: '1910', label: 'payments.quickCash' },
  { code: '1510', label: 'payments.quickInvoice' },
];

/** Momsradens namn: satsen, eller land och OSS, EU-företag, export. */
function vatLabel(v: OnslipVat) {
  if (v.kind === 'oss') return t('shopify.vatOss', { country: v.country || '', rate: v.rate });
  if (v.kind === 'eu') return t('shopify.vatEu');
  if (v.kind === 'export') return t('shopify.vatExport');
  return `${v.rate} %`;
}

function OnslipDayDetail({ entry, accounts, onBook, onHandled, busy, remembered }: { entry: OnslipEntry; accounts: Account[]; onBook: BookFn; onHandled: () => void; busy: boolean; remembered: PayChoices }) {
  const item = entry.item;
  const [payAccounts, setPayAccounts] = useState(() => knownChoices(remembered, accounts));
  const [revenue, setRevenue] = useState<Record<string, string>>({});
  const sum = summarizeOnslipDay(item);
  const unknown = unknownOnslipPayments(item);
  const verification = buildOnslipVerification(item, { payAccounts, revenue });
  const balanced = isBalanced(verification);
  const offBy = Math.abs(sum.diff) >= 1;
  return (
    <>
      <div className="pq-facts">
        <div><span>{t('onslip.sales')}</span><b>{kr(sum.sales)}</b></div>
        {/* Betalt bara när det skiljer sig från försäljningen. */}
        {sum.diff !== 0 && <div><span>{t('onslip.paid')}</span><b>{kr(sum.paid)}</b></div>}
        {sum.diff !== 0 && <div><span>{t('onslip.diff')}</span><b>{kr(sum.diff)}</b></div>}
        {item.source === 'shopify' && Number(item.summary?.receipts) > 0 && <div><span>{t('shopify.ordersFact')}</span><b>{item.summary!.receipts}</b></div>}
      </div>
      {(item.summary?.review || []).length > 0 && (
        <div className="pq-callout warn">
          <AlertTriangle size={16} />
          <div>
            <b>{t('shopify.reviewTitle')}</b>
            {item.summary!.review!.map(code => <p key={code}>{t(`shopify.review_${code}`)}</p>)}
          </div>
        </div>
      )}
      {sum.vat.length > 0 && <div className="pq-section">
        <h3>{t('payments.vatPerRate')}</h3>
        <table className="pq-table">
          <thead><tr><th>{t('payments.rate')}</th><th className="num">{t('payments.gross')}</th><th className="num">{t('payments.vat')}</th><th className="num">{t('payments.net')}</th></tr></thead>
          <tbody>
            {sum.vat.map(v => (
              <tr key={vatKey(v)}><td>{vatLabel(v)}</td><td className="num">{kr(v.gross)}</td><td className="num">{kr(v.vat)}</td><td className="num">{kr(v.net)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>}
      {(Number(item.summary?.returns) > 0 || sum.giftcards > 0 || item.summary?.live || item.summary?.fxRate || sum.vat.some(v => v.kind === 'oss')) && (
        <div className="pq-callout">
          <Info size={16} />
          <div>
            {Number(item.summary?.returns) > 0 && <p>{t('onslip.returns', { amount: kr(item.summary!.returns) })}</p>}
            {sum.giftcards > 0 && <p>{t('shopify.giftcardsSold', { amount: kr(sum.giftcards) })}</p>}
            {item.summary?.live && <p>{t('shopify.liveNote')}</p>}
            {item.summary?.fxRate && <p>{t('shopify.fxNote', { currency: item.summary.currency, rate: String(item.summary.fxRate).replace('.', ',') })}</p>}
            {sum.vat.some(v => v.kind === 'oss') && <p>{t('shopify.ossNote')}</p>}
          </div>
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
          {unknown.map(p => {
            const k = payKey(p);
            const pick = (v: string) => setPayAccounts(prev => ({ ...prev, [k]: v }));
            return (
              <div key={k} className="pq-pay">
                <div className="pq-pay-head"><b>{onslipMethodLabel(p)}</b><span>{kr(p.amount)}</span></div>
                {/* Vanliga svar som ett klick; allt annat i sökfältet. */}
                <div className="pq-quick">
                  {QUICK_PAY.filter(q => !accounts.length || accounts.some(a => a.code === q.code)).map(q => (
                    <button key={q.code} type="button" className={payAccounts[k] === q.code ? 'on' : ''} onClick={() => pick(q.code)}>{t(q.label)} <small>{q.code}</small></button>
                  ))}
                </div>
                <div className="pq-choice-field"><AccountSearch value={payAccounts[k] || ''} onChange={pick} accounts={accounts} placeholder={t('payments.otherAccount')} /></div>
              </div>
            );
          })}
          <p className="pq-note">{t('payments.chooseAccountNote')}</p>
        </div>
      )}
      {!offBy && (
        <details className="pq-more">
          <summary>{t('payments.changeRevenue')}</summary>
          {sum.vat.map(v => (
            <div key={vatKey(v)} className="pq-choice">
              <span>{vatLabel(v)}</span>
              <div className="pq-choice-field">
                <AccountSearch value={revenue[vatKey(v)] || KIND_REVENUE[v.kind!] || REVENUE_ACCOUNTS[v.rate]} onChange={val => setRevenue(prev => ({ ...prev, [vatKey(v)]: val }))} accounts={accounts} placeholder={t('ui.intaktskonto')} />
              </div>
            </div>
          ))}
        </details>
      )}
      {!offBy && <Booking rows={verification.rows} accounts={accounts} pending={unknown.filter(p => !payAccounts[payKey(p)]).map(p => ({ label: onslipMethodLabel(p), amount: p.amount }))} />}
      {!offBy && !balanced && <p className="pq-note">{unknown.some(p => !payAccounts[payKey(p)]) ? t('payments.pickAccountsFirst') : t('onslip.unbalanced')}</p>}
      <div className="pq-actions">
        {!offBy && <button type="button" className="pq-btn primary" disabled={busy || !balanced} onClick={() => onBook(verification, Object.fromEntries(unknown.filter(p => payAccounts[payKey(p)]).map(p => [payKey(p), payAccounts[payKey(p)]])))}><Check size={15} /> {t('payments.approveDay')}</button>}
        {offBy && <button type="button" className="pq-btn" disabled={busy} onClick={onHandled}>{t('ui.markera_som_hanterad')}</button>}
      </div>
    </>
  );
}

function ZettleSingleDetail({ entry, accounts, onBook, onHandled, busy }: { entry: Extract<Entry, { kind: 'zettle_payout' | 'zettle_fee' | 'zettle_manual' }>; accounts: Account[]; onBook: BookFn; onHandled: () => void; busy: boolean }) {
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

function StripeDetail({ entry, accounts, onBook, onHandled, onOpenInvoice, lastChoice, busy }: {
  entry: StripeEntry; accounts: Account[]; busy: boolean; lastChoice: StripeChoiceInput | null;
  onBook: (verification: LedgerVerification, extra: { file: File | null; choice: StripeChoiceInput | null }) => void;
  onHandled: () => void; onOpenInvoice?: (invoiceId: string) => void;
}) {
  const { item, cat } = entry;
  const needsChoice = cat === 'sale' || cat === 'refund';
  const [vatRate, setVatRate] = useState(lastChoice?.vatRate ?? 25);
  const [account, setAccount] = useState(lastChoice?.account || REVENUE_ACCOUNTS[25]);
  const [file, setFile] = useState<File | null>(null);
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
        <button type="button" className="pq-link" onClick={() => onOpenInvoice!(item.matched_invoice_id!)}><Receipt size={14} /> {t('ui.visa_fakturan')}</button>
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
        {verification?.rows?.length! > 0 && (
          <button type="button" className="pq-btn primary" disabled={busy || (needsChoice && !account)} onClick={() => onBook(verification!, { file, choice: needsChoice ? { account, vatRate } : null })}>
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

// Bor i Bank som fliken Försäljning (en lista för alla kopplingar sedan 2026-12-06). `source` + `requestKey`: Att göra
// och notiser väljer källa; ny requestKey byter till den även om fliken redan
// är öppen.
export default function PaymentsPanel({ source: initialSource = 'zettle', requestKey, user, company, accounts = [], onAddVerification, onOpenInvoice, onChanged, demoStripeItems, demoZettleItems, demoShopifyItems, onslipConnected = false, customConnected = false, shopifyConnected = false, companyKey = null, autoBook = false, onAutoBooked }: PaymentsPanelProps) {
  // Raderna sparas på företagets nyckel (activeCompanyId), som för äldre
  // företag inte är company.id (2026-12-08: Shopify-dagen syntes i Att göra
  // men inte här).
  const companyId = companyKey || company?.id || null;
  const isDemo = Array.isArray(demoStripeItems) || Array.isArray(demoZettleItems) || Array.isArray(demoShopifyItems);
  const hasStripe = Boolean(company?.stripeAccountId) || Array.isArray(demoStripeItems);
  const hasZettle = Boolean(company?.zettleAccessToken) || Array.isArray(demoZettleItems);
  const hasOnslip = Boolean(onslipConnected) && !isDemo;
  // Egen koppling (2026-12-05): kundens eget system, samma dagsavslut som Onslip.
  const hasCustom = Boolean(customConnected) && !isDemo;
  // Shopify (2026-12-06): ett dagsavslut per dag från webbshopens betalningar.
  const hasShopify = (Boolean(shopifyConnected) && !isDemo) || Array.isArray(demoShopifyItems);
  const [onslipItems, setOnslipItems] = useState<OnslipItem[]>([]);
  const [customItems, setCustomItems] = useState<OnslipItem[]>([]);
  const [shopifyItems, setShopifyItems] = useState<OnslipItem[]>(demoShopifyItems || []);
  const [stripeItems, setStripeItems] = useState<StripeItem[]>(demoStripeItems || []);
  const [zettleItems, setZettleItems] = useState<ZettleItem[]>(demoZettleItems || []);
  const [loading, setLoading] = useState(!isDemo);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 860);

  // Öppnad från Att göra: börja överst i listan.
  useEffect(() => { setSelectedKey(null); }, [initialSource, requestKey]);
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 860);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const load = async () => {
    if (isDemo || !user?.id || !companyId) { setLoading(false); return; }
    setLoading(true);
    const pick = (table: string, order: string) => supabase.from(table).select('*').eq('user_id', user.id).eq('company_id', companyId).is('reviewed_at', null).order(order, { ascending: false });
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
  useEffect(() => { load(); }, [user?.id, companyId, hasOnslip, hasCustom, hasShopify]); // eslint-disable-line react-hooks/exhaustive-deps
  // Shopify-ordrar kommer in direkt via webhook (2026-12-08): listan hämtas
  // om var 30:e sekund medan fliken syns, utan laddningsläge.
  useEffect(() => {
    if (!hasShopify || isDemo || !user?.id || !companyId) return undefined;
    const timer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const { data: rows, error } = await supabase.from('onslip_ledger_events').select('*')
        .eq('user_id', user.id).eq('company_id', companyId).is('reviewed_at', null).eq('source', 'shopify')
        .order('report_date', { ascending: false });
      if (!error && rows) setShopifyItems(rows);
    }, 30000);
    return () => clearInterval(timer);
  }, [hasShopify, isDemo, user?.id, companyId]);

  const zEntries = useMemo(() => groupZettleQueue(zettleItems), [zettleItems]);
  const sEntries = useMemo(() => stripeEntries(stripeItems), [stripeItems]);
  const oEntries = useMemo(() => onslipEntries(onslipItems), [onslipItems]);
  const cEntries = useMemo(() => onslipEntries(customItems), [customItems]);
  const shEntries = useMemo(() => onslipEntries(shopifyItems), [shopifyItems]);
  // En gemensam lista för alla kopplingar (2026-12-06): kunden ska inte behöva
  // veta varifrån pengarna kom för att hitta dem. Källan står på raden.
  const entries = useMemo(() => ([
    ...zEntries.map(e => ({ ...e, src: 'zettle' })),
    ...oEntries.map(e => ({ ...e, src: 'onslip' })),
    ...cEntries.map(e => ({ ...e, src: 'custom' })),
    ...shEntries.map(e => ({ ...e, src: 'shopify' })),
    ...sEntries.map(e => ({ ...e, src: 'stripe' })),
  ] as Entry[]).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))), [zEntries, oEntries, cEntries, shEntries, sEntries]);
  const selected = entries.find(e => e.key === selectedKey) || (!narrow ? entries[0] : null) || null;
  const safeEntries = entries.filter(e => entryGroup(e) === 'safe');

  const choiceKey = `bokix_stripe_sale_choice_${company?.id || 'demo'}`;
  const [lastChoice, setLastChoice] = useState<StripeChoiceInput | null>(() => { try { return JSON.parse(localStorage.getItem(choiceKey) || 'null'); } catch { return null; } });

  // Konto per betalsätt (Klarna, PayPal, presentkort ...) som valdes senast:
  // förifyllt nästa dag, dagen godkänns ändå för hand.
  const payChoiceKey = `bokix_pay_accounts_${companyId || 'demo'}`;
  const [payChoices, setPayChoices] = useState<PayChoices>({});
  useEffect(() => { try { setPayChoices(JSON.parse(localStorage.getItem(payChoiceKey) || '{}') || {}); } catch { setPayChoices({}); } }, [payChoiceKey]);
  const rememberPay = (choice: PayChoices | undefined) => {
    if (!choice || !Object.keys(choice).length) return;
    const next = { ...payChoices, ...choice };
    setPayChoices(next);
    try { localStorage.setItem(payChoiceKey, JSON.stringify(next)); } catch { /* bara en bekvämlighet */ }
  };

  const markReviewed = async (table: string, ids: (string | undefined)[]) => {
    if (isDemo || !ids.length) return;
    await supabase.from(table).update({ reviewed_at: new Date().toISOString() }).in('id', ids);
  };
  const removeEntry = (entry: Entry) => {
    const next = entries[entries.findIndex(e => e.key === entry.key) + 1];
    if (entry.kind === 'stripe') setStripeItems(prev => prev.filter(i => i.id !== entry.item.id));
    else if (entry.kind === 'onslip_day') { setOnslipItems(prev => prev.filter(i => i.id !== entry.item.id)); setCustomItems(prev => prev.filter(i => i.id !== entry.item.id)); setShopifyItems(prev => prev.filter(i => i.id !== entry.item.id)); }
    else { const ids = new Set(zettleEntryItems(entry).map(i => i.id)); setZettleItems(prev => prev.filter(i => !ids.has(i.id))); }
    setSelectedKey(narrow ? null : next?.key || null);
    onChanged?.();
  };

  const resolve = async (entry: Entry, verification: LedgerVerification | null, { file, choice }: { file?: File | null; choice?: StripeChoiceInput | null } = {}) => {
    setBusy(true);
    setMessage('');
    try {
      // Shopify-dagen kan ha fyllts på av en ny order sedan den öppnades
      // (webhook, 2026-12-08). Raden låses först, och bara om beloppet är
      // detsamma som det som visas; annars laddas den om och inget bokförs.
      let claimed = false;
      if (!isDemo && entry.kind === 'onslip_day' && entry.item.source === 'shopify' && !isPayoutItem(entry.item) && !isDisputeItem(entry.item)) {
        const { data: hit, error: claimError } = await supabase.from('onslip_ledger_events')
          .update({ reviewed_at: new Date().toISOString() })
          .eq('id', entry.item.id).is('reviewed_at', null).eq('total', entry.item.total)
          .select('id');
        if (claimError) throw claimError;
        if (!hit?.length) {
          setMessage(t('shopify.changed'));
          await load();
          return;
        }
        claimed = true;
      }
      if (verification?.rows?.length) {
        const v: LedgerVerification & { attachmentName?: string; attachmentUrl?: string; attachmentType?: string } = { ...verification };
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
      else if (entry.kind === 'onslip_day') { if (!claimed) await markReviewed('onslip_ledger_events', [entry.item.id]); }
      else await markReviewed('zettle_ledger_events', zettleEntryItems(entry).map(i => i.id));
      removeEntry(entry);
    } catch (error) {
      setMessage(t('ui.rq_underlag_fel', { v0: (error as Error).message || error }));
    } finally {
      setBusy(false);
    }
  };

  const bookEntries = async (list: Entry[]) => {
    for (const entry of list) {
      let v = null;
      if (entry.kind === 'stripe') v = buildStripeVerification(entry.item, lastChoice || {});
      else if (entry.kind === 'onslip_day') v = buildOnslipVerification(entry.item);
      else if (entry.kind === 'zettle_day') v = buildZettleDayVerification(entry);
      else v = buildZettleFinanceVerification(entry.item);
      // eslint-disable-next-line no-await-in-loop
      await resolve(entry, v);
    }
  };
  const bookAllSafe = async () => {
    if (!safeEntries.length) return;
    if (!isDemo && !(await confirmDialog(t('payments.bookAllConfirm', { n: safeEntries.length })))) return;
    await bookEntries(safeEntries);
  };

  // Bokför säkra automatiskt (Inställningar, 2026-12-08): App monterar panelen
  // utan att visa den. När raderna laddats bokförs de säkra, en gång, med
  // samma regler som knappen; allt som kräver ett val ligger kvar.
  const autoRan = useRef(false);
  useEffect(() => {
    if (!autoBook || isDemo || loading || autoRan.current) return;
    autoRan.current = true;
    // Varje rad låses (reviewed_at) innan den bokförs, så att en öppen
    // Försäljning-flik inte kan bokföra samma rad samtidigt. Shopify-dagar
    // låses av resolve själv, mot totalen.
    const claim = async (entry: Entry) => {
      if (entry.kind === 'onslip_day' && entry.item.source === 'shopify' && !isPayoutItem(entry.item) && !isDisputeItem(entry.item)) return true;
      const [table, ids] = entry.kind === 'stripe' ? ['stripe_ledger_events', [entry.item.id]]
        : entry.kind === 'onslip_day' ? ['onslip_ledger_events', [entry.item.id]]
          : ['zettle_ledger_events', zettleEntryItems(entry).map(i => i.id)];
      const { data, error } = await supabase.from(table).update({ reviewed_at: new Date().toISOString() }).in('id', ids).is('reviewed_at', null).select('id');
      if (error) return false;
      if ((data?.length || 0) === ids.length) return true;
      // Bara en del låst (en annan flik hann före): lämna tillbaka det som låstes.
      if (data?.length) await supabase.from(table).update({ reviewed_at: null }).in('id', data.map(r => r.id));
      return false;
    };
    (async () => {
      let booked = 0;
      try {
        for (const entry of safeEntries) {
          // eslint-disable-next-line no-await-in-loop
          if (!(await claim(entry))) continue;
          // eslint-disable-next-line no-await-in-loop
          await bookEntries([entry]);
          booked += 1;
        }
      } finally { onAutoBooked?.(booked); }
    })();
  }, [autoBook, isDemo, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const [syncing, setSyncing] = useState(false);
  // Hämta nu: alla kopplingar som kan hämtas direkt (Zettle hämtas av servern).
  const syncTargets = ([
    hasStripe && { endpoint: '/api/stripe/connect', body: { action: 'sync', days: 90 }, days: false },
    hasOnslip && { endpoint: '/api/onslip', body: { action: 'sync' }, days: true },
    hasShopify && { endpoint: '/api/shopify/callback', body: { action: 'sync' }, days: true },
  ].filter(Boolean)) as { endpoint: string; body: Record<string, unknown>; days: boolean }[];
  const syncAll = async () => {
    if (isDemo || syncing || !companyId || !syncTargets.length) return;
    setSyncing(true);
    setMessage('');
    const { data: { session } = {} } = await supabase.auth.getSession();
    let newDays = 0;
    const failed: string[] = [];
    for (const target of syncTargets) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const res = await fetch(target.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}) },
          body: JSON.stringify({ company_id: companyId, ...target.body }),
        });
        // eslint-disable-next-line no-await-in-loop
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload?.error || String(res.status));
        if (target.days) newDays += payload.count || 0;
      } catch (error) {
        failed.push((error as Error).message || String(error));
      }
    }
    await load();
    setMessage(failed.length ? t('payments.syncFailed', { v0: failed.join(' ') }) : t('payments.synced', { n: newDays }));
    setSyncing(false);
  };

  const showList = !narrow || !selected;
  const showReader = !narrow || Boolean(selected);
  if (autoBook) return null;

  return (
      <div className={`pq-shell mc ${narrow ? 'mc-narrow' : 'mc-wide'}`}>
        {showList && (
          <div className="mc-list">
            <div className="mc-list-head">
              {syncTargets.length > 0 && !isDemo && (
                <div className="mc-title">
                  <span className="pq-list-title">{t('payments.salesTab')}</span>
                  <button type="button" className="mc-icon" onClick={syncAll} disabled={syncing} title={t('payments.syncAll')} aria-label={t('payments.syncAll')}><RotateCcw size={17} className={syncing ? 'ut-spin' : undefined} /></button>
                </div>
              )}
              {safeEntries.length > 0 && (
                <button type="button" className="pq-btn primary pq-bulk" onClick={bookAllSafe} disabled={busy}><CheckCircle2 size={15} /> {t('payments.bookAllSafe', { n: safeEntries.length })}</button>
              )}
              {message && <p className="pq-msg" role="status">{message}</p>}
            </div>
            <div className="mc-items">
              {loading ? <div className="mc-empty">{t('ui.laser_in')}</div> : entries.length === 0 ? (
                <div className="mc-empty"><CheckCircle2 size={28} color="var(--status-green-text)" /><b>{t('ui.allt_ar_genomganget')}</b><span>{t('payments.emptyAll')}</span></div>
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
                            <span className="pq-item-icon" style={SOURCE_COLOR[entry.src!] ? { background: SOURCE_COLOR[entry.src!], color: '#fff' } : undefined}><Icon size={15} /></span>
                            <span className="mc-item-from">{entryTitle(entry)}</span>
                            <span className="pq-item-amount">{krShort(entryAmount(entry))}</span>
                          </span>
                          <span className="mc-item-subject pq-item-sub"><EntrySubLine entry={entry} /></span>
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
                <button type="button" className="pq-back" onClick={() => setSelectedKey(null)}><ChevronLeft size={18} /> {t('payments.salesTab')}</button>
              </div>
            )}
            {selected ? (
              <div className="mc-reader-scroll" key={selected.key}>
                <div>
                  <h2 className="mc-subject">{entryTitle(selected)}</h2>
                  <p className="pq-date"><EntrySubLine entry={selected} /></p>
                </div>
                {selected.kind === 'onslip_day' && isPayoutItem(selected.item) && <ShopifyPayoutDetail key={selected.key} entry={selected} accounts={accounts} busy={busy} onBook={(v) => resolve(selected, v)} onHandled={() => resolve(selected, null)} />}
                {selected.kind === 'onslip_day' && isDisputeItem(selected.item) && <ShopifyDisputeDetail key={selected.key} entry={selected} accounts={accounts} busy={busy} onBook={(v) => resolve(selected, v)} onHandled={() => resolve(selected, null)} />}
                {selected.kind === 'onslip_day' && !isPayoutItem(selected.item) && !isDisputeItem(selected.item) && <OnslipDayDetail key={selected.key} entry={selected} accounts={accounts} busy={busy} remembered={payChoices} onBook={(v, pay) => { rememberPay(pay); resolve(selected, v); }} onHandled={() => resolve(selected, null)} />}
                {selected.kind === 'zettle_day' && <ZettleDayDetail key={selected.key} entry={selected} accounts={accounts} busy={busy} remembered={payChoices} onBook={(v, pay) => { rememberPay(pay); resolve(selected, v); }} />}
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
