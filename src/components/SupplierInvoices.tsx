import React, { useState, useEffect, useRef, type ComponentProps } from 'react';
import DateField from './shared/DateField';
import { DocumentPane } from './shared/DocumentViewer';
import { isReverseChargePurchaseAccount } from '../utils/reverseCharge';
import {
  Plus, Check, X, AlertCircle, Landmark, CreditCard, UploadCloud, FileText, Inbox, Trash2, Search, RefreshCw, Printer, Eye, Paperclip, Download } from './icons';
import { supplierPaymentTarget, downloadSupplierPaymentFile } from '../utils/supplierPaymentFile';
import { getDebtorAccountError } from '../utils/salaryPaymentFile';
import { AccountSearch, ProjectSearch } from './shared/SearchInputs';
import ListPageHeader, { listHeaderButtonStyle, listSearchInputStyle, listFilterFieldStyle, PAGE_SIZE_OPTIONS } from './shared/ListPageHeader';
import RowActionMenu from './shared/RowActionMenu';
import { STRONG_PAID, STRONG_REVIEW, STRONG_UNPAID, STRONG_OVERDUE, getRowBg, STATUS_PILL } from './shared/invoiceStatusStyle';
import ListTable from './shared/ListTable';
import ListSettings, { useListPrefs } from './shared/ListSettings';
import { isAdminPreview } from '../utils/adminPreview';
import { uploadFileToStorage } from '../utils/fileUpload';
import { BRAND } from '../utils/brandColors';
import { confirmDialog } from './shared/ConfirmDialog';
import { useMobileForm, MobileFormBar } from './shared/MobileForm';
import { t } from '../i18n';
import { readDocumentText } from '../utils/ocrCache';
import { analyzeReceipt } from '../utils/receiptScan';
import { planSupplierInvoiceFill, remainderForNewRow } from '../utils/supplierInvoiceScan';
import { numberFormat, dateTimeFormat } from '../utils/intlCache';
import type { User } from '@supabase/supabase-js';
import type { Account, Contact, Saved, Verification } from '../types/domain';
import type { SupplierInvoiceFill } from '../utils/supplierInvoiceScan';
import type { HeaderTabs } from './shared/ListPageHeader';

/** En konteringsrad på en sparad leverantörsfaktura. */
type SupplierRow = { account?: string; description?: string; netAmount?: number; vatAmount?: number; vatRate?: number };
/** En leverantörsfaktura (expenses med type 'supplier_invoice'). */
export type SupplierInvoice = {
  id: string; type?: string; status?: string; supplierId?: string; supplier?: string; invoiceNumber?: string; date?: string; dueDate?: string;
  ocrNumber?: string; description?: string; amount?: number; roundToKrona?: boolean; roundingDiff?: number; statedTotal?: number; paymentMethod?: string; paidDate?: string; netAmount?: number; vatAmount?: number; rows?: SupplierRow[]; costAccount?: string;
  reverseCharge?: boolean; paidByOwnerPrivately?: boolean; currency?: string; projectId?: string; costCenter?: string; deliveryDate?: string; notes?: string;
  attachmentUrl?: string; attachmentName?: string; attachmentType?: string; receiptUrl?: string; receiptName?: string; receiptType?: string;
  [key: string]: unknown;
};
/** Leverantören med betaluppgifterna som betalfilen läser. */
type Supplier = Saved<Contact> & { bankgiro?: string; plusgiro?: string; iban?: string; swift?: string };
type SetSuppliers = (update: (prev: Supplier[]) => Supplier[]) => void;
/** En konteringsrad i formuläret: beloppet som det skrivs. */
type FormRow = { id: string; account: string; description: string; netAmount: string; vatRate: number };
type ScanState = { state: string; msg: string; plan: SupplierInvoiceFill | null };
type FileHandlers = { file: File | null; previewUrl: string | null; onSelect: (file: File) => void; onRemove: () => void; error?: string; busy?: boolean };
type NavigateFn = (tab: string) => void;
/** Underlaget som visas: fakturans egen fil eller verifikationens. */
type DocFile = { url?: string; name?: string; type?: string };

const formatSEK = (val: number | null | undefined) => numberFormat('sv-SE', { style: 'currency', currency: 'SEK', maximumFractionDigits: 0 }).format(val || 0);
const formatDate = (d: string | undefined) => {
  if (!d) return '—';
  try { return dateTimeFormat('sv-SE').format(new Date(d)); } catch { return d; }
};
// Öre-precision för konteringsradernas belopp/moms (till skillnad från
// formatSEK ovan, som avrundar till hel krona och lägger till "kr" — de
// visar summeringens FÄRDIGA, avrundade totalsumma, inte enskilda rader).
const fmtNum = (n: number | null | undefined) => numberFormat('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n || 0);
const fmtKr = (n: number | null | undefined) => `${fmtNum(n)} kr`;

const AMOUNT_RE = /^\d*[.,]?\d{0,2}$/;
function AmountInput({ value, onChange, style, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; style?: React.CSSProperties; placeholder?: string; autoFocus?: boolean }) {
  return (
    <input
      type="text" inputMode="decimal" autoFocus={autoFocus} value={value}
      onChange={e => { const v = e.target.value; if (v === '' || AMOUNT_RE.test(v)) onChange(v); }}
      placeholder={placeholder || '0,00'} style={style}
    />
  );
}
function parseAmount(str: unknown) {
  if (str === '' || str == null) return NaN;
  return parseFloat(String(str).replace(',', '.'));
}

const inputSt: React.CSSProperties = {
  width: '100%', padding: '9px 12px', border: '1px solid var(--border)', borderRadius: '8px',
  fontSize: '14px', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit',
  background: 'var(--bg-card)', color: 'var(--text-main)',
};
function inputStErr(hasError?: unknown): React.CSSProperties { return { ...inputSt, borderColor: hasError ? '#ef4444' : 'var(--border)' }; }
const labelSt: React.CSSProperties = { display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '6px' };
const errSt: React.CSSProperties = { fontSize: '12px', color: 'var(--status-red-text)', marginTop: '4px' };
const helpSt: React.CSSProperties = { fontSize: '12px', color: 'var(--text-muted)', marginTop: '6px', lineHeight: 1.4 };

// Statusfärgerna kommer från shared/invoiceStatusStyle.js, samma som
// Kundfakturor, så de två sidorna läses som en produkt.
function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; bg: string; color: string }> = {
    paid: { label: t('ui.betald'), bg: STRONG_PAID.bg, color: STRONG_PAID.text },
    unpaid: { label: t('ui.obetald'), bg: STRONG_UNPAID.bg, color: STRONG_UNPAID.text },
    overdue: { label: t('ui.forfallen'), bg: STRONG_OVERDUE.bg, color: STRONG_OVERDUE.text },
  };
  const st = map[status] || map.unpaid;
  return <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 700, background: st.bg, color: st.color }}>{st.label}</span>;
}

// ── Leverantörskombobox med inline "Lägg till ny leverantör" ────────────────
function SupplierCombo({ value, onChange, contacts, setContacts }: { value: string; onChange: (id: string) => void; contacts: Supplier[]; setContacts: SetSuppliers }) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const suppliers = contacts.filter(c => c.type === 'supplier');

  if (creating) {
    return (
      <div style={{ border: '1px dashed var(--text-muted)', borderRadius: '8px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <input autoFocus value={newName} onChange={e => setNewName(e.target.value)} placeholder={t('ui.leverantorens_namn')} style={inputSt} />
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button type="button" onClick={() => { setCreating(false); setNewName(''); }} style={{ padding: '6px 12px', background: 'none', border: 'none', color: 'var(--text-secondary)', fontSize: '13px', cursor: 'pointer' }}>{t('ui.avbryt')}</button>
          <button
            type="button" disabled={!newName.trim()}
            onClick={() => {
              const id = `contact_${Date.now()}`;
              setContacts(prev => [...prev, {
                id, type: 'supplier', supplierType: 'se_company', name: newName.trim(), orgNr: '',
                contactPerson: '', email: '', phone: '', address: '', postalCode: '', city: '', country: 'Sverige',
                defaultCurrency: 'SEK', notes: '', active: true,
              }]);
              onChange(id);
              setCreating(false); setNewName('');
            }}
            style={{ padding: '6px 14px', background: newName.trim() ? BRAND.green : 'var(--border)', border: 'none', borderRadius: '6px', color: newName.trim() ? 'white' : 'var(--text-muted)', fontSize: '13px', fontWeight: 600, cursor: newName.trim() ? 'pointer' : 'not-allowed' }}
          >{t('ui.lagg_till')}</button>
        </div>
      </div>
    );
  }

  return (
    <select value={value} onChange={e => e.target.value === '__new__' ? setCreating(true) : onChange(e.target.value)} style={{ ...inputSt, background: 'var(--bg-card)' }}>
      <option value="">{t('ui.valj_leverantor')}</option>
      {suppliers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      <option value="__new__">{t('ui.lagg_till_ny_leverantor')}</option>
    </select>
  );
}

// ── Kontering: konstanter + radhjälpare ──────────────────────────────────
const VAT_RATES = [25, 12, 6, 0];
const CURRENCIES = ['SEK', 'NOK', 'EUR', 'USD', 'GBP'];
const MAX_ATTACHMENT_MB = 10;
const ACCEPTED_ATTACHMENT_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/heic', 'image/heif'];

const newRowId = () => `row_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const emptyKonteringRow = (): FormRow => ({ id: newRowId(), account: '', description: '', netAmount: '', vatRate: 25 });

// ── Toggle-kort (Förval/Omvänd skattskyldighet/Öresavrundning) — en
// kryssruta med rubrik + förklarande text i samma klickbara yta, istället
// för en bar <input type=checkbox> utan sammanhang. ──
function ToggleCard({ checked, onChange, title, description }: { checked: boolean; onChange: (checked: boolean) => void; title: React.ReactNode; description?: React.ReactNode }) {
  return (
    <label style={{
      display: 'flex', gap: '10px', alignItems: 'flex-start', padding: '12px 14px',
      border: `1px solid ${checked ? BRAND.green : 'var(--border)'}`,
      background: checked ? BRAND.greenLight : 'var(--bg-card)',
      borderRadius: '10px', cursor: 'pointer', transition: 'border-color 0.15s, background 0.15s',
    }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} style={{ marginTop: '2px', cursor: 'pointer', flexShrink: 0 }} />
      <div>
        <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-main)' }}>{title}</div>
        {description && <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '3px', lineHeight: 1.4 }}>{description}</div>}
      </div>
    </label>
  );
}

// ── Underlag: bifoga fakturan som PDF/bild ──────────────────────────────
// Ärlig text med flit: appen läser INTE leverantör/datum/belopp automatiskt
// än (ingen OCR-/AI-tolkning byggd) — underlaget sparas som en riktig bild/
// PDF man kan öppna igen senare, uppgifterna nedan fylls i för hand.
function AttachmentField({ file, previewUrl, onSelect, onRemove, error, busy }: FileHandlers) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const isImage = file?.type?.startsWith('image/');
  const isPdf = file?.type === 'application/pdf';

  const handleFiles = (files: FileList | null) => { if (files?.[0]) onSelect(files[0]); };

  return (
    <div>
      <input
        ref={inputRef} type="file" accept={ACCEPTED_ATTACHMENT_TYPES.join(',')} style={{ display: 'none' }}
        onChange={e => { handleFiles(e.target.files); e.target.value = ''; }}
      />
      <div
        onClick={() => !file && inputRef.current?.click()}
        onDragOver={e => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={e => { e.preventDefault(); setDragOver(false); }}
        onDrop={e => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}
        style={{
          border: `1.5px dashed ${dragOver ? BRAND.green : 'var(--gray-300)'}`,
          background: dragOver ? 'rgba(234,243,222,0.4)' : 'var(--bg-card)',
          borderRadius: '10px', padding: file ? '16px' : '28px 16px', textAlign: 'center',
          cursor: file ? 'default' : 'pointer', transition: 'border-color 0.15s, background 0.15s',
        }}
      >
        {file ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
            {isImage ? (
              <img src={previewUrl!} alt={file.name} style={{ maxWidth: '100%', maxHeight: '160px', borderRadius: '8px', objectFit: 'contain' }} />
            ) : isPdf ? (
              <FileText size={28} color="var(--text-main)" />
            ) : null}
            <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-main)', wordBreak: 'break-all' }}>{file.name}</span>
            <button type="button" onClick={e => { e.stopPropagation(); onRemove(); }} style={{ background: 'none', border: '1px solid var(--border)', borderRadius: '999px', padding: '4px 14px', fontSize: '12px', cursor: 'pointer', color: 'var(--text-secondary)' }}>{t('ui.ta_bort')}</button>
          </div>
        ) : (
          <>
            <UploadCloud size={22} color="var(--text-muted)" style={{ marginBottom: '8px' }} />
            <div style={{ fontSize: '13.5px', fontWeight: 600, color: 'var(--text-main)' }}>{t('ui.bifoga_fakturan')}</div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{t('ui.dra_hit_eller_klicka_pdf_jpg_png_eller_webp_max')} {MAX_ATTACHMENT_MB} {t('ui.mb_3')}</div>
          </>
        )}
      </div>
      {error && (
        <div style={errSt}><AlertCircle size={12} style={{ verticalAlign: '-1px', marginRight: '4px' }} />{error}</div>
      )}
      {busy && <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '6px' }}>{t('ui.laddar_upp_underlag')}</div>}
      <p style={helpSt}>{t('ui.sparas_tillsammans_med_registreringen_och_gar_at')}</p>
    </div>
  );
}

// ── Fakturan till vänster (2026-11-27): stor yta att släppa filen på, och när
// den ligger där syns hela fakturan, så att uppgifterna till höger skrivs av
// rakt från dokumentet. Samma ordning som kvittovyn: dokument vänster, fält höger.
function SifDocPanel({ file, previewUrl, onSelect, onRemove, error, busy }: FileHandlers) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const pick = () => inputRef.current?.click();
  const handleFiles = (files: FileList | null) => { if (files?.[0]) onSelect(files[0]); };
  const dropProps = {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setDragOver(true); },
    onDragLeave: (e: React.DragEvent) => { e.preventDefault(); setDragOver(false); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); },
  };
  return (
    <div className={`sif-doc-inner${dragOver ? ' is-over' : ''}`} {...dropProps}>
      <input ref={inputRef} type="file" accept={ACCEPTED_ATTACHMENT_TYPES.join(',')} style={{ display: 'none' }}
        onChange={e => { handleFiles(e.target.files); e.target.value = ''; }} />
      {file ? (
        <>
          <DocumentPane key={previewUrl} url={previewUrl} type={file.type} name={file.name} expandable className="sif-pane" />
          <div className="sif-doc-actions">
            <button type="button" className="sif-chip" onClick={pick}><RefreshCw size={13} /> {t('supForm.replace')}</button>
            <button type="button" className="sif-chip" onClick={onRemove}><Trash2 size={13} /> {t('ui.ta_bort')}</button>
          </div>
        </>
      ) : (
        <button type="button" className="sif-drop" onClick={pick}>
          <span className="sif-drop-ico"><UploadCloud size={26} /></span>
          <strong>{t('supForm.dropTitle')}</strong>
          <span>{t('supForm.dropText', { mb: MAX_ATTACHMENT_MB })}</span>
          <span className="sif-drop-btn">{t('supForm.chooseFile')}</span>
        </button>
      )}
      {busy && <div className="sif-doc-note">{t('ui.laddar_upp_underlag')}</div>}
      {error && <div className="sif-doc-note is-err"><AlertCircle size={12} /> {error}</div>}
    </div>
  );
}

// Raden överst i formuläret som säger vad avläsningen fyllde i.
function ScanNote({ scan, onAddSupplier }: { scan: ScanState; onAddSupplier?: (() => void) | null }) {
  if (scan.state === 'idle') return null;
  const box: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: '6px', padding: '12px 14px', borderRadius: '10px', fontSize: '13px', lineHeight: 1.45, border: '1px solid var(--border)', background: 'var(--bg-card)', color: 'var(--text-main)' };
  if (scan.state === 'reading') {
    return <div style={box} role="status"><span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><RefreshCw size={13} className="spin" /> {scan.msg || t('supScan.reading')}</span></div>;
  }
  const plan = scan.plan;
  if (scan.state === 'failed' || !plan || (plan.filled.length === 0 && !plan.newSupplier)) {
    return <div style={box} role="status"><span style={{ color: 'var(--text-secondary)' }}>{scan.state === 'failed' || plan?.notes?.includes('unreadable') ? t('supScan.failed') : t('supScan.nothing')}</span></div>;
  }
  const fields = plan.filled.map(f => t(`supScan.f_${f}`)).join(', ');
  return (
    <div style={box} role="status">
      {plan.filled.length > 0 && <span style={{ display: 'flex', gap: '8px', alignItems: 'flex-start' }}><Check size={14} color={BRAND.green} style={{ flexShrink: 0, marginTop: '2px' }} /> {t('supScan.filled', { fields })}</span>}
      {['vatUnclear', 'foreignCurrency', 'reverseCharge'].filter(n => plan.notes.includes(n)).map(n => (
        <span key={n} style={{ color: BRAND.amberText }}>{t(`supScan.${n}`)}</span>
      ))}
      {plan.newSupplier && onAddSupplier && (
        <button type="button" onClick={onAddSupplier} style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border)', background: 'var(--bg-page)', color: 'var(--text-main)', fontSize: '13px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
          <Plus size={13} /> {t('supScan.addSupplier', { name: plan.newSupplier.name })}
        </button>
      )}
    </div>
  );
}

// ── Fullsidesformulär: registrera en leverantörsfaktura ──────────────────
// Samma mönster som Kundfakturans InvoiceForm (Invoices.jsx): fyller HELA
// sidan (ersätter listan i samma komponent) istället för att öppnas som en
// liten modal, och lämnas via en vanlig "← Tillbaka"-knapp — ingen
// sidnavigering, ingen route-ändring.
function SupplierInvoiceForm({ contacts, setContacts, accounts, projects = [], user, uploadFn, onSave, onClose, company = null, previousInvoices = [] }: {
  contacts: Supplier[]; setContacts: SetSuppliers; accounts: Account[]; projects?: Array<{ id: string; name: string; [key: string]: unknown }>; user?: User | null;
  uploadFn: (userId: string, file: File, folder: string) => Promise<string>; onSave: (data: Omit<SupplierInvoice, 'id'>) => void; onClose: () => void;
  company?: { orgNr?: string; vatNr?: string } | null; previousInvoices?: SupplierInvoice[];
}) {
  useMobileForm();
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [ocrNumber, setOcrNumber] = useState('');
  // Avläsningen av underlaget (räknas mot företagets avläsningar, som kvitton).
  const [scan, setScan] = useState<ScanState>({ state: 'idle', msg: '', plan: null });
  const scanRunRef = useRef(0);
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState('');
  const [rows, setRows] = useState([emptyKonteringRow()]);
  const [paidByOwnerPrivately, setPaidByOwnerPrivately] = useState(false);
  const [reverseCharge, setReverseCharge] = useState(false);
  const [currency, setCurrency] = useState('SEK');
  const [roundToKrona, setRoundToKrona] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState('');
  const [costCenter, setCostCenter] = useState('');
  const [projectId, setProjectId] = useState('');
  const [notes, setNotes] = useState('');
  const [statedTotal, setStatedTotal] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [attachment, setAttachment] = useState<File | null>(null);
  const [attachmentPreviewUrl, setAttachmentPreviewUrl] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState('');
  const [attachmentBusy, setAttachmentBusy] = useState(false);

  useEffect(() => {
    if (!attachment) { setAttachmentPreviewUrl(null); return; }
    const url = URL.createObjectURL(attachment);
    setAttachmentPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [attachment]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const selectAttachment = (file: File) => {
    if (!ACCEPTED_ATTACHMENT_TYPES.includes(file.type)) { setAttachmentError(t('ui.ar_inte_en_pdf_eller_bild', { name: file.name })); return; }
    if (file.size > MAX_ATTACHMENT_MB * 1024 * 1024) { setAttachmentError(t('ui.ar_for_stor_max_mb_2', { name: file.name, MAX_ATTACHMENT_MB })); return; }
    setAttachmentError('');
    setAttachment(file);
    // Varje ny fil läses av direkt (2026-12-06). Bara tomma fält fylls i,
    // det användaren redan skrivit står kvar (se runScan).
    runScan(file);
  };

  const dueFromTerms = (id: string, invoiceDate: string) => {
    const terms = Number(contacts.find(c => c.id === id)?.paymentTerms);
    if (!invoiceDate || !(terms > 0)) return '';
    const d = new Date(`${invoiceDate}T12:00:00`);
    d.setDate(d.getDate() + terms);
    return d.toISOString().slice(0, 10);
  };

  const runScan = async (file: File) => {
    const run = ++scanRunRef.current;
    const current = () => run === scanRunRef.current;
    setScan({ state: 'reading', msg: t('supScan.reading'), plan: null });
    try {
      const read = await readDocumentText(file, () => {});
      if (!current()) return;
      if (!String(read?.text || '').trim()) { setScan({ state: 'failed', msg: '', plan: null }); return; }
      const res = await analyzeReceipt(read as Parameters<typeof analyzeReceipt>[0], { ownCompany: { orgNr: company?.orgNr, vatNr: company?.vatNr } });
      if (!current()) return;
      const plan = planSupplierInvoiceFill(res, { contacts, previousInvoices });
      // Bara tomma fält fylls i; det användaren redan skrivit står kvar.
      if (plan.supplierId) setSupplierId(v => v || plan.supplierId as string);
      if (plan.invoiceNumber) setInvoiceNumber(v => v || plan.invoiceNumber);
      if (plan.date) setDate(plan.date);
      const due = plan.dueDate || (plan.supplierId ? dueFromTerms(plan.supplierId as string, plan.date || date) : '');
      if (due) setDueDate(v => v || due);
      if (plan.ocrNumber) setOcrNumber(v => v || plan.ocrNumber);
      if (plan.statedTotal != null) setStatedTotal(v => v || String(plan.statedTotal).replace('.', ','));
      if (plan.row) {
        setRows(r => (r.length === 1 && !r[0].netAmount && !r[0].account
          ? [{ ...r[0], account: plan.row!.account || '', netAmount: String(plan.row!.netAmount).replace('.', ','), vatRate: VAT_RATES.includes(plan.row!.vatRate) ? plan.row!.vatRate : r[0].vatRate }]
          : r));
      }
      setScan({ state: 'done', msg: '', plan });
    } catch {
      if (current()) setScan({ state: 'failed', msg: '', plan: null });
    }
  };

  const addScannedSupplier = () => {
    const p = scan.plan;
    if (!p?.newSupplier?.name) return;
    const id = `contact_${Date.now()}`;
    setContacts(prev => [...prev, {
      id, type: 'supplier', supplierType: 'se_company', name: p.newSupplier!.name, orgNr: p.newSupplier!.orgNr || '',
      bankgiro: p.bankgiro || '', plusgiro: p.plusgiro || '',
      contactPerson: '', email: '', phone: '', address: '', postalCode: '', city: '', country: 'Sverige',
      defaultCurrency: 'SEK', notes: '', active: true,
    }]);
    setSupplierId(id);
    setScan(s => ({ ...s, plan: { ...s.plan!, newSupplier: null, filled: [...s.plan!.filled, 'supplier'] } }));
    const due = dueFromTerms(id, date);
    if (due && !dueDate) setDueDate(due);
  };

  // Ny rad får det som är kvar av totalen när den är känd (som i Fortnox).
  const addRow = () => setRows(r => {
    const rest = remainderForNewRow(r, statedTotal, { reverseCharge });
    const row = emptyKonteringRow();
    return [...r, rest ? { ...row, netAmount: String(rest.netAmount).replace('.', ','), vatRate: reverseCharge ? row.vatRate : rest.vatRate } : row];
  });
  const updateRow = (i: number, field: string, val: unknown) => setRows(r => r.map((row, idx) => idx === i ? { ...row, [field]: val } : row));
  const removeRow = (i: number) => setRows(r => r.length > 1 ? r.filter((_, idx) => idx !== i) : r);

  // Omvänd skattskyldighet: fakturan bokförs utan moms (Sida-kommentaren i
  // App.jsx: handleAddSupplierInvoice nollar momsen helt när reverseCharge
  // är satt) — så momskolumnen visas som "—" och räknas som 0 här, istället
  // för att visa ett tal som ändå aldrig bokförs.
  const calcRow = (row: FormRow) => {
    const net = parseAmount(row.netAmount);
    const netSafe = isNaN(net) ? 0 : net;
    const vat = reverseCharge ? 0 : netSafe * (row.vatRate / 100);
    return { net: netSafe, vat };
  };
  const totals = rows.reduce((acc, row) => {
    const c = calcRow(row);
    return { net: acc.net + c.net, vat: acc.vat + c.vat };
  }, { net: 0, vat: 0 });
  const gross = totals.net + totals.vat;
  const roundedGross = Math.round(gross);

  const statedTotalNum = parseAmount(statedTotal);
  const showTotalMismatch = statedTotal !== '' && !isNaN(statedTotalNum) && Math.abs(statedTotalNum - gross) > 1;

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!supplierId) errs.supplierId = t('ui.valj_en_leverantor');
    if (!invoiceNumber.trim()) errs.invoiceNumber = t('ui.fakturanummer_kravs');
    if (!date) errs.date = t('ui.fakturadatum_kravs');
    if (dueDate && date && dueDate < date) errs.dueDate = t('ui.forfallodatum_fore_fakturadatum');
    const validRows = rows.filter(r => r.account && parseAmount(r.netAmount) > 0);
    if (validRows.length === 0) errs.rows = t('ui.minst_en_konteringsrad');
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const submit = async () => {
    if (!validate()) return;

    let attachmentUrl: string | undefined, attachmentName: string | undefined, attachmentType: string | undefined;
    if (attachment) {
      if (!user?.id) { setAttachmentError(t('ui.kunde_inte_ladda_upp_underlaget_inte_inloggad')); return; }
      setAttachmentBusy(true); setAttachmentError('');
      try {
        attachmentUrl = await uploadFn(user.id, attachment, 'supplier-invoices');
        attachmentName = attachment.name;
        attachmentType = attachment.type;
      } catch (err) {
        setAttachmentBusy(false);
        setAttachmentError(/bucket not found/i.test((err as Error).message || '')
          ? t('ui.bildlagring_ar_inte_konfigurerad_i_supabase_proj_3')
          : t('ui.kunde_inte_ladda_upp_underlaget', { v0: (err as Error).message || 'okänt fel' }));
        return;
      }
      setAttachmentBusy(false);
    }

    const cleanRows = rows
      .filter(r => r.account && parseAmount(r.netAmount) > 0)
      .map(r => {
        const net = parseAmount(r.netAmount);
        const vatRate = reverseCharge ? 0 : r.vatRate;
        return { account: r.account, description: r.description.trim() || undefined, netAmount: net, vatRate, vatAmount: Math.round(net * vatRate) / 100 };
      });
    const netTotal = cleanRows.reduce((s, r) => s + r.netAmount, 0);
    const vatTotal = cleanRows.reduce((s, r) => s + r.vatAmount, 0);
    const supplierContact = contacts.find(c => c.id === supplierId);
    const supplierName = supplierContact?.name || '';
    // Bankgirot från fakturan sparas på leverantören när det saknas där, så
    // att betalfilen fungerar. Bara ett nummer som klarade kontrollsiffran.
    const p = scan.plan;
    if (supplierContact && p && (p.bankgiro || p.plusgiro) && !supplierContact.bankgiro && !supplierContact.plusgiro) {
      setContacts(prev => prev.map(c => (c.id === supplierId ? { ...c, bankgiro: p.bankgiro || '', plusgiro: p.bankgiro ? (c.plusgiro || '') : p.plusgiro } : c)));
    }

    onSave({
      supplierId, supplier: supplierName,
      invoiceNumber: invoiceNumber.trim(), date, dueDate: dueDate || undefined,
      ocrNumber: ocrNumber.replace(/\D/g, '') || undefined,
      description: `Leverantörsfaktura ${invoiceNumber.trim()}`,
      // Totalen med ören; hel krona bara när öresavrundning är vald (2026-11-22).
      rows: cleanRows, netAmount: Math.round(netTotal * 100) / 100, vatAmount: Math.round(vatTotal * 100) / 100,
      amount: roundToKrona ? Math.round(netTotal + vatTotal) : Math.round((netTotal + vatTotal) * 100) / 100,
      reverseCharge, paidByOwnerPrivately, currency,
      // roundingDiff (Sida-kommentaren i App.jsx: bokförs mot 3740 Öres- och
      // kronutjämning) — mellanskillnaden mellan konteringens exakta summa
      // och fakturatotalen avrundad till hel krona, bara när kryssrutan är
      // satt. Backend avrundar ändå alltid själva betalningsraden till hel
      // krona (Math.round) — det här fångar bara ÖRET som annars försvinner
      // tyst mellan de separat avrundade raderna och den avrundade totalen.
      roundToKrona, roundingDiff: roundToKrona ? roundedGross - gross : 0,
      deliveryDate: deliveryDate || undefined,
      costCenter: costCenter.trim() || undefined,
      projectId: projectId || undefined,
      notes: notes.trim() || undefined,
      statedTotal: isNaN(statedTotalNum) ? undefined : statedTotalNum,
      attachmentUrl, attachmentName, attachmentType,
    });
  };

  return (
    <div style={{ flex: 1, minHeight: 0, background: 'var(--bg-page)', display: 'flex', flexDirection: 'column', animation: 'fadeIn 0.15s ease' }}>
      {/* ── Top bar — samma mönster som Kundfakturans InvoiceForm. ── */}
      <div className="mform-head" style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border)', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', position: 'sticky', top: 0, zIndex: 10 }}>
        <button type="button" className="mform-back" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-main)', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
          <span className="mform-back-desk">{t('ui.tillbaka')}</span><span className="mform-back-phone">{t('ui.avbryt')}</span>
        </button>
        <h1 className="mform-title" style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-main)', margin: 0 }}>{t('ui.ny_leverantorsfaktura')}</h1>
        <div style={{ flex: 1, minWidth: '8px' }} />
        <div className="mform-head-actions" style={{ display: 'flex', gap: '8px' }}>
          <button type="button" onClick={onClose} style={listHeaderButtonStyle('secondary')}>{t('ui.avbryt')}</button>
          <button type="button" onClick={submit} disabled={attachmentBusy} style={{ ...listHeaderButtonStyle('primary'), opacity: attachmentBusy ? 0.6 : 1 }}>
            <Check size={14} /> {attachmentBusy ? t('ui.laddar_upp_3') : t('ui.registrera_faktura')}
          </button>
        </div>
      </div>
      <MobileFormBar>
        <button type="button" className="mform-bar-primary" onClick={submit} disabled={attachmentBusy}>
          {attachmentBusy ? t('ui.laddar_upp_3') : t('ui.registrera_faktura')}
        </button>
      </MobileFormBar>

      <div className="sup-form sif">
        <div className="sif-grid">
          <aside className="sif-doc" aria-label={t('supForm.docTitle')}>
            <SifDocPanel file={attachment} previewUrl={attachmentPreviewUrl} onSelect={selectAttachment} onRemove={() => setAttachment(null)} error={attachmentError} busy={attachmentBusy} />
          </aside>

          <div className="sif-form">
            {/* Förslaget på ny leverantör står under Leverantör-fältet (2026-12-06). */}
            <ScanNote scan={scan} />
            {/* Leverantör och fakturans uppgifter */}
            <section className="sif-card">
              <h3 className="sif-h">{t('supForm.basics')}</h3>
              <label style={labelSt}>{t('ui.leverantor_2')}</label>
              <SupplierCombo value={supplierId} onChange={(id) => {
                setSupplierId(id);
                // Leverantörens betalningsvillkor fyller i förfallodatum (2026-11-27), bara om det är tomt.
                const terms = Number(contacts.find(c => c.id === id)?.paymentTerms);
                if (!dueDate && date && terms > 0) { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + terms); setDueDate(d.toISOString().slice(0, 10)); }
              }} contacts={contacts} setContacts={setContacts} />
              {!supplierId && scan.plan?.newSupplier && (
                <div className="sif-sup-suggest">
                  <span>{t('supScan.suggestedSupplier')} <b>{scan.plan.newSupplier.name}</b>{scan.plan.newSupplier.orgNr ? ` · ${scan.plan.newSupplier.orgNr}` : ''}</span>
                  <button type="button" onClick={addScannedSupplier}><Plus size={13} /> {t('supScan.addSupplierShort')}</button>
                </div>
              )}
              {errors.supplierId && <div style={errSt}>{errors.supplierId}</div>}
              <div className="sif-row3">
                <div>
                  <label style={labelSt} title={t('ui.leverantorens_fakturanummer')}>{t('ui.fakturanummer')} *</label>
                  <input value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} placeholder={t('ui.fakturanr_fran_leverantoren')} style={inputStErr(errors.invoiceNumber)} />
                  {errors.invoiceNumber && <div style={errSt}>{errors.invoiceNumber}</div>}
                </div>
                <div>
                  <label style={labelSt}>{t('ui.fakturadatum_2')}</label>
                  <DateField value={date} onChange={e => setDate(e.target.value)} placeholder={t('ui.valj_datum')} style={inputStErr(errors.date)} />
                  {errors.date && <div style={errSt}>{errors.date}</div>}
                </div>
                <div>
                  <label style={labelSt}>{t('ui.forfallodatum')}</label>
                  <DateField value={dueDate} onChange={e => setDueDate(e.target.value)} placeholder={t('ui.valj_datum')} style={inputStErr(errors.dueDate)} />
                  {errors.dueDate && <div style={errSt}>{errors.dueDate}</div>}
                </div>
              </div>
              <div style={{ marginTop: '12px', maxWidth: '320px' }}>
                <label style={labelSt}>{t('supScan.ocrLabel')} <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>{t('ui.valfritt_3')}</span></label>
                <input value={ocrNumber} onChange={e => setOcrNumber(e.target.value)} inputMode="numeric" placeholder={t('supScan.ocrPlaceholder')} style={inputSt} />
              </div>
            </section>

            {/* Kontering */}
            <section className="sif-card">
              <h3 className="sif-h">{t('ui.kontering_2')}</h3>
              <div className="sup-rows-scroll">
                <div className="sup-rows-min">
                  <div className="sup-rows-header sif-rows-grid">
                    {[t('ui.konto_2'), t('ui.beskrivning'), t('ui.belopp_exkl_moms'), t('ui.momssats'), ''].map((h, i) => (
                      <span key={i} className={i === 2 || i === 3 ? 'is-num' : undefined}>{h}</span>
                    ))}
                  </div>
                  {rows.map((row, i) => (
                    <div key={row.id} className="sup-row sif-rows-grid">
                      <div className="qr-cell sup-acct"><span className="qr-lbl">{t('ui.konto_2')}</span>
                        <AccountSearch value={row.account} onChange={code => updateRow(i, 'account', code)} accounts={accounts} placeholder={t('ui.sok_konto')} />
                      </div>
                      <div className="qr-cell sup-desc"><span className="qr-lbl">{t('ui.beskrivning')}</span>
                        <input value={row.description} onChange={e => updateRow(i, 'description', e.target.value)} placeholder={t('ui.beskrivning')} style={inputSt} />
                      </div>
                      <div className="qr-cell"><span className="qr-lbl">{t('ui.belopp_exkl_moms')}</span>
                        <AmountInput value={row.netAmount} onChange={v => updateRow(i, 'netAmount', v)} style={{ ...inputSt, textAlign: 'right' }} />
                      </div>
                      <div className="qr-cell"><span className="qr-lbl">{t('ui.momssats')}</span>
                        {reverseCharge ? (
                          <div style={{ ...inputSt, textAlign: 'right', color: 'var(--text-muted)' }}>—</div>
                        ) : (
                          <select className="sif-vat" value={row.vatRate} onChange={e => updateRow(i, 'vatRate', Number(e.target.value))} style={inputSt}>
                            {VAT_RATES.map(v => <option key={v} value={v}>{v} %</option>)}
                          </select>
                        )}
                      </div>
                      <button className="qr-remove sif-del" type="button" onClick={() => removeRow(i)} disabled={rows.length === 1} title={t('ui.ta_bort_rad')} aria-label={t('ui.ta_bort_rad')}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <button type="button" className="sif-add" onClick={addRow}><Plus size={14} /> {t('ui.lagg_till_rad')}</button>
              {errors.rows && <div style={{ ...errSt, marginTop: '8px' }}>{errors.rows}</div>}

              {/* Summa direkt under raderna */}
              <div className="sif-sum">
                <div><span>{t('ui.netto_exkl_moms')}</span><b>{formatSEK(totals.net)}</b></div>
                <div><span>{t('ui.moms')}</span><b>{reverseCharge ? '—' : formatSEK(totals.vat)}</b></div>
                <div className="is-total"><span>{t('ui.totalt_att_betala')}</span><b>{formatSEK(roundedGross)}</b></div>
              </div>
              <div className="sif-stated">
                <label style={labelSt}>{t('ui.totalt_enligt_fakturan')} <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>{t('ui.valfritt_3')}</span></label>
                <AmountInput value={statedTotal} onChange={setStatedTotal} placeholder="0,00" style={inputSt} />
                {statedTotal !== '' && !isNaN(statedTotalNum) && !showTotalMismatch && gross > 0 && <div className="sif-match"><Check size={13} /> {t('supForm.totalMatches')}</div>}
                {showTotalMismatch && (
                  <div style={{ ...errSt, color: BRAND.amberText }}>
                    {t('ui.skiljer_sig')} {formatSEK(Math.abs(statedTotalNum - gross))} {t('ui.fran_konteringens_summa_kontrollera_raderna_inna')}
                  </div>
                )}
              </div>
            </section>

            {/* Förval */}
            <section className="sif-card">
              <h3 className="sif-h">{t('ui.forval')} <small>{t('ui.bokfors_vid_registrering')}</small></h3>
              <div className="sif-toggles">
                <ToggleCard
                  checked={paidByOwnerPrivately} onChange={setPaidByOwnerPrivately}
                  title={t('ui.jag_har_betalat_detta_privat')}
                  description={t('ui.bokfors_som_skuld_fran_bolaget_till_dig_2018_ege')}
                />
                <ToggleCard
                  checked={reverseCharge} onChange={setReverseCharge}
                  title={t('ui.omvand_skattskyldighet')}
                  description={reverseCharge && !rows.some(r => isReverseChargePurchaseAccount(r.account))
                    ? t('ui.tjanst_fran_utlandet_valj_konto_4535_eu_eller_45')
                    : t('ui.tjanst_fran_utlandet_momsen_redovisas_av_dig_fak')}
                />
              </div>
            </section>

            {/* Sällan använt: ihopfällt */}
            <details className="sif-card sif-more" open={Boolean(currency !== 'SEK' || roundToKrona || deliveryDate || costCenter || projectId || notes) || undefined}>
              <summary><span>{t('supForm.more')}</span><small>{t('supForm.moreHint')}</small></summary>
              <div className="sif-more-body">
                <div className="sif-row2">
                  <div>
                    <label style={labelSt}>{t('ui.valuta')}</label>
                    <select value={currency} onChange={e => setCurrency(e.target.value)} style={inputSt}>
                      {CURRENCIES.map(c => <option key={c}>{c}</option>)}
                    </select>
                    {currency !== 'SEK' && <p style={helpSt}>{t('ui.beloppen_ovan_bokfors_i_sek_som_de_anges_omrakni')}</p>}
                  </div>
                  <div>
                    <label style={labelSt}>{t('ui.leveransdatum')} <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>{t('ui.ml_krav')}</span></label>
                    <DateField value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} placeholder={t('ui.valj_leveransdatum')} style={inputSt} />
                  </div>
                </div>
                <ToggleCard checked={roundToKrona} onChange={setRoundToKrona} title={t('ui.oresavrundning')} description={t('ui.avrunda_fakturatotal_till_hel_krona')} />
                <div className="sif-row2">
                  <div>
                    <label style={labelSt}>{t('ui.kostnadsstalle')}</label>
                    <input value={costCenter} onChange={e => setCostCenter(e.target.value)} placeholder={t('ui.ange_kostnadsstalle')} style={inputSt} />
                  </div>
                  <div>
                    <label style={labelSt}>{t('ui.projekt')}</label>
                    <ProjectSearch value={projectId} onChange={setProjectId} projects={projects} />
                  </div>
                </div>
                <div>
                  <label style={labelSt}>{t('ui.anteckningar')}</label>
                  <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} placeholder={t('ui.interna_anteckningar_om_denna_faktura')} style={{ ...inputSt, resize: 'vertical' }} />
                </div>
              </div>
            </details>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Läsläge: en redan registrerad leverantörsfaktura ──────────────────────
// Klick på en rad i listan öppnar den här — i samma komponent, ingen
// sidnavigering — istället för att antingen inte göra något alls eller
// navigera bort. Rent läsläge (samma princip som Kundfakturans "Visa
// faktura"): en redan bokförd faktura ändras inte i efterhand, den rättas
// via ny kontering (Granska/"Välj konto" i listan) om den saknar sådan än.
function SupplierInvoiceViewer({ invoice, contacts, accounts, projects, onClose, onPay, onUnmarkPaid, verifications = [], onAttach }: {
  invoice: SupplierInvoice; contacts: Supplier[]; accounts: Account[]; projects: Array<{ id: string; name: string; [key: string]: unknown }>;
  onClose: () => void; onPay: () => void; onUnmarkPaid: () => void; verifications?: Verification[]; onAttach?: ((id: string, file: File) => Promise<unknown>) | null;
}) {
  // Underlaget: fakturans egen fil, annars filen på verifikationen (t.ex.
  // uppladdad under Underlag → Saknas) (2026-11-20).
  const linkedVer = verifications.find(v => v.source === 'supplier_invoice' && v.sourceId === invoice.id);
  const verFile: DocFile | null = linkedVer?.attachmentUrl ? { url: linkedVer.attachmentUrl, name: linkedVer.attachmentName as string, type: linkedVer.attachmentType as string } : ((linkedVer?.attachments?.[0] as DocFile | undefined) || null);
  const file: DocFile | null = invoice.attachmentUrl ? { url: invoice.attachmentUrl, name: invoice.attachmentName, type: invoice.attachmentType } : (invoice.receiptUrl ? { url: invoice.receiptUrl, name: invoice.receiptName, type: invoice.receiptType } : verFile);
  const [attBusy, setAttBusy] = useState(false);
  const [attError, setAttError] = useState('');
  const attInputRef = useRef<HTMLInputElement>(null);
  const pickFile = async (f: File | undefined) => {
    if (!f || !onAttach) return;
    setAttBusy(true); setAttError('');
    try { await onAttach(invoice.id, f); } catch { setAttError(t('ui.si_underlag_fel')); } finally { setAttBusy(false); }
  };
  const supplier = contacts.find(c => c.id === invoice.supplierId);
  // Bakåtkompatibilitet: äldre poster (innan flerradskontering fanns) har
  // bara ett enda `costAccount`/`netAmount`/`vatAmount` istället för `rows`.
  const displayRows = invoice.rows?.length
    ? invoice.rows
    : (invoice.costAccount ? [{ account: invoice.costAccount, description: invoice.description, netAmount: invoice.netAmount ?? invoice.amount, vatAmount: invoice.vatAmount ?? 0 }] : []);
  const needsReview = displayRows.length === 0;
  const netTotal = displayRows.reduce((s, r) => s + (r.netAmount || 0), 0);
  const vatTotal = invoice.reverseCharge ? 0 : displayRows.reduce((s, r) => s + (r.vatAmount || 0), 0);
  const project = projects.find(p => p.id === invoice.projectId);

  const isOverdue = invoice.status !== 'paid' && invoice.dueDate && new Date(invoice.dueDate) < new Date();
  const statusLabel = invoice.status === 'paid' ? 'paid' : (isOverdue ? 'overdue' : 'unpaid');

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const fileType = file?.type || '';
  const attachmentIsImage = fileType.startsWith('image/') || (!fileType && /\.(jpe?g|png|webp|heic|gif)(\?|$)/i.test(file?.url || ''));
  const attachmentIsPdf = fileType === 'application/pdf' || (!fileType && /\.pdf(\?|$)/i.test(file?.url || ''));

  return (
    <div style={{ flex: 1, minHeight: 0, background: 'var(--bg-page)', display: 'flex', flexDirection: 'column', animation: 'fadeIn 0.15s ease' }}>
      <div style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border)', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', position: 'sticky', top: 0, zIndex: 10 }}>
        <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-main)', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
          {t('ui.tillbaka')}
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <h1 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-main)', margin: 0 }}>{t('ui.leverantorsfaktura')}{invoice.invoiceNumber}</h1>
          <StatusBadge status={statusLabel} />
        </div>
        <div style={{ flex: 1, minWidth: '8px' }} />
        {invoice.status === 'paid' ? (
          <button
            type="button"
            onClick={async () => { if (await confirmDialog(t('ui.markera_fakturan_som_obetald_igen_betalningsveri'))) onUnmarkPaid?.(); }}
            style={listHeaderButtonStyle('secondary')}
          >
            {t('ui.markera_som_obetald')}
          </button>
        ) : !needsReview && (
          <button type="button" onClick={onPay} style={listHeaderButtonStyle('primary')}>
            <Check size={14} /> {t('ui.betala_nu')}
          </button>
        )}
      </div>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        {/* Kundfeedback: kändes smalare/mindre "rymlig" än Kundfakturans
            InvoiceForm, som stretchar hela bredden. 820px var i smalaste
            laget för ett formulär med flera 2-kolumnsrader (varje fält blev
            väldigt smalt) — bredare kolumn (inte hela bredden, medvetet:
            en riktig faktura med rader/mallval/förhandsgranskning är en
            annan sorts sida än den här enklare kvitto-registreringen, se
            kommentaren vid Fler alternativ-borttaget i Invoices.jsx för
            samma resonemang åt andra hållet) — mer luft utan att sträcka ut
            varje enskilt inputfält orimligt brett på en stor skärm. */}
        {/* Fakturan stor till vänster, uppgifterna till höger: samma layout
            som en öppnad verifikation (VerificationViewer, .ver-view-*), 2026-12-06.
            Utan underlag blir vänsterspalten en stor yta att dra in filen på. */}
        <div className={`ver-view-body${file || onAttach ? ' has-file' : ''}`}>
          <div className="ver-view-doc" style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-light)' }}
            onDragOver={!file && onAttach ? (e => e.preventDefault()) : undefined}
            onDrop={!file && onAttach ? (e => { e.preventDefault(); pickFile(e.dataTransfer.files?.[0]); }) : undefined}>
            <h3 style={{ fontSize: '14px', fontWeight: 600, margin: '0 0 12px' }}>{t('ui.vv_underlag')}</h3>
            {file ? (
              <div className="ver-view-paper">
                <DocumentPane key={file.url} url={file.url} type={fileType || (attachmentIsPdf ? 'application/pdf' : attachmentIsImage ? 'image/*' : '')} name={file.name} expandable />
              </div>
            ) : onAttach ? (
              <>
                <input ref={attInputRef} type="file" style={{ display: 'none' }} accept="image/*,application/pdf" onChange={e => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
                <button type="button" className="si-att-empty ver-view-paper ver-view-drop" onClick={() => attInputRef.current?.click()} disabled={attBusy}>
                  <Paperclip size={22} />
                  <span><b>{attBusy ? t('ui.laddar_upp') : t('ui.si_lagg_till_underlag')}</b><small>{t('ui.si_underlag_hjalp')}</small></span>
                </button>
                {attError && <div style={{ marginTop: '8px', fontSize: '12.5px', color: 'var(--status-red-text)' }}>{attError}</div>}
              </>
            ) : (
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>{t('ui.vv_inget_underlag')}</p>
            )}
          </div>

          <div className="ver-view-info">
          {needsReview && (
            <div style={{ margin: '24px 32px 0', background: BRAND.amberBg, color: BRAND.amberText, borderRadius: '8px', padding: '10px 14px', fontSize: '12.5px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <AlertCircle size={14} /> {t('ui.den_har_fakturan_saknar_kontering_valj_konto_i_l')}
            </div>
          )}

          <div style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-light)' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '12px' }}>{t('ui.fakturauppgifter')}</h3>
            <div className="form-row-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', fontSize: '13.5px' }}>
              <div><span style={{ color: 'var(--text-muted)' }}>{t('ui.leverantor')}</span><div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{supplier?.name || invoice.supplier || t('ui.okand_leverantor')}</div></div>
              <div><span style={{ color: 'var(--text-muted)' }}>{t('ui.fakturanummer')}</span><div style={{ fontWeight: 600, color: 'var(--text-main)' }}>#{invoice.invoiceNumber}</div></div>
              <div><span style={{ color: 'var(--text-muted)' }}>{t('ui.fakturadatum')}</span><div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{formatDate(invoice.date)}</div></div>
              <div><span style={{ color: 'var(--text-muted)' }}>{t('ui.forfallodatum')}</span><div style={{ fontWeight: 600, color: isOverdue ? '#ef4444' : 'var(--text-main)' }}>{formatDate(invoice.dueDate)}</div></div>
              {invoice.ocrNumber && <div><span style={{ color: 'var(--text-muted)' }}>{t('ui.ocr_betalningsreferens')}</span><div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{invoice.ocrNumber}</div></div>}
              {invoice.deliveryDate && <div><span style={{ color: 'var(--text-muted)' }}>{t('ui.leveransdatum')}</span><div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{formatDate(invoice.deliveryDate)}</div></div>}
            </div>
          </div>

          {!needsReview && (
            <div style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-light)' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '12px' }}>{t('ui.kontering')}</h3>
              <div style={{ overflowX: 'auto' }}>
                <div className="si-acct" style={{ minWidth: '520px' }}>
                  <div className="si-acct-head" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr 1fr', gap: '10px', marginBottom: '8px', padding: '0 2px' }}>
                    {['Konto', 'Beskrivning', 'Belopp (exkl.)', 'Moms'].map((h, i) => (
                      <span key={i} style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em', textAlign: i >= 2 ? 'right' : 'left' }}>{h}</span>
                    ))}
                  </div>
                  {displayRows.map((row, i) => {
                    const accountName = accounts.find(a => a.code === row.account)?.name;
                    return (
                      <div key={i} className="si-acct-row" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr 1fr 1fr', gap: '10px', padding: '6px 2px', fontSize: '13px', borderBottom: '1px solid var(--border-light)' }}>
                        <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>{row.account} {accountName}</span>
                        <span style={{ color: 'var(--text-secondary)' }}>{row.description || '—'}</span>
                        <span style={{ textAlign: 'right', color: 'var(--text-main)' }}>{fmtNum(row.netAmount)}</span>
                        <span style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>{invoice.reverseCharge ? '—' : fmtNum(row.vatAmount)}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {(invoice.paidByOwnerPrivately || invoice.reverseCharge || invoice.roundToKrona) && (
            <div style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-light)', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {invoice.paidByOwnerPrivately && <span style={{ padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 600, background: BRAND.grayBg, color: BRAND.grayText }}>{t('ui.betald_privat_2018_egen_insattning')}</span>}
              {invoice.reverseCharge && <span style={{ padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 600, background: BRAND.grayBg, color: BRAND.grayText }}>{t('ui.omvand_skattskyldighet')}</span>}
              {invoice.roundToKrona && <span style={{ padding: '4px 10px', borderRadius: '999px', fontSize: '12px', fontWeight: 600, background: BRAND.grayBg, color: BRAND.grayText }}>{t('ui.oresavrundad')}</span>}
            </div>
          )}

          {(invoice.costCenter || project) && (
            <div style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-light)' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '12px' }}>{t('ui.kostnadsstalle_projekt_2')}</h3>
              <div className="form-row-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', fontSize: '13.5px' }}>
                {invoice.costCenter && <div><span style={{ color: 'var(--text-muted)' }}>{t('ui.kostnadsstalle')}</span><div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{invoice.costCenter}</div></div>}
                {project && <div><span style={{ color: 'var(--text-muted)' }}>{t('ui.projekt')}</span><div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{project.name}</div></div>}
              </div>
            </div>
          )}

          {invoice.notes && (
            <div style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-light)' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '8px' }}>{t('ui.anteckningar')}</h3>
              <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', margin: 0, whiteSpace: 'pre-wrap' }}>{invoice.notes}</p>
            </div>
          )}

          {!needsReview && (
            <div style={{ padding: '24px 32px' }}>
              <div style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-light)', borderRadius: '8px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '4px', maxWidth: '360px', marginLeft: 'auto', fontSize: '13px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                  <span>{t('ui.netto_exkl_moms')}</span><span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{formatSEK(netTotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                  <span>{t('ui.moms')}</span><span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{formatSEK(vatTotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '8px', marginTop: '4px', borderTop: '1px solid var(--border)' }}>
                  <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>{t('ui.totalt_att_betala')}</span>
                  <span style={{ fontWeight: 800, fontSize: '16px', color: 'var(--text-main)' }}>{formatSEK(invoice.amount)}</span>
                </div>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Betala nu (Sida 35) — val mellan bank (fungerar) och kort (Kommer
// snart). Kort via Stripe skulle kräva en helt annan Stripe-produkt
// (Transfers/Issuing/Treasury, för att BETALA UT pengar) än den Checkout-
// integration som redan finns för att TA EMOT kortbetalningar från kunder
// — den är inte byggd, så alternativet visas ärligt inaktiverat istället
// för att låtsas fungera eller gissa vilket Stripe-konto som skulle betala.
function PaySupplierInvoiceModal({ invoice, contacts, onNavigate, onConfirm, onCancel }: { invoice: SupplierInvoice; contacts: Supplier[]; onNavigate?: NavigateFn; onConfirm: (paymentMethod?: string) => void; onCancel: () => void }) {
  const supplier = contacts.find(c => c.id === invoice.supplierId);
  const reference = invoice.ocrNumber || invoice.invoiceNumber;

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onCancel]);

  // Samma prioritering som SupplierForm i Contacts.jsx redan använder:
  // svenska leverantörer har Bankgiro/Plusgiro, utländska IBAN/SWIFT.
  const bankDetails: [string, string][] = !supplier ? [] : (supplier.bankgiro || supplier.plusgiro)
    ? [supplier.bankgiro && ['Bankgiro', supplier.bankgiro], supplier.plusgiro && ['Plusgiro', supplier.plusgiro]].filter(Boolean) as [string, string][]
    : supplier.iban
      ? [['IBAN', supplier.iban], supplier.swift && ['SWIFT/BIC', supplier.swift]].filter(Boolean) as [string, string][]
      : [];
  const hasBankDetails = bankDetails.length > 0;

  return (
    // Sida 38, punkt 3: samma .modal-overlay/.modal-content-mönster som
    // SupplierInvoiceQuickModal ovan — se kommentaren där.
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        {/* Ingen .modal-header här — den klassens inbyggda kantlinje/padding
            skulle klämma in en oönskad avdelare mellan titeln och
            underraden direkt under, som är tänkta att höra ihop visuellt. */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
          <h2 className="modal-title" style={{ margin: 0 }}>{t('ui.betala_faktura')}{invoice.invoiceNumber}</h2>
          <button className="modal-close" onClick={onCancel}><X size={18} /></button>
        </div>
        <p style={{ margin: '0 0 20px', fontSize: '13px', color: 'var(--text-secondary)' }}>{supplier?.name || invoice.supplier || t('ui.okand_leverantor')} · {formatSEK(invoice.amount)}</p>

        <div className="form-row-2" style={{ display: 'grid', gap: '16px' }}>
          {/* Bank — fungerar */}
          <div style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: '18px', display: 'flex', flexDirection: 'column' }}>
            <Landmark size={20} color={BRAND.greenDark} />
            <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)', margin: '10px 0 12px' }}>{t('ui.bank')}</div>
            {!hasBankDetails ? (
              <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5, flex: 1 }}>
                {t('ui.inga_betalningsuppgifter_sparade_for_den_har_lev')}{' '}
                <button
                  type="button"
                  onClick={() => { onCancel(); onNavigate?.('contacts'); }}
                  style={{ background: 'none', border: 'none', color: BRAND.green, fontWeight: 600, cursor: 'pointer', padding: 0, textDecoration: 'underline', fontSize: 'inherit', fontFamily: 'inherit' }}
                >
                  {t('ui.lagg_till_under_kontakter')}
                </button>
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '16px', fontSize: '13px', flex: 1 }}>
                {bankDetails.map(([label, value]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                    <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{value}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>{t('ui.referens')}</span>
                  <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{reference}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>{t('ui.belopp')}</span>
                  <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{formatSEK(invoice.amount)}</span>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => onConfirm('bank')}
              style={{ width: '100%', padding: '9px 12px', background: BRAND.green, border: 'none', borderRadius: '8px', fontWeight: 600, color: 'white', fontSize: '13px', cursor: 'pointer', marginTop: '4px' }}
            >
              {t('ui.markera_som_betald_bank')}
            </button>
          </div>

          {/* Kort (Stripe) — Kommer snart, se kommentar ovanför komponenten */}
          <div style={{ border: '1px solid var(--border)', borderRadius: '10px', padding: '18px', opacity: 0.6, display: 'flex', flexDirection: 'column' }}>
            <CreditCard size={20} color="var(--text-muted)" />
            <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--text-main)', margin: '10px 0 8px' }}>{t('ui.kort_stripe')}</div>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5, margin: '0 0 16px', flex: 1 }}>
              {t('ui.kraver_en_annan_stripe_produkt_utbetalningar_til')}
            </p>
            <button disabled style={{ width: '100%', padding: '9px 12px', background: 'var(--border-light)', color: 'var(--text-muted)', border: 'none', borderRadius: '8px', fontWeight: 600, fontSize: '13px', cursor: 'not-allowed' }}>
              {t('ui.kommer_snart')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Leverantörsfakturor — egen fullständig sida (Sida 43-mönstret): en
// hel sida med eget sidhuvud, sökfält och lista, precis som Kundfaktura.
// "Ny leverantörsfaktura" och klick på en rad ersätter listan med formulär
// respektive läsläge i SAMMA komponent — aldrig en route-navigering. ──
// Betalfil för leverantörsfakturor (2026-11-28): välj obetalda fakturor och
// ladda ner en fil (pain.001) att ladda upp i internetbanken.
function SupplierPaymentFileModal({ invoices, contacts, company, onClose, onNavigate }: { invoices: SupplierInvoice[]; contacts: Supplier[]; company: Parameters<typeof getDebtorAccountError>[0] & Parameters<typeof downloadSupplierPaymentFile>[0]['company']; onClose: () => void; onNavigate?: NavigateFn }) {
  const rows = invoices.map(inv => {
    const supplier = contacts.find(c => c.id === inv.supplierId) || { name: inv.supplier };
    return { inv, supplier, target: supplierPaymentTarget(supplier) };
  });
  const [picked, setPicked] = useState(() => new Set(rows.filter(r => r.target.kind).map(r => r.inv.id)));
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ included: unknown[]; excluded: unknown[]; ctrlSum: number } | null>(null);
  const debtorError = getDebtorAccountError(company);
  const chosen = rows.filter(r => picked.has(r.inv.id));
  const sum = chosen.reduce((s, r) => s + Number(r.inv.amount || 0), 0);
  const toggle = (id: string) => setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const download = () => {
    setError('');
    try {
      const res = downloadSupplierPaymentFile({ company, invoices: chosen.map(r => ({ ...r.inv, supplier: r.supplier })) });
      setDone(res);
    } catch (e) { setError((e as Error).message); }
  };
  const reasonText = (r: string) => (r === 'plusgiro' ? 'Plusgiro, betala i banken' : 'Bankgiro eller IBAN saknas på leverantören');
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onClose]);
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 620 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <h2 className="modal-title" style={{ margin: 0 }}>Betalfil till banken</h2>
          <button className="modal-close" onClick={onClose} aria-label={t('ui.stang')}><X size={18} /></button>
        </div>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-secondary)' }}>Välj fakturorna, ladda ner filen och ladda upp den i internetbanken. Varje faktura betalas på förfallodagen, eller i dag om den har förfallit. Markera fakturorna som betalda när banken har betalat.</p>
        {debtorError && (
          <div style={{ padding: '10px 12px', marginBottom: 14, borderRadius: 8, background: 'var(--status-amber-bg)', color: 'var(--status-amber-text)', fontSize: 13 }}>
            {debtorError} {onNavigate && <button type="button" onClick={() => { onClose(); onNavigate('settings'); }} style={{ background: 'none', border: 0, padding: 0, color: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer' }}>Öppna Inställningar</button>}
          </div>
        )}
        {rows.length === 0 ? (
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Inga obetalda leverantörsfakturor.</p>
        ) : (
          <div style={{ maxHeight: 340, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 10 }}>
            {rows.map(({ inv, supplier, target }) => (
              <label key={inv.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderBottom: '1px solid var(--border-light)', cursor: target.kind ? 'pointer' : 'default', opacity: target.kind ? 1 : 0.6 }}>
                <input type="checkbox" checked={picked.has(inv.id)} disabled={!target.kind} onChange={() => toggle(inv.id)} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 600, fontSize: 14, color: 'var(--text-main)' }}>{supplier.name || t('ui.okand_leverantor')}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {target.kind ? `${target.kind === 'bankgiro' ? 'Bankgiro' : 'IBAN'} · ${inv.ocrNumber ? 'OCR ' + inv.ocrNumber : 'Faktura ' + (inv.invoiceNumber || '')}${inv.dueDate ? ' · förfaller ' + inv.dueDate : ''}` : reasonText(target.reason)}
                  </span>
                </span>
                <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-main)', whiteSpace: 'nowrap' }}>{fmtKr(inv.amount)}</span>
              </label>
            ))}
          </div>
        )}
        {error && <p style={{ color: 'var(--status-red-text)', fontSize: 13, margin: '12px 0 0' }}>{error}</p>}
        {done && <p style={{ color: 'var(--status-green-text)', fontSize: 13, margin: '12px 0 0', fontWeight: 600 }}>Filen är nedladdad: {done.included.length} {done.included.length === 1 ? 'betalning' : 'betalningar'} på {fmtKr(done.ctrlSum)}. Ladda upp den i internetbanken.</p>}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 16, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{chosen.length} valda · <b style={{ color: 'var(--text-main)' }}>{fmtKr(sum)}</b></span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>{t('ui.stang')}</button>
            <button type="button" className="btn btn-primary" onClick={download} disabled={!chosen.length || Boolean(debtorError)}><Download size={14} /> Ladda ner betalfil</button>
          </span>
        </div>
      </div>
    </div>
  );
}

export default function SupplierInvoices({
  expenses = [], accounts = [], contacts = [], setContacts, projects = [], user,
  onAddSupplierInvoice, onMarkSupplierInvoicePaid, onUnmarkSupplierInvoicePaid, onFixExpenseAccount,
  verifications = [], onAttachSupplierFile, company = null,
  globalAction, clearGlobalAction, onNavigate, headerTabs,
  uploadFn = uploadFileToStorage,
}: {
  expenses?: SupplierInvoice[]; accounts?: Account[]; contacts?: Supplier[]; setContacts: SetSuppliers; projects?: Array<{ id: string; name: string; [key: string]: unknown }>; user?: User | null;
  onAddSupplierInvoice?: (data: Omit<SupplierInvoice, 'id'>) => void; onMarkSupplierInvoicePaid?: (id: string, paymentMethod: string) => void;
  onUnmarkSupplierInvoicePaid?: (id: string) => void; onFixExpenseAccount?: (id: string, account: string) => void;
  verifications?: Verification[]; onAttachSupplierFile?: ((id: string, meta: DocFile) => void) | null; company?: ComponentProps<typeof SupplierPaymentFileModal>['company'] | null;
  globalAction?: { type?: string; payload?: { id?: string } } | null; clearGlobalAction?: () => void; onNavigate?: NavigateFn; headerTabs?: HeaderTabs | null;
  uploadFn?: (userId: string, file: File, folder: string) => Promise<string>;
}) {
  const [showForm, setShowForm] = useState(false);
  const [showPayFile, setShowPayFile] = useState(false);
  const [viewingInvoice, setViewingInvoice] = useState<SupplierInvoice | null>(null);
  const [search, setSearch] = useState('');
  const [optimisticPaid, setOptimisticPaid] = useState<Record<string, boolean>>({});
  const [payingInvoiceId, setPayingInvoiceId] = useState<string | null>(null);
  const [fixingId, setFixingId] = useState<string | null>(null);
  const [fixAccount, setFixAccount] = useState('');
  // Samma statusfilter, sortering och "Visa N" som Kundfakturor.
  const [statusFilter, setStatusFilter] = useState('all');
  const [pageSizeOld, setPageSize] = useState<number | 'all'>(30);
  // Admin (2026-11-26): samma mönster som de andra listsidorna, kugghjulet vid
  // rubriken och statusfiltret bredvid sökfältet.
  const adminList = isAdminPreview();
  const [lp, setLp] = useListPrefs('bokix.supplierInvoices.prefs', {});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const pageSize = adminList ? (lp.pageSize || 'all') : pageSizeOld;
  const [sortKey, setSortKey] = useState('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // En genväg utifrån ("Ny leverantörsfaktura", en länk till en viss faktura)
  // öppnar formuläret respektive just DEN fakturans läsläge direkt här, i
  // stället för att lämna användaren på listan.
  useEffect(() => {
    if (globalAction?.type === 'new_supplier_invoice') {
      setShowForm(true);
      setViewingInvoice(null);
      clearGlobalAction?.();
    } else if (globalAction?.type === 'view_supplier_invoice') {
      const inv = expenses.find(e => e.id === globalAction.payload?.id && e.type === 'supplier_invoice');
      if (inv) {
        setShowForm(false);
        setViewingInvoice(inv);
      }
      clearGlobalAction?.();
    }
  }, [globalAction, clearGlobalAction, expenses]);

  const list = expenses.filter(e => e.type === 'supplier_invoice');
  const filtered = list.filter(inv => {
    if (!search.trim()) return true;
    const s = search.toLowerCase();
    const supplierName = contacts.find(c => c.id === inv.supplierId)?.name || inv.supplier || '';
    return supplierName.toLowerCase().includes(s) || String(inv.invoiceNumber || '').toLowerCase().includes(s);
  });

  // paymentMethod defaultar till 'bank' — det enda vägen som faktiskt
  // fungerar idag (Sida 35, se PaySupplierInvoiceModal ovan för varför
  // "kort" inte är ett riktigt alternativ än).
  const handleMarkPaid = (id: string, paymentMethod = 'bank') => {
    setOptimisticPaid(prev => ({ ...prev, [id]: true }));
    try { onMarkSupplierInvoicePaid?.(id, paymentMethod); }
    catch { setOptimisticPaid(prev => { const n = { ...prev }; delete n[id]; return n; }); }
    setPayingInvoiceId(null);
  };

  const handleUnmarkPaid = (id: string) => {
    setOptimisticPaid(prev => { const n = { ...prev }; delete n[id]; return n; });
    onUnmarkSupplierInvoicePaid?.(id);
    setViewingInvoice(null);
  };

  const applyFix = (id: string) => {
    if (!fixAccount) return;
    onFixExpenseAccount?.(id, fixAccount);
    setFixingId(null);
    setFixAccount('');
  };

  // Leverantörsfakturor är en egen sida i Försäljning-menyn: att stänga ett
  // formulär eller läsläge lämnar en alltid på den här sidans lista.
  const closeForm = () => { setShowForm(false); };

  const handleSave = (data: Omit<SupplierInvoice, 'id'>) => {
    onAddSupplierInvoice?.(data);
    closeForm();
  };

  // ── Listan: samma uppbyggnad som Kundfakturor (Invoices.jsx) ──────────────
  const isPaid = (inv: SupplierInvoice) => inv.status === 'paid' || Boolean(optimisticPaid[inv.id]);
  const needsReviewOf = (inv: SupplierInvoice) => !inv.costAccount && !inv.rows?.length;
  const nameOf = (inv: SupplierInvoice) => contacts.find(c => c.id === inv.supplierId)?.name || inv.supplier || '';
  // 'review' = saknar konto (Granska), annars paid / overdue / sent (obetald).
  const statusOf = (inv: SupplierInvoice) => {
    if (needsReviewOf(inv)) return 'review';
    if (isPaid(inv)) return 'paid';
    if (inv.dueDate && new Date(inv.dueDate) < new Date()) return 'overdue';
    return 'sent';
  };
  const statusCounts = filtered.reduce((acc: Record<string, number>, inv) => { const k = statusOf(inv); acc[k] = (acc[k] || 0) + 1; return acc; }, {});
  const byStatus = statusFilter === 'all' ? filtered : filtered.filter(inv => statusOf(inv) === statusFilter);
  const sortValue = (inv: SupplierInvoice) => {
    if (sortKey === 'supplier') return nameOf(inv).toLowerCase();
    if (sortKey === 'invoiceNumber') return String(inv.invoiceNumber || '').toLowerCase();
    if (sortKey === 'amount') return Number(inv.amount) || 0;
    if (sortKey === 'dueDate') return inv.dueDate || '';
    return inv.date || '';
  };
  const sorted = [...byStatus].sort((x, y) => {
    const a = sortValue(x); const b = sortValue(y);
    const c = a < b ? -1 : a > b ? 1 : 0;
    return sortDir === 'asc' ? c : -c;
  });
  const visibleRows = adminList || pageSize === 'all' ? sorted : sorted.slice(0, pageSize);
  const sumTotal = sorted.reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0);
  const toggleSort = (key: string) => {
    setSortDir(d => (sortKey === key ? (d === 'asc' ? 'desc' : 'asc') : 'asc'));
    setSortKey(key);
  };
  const statusOptions: Array<{ value: string; label: string; bg?: string; color?: string; strong?: boolean }> = [
    { value: 'all', label: t('ui.alla') },
    { value: 'review', label: t('ui.granska'), bg: STRONG_REVIEW.bg, color: STRONG_REVIEW.text, strong: true },
    { value: 'sent', label: t('ui.obetald'), bg: STRONG_UNPAID.bg, color: STRONG_UNPAID.text, strong: true },
    { value: 'overdue', label: t('ui.forfallen'), bg: STRONG_OVERDUE.bg, color: STRONG_OVERDUE.text, strong: true },
    { value: 'paid', label: t('ui.betald'), bg: STRONG_PAID.bg, color: STRONG_PAID.text, strong: true },
  ];


  const statusPillButtons = (showEmpty: boolean) => statusOptions.map(opt => {
    const count = opt.value === 'all' ? filtered.length : (statusCounts[opt.value] || 0);
    // Tomma statusar visas inte, men den valda gömmer sig aldrig så
    // vägen tillbaka finns kvar.
    if (!showEmpty && count === 0 && opt.value !== statusFilter && opt.value !== 'all') return null;
    const isActive = statusFilter === opt.value;
    const neutral = opt.value === 'all';
    return (
      <button
        key={opt.value}
        onClick={() => setStatusFilter(opt.value)}
        aria-pressed={isActive}
        className={count === 0 && !isActive && !neutral ? 'sup-pill-empty' : undefined}
        style={{
          display: 'flex', alignItems: 'center', gap: '5px', padding: '4px 10px',
          background: neutral ? (isActive ? 'var(--bg-muted)' : 'transparent') : opt.bg,
          border: '1.5px solid transparent',
          boxShadow: isActive ? '0 0 0 2px var(--bg-card), 0 0 0 3.5px ' + (neutral ? 'var(--text-secondary)' : opt.color) : 'none',
          borderRadius: '999px', fontSize: '12px', fontWeight: isActive ? 700 : 600,
          color: neutral ? 'var(--text-secondary)' : opt.color, cursor: 'pointer',
        }}
      >
        {opt.label}
        <span style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 16, height: 16, padding: '0 4px',
          borderRadius: '999px', fontSize: '10px', fontWeight: 700,
          // Siffran i chipets egen textfärg på en mörkare platta, så den går att
          // läsa på både gult och rött (vit siffra på gult syntes inte).
          background: opt.color === '#ffffff' ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.08)',
          color: neutral ? 'var(--text-secondary)' : opt.color,
        }}>{count}</span>
      </button>
    );
  });

  const renderList = () => (
    <div className={adminList && lp.width === 'narrow' ? 'lt-page-narrow' : undefined} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, background: 'var(--bg-page)' }}>
      <ListPageHeader
        title={t('ui.leverantorsfakturor')}
        subtitle={t('ui.fakturor_du_fatt_fran_leverantorer_och_ska_betal')}
        tabs={headerTabs}
        onSettings={adminList ? () => setSettingsOpen(true) : null}
        actions={[
          { key: 'payfile', label: 'Betalfil', icon: Download, onClick: () => setShowPayFile(true) },
          ...(adminList ? [{ key: 'new', label: t('ui.ny_leverantorsfaktura'), icon: Plus, onClick: () => setShowForm(true), variant: 'primary' }] : []),
        ]}
      />
      {adminList && (
        <ListSettings
          open={settingsOpen} onClose={() => setSettingsOpen(false)} prefs={lp} onChange={setLp}
          actions={[{ key: 'new', label: t('ui.ny_leverantorsfaktura'), icon: Plus, onClick: () => setShowForm(true) }]}
        />
      )}

      {adminList ? (
        <div className="lfb" style={{ padding: '10px 20px', borderBottom: '1px solid var(--border)', background: 'var(--bg-card)', flexShrink: 0 }}>
          <div className="lfb-row" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div className="lfb-primary">
              <div className="lfb-searchrow">
                <div style={{ position: 'relative' }}>
                  <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input type="search" placeholder={t('ui.fakturanr_eller_leverantor')} value={search} onChange={e => setSearch(e.target.value)} style={{ ...listSearchInputStyle, width: '240px' }} />
                </div>
              </div>
            </div>
            <span className="lfb-count" style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{t(sorted.length === 1 ? 'supSet.countOne' : 'supSet.countMany', { n: sorted.length })}</span>
          </div>
        </div>
      ) : null}
      {adminList && list.length > 0 && (
        <div className="inv-pills" style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border)', padding: '10px 20px', display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0, flexWrap: 'wrap' }}>
          {statusPillButtons(true)}
        </div>
      )}
      {adminList ? null : (<>
      <div style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
        <div className="inv-searchrow" style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div className="inv-search" style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input type="text" placeholder={t('ui.fakturanr_eller_leverantor')} value={search} onChange={e => setSearch(e.target.value)} style={{ ...listSearchInputStyle, width: '220px' }} />
          </div>
          <button className="inv-reset" onClick={() => { setSearch(''); setStatusFilter('all'); }} title={t('ui.rensa_sokning')} style={{ ...listHeaderButtonStyle('secondary'), padding: '0 10px' }}><RefreshCw size={14} /></button>
          <div style={{ flex: 1 }} />
          <button className="inv-cta page-fab" onClick={() => setShowForm(true)} style={listHeaderButtonStyle('primary')}>
            <Plus size={14} /> {t('ui.ny_leverantorsfaktura')}
          </button>
        </div>
      </div>

      {/* Statuspiller som riktiga filter, som på Kundfakturor. Raden döljs när
          det inte finns någon faktura alls, ett filter utan något att filtrera
          är bara brus på en tom sida. */}
      {list.length > 0 && (
        <div className="inv-pills" style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border)', padding: '10px 20px', display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0, flexWrap: 'wrap' }}>
          {statusPillButtons(false)}
          <div className="inv-pills-spacer" style={{ flex: 1 }} />
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-muted)' }}>
            {t('ui.visa')}
            <select
              value={pageSize}
              onChange={e => setPageSize(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              style={{ ...listFilterFieldStyle, height: '28px', padding: '0 8px', fontSize: '12px' }}
            >
              {PAGE_SIZE_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
              <option value="all">{t('ui.alla')}</option>
            </select>
          </label>
          <Printer className="inv-pills-extra" size={15} style={{ cursor: 'pointer', color: 'var(--text-secondary)' }} />
        </div>
      )}
      </>)}

      {list.length === 0 ? (
        // Samma stora ikon/rubrik/knapp-mönster som Kunder och Offerter i tomt läge.
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '10px', padding: '40px 20px', textAlign: 'center' }}>
          <div style={{ width: 56, height: 56, borderRadius: '999px', background: 'var(--bg-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: BRAND.green }}>
            <Inbox size={26} />
          </div>
          <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }}>{t('ui.inga_leverantorsfakturor_an')}</div>
          <div style={{ fontSize: '13.5px', color: 'var(--text-muted)', maxWidth: '320px' }}>{t('ui.registrera_din_forsta_leverantorsfaktura_for_att')}</div>
          <button type="button" onClick={() => setShowForm(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '10px 20px', marginTop: '8px', background: 'var(--accent)', color: 'white', border: 'none', borderRadius: '9px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>
            <Plus size={16} /> {t('ui.ny_leverantorsfaktura')}
          </button>
        </div>
      ) : sorted.length === 0 ? (
        <div style={{ padding: '40px 20px', textAlign: 'center', fontSize: '13.5px', color: 'var(--text-muted)' }}>{t('ui.ingen_faktura_matchar_sokningen_eller_filtret')}</div>
      ) : (
        <div className={adminList && lp.density === 'compact' ? 'lt-compact' : undefined} style={{ flex: 1, overflowY: 'auto', overflowX: 'auto' }}>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderTop: 'none', borderRadius: '0 0 12px 12px', boxShadow: 'var(--shadow-sm)', overflow: 'hidden' }}>
            <ListTable
              bordered={false}
              roundedBottom={false}
              rowKey={inv => inv.id}
              onRowClick={inv => setViewingInvoice(inv)}
              rowStyle={inv => ({ background: getRowBg(statusOf(inv) === 'review' ? 'draft' : statusOf(inv)) })}
              sort={{ key: sortKey, dir: sortDir, onSort: toggleSort }}
              rows={visibleRows}
              pageSize={adminList ? lp.pageSize : undefined}
              onPageSizeChange={adminList ? (n) => setLp({ pageSize: n }) : undefined}
              mobileList={inv => {
                const st = statusOf(inv);
                const dot = st === 'review' ? STRONG_REVIEW.bg : st === 'overdue' ? STRONG_OVERDUE.bg : st === 'paid' ? STRONG_PAID.bg : STRONG_UNPAID.bg;
                const dueLabel = st === 'paid' ? 'betald' : st === 'overdue' ? t('ui.forfoll_2') : t('ui.forfaller_2');
                // Numret bär identiteten när leverantören saknas, annars blev
                // raden en anonym "Okänd leverantör". Samma mönster som kundfakturorna.
                const supplierName = nameOf(inv);
                return {
                  dot,
                  primary: supplierName || t('ui.faktura_2', { invoiceNumber: inv.invoiceNumber }),
                  amount: formatSEK(inv.amount),
                  meta: supplierName
                    ? `#${inv.invoiceNumber} · ${dueLabel} ${formatDate(inv.dueDate)}`
                    : t('ui.ingen_leverantor_vald', { dueLabel, v1: formatDate(inv.dueDate) }),
                  pill: st === 'review' ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 8px', borderRadius: '999px', fontSize: '10.5px', fontWeight: 700, background: STRONG_REVIEW.bg, color: STRONG_REVIEW.text }}><AlertCircle size={11} /> {t('ui.granska')}</span>
                  ) : <StatusBadge status={st === 'paid' ? 'paid' : st === 'overdue' ? 'overdue' : 'unpaid'} />,
                };
              }}
              columns={[
                { key: 'supplier', label: t('ui.leverantor'), sortKeyName: 'supplier', fontWeight: 600, color: 'var(--text-main)', fontSize: '14px', wrap: true, render: inv => nameOf(inv) || t('ui.okand_leverantor') },
                { key: 'invoiceNumber', label: t('ui.fakturanr'), sortKeyName: 'invoiceNumber', color: 'var(--text-main)', render: inv => `#${inv.invoiceNumber}` },
                { key: 'date', label: t('ui.fakturadatum'), sortKeyName: 'date', color: 'var(--text-main)', render: inv => formatDate(inv.date) },
                {
                  key: 'dueDate', label: t('ui.forfallodatum'), sortKeyName: 'dueDate', color: 'var(--text-main)', render: inv => formatDate(inv.dueDate),
                },
                { key: 'amount', label: t('ui.belopp'), align: 'right', sortKeyName: 'amount', fontWeight: 600, color: 'var(--text-main)', render: inv => formatSEK(inv.amount) },
                {
                  key: 'status', label: t('ui.status'), render: inv => {
                    const st = statusOf(inv);
                    if (st === 'review') {
                      return <span style={{ ...STATUS_PILL, background: STRONG_REVIEW.bg, color: STRONG_REVIEW.text }}><AlertCircle size={12} /> {t('ui.granska')}</span>;
                    }
                    if (st === 'paid') {
                      return (
                        <div>
                          <span style={{ ...STATUS_PILL, background: STRONG_PAID.bg, color: STRONG_PAID.text }}>
                            <Check size={12} /> {t('ui.betald')}
                          </span>
                          {inv.paymentMethod && <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>{t('ui.via_2')} {inv.paymentMethod === 'bank' ? 'bank' : 'kort'}</div>}
                        </div>
                      );
                    }
                    // Som statuspillret på Kundfakturor: ett tryck på Obetald/Förfallen betalar.
                    return (
                      <button
                        onClick={e => { e.stopPropagation(); setPayingInvoiceId(inv.id); }}
                        title={t('ui.klicka_for_att_betala')}
                        style={{
                          ...STATUS_PILL, cursor: 'pointer',
                          background: st === 'overdue' ? STRONG_OVERDUE.bg : STRONG_UNPAID.bg,
                          color: st === 'overdue' ? STRONG_OVERDUE.text : STRONG_UNPAID.text,
                        }}
                      >
                        {st === 'overdue' ? t('ui.forfallen') : t('ui.obetald')}
                      </button>
                    );
                  },
                },
                {
                  key: 'actions', label: '', align: 'right', render: inv => {
                    const st = statusOf(inv);
                    if (fixingId === inv.id) {
                      return (
                        <div onClick={e => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'flex-end' }}>
                          <div style={{ width: 180 }}>
                            <AccountSearch value={fixAccount} onChange={setFixAccount} accounts={accounts} placeholder={t('ui.valj_konto')} />
                          </div>
                          <button onClick={() => applyFix(inv.id)} style={{ padding: '5px 10px', background: BRAND.green, color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>{t('ui.spara')}</button>
                          <button onClick={() => { setFixingId(null); setFixAccount(''); }} aria-label={t('ui.avbryt')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', display: 'flex' }}><X size={15} /></button>
                        </div>
                      );
                    }
                    const items = [
                      { key: 'view', label: t('ui.visa_faktura'), icon: Eye, onClick: () => setViewingInvoice(inv) },
                      ...(st === 'review' ? [{ key: 'account', label: t('ui.valj_konto_2'), icon: FileText, onClick: () => { setFixingId(inv.id); setFixAccount(''); } }] : []),
                      ...(st === 'sent' || st === 'overdue' ? [{ key: 'pay', label: t('ui.betala'), icon: Check, onClick: () => setPayingInvoiceId(inv.id) }] : []),
                    ];
                    return (
                      <div onClick={e => e.stopPropagation()}>
                        <RowActionMenu ariaLabel={t('ui.fler_atgarder_faktura', { n: inv.invoiceNumber })} items={items} />
                      </div>
                    );
                  },
                },
              ]}
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '10px 16px', background: 'var(--bg-muted)', border: '1px solid var(--border)', borderTop: '2px solid var(--border)', borderRadius: '0 0 12px 12px', fontWeight: 700, fontSize: '13px', color: 'var(--text-secondary)', flexWrap: 'wrap', boxShadow: 'var(--shadow-sm)' }}>
              <span style={{ fontWeight: 500, fontSize: '12px', color: 'var(--text-muted)' }}>
                {visibleRows.length < sorted.length
                  ? 'Visar ' + visibleRows.length + ' av ' + sorted.length
                  : sorted.length + (sorted.length === 1 ? ' faktura' : ' fakturor')}
              </span>
              <span>Summa SEK&nbsp;<span style={{ color: 'var(--text-main)', marginLeft: '6px' }}>{formatSEK(sumTotal).replace(/\s*kr$/, '')}</span></span>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  let mainContent;
  if (showForm) {
    mainContent = (
      <SupplierInvoiceForm
        contacts={contacts} setContacts={setContacts} accounts={accounts} projects={projects} user={user} uploadFn={uploadFn}
        onSave={handleSave} onClose={closeForm} company={company} previousInvoices={expenses}
      />
    );
  } else if (viewingInvoice) {
    mainContent = (
      <SupplierInvoiceViewer
        invoice={viewingInvoice} contacts={contacts} accounts={accounts} projects={projects}
        onClose={() => { setViewingInvoice(null); }}
        onPay={() => setPayingInvoiceId(viewingInvoice.id)}
        onUnmarkPaid={() => handleUnmarkPaid(viewingInvoice.id)}
        verifications={verifications}
        onAttach={onAttachSupplierFile ? async (id, f) => {
          const url = await uploadFn(user!.id, f, 'supplier-invoices');
          const meta = { url, name: f.name, type: f.type || '' };
          onAttachSupplierFile(id, meta);
          setViewingInvoice(v => (v && v.id === id ? { ...v, attachmentUrl: url, attachmentName: f.name, attachmentType: f.type || '' } : v));
        } : undefined}
      />
    );
  } else {
    mainContent = renderList();
  }

  return (
    <>
      {mainContent}
      {showPayFile && (
        <SupplierPaymentFileModal
          invoices={list.filter(inv => inv.status !== 'paid')}
          contacts={contacts}
          company={company}
          onNavigate={onNavigate}
          onClose={() => setShowPayFile(false)}
        />
      )}
      {payingInvoiceId && (
        <PaySupplierInvoiceModal
          invoice={list.find(inv => inv.id === payingInvoiceId)!}
          contacts={contacts}
          onNavigate={onNavigate}
          onConfirm={(method) => { handleMarkPaid(payingInvoiceId, method); setViewingInvoice(null); }}
          onCancel={() => setPayingInvoiceId(null)}
        />
      )}
    </>
  );
}
