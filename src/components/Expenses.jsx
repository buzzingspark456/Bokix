import React, { useState, useRef, useEffect, useMemo, useCallback, useDeferredValue } from 'react';
import { REPRESENTATION_ACCOUNTS, representationBooking, representationKinds } from '../utils/representation';
import { isVatExempt } from '../utils/vatRegistration';
import {
  UploadCloud, Camera, Paperclip, FileText, CheckCircle2, AlertCircle, Receipt, X, Clock, Trash2, RotateCcw, Search, ScanLine, FolderPlus, Pencil, Crop, SlidersHorizontal,
  Mail, Copy, Inbox, Cog, Menu, Check, Maximize2, ChevronLeft, ChevronRight, Info, MailOpen,
} from './icons';
import { supabase } from '../supabaseClient';
import { AccountSearch } from './shared/SearchInputs';
import AccountInlinePicker from './shared/AccountInlinePicker';
import { isGroupAccount } from '../utils/accountGroups';
import { DocumentPane } from './shared/DocumentViewer';
import CornerEditor from './shared/CornerEditor';
import { TextSuggestInput } from './shared/SearchInputs';
import ListPageHeader, { listSearchInputStyle } from './shared/ListPageHeader';
import ChipFilter from './shared/ChipFilter';
import AnchoredDropdown, { useDismissOnOutsideClick } from './shared/AnchoredDropdown';
import { uploadFileToStorage } from '../utils/fileUpload';
import { useSignedUrl } from '../utils/signedUrls';
import { BRAND } from '../utils/brandColors';
import { confirmDialog } from './shared/ConfirmDialog';
import ListSettings, { useListPrefs, ListSettingsButton, readPageWidth, writePageWidth } from './shared/ListSettings';
import ListFooter, { usePaged } from './shared/ListFooter';
import { OCR_DRAFT_VERSION } from '../utils/ocrReceipt';
import { readDocumentText } from '../utils/ocrCache';
import { captureEvent } from '../utils/posthog';
import { analyzeReceipt, buildReceiptPlan } from '../utils/receiptScan';
import { bankRowsForReceipt } from '../utils/bankMatching';
import { ScanOverlay, OcrChecklist, ReadDetails, ReadText, photoHintText, MIN_SCAN_MS, REVEAL_STEP_MS, CACHED_SCAN_MS } from './shared/ScanExperience';
import { buyerDetailsCheck } from '../utils/receiptBuyer';
import { newDocument } from '../utils/looseDocuments';
import DocumentsToLink, { LinkModal } from './DocumentsToLink';
import RowActionMenu from './shared/RowActionMenu';
import { GmailLogo } from './shared/BrandLogos';
import { convertToSek } from '../utils/currencyConversion';
import { historyForSupplier, historyFromVerifications } from '../utils/receiptHistory';
import { needsAutoRead, autoReadTried, markAutoReadTried } from '../utils/autoRead';
import { underlagStep, missingUnderlag, suggestAccount } from '../utils/underlagStep';
import { reverseChargePurchaseInfo, describeReverseCharge } from '../utils/reverseCharge';
import { CURRENCIES, parseNumber, sekFrom, impliedRate, rateToInput, amountToInput, foreignForSave } from '../utils/foreignCurrency';
import { t as tr, dateLocale } from '../i18n';
import { numberFormat, dateTimeFormat } from '../utils/intlCache';

// ── Formatting ──
// Hela kronor utan decimaler, allt annat med ören: 1,50 kr visas som 1,50 kr och
// 199,90 kr som 199,90 kr, aldrig avrundat till 1 eller 200.
const formatSEK = (val) => {
  const n = Number(val) || 0;
  const whole = Math.abs(n - Math.round(n)) < 0.005;
  const digits = whole ? 0 : 2;
  return numberFormat('sv-SE', { style: 'currency', currency: 'SEK', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
};
const formatDate = (d) => {
  if (!d) return '—';
  try { return dateTimeFormat('sv-SE').format(new Date(d)); } catch { return d; }
};
// Månadsrubrik för listgrupperingen nedan ("September 2026") — sv-SE ger
// gemener ("september 2026"), så första bokstaven versaliseras för hand.
const formatMonthLabel = (yearMonth) => {
  const [y, m] = yearMonth.split('-').map(Number);
  const label = dateTimeFormat(dateLocale(), { month: 'long', year: 'numeric' }).format(new Date(y, (m || 1) - 1, 1));
  return label.charAt(0).toUpperCase() + label.slice(1);
};
// Kalendermånaderna för månadsväljaren i verktygsraden ('01'-'12' som
// value, matchar date.slice(5,7)) — väljer man t.ex. Augusti visas alla
// augustikvitton oavsett år, grupperat per år istället för år+månad.
const MONTH_NAMES = [
  { v: '01', label: tr('ui.januari') }, { v: '02', label: tr('ui.februari') }, { v: '03', label: tr('ui.mars') },
  { v: '04', label: tr('ui.april') }, { v: '05', label: tr('ui.maj') }, { v: '06', label: tr('ui.juni') },
  { v: '07', label: tr('ui.juli') }, { v: '08', label: tr('ui.augusti') }, { v: '09', label: tr('ui.september') },
  { v: '10', label: tr('ui.oktober') }, { v: '11', label: tr('ui.november') }, { v: '12', label: tr('ui.december') },
];

// SEK-belopp skrivs ofta med komma som decimaltecken i Sverige. type="number"
// avvisar eller kastar bort kommatecken beroende på webbläsare/locale, så
// beloppsfält är textfält med inputMode="decimal" och egen parsning istället.
const AMOUNT_RE = /^\d*[.,]?\d{0,2}$/;
function AmountInput({ value, onChange, style, placeholder, autoFocus, disabled }) {
  return (
    <input
      type="text"
      inputMode="decimal"
      autoFocus={autoFocus}
      disabled={disabled}
      value={value}
      onChange={e => {
        const v = e.target.value;
        if (v === '' || AMOUNT_RE.test(v)) onChange(v);
      }}
      placeholder={placeholder || '0,00'}
      style={style}
    />
  );
}
function parseAmount(str) {
  if (str === '' || str == null) return NaN;
  return parseFloat(String(str).replace(',', '.'));
}

const MAX_FILE_MB = 10;
const MAX_FILES = 50;
// HEIC/HEIF (iPhone-kamerans standardformat) går att välja och ladda upp,
// men Chrome/Firefox kan inte rendera det i en <img> — det hanteras med en
// onError-fallback till filikonen där bilden faktiskt visas (listan,
// detaljvyn), inte genom att låtsas att alla webbläsare klarar formatet.
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
const ACCEPT_ATTR = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';

const inputSt = {
  width: '100%', padding: '9px 12px', border: '1px solid var(--border)', borderRadius: '8px',
  fontSize: '14px', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit',
  background: 'var(--bg-card)', color: 'var(--text-main)'
};
function inputStErr(hasError) { return { ...inputSt, borderColor: hasError ? '#ef4444' : 'var(--border)' }; }
const labelSt = { display: 'block', fontSize: '13px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '6px' };
const errSt = { fontSize: '12px', color: 'var(--status-red-text)', marginTop: '4px' };

// ── Status (Sida 27) — härledd, aldrig ett fält man kan sätta fritt ──
// "Ej hanterad": ingen kontering vald ännu (samma som befintlig Granska-
// status) — det är också det tillstånd ett nyss uppladdat kvitto börjar i
// (Sida 34: det skapas direkt i listan, innan användaren hunnit fylla i
// detaljvyn). "Pågående": kontering finns men den bokförda verifikationen är
// fortfarande ett utkast (status 'draft' — samma fält Verifikationer-sidans
// egna "Spara som utkast" redan använder). "Bokförd": kopplad verifikation
// är bokförd. "Rättad": ett tidigare bokfört kvitto vars bokföring har
// rättats med en motverifikation (handleReverseExpense i App.jsx) —
// originalet ändras eller raderas aldrig (Bokföringslagen), en ny länkad
// verifikation nollar bara ut effekten. Kollas FÖRE de övriga grenarna:
// ett rättat kvitto har fortfarande ett costAccount och en bokförd
// originalverifikation, så utan den här kontrollen skulle det felaktigt
// visas som "Bokförd" igen.
// Kvittonas verifikationer slås upp en gång per lista: att leta i alla
// verifikationer för varje kvitto låste sökningen i flera sekunder hos ett
// företag med några tusen av varje.
function receiptVerificationIndex(verifications) {
  const reversed = new Set();
  const booked = new Map();
  for (const v of verifications) {
    if (v.source === 'expense_reversal') reversed.add(v.sourceId);
    else if ((v.source === 'expense' || v.source === 'expense_fix') && !booked.has(v.sourceId)) booked.set(v.sourceId, v);
  }
  return { reversed, booked };
}

function getReceiptStatus(receipt, index) {
  if (index.reversed.has(receipt.id)) return 'reversed';
  // Sparat som dokument eller kopplat till en verifikation: hanterat, bokförs inte.
  if (receipt.filedAs && !receipt.costAccount) return 'filed';
  if (!receipt.costAccount) return 'unhandled';
  const ver = index.booked.get(receipt.id);
  if (ver && (ver.status || 'booked') === 'draft') return 'pending';
  return 'booked';
}

// Så många kvitton visas åt gången (knappen längst ned visar fler).
const RECEIPTS_PAGE = 100;

const STATUS_META = {
  unhandled: { label: tr('ui.ej_hanterade'), bg: BRAND.amberBg, color: BRAND.amberText },
  pending: { label: tr('ui.pagaende'), bg: BRAND.grayBg, color: BRAND.grayText },
  booked: { label: tr('ui.bokforda'), bg: BRAND.greenLight, color: BRAND.greenDark },
  reversed: { label: tr('ui.rattade'), bg: BRAND.grayBg, color: BRAND.grayText },
  filed: { label: tr('underlag.filedMany'), bg: BRAND.grayBg, color: BRAND.grayText },
};

/** Bästa tillgängliga visningsnamn för den som laddade upp kvittot. */
const RECEIPTS_VIEW_KEY = 'bokix_receipts_view';

function displayUploaderName(uploadedBy) {
  if (!uploadedBy) return null;
  return uploadedBy.name?.trim() || uploadedBy.email || null;
}

// Samma tomt-läge-mönster som Kontakter/Bank (facit): flush mot ytan, ingen
// egen kant/rundning som får den att sväva som ett separat kort. Ikonrutan
// rundad kvadrat på neutral --bg-muted med den mörka varumärkesgröna
// (BRAND.green) som ikonfärg — inte en ljus pastelltoning.
function EmptyReceiptsState({ text, isFilteredEmpty }) {
  return (
    <div style={{ flex: 1, minHeight: '320px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '48px 24px', background: 'var(--bg-card)' }}>
      <div style={{
        width: 72, height: 72, borderRadius: '18px', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '20px',
        background: isFilteredEmpty ? 'var(--gray-100)' : 'var(--bg-muted)',
        color: isFilteredEmpty ? 'var(--text-muted)' : BRAND.green,
      }}>
        <Receipt size={30} />
      </div>
      {isFilteredEmpty ? (
        <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: 0 }}>{text}</p>
      ) : (
        <>
          <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px', color: 'var(--text-main)' }}>{tr('ui.inga_kvitton_uppladdade_annu')}</h3>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', maxWidth: '300px', margin: '0 0 24px' }}>{text || tr('ui.ladda_upp_ditt_forsta_kvitto_for_att_borja')}</p>
          {/* Inte .btn-primary (index.css: var(--lime-500), en ljusare
              grön) — samma mörka varumärkesgröna knapp som Kontakters/
              Offerters tomma-läge-knappar. */}
          <button
            type="button"
            onClick={() => document.getElementById('receipt-upload').click()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '10px 20px', background: 'var(--accent)', color: 'white', border: 'none', borderRadius: '9px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
          >
            <UploadCloud size={15} /> {tr('ui.ladda_upp_kvitto')}
          </button>
        </>
      )}
    </div>
  );
}

// ── Kvittovyn (Sida 34) — fälten till vänster, dokumentet till höger ──
// Kvittot finns redan i listan (det skapas direkt vid uppladdning med tomma
// fält, se uploadReceipt i Expenses); den här vyn är hur man färdigställer
// och bokför det — eller, om det redan är bokfört, bara läser uppgifterna
// i efterhand.
//
// Omgjord efter kundfeedback. Ursprungligen vilade hela omgörningen på
// att kvittot INTE tolkades automatiskt — det gör det numera (OCR, se
// runOcr/ocrFile nedan: bild eller PDF läses client-side, fälten fylls i
// automatiskt och märks med OcrBadge). OCR-tolkningen är ändå aldrig ett
// tyst facit — allt är fortfarande redigerbart innan bokföring, och två
// saker avgör hur snabbt det går när något behöver rättas eller fyllas i
// för hand (t.ex. ett suddigt kvitto OCR inte kunde läsa):
//
//  1. Man måste kunna LÄSA kvittot medan man skriver. Dokumentet ligger
//     därför i en riktig visare bredvid formuläret, i helskärm
//     (shared/DocumentViewer.jsx, delad med verifikationens underlag).
//     Den gamla vyn visade en filikon och texten "Öppna PDF-kvitto i ny
//     flik" — man fick alltså lämna formuläret för att se beloppet man
//     skulle skriva in.
//  2. Fälten ska svara medan man skriver. Momsuppdelningen (netto/moms/
//     totalt) räknas fram live ur bruttobeloppet och momssatsen, och
//     snabbvalen under kontofältet är de konton man faktiskt använt mest på
//     sina egna kvitton. Ingen gissning presenteras som ett svar från appen
//     — det står "snabbval", för det är vad det är.

// Belopp med ören — momsuppdelningen är det enda stället på sidan där
// decimalerna faktiskt betyder något (25% av 842,50 är inte ett jämnt tal).
const formatSEK2 = (val) => numberFormat('sv-SE', { style: 'currency', currency: 'SEK', minimumFractionDigits: 2 }).format(val || 0);

// Statusetiketterna i STATUS_META är plural (de sitter på filterpillren som
// räknar flera kvitton). Här handlar det om ETT kvitto.
const STATUS_SINGULAR = { unhandled: tr('ui.ej_hanterad'), pending: tr('ui.pagaende'), booked: tr('ui.bokford'), reversed: tr('ui.rattad'), filed: tr('underlag.filedOne') };

// Liten badge som visas intill fältets label när OCR fyllt i det.
// Försvinner så fort användaren redigerar fältet manuellt.
// Osäkert avläst: kontrollera fältet själv.
function CheckBadge() {
  return <span className="rc-check-badge">{tr('ui.kontrollera')}</span>;
}

function OcrBadge() {
  return (
    <span className="rc-ocr-badge" title={tr('ui.ocr')} style={{
      display: 'inline-flex', alignItems: 'center', gap: '3px',
      fontSize: '10px', fontWeight: 700, letterSpacing: '0.02em',
      padding: '1px 6px', borderRadius: '999px', verticalAlign: 'middle', marginLeft: '5px',
      background: '#e0f2fe', color: '#0369a1',
    }}>
      <ScanLine size={10} /> {tr('ui.ocr')}
    </span>
  );
}

// Texten som lästes sparas på kvittots utkast. Ett kvitto är långt under det här.
const MAX_SAVED_TEXT = 8000;

// Uppgifterna som läses ur underlaget utöver det som bokförs (2026-11-17,
// efter Accounteds Extraherade fält). Sparas på kvittot som `identifiers`.
const ID_FIELDS = [
  { key: 'orgNr', label: 'underlag.orgNr', always: true },
  { key: 'vatNr', label: 'underlag.vatNr', always: true },
  { key: 'bankgiro', label: 'underlag.bankgiro' },
  { key: 'ocrNumber', label: 'underlag.ocr' },
  { key: 'iban', label: 'underlag.iban', span: true },
  { key: 'plusgiro', label: 'underlag.plusgiro', span: true, onlyFilled: true },
];
function pickIds(details) {
  const out = {};
  if (!details) return out;
  ID_FIELDS.forEach(({ key }) => { if (details[key]) out[key] = String(details[key]); });
  return out;
}
// Fälten som kom ur avläsningen och inte är osäkra (Luhn-kontrollen) får pricken.
function idsReadFrom(details, ids) {
  const s = new Set();
  if (!details) return s;
  ID_FIELDS.forEach(({ key }) => { if (details[key] && ids[key] === String(details[key]) && !details[`${key}Guessed`]) s.add(key); });
  return s;
}
function idsForSave(ids) {
  const out = {};
  ID_FIELDS.forEach(({ key }) => { const v = String(ids[key] || '').trim(); if (v) out[key] = v; });
  return Object.keys(out).length ? out : undefined;
}
// Uppladdningstiden står i id:t (exp_<millisekunder>).
function uploadedDate(receipt) {
  const ts = Number((/^exp_(\d{13})/.exec(String(receipt?.id || '')) || [])[1]);
  return ts > 1.5e12 ? new Date(ts).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
}

/** En ruta ovanpå arbetsytan (kontoväljaren). Esc stänger bara rutan. */
function UwDialog({ title, sub, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="uw-match-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`uw-match${wide ? '' : ' uw-dialog-narrow'}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="uw-match-head">
          <div>
            <h3>{title}</h3>
            {sub && <p>{sub}</p>}
          </div>
          <button type="button" className="uw-match-x" onClick={onClose} aria-label={tr('ui.stang')}><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Företagets inkorgsadress (api/inbox/index.js). Hämtas när Underlag öppnas
// och, medan Lägg till brevlåda är öppen, var 20:e sekund (Gmails kod).
function useInboxAddress(companyId, { poll = false } = {}) {
  const [info, setInfo] = useState(null);
  const load = useCallback(async () => {
    if (!companyId) return;
    try {
      const { data: { session } = {} } = await supabase.auth.getSession();
      if (!session?.access_token) return;
      const res = await fetch('/api/inbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ companyId, action: 'get' }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.address) setInfo(json);
    } catch { /* inkorgen är en bonus, inget fel visas */ }
  }, [companyId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!poll) return undefined;
    const timer = setInterval(load, 20000);
    return () => clearInterval(timer);
  }, [poll, load]);
  // Godkända avsändare (som Fortnox Granska avsändare): tom lista = alla.
  const saveSenders = useCallback(async (senders) => {
    if (!companyId) return false;
    try {
      const { data: { session } = {} } = await supabase.auth.getSession();
      const res = await fetch('/api/inbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
        body: JSON.stringify({ companyId, action: 'senders', senders }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.address) { setInfo(json); return true; }
    } catch { /* visas nedan */ }
    return false;
  }, [companyId]);
  return { info, saveSenders, reload: load };
}

function CopyButton({ text, label }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="uw-copy"
      onClick={() => { try { navigator.clipboard?.writeText(text); } catch { /* inget */ } setDone(true); setTimeout(() => setDone(false), 1600); }}
      title={tr('underlag.copy')}
    >
      <Copy size={13} /> {done ? tr('underlag.copied') : (label || tr('underlag.copy'))}
    </button>
  );
}

/** Lägg till brevlåda: vägarna in i Underlag. */
// Gmails egna inställningssidor: vidarebefordran och filter.
const GMAIL_FORWARDING_URL = 'https://mail.google.com/mail/u/0/#settings/fwdandpop';
const GMAIL_FILTERS_URL = 'https://mail.google.com/mail/u/0/#settings/filters';

function MailboxPanel({ info, onUpload, onSaveSenders, part = 'all' }) {
  const [gmailOpen, setGmailOpen] = useState(false);
  const [senderInput, setSenderInput] = useState('');
  const [senderError, setSenderError] = useState('');
  const senders = info?.allowedSenders || [];
  const normalize = (v) => {
    const x = String(v || '').trim().toLowerCase();
    if (/^[^\s@]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(x)) return x;
    const d = x.replace(/^@/, '');
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? `@${d}` : null;
  };
  const addSender = async (raw) => {
    const v = normalize(raw);
    if (!v) { setSenderError(tr('underlag.sendersBad')); return; }
    setSenderError('');
    if (await onSaveSenders?.([...new Set([...senders, v])])) setSenderInput('');
    else setSenderError(tr('underlag.sendersFail'));
  };
  const removeSender = (v) => onSaveSenders?.(senders.filter(x => x !== v));
  // Kopplad: Gmails bekräftelse kom, och sedan ett mejl till (vidarebefordrat).
  const gmailConnected = Boolean(info?.gmailCodeAt && info?.lastReceivedAt
    && Date.parse(info.lastReceivedAt) - Date.parse(info.gmailCodeAt) > 60 * 1000);
  const showBox = part !== 'senders';
  const showSenders = part !== 'mailbox';
  return (
      <div className={`uw-mbx uw-mbx-${part}`}>
        {showBox && <>
        <div className="uw-mbx-row">
          <span className="uw-mbx-ico"><Mail size={17} /></span>
          <span className="uw-mbx-text">
            <b>{tr('underlag.mbxAddress')}</b>
            {info?.address ? <code>{info.address}</code> : <em>{tr('underlag.mbxAddressMissing')}</em>}
          </span>
          {info?.address && <CopyButton text={info.address} />}
        </div>
        <div className="uw-mbx-row uw-mbx-col">
          <div className="uw-mbx-line">
            <span className="uw-mbx-ico uw-mbx-gmail">G</span>
            <span className="uw-mbx-text">
              <b>{tr('underlag.mbxGmail')}</b>
              <span>{gmailConnected ? tr('underlag.mbxGmailOn') : tr('underlag.mbxGmailSub')}</span>
            </span>
            {gmailConnected
              ? <span className="uw-mbx-on">{tr('underlag.mbxConnected')}</span>
              : <a className="uw-mbx-btn" href={GMAIL_FORWARDING_URL} target="_blank" rel="noopener noreferrer" onClick={() => setGmailOpen(true)}>{tr('underlag.mbxConnect')}</a>}
          </div>
          {!gmailConnected && (gmailOpen || info?.gmailCode) && (
            <ol className="uw-mbx-steps">
              <li>{tr('underlag.mbxStepA')}</li>
              <li>{tr('underlag.mbxStep2')} {info?.gmailCode ? <b className="uw-mbx-code">{info.gmailCode}</b> : <em>{tr('underlag.mbxCodeWait')}</em>}</li>
              <li>{tr('underlag.mbxStepB')} <a href={GMAIL_FILTERS_URL} target="_blank" rel="noopener noreferrer">{tr('underlag.mbxFilters')}</a></li>
            </ol>
          )}
        </div>
        </>}
        {showSenders && info?.address && (
          <div className="uw-mbx-row uw-mbx-col">
            <div className="uw-mbx-line">
              <span className="uw-mbx-ico"><CheckCircle2 size={17} /></span>
              <span className="uw-mbx-text">
                <b>{tr('underlag.sendersTitle')}</b>
                <span>{senders.length ? tr('underlag.sendersSome') : tr('underlag.sendersAll')}</span>
              </span>
            </div>
            <div className="uw-snd">
              {senders.map(v => (
                <span key={v} className="uw-snd-chip">{v}<button type="button" onClick={() => removeSender(v)} aria-label={tr('ui.ta_bort')}><X size={12} /></button></span>
              ))}
              <form className="uw-snd-add" onSubmit={e => { e.preventDefault(); addSender(senderInput); }}>
                <input value={senderInput} onChange={e => setSenderInput(e.target.value)} placeholder={tr('underlag.sendersPh')} />
                <button type="submit" disabled={!senderInput.trim()}>{tr('underlag.sendersAdd')}</button>
              </form>
            </div>
            {senderError && <em className="uw-snd-err">{senderError}</em>}
            {info.lastBlockedFrom && !senders.includes(normalize((/<([^>]+)>/.exec(info.lastBlockedFrom) || [])[1] || info.lastBlockedFrom)) && (
              <div className="uw-snd-blocked">
                <span>{tr('underlag.sendersBlocked', { from: info.lastBlockedFrom })}</span>
                <button type="button" onClick={() => addSender((/<([^>]+)>/.exec(info.lastBlockedFrom) || [])[1] || info.lastBlockedFrom)}>{tr('underlag.sendersAllow')}</button>
              </div>
            )}
          </div>
        )}
        {showSenders && !info?.address && <p className="uw-mbx-note">{tr('underlag.mbxAddressMissing')}</p>}
        {showBox && <>
        <div className="uw-mbx-row">
          <span className="uw-mbx-ico"><UploadCloud size={17} /></span>
          <span className="uw-mbx-text">
            <b>{tr('underlag.mbxUpload')}</b>
            <span>{tr('underlag.mbxUploadSub')}</span>
          </span>
          <button type="button" className="uw-mbx-btn" onClick={onUpload}>{tr('underlag.upload')}</button>
        </div>
        {info?.lastReceivedAt && <p className="uw-mbx-note">{tr('underlag.mbxLast', { when: new Date(info.lastReceivedAt).toLocaleString('sv-SE', { dateStyle: 'medium', timeStyle: 'short' }) })}</p>}
        </>}
      </div>
  );
}

function MailboxDialog({ info, onClose, onUpload, onSaveSenders }) {
  return (
    <UwDialog title={tr('underlag.mailboxTitle')} sub={tr('underlag.mailboxSub')} onClose={onClose}>
      <MailboxPanel info={info} onSaveSenders={onSaveSenders} onUpload={() => { onClose(); onUpload(); }} />
    </UwDialog>
  );
}

/** Matcha mot transaktion: välj bankraden som hör till underlaget. */
function MatchBankModal({ supplier, amount, date, bankTransactions, onPick, onClose }) {
  const [q, setQ] = useState('');
  const rows = useMemo(() => bankRowsForReceipt({ amount, date }, bankTransactions, q), [amount, date, bankTransactions, q]);
  useEffect(() => {
    // Före kvittovyns egen Esc, så att bara den här rutan stängs.
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="uw-match-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="uw-match" role="dialog" aria-modal="true" aria-label={tr('underlag.match')}>
        <div className="uw-match-head">
          <div>
            <h3>{tr('underlag.match')}</h3>
            <p>{tr('underlag.matchSub')}</p>
          </div>
          <button type="button" className="uw-match-x" onClick={onClose} aria-label={tr('ui.stang')}><X size={18} /></button>
        </div>
        <div className="uw-match-sum">
          <span>{tr('nav.underlag')}</span>
          <b>{supplier || tr('underlag.unnamed')}</b>
          <b>{amount > 0 ? formatSEK2(amount) : ''}</b>
          <span>{date || ''}</span>
        </div>
        <input className="uw-match-search" type="search" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={tr('underlag.matchSearch')} />
        <div className="uw-match-count"><span>{tr('underlag.matchSuggested')}</span><span>{rows.length} {tr('underlag.st')}</span></div>
        <div className="uw-match-list">
          {rows.length === 0 && <div className="uw-match-empty">{tr('underlag.matchEmpty')}</div>}
          {rows.slice(0, 60).map(({ row, exact, days }) => (
            <button key={row.id} type="button" className="uw-match-row" onClick={() => onPick(row.id)}>
              <span className="uw-match-main">
                <span className="uw-match-name">{row.description || row.text || '–'} <span className={`uw-badge${exact ? ' strong' : ''}`}>{exact ? tr('underlag.matchGood') : tr('underlag.matchWeak')}</span></span>
                <span className="uw-match-sub">{row.date}{days < 999 ? ` · ${days === 0 ? tr('underlag.sameDay') : (days === 1 ? tr('underlag.dayOff') : tr('underlag.daysOff', { n: days }))}` : ''}{exact ? ` · ${tr('underlag.exactAmount')}` : ''}</span>
              </span>
              <span className="uw-match-amt">{formatSEK2(row.amount)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function ReceiptDetailModal({ receipt, accounts, projects, folders = [], allReceipts, verifications = [], status, onSave, onSaveOcrDraft, onDelete, onReverse, onClose, onSaved, inline = false, vatExempt = false, ownCompany = null, bankTransactions = [], onLinkBankRow, employees = [] }) {
  // "Rättad" är också ett låst tillstånd — samma skäl som "Bokförd": en
  // rättelseverifikation ändrar inte originalet, så fälten som redan
  // bokfördes ska förbli precis vad de var när det begicks, inte gå att
  // smygredigera i efterhand.
  const readOnly = status === 'booked' || status === 'reversed';
  // Ett kvitto som redan lästs av har sitt resultat sparat (ocrDraft), även
  // om man stängde det innan man sparade. Då visas det direkt, utan ny
  // avläsning. "Läs av igen" gör en ny. Bara för kvitton som ännu inte är
  // ifyllda på riktigt: ett sparat kvitto har sina egna värden.
  const isUnprocessedAtOpen = !receipt.supplier && (!receipt.amount || Number(receipt.amount) === 0) && !receipt.costAccount;
  // Ett utkast från en äldre tolkning (utan v, eller med lägre v) används inte: se OCR_DRAFT_VERSION.
  const currentDraft = receipt.ocrDraft && receipt.ocrDraft.v === OCR_DRAFT_VERSION ? receipt.ocrDraft : null;
  const draft = isUnprocessedAtOpen && !readOnly ? currentDraft : null;
  const [form, setForm] = useState({
    date: draft?.form?.date || receipt.date || new Date().toISOString().split('T')[0],
    supplier: receipt.supplier || draft?.form?.supplier || '',
    receiptNumber: receipt.receiptNumber || draft?.form?.receiptNumber || '',
    amount: receipt.amount ? amountToInput(Math.abs(receipt.amount)) : (draft?.form?.amount || ''),
    // Retur eller återbetalning: beloppet skrivs som på kvittot men sparas negativt.
    refund: receipt.amount ? receipt.amount < 0 : Boolean(draft?.form?.refund),
    // Ett oläst underlag har 25 % som förval från uppladdningen. Har det
    // lästs av (draft) gäller avläsningens sats, annars blev t.ex. matmomsen
    // 12 % fel när underlaget lästs av direkt vid ankomst (2026-11-18).
    vatRate: draft?.form?.vatRate ?? receipt.vatRate ?? 25,
    // Bara när vatRate är 'mixed': momsen i kronor, summan av kvittots satser.
    vatAmount: receipt.vatRate === 'mixed' ? amountToInput(Math.abs(receipt.vatAmount)) : (draft?.form?.vatAmount || ''),
    // Ett utkast från en äldre avläsning kan innehålla ett gissat konto
    // (revealed = 'guess'). Det tas inte med, av samma skäl som i runOcr.
    costAccount: receipt.costAccount || (draft?.revealed?.costAccount === 'guess' ? '' : draft?.form?.costAccount) || '',
    projectId: receipt.projectId || '',
    folderId: receipt.folderId || '',
    notes: receipt.notes || '',
    // Extern representation (6071/6072): typ och antal personer styr
    // avdraget (utils/representation.js).
    reprKind: receipt.representation?.kind || '',
    reprPersons: receipt.representation?.persons ? String(receipt.representation.persons) : '',
  });
  const [errors, setErrors] = useState({});

  // ── OCR ────────────────────────────────────────────────────────────────────
  // ocrStatus: 'idle' | 'scanning' | 'done' | 'error'
  const [ocrStatus, setOcrStatus] = useState(draft ? 'done' : 'idle');
  const [ocrMessage, setOcrMessage] = useState('');
  // Håller reda på vilka fält som fylldes i av OCR så vi kan visa en badge.
  const [ocrFields, setOcrFields] = useState(new Set(draft?.ocrFields || []));
  // Ett kvitto i en annan valuta än kronor — { code, amount, converted } |
  // null. `converted` är resultatet från convertToSek (utils/
  // currencyConversion.js): { sek, rate, date }, eller null om kursen inte
  // gick att hämta (och då fylls beloppet inte i alls — se nedan).
  // Valutaruta: beloppet i valutan, kursen och var kursen kom ifrån. Sparas på
  // kvittot så att omräkningen går att följa. Se utils/foreignCurrency.js.
  const [fx, setFx] = useState(() => (receipt.foreignCurrency ? {
    code: receipt.foreignCurrency.code,
    amount: amountToInput(receipt.foreignCurrency.amount),
    rate: rateToInput(receipt.foreignCurrency.rate),
    rateDate: receipt.foreignCurrency.rateDate || null,
    source: receipt.foreignCurrency.source || 'manual',
  } : (draft?.fx || null)));
  const [fxBusy, setFxBusy] = useState(false);
  const [fxError, setFxError] = useState('');
  // Vad numret på kvittot var: fakturanummer, kvittonummer, ordernummer m.fl.
  const [numberLabel, setNumberLabel] = useState(receipt.receiptNumberLabel || draft?.numberLabel || '');
  const [readDetails, setReadDetails] = useState(currentDraft?.details || null);
  // Telefon: först kvittots uppgifter, sedan kontot på en egen skärm.
  const [phoneStep, setPhoneStep] = useState('read');
  const [readText, setReadText] = useState(currentDraft?.readText || '');
  // Kontot avläsningen föreslår men inte fyller i: { code, source } | null.
  const [suggestedAccount, setSuggestedAccount] = useState(draft?.suggestedAccount || null);
  // Varför inget konto föreslogs, när det finns ett skäl ('private' för tv-spel).
  const [accountNote, setAccountNote] = useState(draft?.accountNote || null);
  // Org.nr, VAT-nr, bankgiro, IBAN och OCR (ID_FIELDS ovan).
  const [ids, setIds] = useState(() => receipt.identifiers ? { ...receipt.identifiers } : pickIds(currentDraft?.details));
  const [idsFromOcr, setIdsFromOcr] = useState(() => idsReadFrom(currentDraft?.details, receipt.identifiers || pickIds(currentDraft?.details)));
  // Vem betalade: företagets konto (1930) eller ägaren privat (utlägg).
  // Ett nytt underlag har inget val: det avgör kontot (1930 eller utlägg) och
  // väljs därför själv innan det bokförs. Ett sparat har företaget.
  const [paidBy, setPaidBy] = useState(receipt.paidBy === 'owner' || receipt.paidBy === 'employee' ? receipt.paidBy : (receipt.costAccount ? 'company' : ''));
  // En anställd betalade (utlägg): vem, så att lönekörningen kan betala tillbaka.
  const [paidByEmployeeId, setPaidByEmployeeId] = useState(receipt.paidByEmployeeId || '');
  // Org.nr, VAT-nr, bankgiro, OCR och IBAN ligger hopfällda i arbetsytan, så att
  // panelen får plats utan att man behöver rulla.
  const [showIds, setShowIds] = useState(false);
  const [matchOpen, setMatchOpen] = useState(false);
  // Kontoväljaren i arbetsytan öppnas som en ruta. När avläsningen är klar
  // och inget konto är säkert öppnas den av sig själv, med förslaget överst.
  const [accountOpen, setAccountOpen] = useState(false);
  // Gör körningar avbrytbara: hinner användaren byta fil eller köra om
  // läsningen innan en pågående körning (som nu även väntar in en
  // valutakurs över nätet) är klar, ska bara den SENASTE körningens
  // resultat någonsin skrivas in i formuläret.
  const ocrRunIdRef = useRef(0);
  // Uppvisningen efter läsningen: fälten fylls i ett i taget (`revealing`),
  // `revealed` säger per fält om det hittades, gissades eller saknades, och
  // `flashKey` är fältet som just fyllts i (ger en kort ljusning). `ocrVat` är
  // resultatet av momskontrollen mot beloppen på kvittot.
  const [revealing, setRevealing] = useState(false);
  const [revealed, setRevealed] = useState(draft?.revealed || {});
  const [flashKey, setFlashKey] = useState(null);
  const [ocrVat, setOcrVat] = useState(draft?.ocrVat || null);
  const timersRef = useRef([]);
  useEffect(() => () => { timersRef.current.forEach(clearTimeout); }, []);
  const onSaveOcrDraftRef = useRef(onSaveOcrDraft);
  onSaveOcrDraftRef.current = onSaveOcrDraft;
  // Dokumentet var inget kvitto eller någon faktura, så inget fylls i.
  const [notReceipt, setNotReceipt] = useState(Boolean(draft?.notReceipt));
  // Skiljer på "det här är inte ett kvitto/en faktura" (ovan) och "det HAR
  // nog ett, men bilden gick inte att läsa" (för suddigt/utzoomat/mörkt) —
  // olika fel, olika råd till användaren. Se isUnreadableText/classifyDocument
  // i ocrReceipt.js.
  const [unreadable, setUnreadable] = useState(Boolean(draft?.unreadable));
  // Rådet om fotot ('blurry' | 'dark' | 'far'), satt bara när bilden faktiskt
  // stod i vägen för avläsningen: inget belopp, ett belopp att kontrollera
  // eller en moms som inte gick ihop. Ett tydligt foto som lästes rätt får
  // aldrig en anmärkning om fotot.
  const [photoHint, setPhotoHint] = useState(draft?.photoHint || null);
  // Leverantörens namn kom ur EU:s momsregister (VIES), inte ur texten.
  const [supplierFromRegistry, setSupplierFromRegistry] = useState(Boolean(draft?.supplierFromRegistry));
  // Var på fotot värdena lästes (andelar av bilden), från avläsningen. Ligger
  // kvar på utkastet även efter att kvittot sparats: det är samma fil.
  const [fieldBoxes, setFieldBoxes] = useState(currentDraft?.boxes || null);
  // Fältet man håller musen över eller står i: dess rad markeras på kvittot.
  const [activeBox, setActiveBox] = useState(null);
  const BOX_LABELS = { date: tr('ui.datum'), amount: tr('ui.belopp'), supplier: tr('ui.leverantor'), receiptNumber: tr('ui.kvittonummer'), vatAmount: tr('ui.moms') };
  const boxProps = (key) => (fieldBoxes?.[key] ? {
    onMouseEnter: () => setActiveBox(key),
    onMouseLeave: () => setActiveBox(a => (a === key ? null : a)),
    onFocusCapture: () => setActiveBox(key),
    onBlurCapture: () => setActiveBox(a => (a === key ? null : a)),
  } : {});
  // Företagets egen historik: en leverantör som redan finns på tidigare
  // kvitton ger samma konto och momssats som oftast förut. Det slår de
  // allmänna reglerna, eftersom det är så företaget själv bokför.
  const historyRef = useRef(() => null);
  historyRef.current = (supplier) => historyForSupplier(allReceipts, supplier, receipt.id) || historyFromVerifications(verifications, supplier);
  const busy = ocrStatus === 'scanning' || revealing;
  const wasRevealingRef = useRef(false);
  useEffect(() => {
    if (wasRevealingRef.current && !revealing && inline && !readOnly && !form.costAccount && !notReceipt) setAccountOpen(true);
    wasRevealingRef.current = revealing;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealing]);
  const flashField = flashKey ? flashKey.split(':')[0] : null;

  const runOcr = useCallback(async (input, { force = false, quad = null } = {}) => {
    if (!input || readOnly) return;
    const runId = ++ocrRunIdRef.current;
    const isCurrent = () => ocrRunIdRef.current === runId;
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    const startedAt = Date.now();
    setOcrStatus('scanning');
    setOcrMessage(tr('ui.startar_lasning'));
    setFx(null);
    setFxError('');
    setNumberLabel('');
    setReadDetails(null);
    setReadText('');
    setSuggestedAccount(null);
    setAccountNote(null);
    setNotReceipt(false);
    setUnreadable(false);
    setPhotoHint(null);
    setOcrFields(new Set());
    setRevealing(false);
    setRevealed({});
    setOcrVat(null);
    setFlashKey(null);
    setActiveBox(null);
    try {
      const { text, confidence, weakTokens, quality, layout, cached } = await readDocumentText(input, msg => { if (isCurrent()) setOcrMessage(msg); }, { force, quad });
      if (!isCurrent()) return;
      // Tolkning, leverantören i momsregistret och valutaomräkningen delas med
      // gratisverktyget Skanna kvitto (utils/receiptScan.js).
      const analysis = await analyzeReceipt({ text, confidence, weakTokens, quality, layout }, {
        ownCompany,
        onMessage: msg => { if (isCurrent()) setOcrMessage(msg); },
      });
      if (!isCurrent()) return;
      const { parsed, registryName, supplierName, hint, foreignInfo } = analysis;
      // En cachad läsning har inget läge; då gäller rutorna från förra gången.
      const boxes = layout ? analysis.boxes : (currentDraft?.boxes || null);
      setFieldBoxes(boxes && Object.keys(boxes).length > 0 ? boxes : null);
      setSupplierFromRegistry(Boolean(registryName));

      const remaining = (cached ? CACHED_SCAN_MS : MIN_SCAN_MS) - (Date.now() - startedAt);
      if (remaining > 0) {
        await new Promise(resolve => { timersRef.current.push(setTimeout(resolve, remaining)); });
        if (!isCurrent()) return;
      }

      // Vad som hittades och hur säkert: se buildReceiptPlan i utils/receiptScan.js.
      // Företagets egen historik för leverantören går före de allmänna reglerna.
      const nr = Boolean(parsed.notReceipt);
      const hist = nr ? null : historyRef.current(supplierName);
      const plan = buildReceiptPlan(analysis, hist);

      // Resultatet sparas på kvittot (som ett utkast, inte som ifyllda fält),
      // så att en ny öppning visar det direkt i stället för att läsa om.
      const draftForm = {};
      const draftRevealed = {};
      const draftFields = [];
      plan.forEach(step => {
        if (step.found) {
          Object.assign(draftForm, step.patch);
          if (step.state === 'found') draftFields.push(step.key);
        }
        draftRevealed[step.key] = step.found ? step.state : (step.suggest ? 'suggest' : 'missing');
      });
      const accountSuggestion = plan.find(step => step.key === 'costAccount')?.suggest || null;
      const draftVat = nr ? null : { verified: parsed.vatVerified, mismatch: parsed.vatMismatch, vatAmount: parsed.vatAmount, amountVerified: parsed.amountVerified, rates: parsed.vatRates, creditNote: parsed.creditNote };
      const draftFx = foreignInfo ? {
        code: foreignInfo.code,
        amount: amountToInput(foreignInfo.amount),
        rate: foreignInfo.converted ? rateToInput(foreignInfo.converted.rate) : '',
        rateDate: foreignInfo.converted?.date || null,
        source: foreignInfo.converted ? 'ecb' : 'manual',
      } : null;
      onSaveOcrDraftRef.current?.(receipt.id, {
        v: OCR_DRAFT_VERSION,
        scannedAt: new Date().toISOString(),
        form: draftForm,
        revealed: draftRevealed,
        suggestedAccount: accountSuggestion,
        accountNote: plan.find(step => step.key === 'costAccount')?.note || null,
        ocrFields: draftFields,
        numberLabel: parsed.receiptNumber ? (parsed.receiptNumberLabel || '') : '',
        fx: draftFx,
        notReceipt: nr,
        unreadable: Boolean(parsed.unreadable),
        photoHint: hint,
        supplierFromRegistry: Boolean(registryName),
        ocrVat: draftVat,
        boxes: boxes && Object.keys(boxes).length > 0 ? boxes : null,
        details: analysis.details,
        readText: analysis.readText.slice(0, MAX_SAVED_TEXT),
      });

      setOcrStatus('done');
      setOcrMessage('');
      setRevealing(true);
      plan.forEach((step, i) => {
        timersRef.current.push(setTimeout(() => {
          if (!isCurrent()) return;
          if (step.found) {
            setForm(prev => ({ ...prev, ...step.patch }));
            if (step.state === 'found') setOcrFields(prev => new Set(prev).add(step.key));
            setFlashKey(`${step.key}:${i}`);
          }
          if (step.suggest) setSuggestedAccount(step.suggest);
          if (step.note) setAccountNote(step.note);
          setRevealed(prev => ({ ...prev, [step.key]: step.found ? step.state : (step.suggest ? 'suggest' : 'missing') }));
        }, 250 + i * REVEAL_STEP_MS));
      });
      timersRef.current.push(setTimeout(() => {
        if (!isCurrent()) return;
        if (parsed.receiptNumber) setNumberLabel(parsed.receiptNumberLabel || '');
        if (foreignInfo) {
          setFx({
            code: foreignInfo.code,
            amount: amountToInput(foreignInfo.amount),
            rate: foreignInfo.converted ? rateToInput(foreignInfo.converted.rate) : '',
            rateDate: foreignInfo.converted?.date || null,
            source: foreignInfo.converted ? 'ecb' : 'manual',
          });
          if (!foreignInfo.converted) setFxError(tr('ui.kursen_gick_inte_att_hamta_automatiskt_fyll_i_ku'));
        }
        setReadDetails(analysis.details);
        setIds(prev => ({ ...prev, ...pickIds(analysis.details) }));
        setIdsFromOcr(idsReadFrom(analysis.details, pickIds(analysis.details)));
        setReadText(analysis.readText.slice(0, MAX_SAVED_TEXT));
        setNotReceipt(nr);
        setUnreadable(Boolean(parsed.unreadable));
        setPhotoHint(hint);
        setOcrVat(nr ? null : { verified: parsed.vatVerified, mismatch: parsed.vatMismatch, vatAmount: parsed.vatAmount, amountVerified: parsed.amountVerified, rates: parsed.vatRates, creditNote: parsed.creditNote });
        setFlashKey(null);
        setRevealing(false);
      }, 250 + plan.length * REVEAL_STEP_MS + 150));
    } catch (err) {
      if (!isCurrent()) return;
      console.error('OCR misslyckades:', err);
      setOcrStatus('error');
      setOcrMessage('');
      setRevealing(false);
    }
  }, [readOnly]);

  const hasReceiptFile = Boolean(receipt.receiptUrl);

  // Avläsningen startar INTE av sig själv när kvittot öppnas. Användaren
  // bestämmer: fyll i själv, eller tryck på Läs av. Att öppna ett kvitto och
  // direkt se fält fyllas i av en maskin är inte det man bad om, och en
  // avläsning som körde om varje gång man öppnade kvittot skrev över det man
  // redan rättat. Kundönskemål, uttryckligt: "det ska inte skanna av sig
  // själv, det ska finnas en knapp".
  //
  // Ett redan sparat utkast (ocrDraft) visas däremot direkt — det är resultatet
  // av en avläsning användaren själv startade tidigare, inte en ny.
  const canScan = hasReceiptFile && !readOnly;
  const hasScanned = Boolean(currentDraft) || Object.keys(revealed).length > 0 || ocrStatus !== 'idle';

  // Den som hellre skriver själv ska inte behöva vänta på avläsningen.
  const skipScan = () => {
    ocrRunIdRef.current += 1;
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    setOcrStatus('idle');
    setOcrMessage('');
    setRevealed({});
    setRevealing(false);
  };

  const goToPhoneStep = (step) => {
    setPhoneStep(step);
    document.querySelector('.receipt-modal-box')?.scrollTo(0, 0);
    document.querySelector('.receipt-modal-overlay')?.scrollTo(0, 0);
  };

  // Justera kanter, öppen ovanpå kvittovyn (shared/CornerEditor.jsx).
  const [editingCorners, setEditingCorners] = useState(false);

  useEffect(() => {
    const handleEsc = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) onClose(); };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const accountLabel = accounts.find(a => a.code === form.costAccount);

  // Momsuppdelning live. Beloppet man skriver in är brutto (ink moms), precis
  // som det står på kvittot — netto och moms är det som faktiskt bokförs, och
  // att visa dem här är skillnaden mellan att skriva en siffra och att se vad
  // den blir. Samma räkning som bokföringen gör efteråt, inte en egen.
  const grossAmount = parseAmount(form.amount);
  const hasAmount = !isNaN(grossAmount) && grossAmount > 0;
  // Tjänst från utlandet (omvänd skattskyldighet): ingen svensk moms på kvittot,
  // hela beloppet är kostnaden. Se utils/reverseCharge.js.
  const reverseInfo = reverseChargePurchaseInfo(form.costAccount);
  // Flera momssatser på samma kvitto: momsen skrivs in i kronor. All ingående
  // moms bokförs på samma konto (2641), så det är beloppet som behövs, inte satsen.
  // Inte momsregistrerat: momsen får inte dras av, hela beloppet är kostnad.
  const mixedVat = !vatExempt && !reverseInfo && form.vatRate === 'mixed';
  const vatRate = vatExempt || reverseInfo || mixedVat ? 0 : (Number(form.vatRate) || 0);
  const mixedVatAmount = parseAmount(form.vatAmount);
  const vatAmount = !hasAmount ? 0
    : mixedVat ? (mixedVatAmount > 0 ? mixedVatAmount : 0)
    : grossAmount - grossAmount / (1 + vatRate / 100);
  const netAmount = hasAmount ? grossAmount - vatAmount : 0;

  // Snabbval för konto = de konton som redan använts mest på företagets egna
  // kvitton, inte en generell topplista. Ett företag bokför i praktiken
  // samma handfull konton om och om igen.
  const frequentAccounts = useMemo(() => {
    const counts = new Map();
    (allReceipts || []).forEach(r => {
      if (r.costAccount && r.id !== receipt.id && !isGroupAccount(r.costAccount)) counts.set(r.costAccount, (counts.get(r.costAccount) || 0) + 1);
    });
    return [...counts.entries()]
      .sort((x, y) => y[1] - x[1])
      .slice(0, 4)
      .map(([code]) => ({ code, name: accounts.find(acc => acc.code === code)?.name || '' }));
  }, [allReceipts, accounts, receipt.id]);

  // Leverantörer man redan skrivit in en gång — ett vanligt kvittoflöde är
  // samma fem ställen om igen (macken, matbutiken, en webbshop).
  const supplierSuggestions = useMemo(() => (
    [...new Set((allReceipts || []).map(r => (r.supplier || '').trim()).filter(Boolean))].slice(0, 50)
  ), [allReceipts]);

  // Valutarutan: beloppet i valutan, kursen och beloppet i kronor hänger ihop.
  // Ändrar man beloppet eller kursen räknas kronorna om, och skriver man in
  // ett annat belopp i kronor (det banken faktiskt drog) räknas kursen om.
  const setSek = (sek) => setForm(f => ({ ...f, amount: amountToInput(sek) }));
  const onSekEdited = (v) => {
    if (!fx) return;
    const r = impliedRate(v, fx.amount);
    if (r > 0) setFx(prev => ({ ...prev, rate: rateToInput(r), source: 'manual' }));
  };
  const onFxAmount = (v) => {
    setFx(prev => ({ ...prev, amount: v }));
    const sek = sekFrom(v, fx.rate);
    if (sek > 0) setSek(sek);
    setOcrVat(null);
  };
  const onFxRate = (v) => {
    setFx(prev => ({ ...prev, rate: v, source: 'manual' }));
    const sek = sekFrom(fx.amount, v);
    if (sek > 0) setSek(sek);
    setOcrVat(null);
  };
  const addFx = () => { setFx({ code: 'USD', amount: '', rate: '', rateDate: null, source: 'manual' }); setFxError(''); };
  const removeFx = () => { setFx(null); setFxError(''); };
  const refetchRate = async () => {
    const amount = parseNumber(fx.amount);
    if (!(amount > 0)) { setFxError(tr('ui.fyll_i_beloppet_i_valutan_forst')); return; }
    setFxBusy(true);
    setFxError('');
    const converted = await convertToSek(amount, fx.code, form.date);
    setFxBusy(false);
    if (!converted) { setFxError(tr('ui.kursen_gick_inte_att_hamta_fyll_i_den_for_hand')); return; }
    setFx(prev => ({ ...prev, rate: rateToInput(converted.rate), rateDate: converted.date, source: 'ecb' }));
    setSek(converted.sek);
    setOcrVat(null);
  };

  const handleSave = async (opts = {}) => {
    const newErrors = {};
    const amount = parseAmount(form.amount);
    if (!form.date) newErrors.date = tr('ui.datum_kravs');
    if (!form.supplier.trim()) newErrors.supplier = tr('ui.inkopsstalle_kravs');
    if (isNaN(amount) || amount <= 0) newErrors.amount = 'Ange ett giltigt belopp.';
    if (!form.costAccount) newErrors.costAccount = tr('ui.valj_ett_konto');
    if (form.vatRate === '' && !vatExempt && !reverseInfo) newErrors.vatRate = tr('ui.valj_momssats_fran_kvittot');
    if (REPRESENTATION_ACCOUNTS.has(form.costAccount) && !vatExempt && (!representationKinds(form.costAccount).includes(form.reprKind) || !(Number(form.reprPersons) >= 1))) newErrors.repr = tr('ui.repr_saknas');
    // Moms över 25 % av nettot (20 % av totalen) finns inte i Sverige.
    if (mixedVat && !(mixedVatAmount > 0 && mixedVatAmount <= amount * 0.2 + 0.005)) {
      newErrors.vatAmount = tr('ui.moms_for_hog');
    }
    if (fx && !foreignForSave(fx)) newErrors.fx = 'Fyll i belopp och kurs, eller ta bort valutan.';
    // Arbetsytan: vem som betalade avgör kontot. Matchas en bankrad var det företaget.
    if (inline && !readOnly && !paidBy && !opts.bankRowId) newErrors.paidBy = tr('underlag.paidByMissing');
    if (inline && !readOnly && paidBy === 'employee' && !paidByEmployeeId) newErrors.paidBy = tr('underlag.paidByEmployeeMissing');
    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      // Arbetsytan: visa det första som saknas.
      if (inline) setTimeout(() => document.querySelector('.receipt-modal-overlay.is-inline .rc-form [data-missing="1"], .receipt-modal-overlay.is-inline .uw-account.invalid')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 30);
      // Felet står på första skärmen: visa den, annars händer inget synligt.
      if (Object.keys(newErrors).some(key => key !== 'costAccount')) goToPhoneStep('read');
      return;
    }

    // Samma dublettvarning som tidigare fanns i "Spara och bokför"-flödet —
    // jämför mot alla kvitton UTOM sig själv, annars flaggar ett kvitto sig
    // själv som en dublett så fort man öppnar och sparar det en andra gång.
    // Samma leverantör och samma kvitto- eller fakturanummer är också en
    // dublett, även om datum eller belopp lästs olika av OCR.
    const number = form.receiptNumber.trim().toLowerCase();
    const sameSupplier = (r) => (r.supplier || '').trim().toLowerCase() === form.supplier.trim().toLowerCase();
    const dup = allReceipts.find(r => r.id !== receipt.id && sameSupplier(r) && (
      (r.date === form.date && Math.abs((r.amount || 0) - amount) < 0.01)
      || (number && (r.receiptNumber || '').trim().toLowerCase() === number)
    ));
    if (dup) {
      const ok = await confirmDialog(tr('ui.det_finns_redan_ett_kvitto_fran_pa_samma_datum_v', { supplier: dup.supplier, v1: formatSEK(dup.amount) }));
      if (!ok) return;
    }

    onSave(receipt.id, {
      date: form.date, supplier: form.supplier.trim(), receiptNumber: form.receiptNumber.trim() || undefined, receiptNumberLabel: form.receiptNumber.trim() ? (numberLabel || undefined) : undefined,
      foreignCurrency: foreignForSave(fx), amount: form.refund ? -amount : amount,
      vatRate: vatExempt ? 0 : mixedVat ? 'mixed' : Number(form.vatRate) || 0,
      vatAmount: mixedVat ? (form.refund ? -1 : 1) * Math.round(mixedVatAmount * 100) / 100 : undefined,
      costAccount: form.costAccount, projectId: form.projectId || undefined, folderId: form.folderId || undefined,
      notes: form.notes.trim() || undefined,
      representation: REPRESENTATION_ACCOUNTS.has(form.costAccount) && !vatExempt ? { kind: form.reprKind, persons: Math.floor(Number(form.reprPersons)) } : undefined,
      identifiers: idsForSave(ids),
      paidBy: paidBy === 'owner' || paidBy === 'employee' ? paidBy : undefined,
      paidByEmployeeId: paidBy === 'employee' ? paidByEmployeeId : undefined,
      paidByEmployeeName: paidBy === 'employee' ? ([employees.find(x => x.id === paidByEmployeeId)?.firstName, employees.find(x => x.id === paidByEmployeeId)?.lastName].filter(Boolean).join(' ')) : undefined,
    });
    if (opts.bankRowId) onLinkBankRow?.(opts.bankRowId, receipt.id);
    (onSaved || onClose)();
  };

  const statusMeta = STATUS_META[status];

  return (
    // Helskärm, inte ett kort på en mörk bakgrund: kvittot ÄR sidan medan
    // man håller på med det. Overlayen är därför opak (det finns inget
    // bakom att skymta) och stängs inte längre av ett bakgrundsklick —
    // det finns ingen bakgrund att klicka på. Esc och Stäng gäller.
    <div className={`receipt-modal-overlay${inline ? ' is-inline' : ''}`} role={inline ? 'region' : 'dialog'} aria-modal={inline ? undefined : 'true'} aria-label={tr('ui.kvittodetaljer')} style={inline ? { position: 'relative', height: '100%', display: 'flex' } : { position: 'fixed', inset: 0, zIndex: 1150, display: 'flex' }}>
      <div className="receipt-modal-box">

        {/* ── Kvittot ──
            Uppgifterna till vänster och dokumentet till höger, som på
            Bokföring, Offert och Kundfaktura (ordningen sätts i index.css).
            Medan kvittot läses ligger skannerlinjen ovanpå (ScanOverlay). */}
        <div className="rc-doc">
          <DocumentPane
            url={receipt.receiptUrl}
            type={receipt.receiptType}
            expandable
            emptyText={tr('ui.ingen_fil_ar_sparad_for_det_har_kvittot_uppgifte')}
            highlight={activeBox && fieldBoxes?.[activeBox] ? { box: fieldBoxes[activeBox], label: BOX_LABELS[activeBox] } : null}
            imageTools={canScan && !hasScanned && (
              <button type="button" className="dv-btn" disabled={busy} onClick={() => setEditingCorners(true)} title={tr('ui.dra_hornen_till_kvittots_horn')}>
                <Crop size={14} /> {tr('ui.justera_kanter')}
              </button>
            )}
          />
          {ocrStatus === 'scanning' && <ScanOverlay detail={ocrMessage} />}
        </div>
        {editingCorners && (
          <CornerEditor
            input={receipt.receiptUrl}
            onCancel={() => setEditingCorners(false)}
            onConfirm={(quad) => {
              setEditingCorners(false);
              runOcr(receipt.receiptUrl, { force: true, quad });
            }}
          />
        )}

        {/* ── Höger: uppgifterna ── */}
        <div className={`rc-form${readOnly ? '' : ` rc-step-${phoneStep}`}`}>
          <div className="rc-form-head">
            <div style={{ minWidth: 0 }}>
              <h2 style={{ margin: 0, fontSize: '16.5px', fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.01em' }}>{inline ? (form.supplier.trim() || tr('underlag.unnamed')) : tr('ui.kvittodetaljer')}</h2>
              <p style={{ margin: '3px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
                {readOnly ? tr('ui.bokfort_underlag') : ocrStatus === 'scanning' ? tr('ui.laser_kvittot_det_tar_nagra_sekunder') : revealing ? tr('ui.fyller_i_uppgifterna') : unreadable ? tr('ui.bilden_gick_inte_att_lasa_av') : notReceipt ? tr('ui.det_har_verkar_inte_vara_ett_kvitto_eller_en_fak') : ocrStatus === 'done' ? tr('ui.avlasningen_ar_klar_granska_och_justera') : tr('ui.fyll_i_uppgifterna_fran_kvittot')}
              </p>

            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
              {/* En avläsning per underlag (2026-11-17): det som blev osäkert
                  rättas för hand. Läs av igen bara när avläsningen misslyckades. */}
              {canScan && hasScanned && ocrStatus === 'error' && (
                <button
                  type="button"
                  title={ocrStatus === 'scanning' ? (ocrMessage || tr('ui.laser')) : tr('ui.las_av_kvittot_automatiskt_med_ocr')}
                  disabled={busy}
                  onClick={() => runOcr(receipt.receiptUrl, { force: true })}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '5px',
                    padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--border)',
                    background: ocrStatus === 'scanning' ? 'var(--bg-muted)' : 'var(--bg-card)',
                    color: ocrStatus === 'scanning' ? 'var(--text-muted)' : 'var(--text-main)',
                    fontSize: '12px', fontWeight: 600, cursor: ocrStatus === 'scanning' ? 'not-allowed' : 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  <RotateCcw size={13} />
                  {tr('ui.las_av_igen')}
                </button>
              )}
              {(() => {
                // Arbetsytan (inline): samma steg som tabellen, t.ex. "Välj konto".
                const step = inline && (status === 'unhandled' || status === 'pending') ? underlagStep(receipt, allReceipts || []) : null;
                if (step) return <span className={`ut-status ut-step-${step}`} style={{ padding: '4px 10px', fontSize: '11.5px', whiteSpace: 'nowrap' }}>{tr(`underlag.step_${step}`)}</span>;
                return statusMeta && (
                  <span style={{ padding: '4px 10px', borderRadius: '999px', background: statusMeta.bg, color: statusMeta.color, fontSize: '11.5px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                    {STATUS_SINGULAR[status] || statusMeta.label}
                  </span>
                );
              })()}
              {!inline && <button onClick={onClose} aria-label={tr('ui.stang')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4, display: 'flex' }}><X size={18} /></button>}
            </div>
            {inline && (
              <div className="uw-meta">
                <span>{tr('underlag.uploaded')}{receipt.uploadedBy?.name ? ` ${tr('underlag.by')} ${receipt.uploadedBy.name}` : ''}{uploadedDate(receipt) ? ` · ${uploadedDate(receipt)}` : ''} · <b>{docKind({ ...receipt, receiptNumberLabel: numberLabel, ocrDraft: { ...(receipt.ocrDraft || {}), details: readDetails || receipt.ocrDraft?.details, readText: readText || receipt.ocrDraft?.readText } }) === 'invoice' ? tr('underlag.typeInvoice') : tr('underlag.typeReceipt')}</b></span>
              </div>
            )}
          </div>

          <div className={`rc-form-body${ocrStatus === 'scanning' ? ' rc-scanning' : ''}`}>
            {/* Erbjudandet om avläsning, en gång, innan den körts. Kvittot läses
                inte av förrän man trycker här: den som hellre skriver in tre
                fält själv ska slippa vänta på en maskin. */}
            {canScan && !hasScanned && (
              <div className="rc-scan-offer">
                <div className="rc-scan-offer-text">
                  <strong>{tr('ui.las_av_kvittot_at_mig')}</strong>
                  <span>{tr('ui.belopp_moms_datum_och_leverantor_fylls_i_automat')}</span>
                </div>
                <button type="button" className="rc-scan-offer-btn" onClick={() => runOcr(receipt.receiptUrl, { force: true })}>
                  {tr('ui.las_av_kvittot')}
                </button>
              </div>
            )}
            {!readOnly && (ocrStatus === 'scanning' || revealing || (!inline && Object.keys(revealed).length > 0)) && (
              <OcrChecklist scanning={ocrStatus === 'scanning'} revealed={revealed} />
            )}
            {!readOnly && ocrStatus === 'scanning' && (
              <button type="button" className="rc-skip-scan" onClick={skipScan}>{tr('ui.fyll_i_sjalv')}</button>
            )}

            {!readOnly && !revealing && reverseInfo && (
              <div className="rc-verify rc-verify-warn">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{describeReverseCharge(reverseInfo)}</span>
              </div>
            )}
            {!readOnly && !revealing && notReceipt && (
              <div className="rc-verify rc-verify-warn">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                {unreadable ? (
                  <span>{photoHint === 'multiple' ? '' : tr('ui.bilden_gick_inte_att_lasa_av_sa_inget_har_fyllts')} {photoHintText(photoHint) || tr('ui.ta_om_fotot_narmre_rakare_och_med_battre_ljus_el')}</span>
                ) : (
                  <span>{tr('ui.det_har_ser_inte_ut_som_ett_kvitto_eller_en_fakt')}</span>
                )}
              </div>
            )}
            {/* Bilden var det som satte gränsen: säg vad som är fel med den och
                vad som ger en bättre avläsning nästa gång. Visas bara när något
                fält faktiskt blev osäkert, aldrig på en avläsning som gick bra. */}
            {!readOnly && !revealing && !notReceipt && photoHint && (
              <div className="rc-verify rc-verify-warn">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{photoHintText(photoHint)} {tr('ui.las_av_igen_med_den_nya_bilden_eller_fyll_i_falt')}</span>
              </div>
            )}
            {!readOnly && !revealing && ocrVat && ocrVat.amountVerified && !ocrVat.verified && (
              <div className="rc-verify rc-verify-ok">
                <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
                <span>{tr('ui.beloppet_stammer_netto_plus_moms_pa_fakturan_bli')}</span>
              </div>
            )}

            {/* Faktura som ska betalas senare: kort not i arbetsytan (detaljerna under Fler uppgifter). */}
            {inline && !readOnly && !revealing && readDetails?.dueDate && (
              <div className="rc-verify rc-verify-info">
                <Clock size={14} style={{ flexShrink: 0 }} />
                <span>{tr('underlag.dueNote', { date: readDetails.dueDate })}</span>
              </div>
            )}
            {/* Datumet mer än ett år bakåt: oftast fel läst år (2022 i stället för 2026). */}
            {!readOnly && !revealing && form.date && Date.now() - Date.parse(form.date) > 365 * 86400000 && (
              <div className="rc-verify rc-verify-warn">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{tr('underlag.oldDate', { year: form.date.slice(0, 4) })}</span>
              </div>
            )}
            {/* Bara företagets eget org.nr på underlaget (utils/invoiceDetails.js):
                oftast en egen faktura, alltså en försäljning och inte ett inköp. */}
            {!readOnly && !revealing && readDetails?.ownOnly && (
              <div className="rc-verify rc-verify-warn">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{tr('underlag.ownOnly', { orgNr: ownCompany?.orgNr || '' })}</span>
              </div>
            )}
            {/* Över 4 000 kr: momsavdraget kräver en fullständig faktura med
                köparens namn och adress (utils/receiptBuyer.js). */}
            {!vatExempt && !readOnly && !revealing && hasAmount && !readDetails?.ownOnly && buyerDetailsCheck({ grossAmount, vatAmount: ocrVat?.vatAmount, vatRate: form.vatRate, readText, company: ownCompany }) === 'missing' && (
              <div className="rc-verify rc-verify-warn">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{tr('ui.kvitto_over_4000', { name: ownCompany?.name || tr('ui.ditt_foretag_litet') })}</span>
              </div>
            )}
            {/* Momskontrollen mot beloppen på kvittot. Verifierad bara när
                momsbeloppet på kvittot faktiskt stämmer mot vald sats. */}
            {/* Ett returkvitto ser ut som ett vanligt kvitto men går åt andra
                hållet. Bokförs det som en kostnad blir både kostnaden och
                momsen fel, så det sägs rakt ut. */}
            {!readOnly && !revealing && ocrVat && ocrVat.creditNote && (
              <div className="rc-verify rc-verify-warn">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{tr('ui.det_har_ser_ut_som_en_retur_eller_en_kreditnota')}</span>
              </div>
            )}
            {/* Kvittot har moms i flera satser (mat 12 % och hushåll 25 % i
                samma matbutik). Momsen är avläst och går ihop — den går bara
                inte att uttrycka som EN sats, och då ska det stå, inte döljas
                bakom en procentsats som blir fel. */}
            {!vatExempt && !readOnly && !revealing && ocrVat && ocrVat.rates && (
              <div className="rc-verify rc-verify-warn">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{tr('ui.kvittot_har_moms_i_flera_satser')}{ocrVat.rates.map(r => `${r} %`).join(' och ')}{tr('ui.tillsammans')} {formatSEK2(ocrVat.vatAmount)}{tr('ui.momsen_bokfors_med_det_beloppet_sa_det_blir_ratt')}</span>
              </div>
            )}
            {!vatExempt && !readOnly && !revealing && ocrVat && ocrVat.verified && (
              <div className="rc-verify rc-verify-ok">
                <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
                <span>{tr('ui.momsen_stammer_mot_beloppen_pa_kvittot')}{formatSEK2(ocrVat.vatAmount)} {tr('ui.moms_4')} {Number(form.vatRate)} %).</span>
              </div>
            )}
            {/* Momsen stod inte läsbart på kvittot: satsen är bara ett förslag. */}
            {!vatExempt && !readOnly && !revealing && ocrVat && !ocrVat.verified && !ocrVat.mismatch && !ocrVat.rates && (revealed.vatRate === 'missing' || form.vatRate === '') && (
              <div className="rc-verify rc-verify-warn">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{tr('ui.momsen_kunde_inte_lasas')}</span>
              </div>
            )}
            {!vatExempt && !readOnly && !revealing && ocrVat && ocrVat.mismatch && (
              <div className="rc-verify rc-verify-warn">
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{tr('ui.kvittot_sager')} {formatSEK2(ocrVat.vatAmount)} {tr('ui.i_moms_men_det_gar_inte_ihop_med_beloppet')} {hasAmount ? formatSEK2(grossAmount) : tr('ui.tomt')} {tr('ui.och_nagon_svensk_momssats_ett_av_de_tva_ar_fella')}</span>
              </div>
            )}

            {status === 'reversed' ? (
              <div style={{ background: BRAND.grayBg, color: BRAND.grayText, borderRadius: '10px', padding: '10px 13px', fontSize: '12.5px', fontWeight: 600, marginBottom: '16px', display: 'flex', alignItems: 'flex-start', gap: '7px', lineHeight: 1.5 }}>
                <RotateCcw size={14} style={{ flexShrink: 0, marginTop: 2 }} /> {tr('ui.den_har_bokforingen_har_rattats_med_en_motverifi')}
              </div>
            ) : readOnly && (
              <div style={{ background: BRAND.greenLight, color: BRAND.greenDark, borderRadius: '10px', padding: '10px 13px', fontSize: '12.5px', fontWeight: 600, marginBottom: '16px', display: 'flex', alignItems: 'flex-start', gap: '7px', lineHeight: 1.5 }}>
                <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: 2 }} /> {tr('ui.redan_bokfort_belopp_och_konto_kan_inte_andras_h')}
              </div>
            )}

            {/* OCR-felmeddelande */}
            {ocrStatus === 'error' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px', background: BRAND.amberBg, color: BRAND.amberText, borderRadius: '8px', padding: '8px 12px', marginBottom: '12px', fontSize: '12.5px', fontWeight: 600 }}>
                <AlertCircle size={14} />
                {tr('ui.kunde_inte_lasa_av_kvittot_automatiskt_fyll_i_up')}
              </div>
            )}


            {inline && (
              <div className="uw-fields-head">
                {tr('underlag.fieldsHead')}
                {ocrFields.size + idsFromOcr.size > 0 && <span>{tr('underlag.filled', { n: ocrFields.size + idsFromOcr.size })}</span>}
              </div>
            )}
            <div className="rc-grid">
              <div className={flashField === 'date' ? 'rc-flash' : undefined} {...boxProps('date')}>
                <label style={labelSt}>{tr('ui.datum')} {ocrFields.has('date') ? <OcrBadge /> : !readOnly && revealed.date === 'guess' && <CheckBadge />}</label>
                <input type="date" disabled={readOnly} value={form.date} onChange={e => { setForm(f => ({ ...f, date: e.target.value })); setOcrFields(s => { const n = new Set(s); n.delete('date'); return n; }); }} style={inputStErr(errors.date)} />
                {errors.date && <div style={errSt} data-missing="1">{errors.date}</div>}
              </div>
              <div className={flashField === 'amount' ? 'rc-flash' : undefined} {...boxProps('amount')}>
                <label style={labelSt}>{tr('ui.belopp_ink_moms_kr')} {ocrFields.has('amount') ? <OcrBadge /> : !readOnly && revealed.amount === 'guess' && <CheckBadge />}</label>
                <AmountInput disabled={readOnly} value={form.amount} onChange={v => { setForm(f => ({ ...f, amount: v })); setOcrFields(s => { const n = new Set(s); n.delete('amount'); return n; }); setOcrVat(null); onSekEdited(v); }} style={inputStErr(errors.amount)} />
                {errors.amount && <div style={errSt} data-missing="1">{errors.amount}</div>}
              </div>

              {fx ? (
                <div className="rc-span rc-fx">
                  <div className="rc-fx-head">
                    <span className="rc-fx-title">{tr('ui.kvittot_ar_i_utlandsk_valuta')}</span>
                    {!readOnly && <button type="button" className="rc-link" onClick={removeFx}>{tr('ui.ta_bort')}</button>}
                  </div>
                  <div className="rc-fx-grid">
                    <div>
                      <label style={labelSt}>{tr('ui.valuta')}</label>
                      <select disabled={readOnly} value={fx.code} onChange={e => setFx(prev => ({ ...prev, code: e.target.value }))} style={{ ...inputSt, background: 'var(--bg-card)' }}>
                        {(CURRENCIES.includes(fx.code) ? CURRENCIES : [fx.code, ...CURRENCIES]).map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label style={labelSt}>{tr('ui.belopp_i')} {fx.code}</label>
                      <AmountInput disabled={readOnly} value={fx.amount} onChange={onFxAmount} style={inputSt} />
                    </div>
                    <div>
                      <label style={labelSt}>{tr('ui.kurs_kr_per')} {fx.code})</label>
                      <input
                        disabled={readOnly} type="text" inputMode="decimal" value={fx.rate} placeholder="0,0000" style={inputSt}
                        onChange={e => { const v = e.target.value; if (v === '' || /^\d*[.,]?\d{0,6}$/.test(v)) onFxRate(v); }}
                      />
                    </div>
                  </div>
                  <div className="rc-fx-note">
                    {fx.source === 'ecb' && fx.rateDate
                      ? tr('ui.dagskurs_fran_europeiska_centralbanken_for', { rateDate: fx.rateDate, v1: form.date && fx.rateDate < form.date ? ' (närmast föregående bankdag före köpet)' : '' })
                      : tr('ui.kursen_ar_angiven_for_hand')}
                    {' '}{tr('ui.beloppet_i_kronor_ovan_ar')} {fx.amount || '…'} {fx.code} × {fx.rate || '…'}{tr('ui.andra_kursen_eller_beloppet_i_kronor_om_banken_d')}
                  </div>
                  {!readOnly && (
                    <button type="button" className="rc-chip" onClick={refetchRate} disabled={fxBusy} style={{ alignSelf: 'flex-start' }}>
                      {fxBusy ? tr('ui.hamtar_kursen') : tr('ui.hamta_dagskurs_for', { v0: form.date || 'köpdatumet' })}
                    </button>
                  )}
                  {(fxError || errors.fx) && <div style={errSt} data-missing="1">{fxError || errors.fx}</div>}
                </div>
              ) : !readOnly && (
                <div className="rc-span">
                  <button type="button" className="rc-link" onClick={addFx}>{tr('ui.kvittot_ar_i_annan_valuta_an_kronor')}</button>
                </div>
              )}
              {(!readOnly || form.refund) && (
                <div className="rc-span">
                  <label className="rc-check">
                    <input type="checkbox" disabled={readOnly} checked={form.refund} onChange={e => setForm(f => ({ ...f, refund: e.target.checked }))} />
                    <span>{tr('ui.retur_eller_aterbetalning')}</span>
                  </label>
                  {form.refund && <div className="rc-hint">{tr('ui.pengarna_kommer_tillbaka_kostnaden_och_momsen_mi')}</div>}
                </div>
              )}
              <div className={`rc-span rc-f-supplier${flashField === 'supplier' ? ' rc-flash' : ''}`} {...boxProps('supplier')}>
                <label style={labelSt}>{tr('ui.inkopsstalle_leverantor')} {ocrFields.has('supplier') ? <OcrBadge /> : !readOnly && revealed.supplier === 'guess' && <CheckBadge />}</label>
                <TextSuggestInput
                  disabled={readOnly}
                  value={form.supplier}
                  onChange={v => { setForm(f => ({ ...f, supplier: v })); setOcrFields(s => { const n = new Set(s); n.delete('supplier'); return n; }); }}
                  suggestions={supplierSuggestions}
                  placeholder={tr('ui.t_ex_circle_k_clas_ohlson')}
                  style={inputStErr(errors.supplier)}
                  emptyHint={tr('ui.stallen_dyker_upp')}
                />
                {errors.supplier && <div style={errSt} data-missing="1">{errors.supplier}</div>}
                {supplierFromRegistry && ocrFields.has('supplier') && (
                  <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>{tr('ui.namn_fran_momsregistret')}</div>
                )}
              </div>
              <div className={`rc-span rc-f-number${flashField === 'receiptNumber' ? ' rc-flash' : ''}`} {...boxProps('receiptNumber')}>
                <label style={labelSt}>{inline ? tr('underlag.numberShort') : tr('ui.kvitto_faktura_eller_ordernummer_valfritt')} {ocrFields.has('receiptNumber') ? <OcrBadge /> : !readOnly && revealed.receiptNumber === 'guess' && <CheckBadge />}</label>
                <input
                  disabled={readOnly}
                  value={form.receiptNumber}
                  onChange={e => { setForm(f => ({ ...f, receiptNumber: e.target.value })); setNumberLabel(''); setOcrFields(s => { const n = new Set(s); n.delete('receiptNumber'); return n; }); }}
                  placeholder={tr('ui.t_ex_20240123')}
                  maxLength={40}
                  style={inputSt}
                />
                {numberLabel && form.receiptNumber && <div className="rc-hint">{tr('ui.avlast_som')} {numberLabel.toLowerCase()}</div>}
              </div>
              {inline && (() => {
                const filled = ID_FIELDS.filter(f => ids[f.key]);
                return (
                  <button type="button" className={`rc-span uw-ids-toggle${showIds ? ' on' : ''}`} onClick={() => setShowIds(v => !v)} aria-expanded={showIds}>
                    <span className="uw-ids-caret" aria-hidden="true">›</span>
                    <b>{tr('underlag.moreDetails')}</b>
                    <span className="uw-ids-sum">{filled.length ? filled.map(f => tr(f.label)).join(' · ') : tr('underlag.moreDetailsNone')}</span>
                    {idsFromOcr.size > 0 && <em>{tr('underlag.filled', { n: idsFromOcr.size })}</em>}
                  </button>
                );
              })()}
              {(!inline || showIds) && ID_FIELDS.filter(f => (inline && !f.onlyFilled && (f.always || readDetails?.dueDate)) || ids[f.key]).map(f => (
                <div key={f.key} className={f.span ? 'rc-span' : undefined}>
                  <label style={labelSt}>{tr(f.label)} {idsFromOcr.has(f.key) && <OcrBadge />}</label>
                  <input
                    disabled={readOnly}
                    value={ids[f.key] || ''}
                    placeholder="–"
                    maxLength={40}
                    onChange={e => { const v = e.target.value; setIds(p => ({ ...p, [f.key]: v })); setIdsFromOcr(s => { const n = new Set(s); n.delete(f.key); return n; }); }}
                    style={inputSt}
                  />
                </div>
              ))}
              {vatExempt ? (
                <div className="rc-span rc-hint" style={{ marginTop: 0 }}>
                  {tr('ui.foretaget_ar_inte_momsregistrerat_sa_momsen_pa_k')}
                </div>
              ) : (
              <div className={`rc-span${flashField === 'vatRate' ? ' rc-flash' : ''}`} {...boxProps('vatAmount')}>
                <label style={labelSt}>{tr('ui.momssats')} {inline && !vatExempt && !readOnly && !revealing && ocrVat?.verified ? <span className="uw-ok-badge" title={tr('ui.momsen_stammer_mot_beloppen_pa_kvittot')}>✓ {tr('underlag.vatMatches')}</span> : ocrFields.has('vatRate') ? <OcrBadge /> : !readOnly && revealed.vatRate === 'guess' && <CheckBadge />}</label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  {[25, 12, 6, 0, 'mixed'].map(v => {
                    /* Ingen sats vald förrän kvittot sagt den eller användaren valt. */
                    const on = v === 'mixed' ? form.vatRate === 'mixed' : form.vatRate !== 'mixed' && form.vatRate !== '' && Number(form.vatRate) === v;
                    return (
                      <button
                        key={v} type="button" disabled={readOnly}
                        onClick={() => {
                          // "Flera" tar momsen från kvittot om den är avläst.
                          setForm(f => ({ ...f, vatRate: v, ...(v === 'mixed' && !f.vatAmount && ocrVat?.vatAmount ? { vatAmount: amountToInput(ocrVat.vatAmount) } : {}) }));
                          setOcrFields(s => { const n = new Set(s); n.delete('vatRate'); return n; });
                          if (v !== 'mixed') setOcrVat(null);
                        }}
                        style={{
                          flex: 1, padding: '8px 0', borderRadius: '8px', fontSize: '13px', fontWeight: 700,
                          fontFamily: 'inherit', cursor: readOnly ? 'default' : 'pointer',
                          border: `1.5px solid ${on ? BRAND.green : 'var(--border)'}`,
                          background: on ? BRAND.greenLight : 'var(--bg-card)',
                          color: on ? BRAND.greenDark : 'var(--text-secondary)',
                          opacity: readOnly && !on ? 0.5 : 1,
                        }}
                      >
                        {v === 'mixed' ? tr('ui.flera') : `${v}%`}
                      </button>
                    );
                  })}
                </div>
                {errors.vatRate && <div style={errSt} data-missing="1">{errors.vatRate}</div>}
                {mixedVat && (
                  <div style={{ marginTop: '10px' }}>
                    <label style={labelSt}>{tr('ui.moms_i_kronor')}</label>
                    <AmountInput
                      disabled={readOnly} value={form.vatAmount}
                      onChange={v => { setForm(f => ({ ...f, vatAmount: v })); setErrors(e => ({ ...e, vatAmount: undefined })); }}
                      style={inputStErr(errors.vatAmount)}
                    />
                    {errors.vatAmount
                      ? <div style={errSt} data-missing="1">{errors.vatAmount}</div>
                      : <div className="rc-hint">{tr('ui.summan_av_all_moms_pa_kvittot_till_exempel_12_pa')}</div>}
                  </div>
                )}
              </div>
              )}

              {/* Vad som faktiskt bokförs, medan man skriver. */}
              <div className="rc-span rc-split" aria-live="polite">
                <div>
                  <div className="rc-split-k">{tr('ui.netto')}</div>
                  <div className="rc-split-v">{hasAmount ? formatSEK2(form.refund ? -netAmount : netAmount) : '—'}</div>
                </div>
                {!vatExempt && <div>
                  <div className="rc-split-k">{mixedVat ? tr('ui.moms') : tr('ui.moms_2', { vatRate })}</div>
                  <div className="rc-split-v">{hasAmount ? formatSEK2(form.refund ? -vatAmount : vatAmount) : '—'}</div>
                </div>}
                <div>
                  <div className="rc-split-k">{tr('ui.totalt')}</div>
                  <div className="rc-split-v">{hasAmount ? formatSEK2(form.refund ? -grossAmount : grossAmount) : '—'}</div>
                </div>
              </div>

              <div className="rc-span rc-later rc-step-title">
                <h3>{tr('ui.vilket_konto_ska_det_bokforas_pa')}</h3>
                <p>{tr('ui.sok_eller_valj_konto_i_listan')}</p>
              </div>

              <div className={`rc-span rc-later${flashField === 'costAccount' ? ' rc-flash' : ''}`}>
                <label style={labelSt}>{tr('ui.konto_2')} {ocrFields.has('costAccount') ? <OcrBadge /> : !readOnly && revealed.costAccount === 'guess' && <CheckBadge />}</label>
                {readOnly ? (
                  <div style={{ ...inputSt, background: 'var(--bg-muted)', color: 'var(--text-main)' }}>
                    {accountLabel ? `${accountLabel.code} – ${accountLabel.name}` : form.costAccount || '—'}
                  </div>
                ) : inline ? (
                  <>
                    <button type="button" className={`uw-account${errors.costAccount ? ' invalid' : ''}`} onClick={() => setAccountOpen(true)}>
                      {accountLabel || form.costAccount
                        ? <span className="uw-account-val"><b>{form.costAccount}</b> {accountLabel?.name || ''}</span>
                        : <span className="uw-account-empty">{tr('underlag.noAccount')}</span>}
                      <span className="uw-account-btn">{form.costAccount ? tr('underlag.change') : tr('underlag.pickAccount')}</span>
                    </button>
                    {!form.costAccount && suggestedAccount && accounts.some(a => a.code === suggestedAccount.code) && (
                      <button type="button" className="uw-account-suggest" onClick={() => { setForm(f => ({ ...f, costAccount: suggestedAccount.code })); setErrors(e => ({ ...e, costAccount: undefined })); }}>
                        <span>{tr('underlag.suggestion')}</span>
                        <b>{suggestedAccount.code}</b> {accounts.find(a => a.code === suggestedAccount.code)?.name}
                        <em>{tr('underlag.use')}</em>
                      </button>
                    )}
                    {accountNote === 'private' && !form.costAccount && <div className="rc-hint">{tr('ui.privat_vara_valj_konto')}</div>}
                    {errors.costAccount && <div style={errSt} data-missing="1">{errors.costAccount}</div>}
                  </>
                ) : (
                  <>
                    <AccountInlinePicker
                      value={form.costAccount}
                      onChange={code => { setForm(f => ({ ...f, costAccount: code })); setOcrFields(s => { const n = new Set(s); n.delete('costAccount'); return n; }); }}
                      accounts={accounts}
                      quick={frequentAccounts}
                      suggestion={suggestedAccount && accounts.some(a => a.code === suggestedAccount.code) ? suggestedAccount : null}
                      invalid={Boolean(errors.costAccount)}
                    />
                    {accountNote === 'private' && !form.costAccount && <div className="rc-hint">{tr('ui.privat_vara_valj_konto')}</div>}
                    {errors.costAccount && <div style={errSt} data-missing="1">{errors.costAccount}</div>}
                  </>
                )}
              </div>

              {REPRESENTATION_ACCOUNTS.has(form.costAccount) && !vatExempt && (
                <div className="rc-span rc-later">
                  <label style={labelSt}>{tr('ui.repr_rubrik')}</label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1fr)', gap: '8px' }}>
                    <select value={form.reprKind} disabled={readOnly} onChange={e => setForm(f => ({ ...f, reprKind: e.target.value }))} style={{ ...inputSt, background: 'var(--bg-card)' }} aria-label={tr('ui.repr_typ')}>
                      <option value="">{tr('ui.repr_valj_typ')}</option>
                      {representationKinds(form.costAccount).map(k => <option key={k} value={k}>{tr(k === 'meal' ? 'ui.repr_maltid' : k === 'simple' ? 'ui.repr_fika' : 'ui.repr_extras')}</option>)}
                    </select>
                    <input type="number" min="1" step="1" inputMode="numeric" disabled={readOnly} value={form.reprPersons} onChange={e => setForm(f => ({ ...f, reprPersons: e.target.value }))} placeholder={tr('ui.repr_personer')} aria-label={tr('ui.repr_personer')} style={inputSt} />
                  </div>
                  {errors.repr && <div style={errSt} data-missing="1">{errors.repr}</div>}
                  {form.reprKind && Number(form.reprPersons) > 0 && hasAmount && (() => {
                    const r = representationBooking({ kind: form.reprKind, persons: form.reprPersons, net: grossAmount - vatAmount, vat: vatAmount, vatRate: mixedVat ? 'mixed' : vatRate, account: form.costAccount });
                    return <div className="rc-hint">{tr(r.deductible ? 'ui.repr_info_avdragsgill' : 'ui.repr_info_ej', { vat: formatSEK2(r.deductibleVat), cap: formatSEK2(r.vatCap), account: r.account })}</div>;
                  })()}
                </div>
              )}

              {projects.length > 0 && (
                <div className="rc-span rc-later rc-f-project">
                  <label style={labelSt}>{tr('ui.projekt_valfritt')}</label>
                  <select value={form.projectId} onChange={e => setForm(f => ({ ...f, projectId: e.target.value }))} style={{ ...inputSt, background: 'var(--bg-card)' }}>
                    <option value="">{tr('ui.inget_projekt')}</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
              )}

              {/* Mapp — kundens egna namngivna sätt att dela upp kvittona
                  (skapas/hanteras via mappknappen i verktygsraden, se
                  Expenses-listan nedanför). Fältet visas bara när det
                  faktiskt finns någon mapp att lägga kvittot i. */}
              {folders.length > 0 && (
                <div className="rc-span rc-later">
                  <label style={labelSt}>{tr('ui.mapp_valfritt')}</label>
                  <select value={form.folderId} onChange={e => setForm(f => ({ ...f, folderId: e.target.value }))} style={{ ...inputSt, background: 'var(--bg-card)' }}>
                    <option value="">{tr('ui.ingen_mapp')}</option>
                    {folders.map(fol => <option key={fol.id} value={fol.id}>{fol.name}</option>)}
                  </select>
                </div>
              )}

              <div className={`rc-span rc-later rc-f-notes${projects.length > 0 ? ' rc-f-half' : ''}`}>
                <label style={labelSt}>{tr('ui.anteckningar_valfritt')}</label>
                <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={inline ? 1 : 2} placeholder={tr('ui.vad_var_det_har_kopet_till')} style={{ ...inputSt, resize: 'vertical', fontFamily: 'inherit' }} />
              </div>
            </div>
            {/* Det som lästes men inte bokförs (org.nr, betaluppgifter, texten)
                står under fälten, så att kontot syns utan att rulla (2026-11-05). */}
            <div className={`rc-read-extra${inline && !showIds ? ' rc-read-hidden' : ''}`}>
              {!readOnly && !revealing && <ReadDetails details={readDetails?.dueDate ? { dueDate: readDetails.dueDate } : null} />}
              {!readOnly && !revealing && readDetails?.dueDate && (
                <p className="rc-hint rc-read-hint">{tr('ui.faktura_betalas_senare')}</p>
              )}
              {!readOnly && !revealing && <ReadText text={readText} />}
            </div>
          </div>

          {inline && (() => {
            // Kopplad bankrad, och om det finns utgående rader att matcha mot.
            const linked = (bankTransactions || []).find(t => t.matchedType === 'receipt' && t.matchedId === receipt.id);
            const canMatch = status !== 'reversed' && paidBy !== 'owner' && paidBy !== 'employee' && !linked
              && (bankTransactions || []).some(t => t.amount < 0 && (t.status || 'unmatched') === 'unmatched');
            return (
              <div className="uw-foot">
                {!readOnly && status !== 'reversed' && (
                  <label className={`uw-paidby${errors.paidBy ? ' invalid' : ''}`}>
                    <span>{tr('underlag.whoPaid')}</span>
                    <select value={paidBy} onChange={e => { setPaidBy(e.target.value); setErrors(er => ({ ...er, paidBy: undefined })); }}>
                      <option value="" disabled>{tr('underlag.paidChoose')}</option>
                      <option value="company">{tr('underlag.paidCompany')}</option>
                      <option value="owner">{tr('underlag.paidOwner')}</option>
                      {employees.length > 0 && <option value="employee">{tr('underlag.paidEmployee')}</option>}
                    </select>
                    {paidBy === 'employee' && (
                      <select value={paidByEmployeeId} onChange={e => { setPaidByEmployeeId(e.target.value); setErrors(er => ({ ...er, paidBy: undefined })); }} aria-label={tr('underlag.paidEmployeeWho')}>
                        <option value="" disabled>{tr('underlag.paidEmployeeWho')}</option>
                        {employees.map(emp => <option key={emp.id} value={emp.id}>{[emp.firstName, emp.lastName].filter(Boolean).join(' ') || emp.name || emp.id}</option>)}
                      </select>
                    )}
                    {paidBy === 'employee' && <span className="uw-paidby-note">{tr('underlag.paidEmployeeNote')}</span>}
                    {errors.paidBy && <em>{errors.paidBy}</em>}
                  </label>
                )}
                {linked && <div className="uw-linked">{tr('underlag.linked')} {linked.description || ''} · {linked.date} · {formatSEK2(linked.amount)}</div>}
                <div className="uw-foot-btns">
                {canMatch && <button type="button" className="uw-btn-primary" disabled={busy} onClick={() => setMatchOpen(true)}>{tr('underlag.match')}</button>}
                {status !== 'reversed' && (
                  <button type="button" className={canMatch ? 'uw-btn-secondary' : 'uw-btn-primary'} disabled={busy} onClick={() => handleSave()} title={busy ? tr('ui.vanta_tills_kvittot_ar_avlast') : undefined}>
                    {readOnly ? tr('ui.spara_andringar') : canMatch ? tr('underlag.saveWithoutBankShort') : tr('ui.spara_och_bokfor')}
                  </button>
                )}
                {status === 'booked' ? (
                  <button type="button" className="uw-btn-link" onClick={async () => { if (await confirmDialog(tr('ui.skapa_en_rattelseverifikation_som_nollar_ut_kont'))) { onReverse(receipt.id); onClose(); } }}>
                    <RotateCcw size={13} /> {tr('ui.ratta_bokforing')}
                  </button>
                ) : status !== 'reversed' ? (
                  <button type="button" className="uw-btn-icon danger" onClick={() => { onDelete(receipt.id); onClose(); }} title={tr('ui.ta_bort')} aria-label={tr('ui.ta_bort')}>
                    <Trash2 size={16} />
                  </button>
                ) : null}
                </div>
              </div>
            );
          })()}
          {!inline && <div className="rc-form-foot">
            {status === 'booked' ? (
              // Bokförd — kan inte raderas (Bokföringslagen), men rättas med
              // en ny länkad motverifikation (handleReverseExpense i App.jsx),
              // samma princip som fakturors "Skapa en kreditfaktura".
              <button
                type="button"
                onClick={async () => { if (await confirmDialog(tr('ui.skapa_en_rattelseverifikation_som_nollar_ut_kont'))) { onReverse(receipt.id); onClose(); } }}
                style={{ display: 'flex', alignItems: 'center', gap: '5px', background: 'none', border: 'none', color: BRAND.amberText, fontSize: '13px', fontWeight: 600, cursor: 'pointer', padding: '8px 4px' }}
              >
                <RotateCcw size={14} /> {tr('ui.ratta_bokforing')}
              </button>
            ) : status !== 'reversed' ? (
              <button
                type="button"
                onClick={() => { onDelete(receipt.id); onClose(); }}
                style={{ display: 'flex', alignItems: 'center', gap: '5px', background: 'none', border: 'none', color: BRAND.redText, fontSize: '13px', fontWeight: 600, cursor: 'pointer', padding: '8px 4px' }}
              >
                <Trash2 size={14} /> {tr('ui.ta_bort')}
              </button>
            ) : <span />}
            <div style={{ display: 'flex', gap: '10px' }}>
              {!readOnly && <button type="button" className="rc-btn-back" onClick={() => goToPhoneStep('read')}>{tr('ui.tillbaka')}</button>}
              <button type="button" className="rc-btn-close" onClick={onClose} style={{ padding: '9px 16px', background: 'var(--border-light)', border: 'none', borderRadius: '9px', fontWeight: 600, color: 'var(--text-main)', cursor: 'pointer', fontSize: '13px', fontFamily: 'inherit' }}>{tr('ui.stang')}</button>
              {!readOnly && <button type="button" className="rc-btn-next" disabled={busy} onClick={() => goToPhoneStep('account')}>{tr('ui.nasta_steg')}</button>}
              {status !== 'reversed' && (
                <button type="button" className="rc-btn-save" onClick={handleSave} disabled={busy} title={busy ? tr('ui.vanta_tills_kvittot_ar_avlast') : undefined} style={{ padding: '9px 18px', background: BRAND.green, border: 'none', borderRadius: '9px', fontWeight: 600, color: 'white', cursor: busy ? 'not-allowed' : 'pointer', opacity: busy ? 0.55 : 1, fontSize: '13px', fontFamily: 'inherit', boxShadow: '0 2px 8px color-mix(in srgb, var(--accent) 28%, transparent)' }}>
                  {readOnly ? tr('ui.spara_andringar') : tr('ui.spara_och_bokfor')}
                </button>
              )}
            </div>
          </div>}
        </div>

      </div>
      {accountOpen && (
        <UwDialog title={tr('underlag.pickAccount')} sub={tr('underlag.accountSub')} onClose={() => setAccountOpen(false)}>
          <div className="uw-account-picker">
            <AccountInlinePicker
              autoFocus
              value=""
              onChange={code => {
                setForm(f => ({ ...f, costAccount: code }));
                setOcrFields(s => { const n = new Set(s); n.delete('costAccount'); return n; });
                setErrors(e => ({ ...e, costAccount: undefined }));
                setAccountOpen(false);
              }}
              accounts={accounts}
              quick={frequentAccounts}
              suggestion={suggestedAccount && accounts.some(a => a.code === suggestedAccount.code) ? suggestedAccount : null}
            />
          </div>
        </UwDialog>
      )}
      {matchOpen && (
        <MatchBankModal
          supplier={form.supplier}
          amount={grossAmount}
          date={form.date}
          bankTransactions={bankTransactions}
          onClose={() => setMatchOpen(false)}
          onPick={(rowId) => {
            setMatchOpen(false);
            // Bokfört: bara kopplingen. Annars sparas och bokförs kvittot först.
            if (readOnly) { onLinkBankRow?.(rowId, receipt.id); return; }
            handleSave({ bankRowId: rowId });
          }}
        />
      )}
    </div>
  );
}

// Miniatyren i kvittolistan (omgjord 2026-11-14): själva kvittot när det är
// en bild, en PDF-ruta för PDF:er, och leverantörens första bokstav när
// det inte finns någon fil, i stället för samma ikon på varje rad. En bild
// som inte går att visa (t.ex. HEIC i vissa webbläsare) faller tillbaka
// på bokstaven.
// Avläsning direkt när underlaget kommer in: se utils/autoRead.js.
/** Läser underlaget och bygger samma utkast som Läs av i kvittovyn. */
async function autoReadDraft(receipt, { ownCompany, allReceipts, verifications }) {
  const { text, confidence, weakTokens, quality, layout } = await readDocumentText(receipt.receiptUrl, () => {}, {});
  const analysis = await analyzeReceipt({ text, confidence, weakTokens, quality, layout }, { ownCompany, onMessage: () => {} });
  const { parsed, registryName, supplierName, hint, foreignInfo } = analysis;
  const nr = Boolean(parsed.notReceipt);
  const hist = nr ? null : (historyForSupplier(allReceipts, supplierName, receipt.id) || historyFromVerifications(verifications, supplierName));
  const plan = buildReceiptPlan(analysis, hist);
  const form = {};
  const revealed = {};
  const ocrFields = [];
  plan.forEach(step => {
    if (step.found) { Object.assign(form, step.patch); if (step.state === 'found') ocrFields.push(step.key); }
    revealed[step.key] = step.found ? step.state : (step.suggest ? 'suggest' : 'missing');
  });
  const boxes = layout ? analysis.boxes : null;
  return {
    v: OCR_DRAFT_VERSION,
    scannedAt: new Date().toISOString(),
    auto: true,
    form,
    revealed,
    suggestedAccount: plan.find(step => step.key === 'costAccount')?.suggest || null,
    accountNote: plan.find(step => step.key === 'costAccount')?.note || null,
    ocrFields,
    numberLabel: parsed.receiptNumber ? (parsed.receiptNumberLabel || '') : '',
    fx: foreignInfo ? {
      code: foreignInfo.code,
      amount: amountToInput(foreignInfo.amount),
      rate: foreignInfo.converted ? rateToInput(foreignInfo.converted.rate) : '',
      rateDate: foreignInfo.converted?.date || null,
      source: foreignInfo.converted ? 'ecb' : 'manual',
    } : null,
    notReceipt: nr,
    unreadable: Boolean(parsed.unreadable),
    photoHint: hint,
    supplierFromRegistry: Boolean(registryName),
    ocrVat: nr ? null : { verified: parsed.vatVerified, mismatch: parsed.vatMismatch, vatAmount: parsed.vatAmount, amountVerified: parsed.amountVerified, rates: parsed.vatRates, creditNote: parsed.creditNote },
    boxes: boxes && Object.keys(boxes).length > 0 ? boxes : null,
    details: analysis.details,
    readText: analysis.readText.slice(0, MAX_SAVED_TEXT),
  };
}

/** Underlagslistan i arbetsytan (2026-11-17, efter Accounteds inkorg):
 * flikar Att göra / Bokförda / Alla och en tät lista; vald rad öppnas
 * bredvid i stället för i helskärm. */
// Varifrån underlaget kom och från vem, som Fortnox kolumner Källa och
// Avsändare (2026-11-18): "Mejl · gusto.se" eller "App · Abdullah".
function sourceLabel(r) {
  if (r.inbox?.source === 'email') {
    const from = String(r.inbox.from || r.uploadedBy?.email || '');
    const m = /<([^>]+)>/.exec(from);
    const addr = (m ? m[1] : from).trim();
    return { kind: 'mail', text: tr('underlag.srcMail'), who: addr.split('@')[1] || addr };
  }
  const name = String(r.uploadedBy?.name || '').trim().split(' ')[0];
  return { kind: 'app', text: tr('underlag.srcApp'), who: name };
}

// Kvitto eller faktura: förfallodatum, fakturanummer eller betaluppgifter
// (bankgiro, OCR) betyder faktura.
// Även fakturaord i den avlästa texten (fakturadatum, förfallodatum, att
// betala senast), så att en PDF-faktura utan bankgiro inte blir ett kvitto.
const INVOICE_TEXT_RE = /fakturanummer|fakturanr|fakturadatum|f[öo]rfallodag|f[öo]rfallodatum|att betala senast|betalas senast|invoice\s*(?:number|no|date)|due date/i;
function docKind(r) {
  const d = r?.ocrDraft?.details || {};
  const label = String(r?.receiptNumberLabel || r?.ocrDraft?.numberLabel || '');
  if (r?.type === 'supplier_invoice' || d.dueDate || d.bankgiro || d.plusgiro || d.ocrNumber || /faktura|invoice/i.test(label)) return 'invoice';
  if (INVOICE_TEXT_RE.test(String(r?.ocrDraft?.readText || ''))) return 'invoice';
  if (r?.ocrDraft || r?.costAccount) return 'receipt';
  return null;
}

// Inkommet, som Fortnox: "22 sep. 11:57" när uppladdningstiden finns.
function arrivedLabel(r) {
  const ts = Number((/^exp_(\d{13})/.exec(String(r?.id || '')) || [])[1]);
  if (ts > 1.5e12) return new Date(ts).toLocaleString('sv-SE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const d = r?.date ? new Date(`${String(r.date).slice(0, 10)}T12:00:00`) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' }) : (r?.date || '');
}

// Från-kolumnen: bara namnet ur "Gusto <kvitto@gusto.se>", annars adressen.
function senderName(s) {
  const m = /^\s*"?([^"<]+?)"?\s*<[^>]+>\s*$/.exec(String(s || ''));
  return m ? m[1] : String(s || '');
}

// Avläsningens läge per underlag (kolumnen Avläsning).
function readState(r, status, readingId) {
  if (status === 'booked' || status === 'reversed') return { key: 'done', text: tr('underlag.rsBooked') };
  if (r.id === readingId) return { key: 'busy', text: tr('underlag.reading') };
  const d = r.ocrDraft;
  if (d?.notReceipt) return { key: 'warn', text: tr('underlag.rsNotReceipt') };
  if (d) return Object.values(d.revealed || {}).some(v => v === 'guess') ? { key: 'warn', text: tr('ui.kontrollera') } : { key: 'ok', text: tr('underlag.rsRead') };
  return r.receiptUrl ? { key: 'none', text: tr('underlag.rsNotRead') } : { key: 'none', text: tr('underlag.rsNoFile') };
}

/** Tomt läge i en tabell: ikon, rubrik och en rad om vad man kan göra. */
function UtEmpty({ icon: Icon = Inbox, title, text, action }) {
  return (
    <div className="ut-empty-box">
      <span className="ut-empty-ico"><Icon size={26} /></span>
      <strong>{title}</strong>
      {text && <span>{text}</span>}
      {action}
    </div>
  );
}

/** Vänstermenyn i Underlag (2026-11-18, som Fortnox). */
/** En egen sida i Underlag med rubrik och kort (avsändare, brevlåda). */
function UnderlagPage({ title, intro, children }) {
  return (
    <div className="ut">
      <div className="ut-head">
        <h1>{title}</h1>
        {intro && <p>{intro}</p>}
      </div>
      <div className="ut-card">{children}</div>
    </div>
  );
}

/** Granska avsändare (2026-11-18, efter Fortnox Hantera avsändare): flikarna
 * Godkända och Blockerade, enskilda adresser och hela domäner, de som mejlat
 * in. Blockerade sparas som "!adress" i samma lista (api/inbox/_inbox.js). */
function SendersView({ info, onSaveSenders, receipts = [], ownEmail = '', mode = 'review' }) {
  const [revTab, setRevTab] = useState('todo');
  const [tab, setTab] = useState('allowed');
  const [input, setInput] = useState('');
  const [err, setErr] = useState('');
  const list = info?.allowedSenders || [];
  const allowed = list.filter(x => !x.startsWith('!'));
  const blockedList = list.filter(x => x.startsWith('!')).map(x => x.slice(1));
  const normalize = (v) => {
    const x = String(v || '').trim().toLowerCase().replace(/^.*<([^>]+)>.*$/, '$1');
    if (/^[^\s@]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(x)) return x;
    const d = x.replace(/^@/, '');
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? `@${d}` : null;
  };
  const matches = (addr, e) => (e.startsWith('@') ? addr.endsWith(e) : addr === e);
  const own = String(ownEmail || '').toLowerCase();
  const statusOf = (addr) => {
    if (own && addr === own) return 'own';
    if (blockedList.some(e => matches(addr, e))) return 'blocked';
    if (!allowed.length || allowed.some(e => matches(addr, e))) return 'allowed';
    return 'stopped';
  };
  const save = async (next) => {
    if (await onSaveSenders?.([...new Set(next)])) return true;
    setErr(tr('underlag.sendersFail')); return false;
  };
  const allow = (v) => save([...list.filter(x => x !== `!${v}`), v]);
  const block = (v) => save([...list.filter(x => x !== v), `!${v}`]);
  const removeEntry = (v, wasBlocked) => save(list.filter(x => x !== (wasBlocked ? `!${v}` : v)));
  const submit = async (e) => {
    e.preventDefault();
    const v = normalize(input);
    if (!v) { setErr(tr('underlag.sendersBad')); return; }
    setErr('');
    if (await (tab === 'blocked' ? block(v) : allow(v))) setInput('');
  };
  const seen = useMemo(() => {
    const map = new Map();
    receipts.filter(r => r.inbox?.source === 'email' && r.inbox.from).forEach(r => {
      const addr = normalize(r.inbox.from) || String(r.inbox.from).toLowerCase();
      const name = (/^\s*"?([^"<]+?)"?\s*</.exec(r.inbox.from) || [])[1] || '';
      const ts = Date.parse(r.inbox.receivedAt || '') || Number((/^exp_(\d{13})/.exec(r.id) || [])[1]) || 0;
      const cur = map.get(addr) || { addr, name, count: 0, last: 0 };
      cur.count += 1; cur.last = Math.max(cur.last, ts); if (!cur.name && name) cur.name = name;
      map.set(addr, cur);
    });
    return [...map.values()].sort((a, b) => b.last - a.last);
  }, [receipts]); // eslint-disable-line react-hooks/exhaustive-deps
  // Senast stoppat: dölj, godkänn eller blockera.
  const stopped = info?.lastBlockedFrom ? normalize(info.lastBlockedFrom) : null;
  const hideKey = 'bokix.blockedHidden';
  const stamp = String(info?.lastBlockedAt || info?.lastBlockedFrom || '');
  const [hiddenAt, setHiddenAt] = useState(() => { try { return localStorage.getItem(hideKey) || ''; } catch { return ''; } });
  const hideStopped = () => { setHiddenAt(stamp); try { localStorage.setItem(hideKey, stamp); } catch { /* inget */ } };
  const showStopped = stopped && !list.includes(stopped) && !list.includes(`!${stopped}`) && hiddenAt !== stamp;
  const current = tab === 'blocked' ? blockedList : allowed;
  const people = current.filter(x => !x.startsWith('@'));
  const domains = current.filter(x => x.startsWith('@'));
  const section = (title, items, empty) => (
    <div className="ut-snd-sec">
      <h3>{title}</h3>
      {items.length === 0 ? <p className="ut-snd-empty">{empty}</p> : (
        <ul>
          {items.map(v => (
            <li key={v}>
              <span className={`ut-snd-av ${tab}`} aria-hidden="true">{(v.replace(/^@/, '').charAt(0) || '?').toUpperCase()}</span>
              <span className="ut-snd-addr">{v}</span>
              <button type="button" className="ut-snd-x" onClick={() => removeEntry(v, tab === 'blocked')} title={tr('ui.ta_bort')} aria-label={`${tr('ui.ta_bort')} ${v}`}><X size={14} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  const manageCard = (
      <div className="ut-snd-card">
        <div className="ut-snd-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'allowed'} className={tab === 'allowed' ? 'on' : undefined} onClick={() => { setTab('allowed'); setErr(''); }}>{tr('underlag.tabAllowed')} <span>{allowed.length}</span></button>
          <button type="button" role="tab" aria-selected={tab === 'blocked'} className={tab === 'blocked' ? 'on' : undefined} onClick={() => { setTab('blocked'); setErr(''); }}>{tr('underlag.tabBlocked')} <span>{blockedList.length}</span></button>
        </div>
        <p className="ut-snd-lead">{tab === 'blocked' ? tr('underlag.blockedLead') : (allowed.length ? tr('underlag.allowedLeadList') : tr('underlag.allowedLeadAll'))}</p>
        {tab === 'allowed' && own && (
          <div className="ut-snd-own"><CheckCircle2 size={14} /> {tr('underlag.ownAlways', { email: own })}</div>
        )}
        <form className="ut-add ut-add-full" onSubmit={submit}>
          <input value={input} onChange={e => { setInput(e.target.value); setErr(''); }} placeholder={tr('underlag.sendersPh')} aria-label={tr('underlag.sendersAdd')} />
          <button type="submit" disabled={!input.trim()}>{tab === 'blocked' ? tr('underlag.block') : tr('underlag.sendersAdd')}</button>
        </form>
        {err && <p className="ut-err">{err}</p>}
        <div className="ut-snd-grid">
          {section(tr('underlag.secPeople'), people, tab === 'blocked' ? tr('underlag.noneBlocked') : tr('underlag.noneAllowed'))}
          {section(tr('underlag.secDomains'), domains, tr('underlag.noneDomains'))}
        </div>
      </div>
  );
  if (mode === 'manage') return manageCard;
  const toReview = seen.filter(x => ['stopped', 'blocked'].includes(statusOf(x.addr)));
  const seenShown = revTab === 'todo' ? seen.filter(x => statusOf(x.addr) === 'stopped') : seen;
  return (
    <div className="ut">
      <div className="ut-head">
        <h1>{tr('underlag.navSenders')}</h1>
        <p>{tr('underlag.sendersReviewIntro')}</p>
      </div>
      {showStopped && (
        <div className="ut-alert">
          <AlertCircle size={15} />
          <span>{tr('underlag.sendersBlocked', { from: info.lastBlockedFrom })}{info.lastBlockedAt ? ` · ${new Date(info.lastBlockedAt).toLocaleString('sv-SE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</span>
          <button type="button" onClick={() => allow(stopped)}>{tr('underlag.sendersAllow')}</button>
          <button type="button" className="ut-alert-ghost" onClick={() => block(stopped)}>{tr('underlag.block')}</button>
          <button type="button" className="ut-alert-x" onClick={hideStopped} aria-label={tr('underlag.hide')} title={tr('underlag.hide')}><X size={15} /> {tr('underlag.hide')}</button>
        </div>
      )}
      <div className="ut-filters">
        <div className="ut-chips">
          <button type="button" className={`ut-chip${revTab === 'todo' ? ' on' : ''}`} onClick={() => setRevTab('todo')}>{tr('underlag.revTodo')} ({seen.filter(x => statusOf(x.addr) === 'stopped').length})</button>
          <button type="button" className={`ut-chip${revTab === 'all' ? ' on' : ''}`} onClick={() => setRevTab('all')}>{tr('underlag.revAll')} ({seen.length})</button>
        </div>
        <span className="ut-bar-muted ut-rev-note">{toReview.length ? '' : tr('underlag.revNoneNote')}</span>
      </div>
      <div className="ut-table-wrap">
        <table className="ut-table ut-table-static">
          <thead>
            <tr>
              <th>{tr('underlag.colSender')}</th>
              <th className="ut-c-num">{tr('underlag.colMails')}</th>
              <th>{tr('underlag.colLast')}</th>
              <th>{tr('underlag.colStatus')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {seenShown.length === 0 && <tr><td colSpan={5} className="ut-empty"><UtEmpty icon={CheckCircle2} title={revTab === 'todo' ? tr('underlag.revNone') : tr('underlag.sendersNone')} text={revTab === 'todo' ? tr('underlag.revNoneText') : (info?.address ? tr('underlag.noMailText', { address: info.address }) : '')} /></td></tr>}
            {seenShown.map(s => {
              const st = statusOf(s.addr);
              return (
                <tr key={s.addr}>
                  <td><span className="ut-doc-text"><b>{s.name || s.addr}</b>{s.name && <small>{s.addr}</small>}</span></td>
                  <td className="ut-c-num">{s.count}</td>
                  <td className="ut-muted">{s.last ? new Date(s.last).toLocaleString('sv-SE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–'}</td>
                  <td><span className={`ut-pill ${st === 'blocked' || st === 'stopped' ? 'stop' : 'ok'}`}>{tr(`underlag.st_${st}`)}</span></td>
                  <td className="ut-actions">
                    {(st === 'stopped' || st === 'blocked') && <button type="button" className="ut-pillbtn" onClick={() => allow(s.addr)}><Check size={14} /> {tr('underlag.sendersAllow')}</button>}
                    {st !== 'blocked' && st !== 'own' && <button type="button" className="ut-link ut-link-danger" onClick={() => block(s.addr)}>{tr('underlag.block')}</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Inställningar för inkorgen (2026-11-18): adressen, Gmail och notiser på en
 * lugn inställningssida i stället för en egen vy med kort. */
function MailboxView({ info, notify = true, onNotify, onSaveSenders, receipts = [], ownEmail = '', initialTab = 'inbox' }) {
  const [tab, setTab] = useState(initialTab);
  const tabs = (
    <div className="ut-set-tabs" role="tablist">
      {[['inbox', tr('underlag.setTabInbox')], ['senders', tr('underlag.navSenders')]].map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : undefined} onClick={() => setTab(id)}>{label}</button>
      ))}
    </div>
  );
  if (tab === 'senders') {
    return (
      <div className="ut ut-settings">
        <div className="ut-head"><h1>{tr('underlag.setTitle')}</h1></div>
        {tabs}
        <section className="ut-sx">
          <div className="ut-sx-side"><h2>{tr('underlag.sendersWaitTitle')}</h2><p>{tr('underlag.sendersWaitText')}</p></div>
          <div className="ut-sx-main ut-set-senders"><SendersView info={info} onSaveSenders={onSaveSenders} receipts={receipts} ownEmail={ownEmail} /></div>
        </section>
        <section className="ut-sx">
          <div className="ut-sx-side"><h2>{tr('underlag.setManageSenders')}</h2><p>{tr('underlag.sxSendersText')}</p></div>
          <div className="ut-sx-main"><SendersView mode="manage" info={info} onSaveSenders={onSaveSenders} receipts={receipts} ownEmail={ownEmail} /></div>
        </section>
      </div>
    );
  }
  const sec = (title, text, children) => (
    <section className="ut-sx">
      <div className="ut-sx-side"><h2>{title}</h2><p>{text}</p></div>
      <div className="ut-sx-main">{children}</div>
    </section>
  );
  return (
    <div className="ut ut-settings">
      <div className="ut-head">
        <h1>{tr('underlag.setTitle')}</h1>
      </div>
      {tabs}
      {sec(tr('underlag.setAddressTitle'), tr('underlag.sxAddressText'), (
        <div className="ut-set ut-addr-card">
          <div className="ut-addr-top">
            <span className="ut-hero-ico"><Mail size={18} /></span>
            <div className="ut-addr-main">
              {info?.address ? <code className="ut-addr-code">{info.address}</code> : <b>{tr('underlag.mbxAddressMissing')}</b>}
              <span className={`ut-addr-state${info?.lastReceivedAt ? ' is-on' : ''}`}>
                <i aria-hidden="true" />
                {info?.lastReceivedAt
                  ? tr('underlag.setReceiving', { when: new Date(info.lastReceivedAt).toLocaleString('sv-SE', { dateStyle: 'medium', timeStyle: 'short' }) })
                  : tr('underlag.mbxNoneYet')}
              </span>
            </div>
            {info?.address && <CopyButton text={info.address} label={tr('underlag.copyAddress')} />}
          </div>
          <ul className="ut-addr-facts">
            <li><Paperclip size={14} /> {tr('underlag.setFactFiles')}</li>
            <li><FileText size={14} /> {tr('underlag.setFactBody')}</li>
            <li><CheckCircle2 size={14} /> {tr('underlag.setFactSenders')} <button type="button" className="ut-link ut-link-inline" onClick={() => setTab('senders')}>{tr('underlag.navSenders')}</button></li>
          </ul>
        </div>
      ))}
      {sec(tr('underlag.setForwardTitle'), tr('underlag.miForwardText'), (
        <div className="ut-set ut-fwd-card"><ForwardGuide info={info} /></div>
      ))}
      {sec(tr('underlag.setNotifyTitle'), tr('underlag.sxNotifyText'), (
        <div className="ut-set">
          <div className="ut-set-row">
            <div className="ut-set-text"><b>{tr('underlag.setNotifyBell')}</b><span>{tr('underlag.setNotifyBellSub')}</span></div>
            <div className="ut-set-right"><label className="ut-switch"><input type="checkbox" checked={notify} onChange={e => onNotify?.(e.target.checked)} /><span /></label></div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Vidarebefordra automatiskt: Gmail (med kod), Outlook, Apple Mail, annan e-post.
 * Samma guide i Mejla in underlag och i Inställningar för inkorgen. */
function ForwardGuide({ info }) {
  const gmailConnected = Boolean(info?.gmailCodeAt && info?.lastReceivedAt && Date.parse(info.lastReceivedAt) - Date.parse(info.gmailCodeAt) > 60 * 1000);
  const [gmailOpen, setGmailOpen] = useState(false);
  const [client, setClient] = useState('gmail');
  const steps = (prefix, n) => (
    <ol className="ut-steps">{Array.from({ length: n }, (_, i) => <li key={i}>{tr(`underlag.${prefix}${i + 1}`, { address: info?.address || tr('underlag.miYourAddress').toLowerCase() })}</li>)}</ol>
  );
  return (
    <div className="ut-fwd">
      <div className="ut-seg ut-mi-tabs" role="tablist">
        {[['gmail', 'Gmail'], ['outlook', 'Outlook'], ['apple', tr('underlag.miApple')], ['other', tr('underlag.miOther')]].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={client === id} className={client === id ? 'on' : undefined} onClick={() => setClient(id)}>{label}</button>
        ))}
      </div>
      {client === 'gmail' && <>
      <div className="ut-mi-gmail">
        <span className="ut-way-logo"><GmailLogo height={20} /></span>
        <div>
          <b>{tr('underlag.mbxGmail')}</b>
          <span>{gmailConnected ? tr('underlag.mbxGmailOn') : tr('underlag.mbxGmailSub')}</span>
        </div>
        {gmailConnected
          ? <span className="ut-way-on"><CheckCircle2 size={13} /> {tr('underlag.mbxConnected')}</span>
          : <a className="ut-way-btn" href={GMAIL_FORWARDING_URL} target="_blank" rel="noopener noreferrer" onClick={() => setGmailOpen(true)}>{tr('underlag.mbxConnectGmail')}</a>}
      </div>
      {!gmailConnected && (gmailOpen || info?.gmailCode) && (
        <ol className="ut-steps">
          <li>{tr('underlag.mbxStepA')}</li>
          <li>{tr('underlag.mbxStep2')} {info?.gmailCode ? <b className="uw-mbx-code">{info.gmailCode}</b> : <em>{tr('underlag.mbxCodeWait')}</em>}</li>
          <li>{tr('underlag.mbxStepB')} <a href={GMAIL_FILTERS_URL} target="_blank" rel="noopener noreferrer">{tr('underlag.mbxFilters')}</a></li>
        </ol>
      )}
      </>}
      {client === 'outlook' && <div className="ut-mi-client">{steps('miOl', 4)}<p className="ut-mi-note">{tr('underlag.miOlNote')}</p></div>}
      {client === 'apple' && <div className="ut-mi-client">{steps('miAp', 4)}<p className="ut-mi-note">{tr('underlag.miApNote')}</p></div>}
      {client === 'other' && <div className="ut-mi-client">{steps('miOt', 3)}<p className="ut-mi-note">{tr('underlag.miOtNote')}</p></div>}
    </div>
  );
}

/** Mejla in underlag (2026-11-20, som Fortnox): adressen, vad Mejl gör,
 * vidarebefordring med Gmail och andra, borttagna filer. Knapp till Inställningar. */
function MailInDialog({ info, onClose, onSettings, onTrash }) {
  return (
    <UwDialog title={tr('underlag.mailIn')} sub={tr('underlag.miLead')} onClose={onClose}>
      <div className="ut-mi">
        <div className="ut-mi-addr">
          <span>{tr('underlag.miYourAddress')}</span>
          {info?.address ? <code>{info.address}</code> : <b>{tr('underlag.mbxAddressMissing')}</b>}
          {info?.address && <CopyButton text={info.address} label={tr('underlag.copyAddress')} />}
        </div>
        <section>
          <h3>{tr('underlag.miWhatTitle')}</h3>
          <p>{tr('underlag.miWhatText')}</p>
        </section>
        <section>
          <h3>{tr('underlag.miForwardTitle')}</h3>
          <p>{tr('underlag.miForwardText')}</p>
          <ForwardGuide info={info} />
        </section>
        <section>
          <h3>{tr('underlag.miDeletedTitle')}</h3>
          <p>{tr('underlag.miDeletedText')} <button type="button" className="ut-link ut-link-inline" onClick={onTrash}>{tr('underlag.miTrash')}</button></p>
        </section>
        <div className="ut-mi-foot">
          <button type="button" className="ut-pillbtn" onClick={onSettings}><Cog size={14} /> {tr('underlag.setTitle')}</button>
        </div>
      </div>
    </UwDialog>
  );
}

/** Saknar underlag (2026-11-20): bokförda verifikationer utan kvitto eller
 * faktura. Ladda upp filen direkt på raden, eller ange att originalet finns på papper. */
function MissingView({ verifications, onAttach, onPaper }) {
  const [scope, setScope] = useState('year');
  const [busy, setBusy] = useState(null);
  const inputRef = useRef(null);
  const targetRef = useRef(null);
  const since = scope === 'year' ? new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10) : '';
  const rows = useMemo(() => missingUnderlag(verifications, since), [verifications, since]);
  const pick = (id) => { targetRef.current = id; inputRef.current?.click(); };
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const id = targetRef.current;
    if (!file || !id) return;
    setBusy(id);
    try { await onAttach?.(id, file); } catch { alert(tr('underlag.missFailed')); } finally { setBusy(null); }
  };
  return (
    <div className="ut">
      <div className="ut-head">
        <h1>{tr('underlag.navMissing')}</h1>
        <p>{tr('underlag.missIntro')}</p>
      </div>
      <input ref={inputRef} type="file" style={{ display: 'none' }} accept={ACCEPT_ATTR} onChange={onFile} />
      <div className="ut-filters">
        <div className="ut-chips">
          {[['year', tr('underlag.missScopeYear')], ['all', tr('underlag.missScopeAll')]].map(([id, label]) => (
            <button key={id} type="button" className={`ut-chip${scope === id ? ' on' : ''}`} onClick={() => setScope(id)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="ut-count"><span>{tr('underlag.total', { n: rows.length })}</span></div>
      <div className="ut-table-wrap">
        <table className="ut-table ut-table-static ut-table-miss">
          <thead>
            <tr>
              <th>{tr('underlag.colVer')}</th>
              <th>{tr('underlag.colDate')}</th>
              <th>{tr('underlag.colText')}</th>
              <th className="ut-c-num">{tr('underlag.colAmount')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="ut-empty"><UtEmpty icon={CheckCircle2} title={tr('underlag.missNone')} text={tr('underlag.missNoneText')} /></td></tr>}
            {rows.map(({ v, amount }) => (
              <tr key={v.id}>
                <td className="ut-muted ut-mono">{v.number || '–'}</td>
                <td className="ut-muted">{String(v.date).slice(0, 10)}</td>
                <td><b className="ut-miss-text">{v.description || tr('underlag.unnamed')}</b></td>
                <td className="ut-c-num">{amount > 0 ? formatSEK(amount) : '–'}</td>
                <td className="ut-actions">
                  {busy === v.id
                    ? <span className="ut-muted">{tr('underlag.missUploading')}</span>
                    : <>
                        <button type="button" className="ut-pillbtn" onClick={() => pick(v.id)}><UploadCloud size={14} /> {tr('underlag.missUpload')}</button>
                        <button type="button" className="ut-link ut-link-quiet" onClick={() => onPaper?.(v.id)}>{tr('underlag.missPaper')}</button>
                      </>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Papperskorgen: borttagna underlag går att återställa i 30 dagar. */
function TrashView({ items, onRestore, onPurge }) {
  const sorted = [...items].sort((a, b) => String(b.trashedAt || '').localeCompare(String(a.trashedAt || '')));
  const emptyAll = async () => {
    if (!sorted.length) return;
    if (await confirmDialog(tr('underlag.trashEmptyConfirm', { n: sorted.length }))) onPurge?.(sorted.map(r => r.id));
  };
  const purgeOne = async (r) => {
    if (await confirmDialog(tr('underlag.trashPurgeConfirm'))) onPurge?.([r.id]);
  };
  return (
    <div className="ut">
      <div className="ut-head">
        <h1>{tr('underlag.navTrash')}</h1>
        <p>{tr('underlag.trashIntro')}</p>
      </div>
      <div className="ut-bar">
        <button type="button" className="ut-link ut-link-danger" onClick={emptyAll} disabled={!sorted.length}><Trash2 size={15} /> {tr('underlag.trashEmpty')}</button>
        <span className="ut-bar-text ut-bar-muted">{tr('underlag.trashAuto')}</span>
      </div>
      <div className="ut-count"><span>{tr('underlag.total', { n: sorted.length })}</span></div>
      <div className="ut-table-wrap">
        <table className="ut-table ut-table-static">
          <thead>
            <tr>
              <th>{tr('underlag.colDoc')}</th>
              <th className="ut-c-num">{tr('underlag.colAmount')}</th>
              <th>{tr('underlag.colArrived')}</th>
              <th>{tr('underlag.colExpires')}</th>
              <th>{tr('underlag.colSource')}</th>
              <th>{tr('underlag.colSender')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && <tr><td colSpan={7} className="ut-empty"><UtEmpty icon={Trash2} title={tr('underlag.trashNone')} text={tr('underlag.trashNoneText')} /></td></tr>}
            {sorted.map(r => {
              const amount = r.amount ? Math.abs(r.amount) : parseAmount(r.ocrDraft?.form?.amount);
              return (
                <tr key={r.id}>
                  <td>
                    <span className="ut-doc">
                      <span className="ut-thumb"><ReceiptThumb receipt={r} /></span>
                      <span className="ut-doc-text"><b>{r.supplier || r.ocrDraft?.form?.supplier || r.inbox?.fileName || tr('underlag.unnamed')}</b>{r.inbox?.subject && <small>{r.inbox.subject}</small>}</span>
                    </span>
                  </td>
                  <td className="ut-c-num">{amount > 0 ? formatSEK(amount) : <span className="ut-noamt">–</span>}</td>
                  <td className="ut-muted">{arrivedLabel(r)}</td>
                  <td className="ut-muted">{(() => {
                    if (!r.trashedAt) return '';
                    const left = Math.max(0, 30 - Math.floor((Date.now() - Date.parse(r.trashedAt)) / 86400000));
                    return <span className={`ut-days${left <= 5 ? ' is-soon' : ''}`}>{left === 0 ? tr('underlag.today') : left === 1 ? tr('underlag.dayLeft') : tr('underlag.daysLeft', { n: left })}</span>;
                  })()}</td>
                  <td className="ut-muted">{sourceLabel(r).text}</td>
                  <td className="ut-muted ut-sender">{(r.inbox?.source === 'email' ? r.inbox.from : r.uploadedBy?.name) || '–'}</td>
                  <td className="ut-actions">
                    <button type="button" className="ut-pillbtn" onClick={() => onRestore?.(r.id)}><RotateCcw size={14} /> {tr('underlag.restore')}</button>
                    <button type="button" className="ut-iconbtn" onClick={() => purgeOne(r)} title={tr('underlag.purge')} aria-label={tr('underlag.purge')}><Trash2 size={15} /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Underlag som tabell, som Fortnox (2026-11-18): kryssrutor, kolumner för
 * belopp, inkommet, avläsning, källa och avsändare. En rad öppnar underlaget. */
function UnderlagTable({ receipts: allRows, statusOf, stepOf, onMarkSeen, readingId, onOpen, onPreview, previewId = null, onDeleteMany, onUpload, onMailIn, onSenders, onRefresh, inboxAddress, onlyEmail = false, uploading = [], std = false, settingsOpen: settingsOpenProp, onSettingsOpenChange, pageWidth = null, onPageWidth = null }) {
  // Listans inställningar som i Artiklar (2026-11-25). std (2026-11-26): samma
  // sidhuvud och sökrad som de andra listsidorna; kugghjulet sitter då i
  // sidhuvudet och styr panelen här.
  const [lp, setLp] = useListPrefs(onlyEmail ? 'bokix.ulmail.prefs' : 'bokix.underlag.prefs', { type: true, amount: true, arrived: true, read: true, from: true, status: true });
  const [settingsOpenOwn, setSettingsOpenOwn] = useState(false);
  const settingsOpen = onSettingsOpenChange ? Boolean(settingsOpenProp) : settingsOpenOwn;
  const setSettingsOpen = onSettingsOpenChange || setSettingsOpenOwn;
  const receipts = onlyEmail ? allRows.filter(r => r.inbox?.source === 'email') : allRows;
  // Underlag visar bara det som inte är bokfört (som Fortnox); bokförda finns i Bokföring.
  // Mejl visar alla brev, med Olästa och Visa hanterade.
  const tab = 'todo';
  const [kind, setKind] = useState(null);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [showHandled, setShowHandled] = useState(true);
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [picked, setPicked] = useState(() => new Set());
  const isTodo = (r) => { const st = statusOf(r); return st === 'unhandled' || st === 'pending'; };
  const isUnread = (r) => Boolean(onMarkSeen) && r.inbox?.source === 'email' && !r.inbox.seenAt;
  const unreadIds = receipts.filter(isUnread).map(r => r.id);
  const counts = { todo: receipts.filter(isTodo).length };
  const todoRows = receipts.filter(isTodo);
  const kindCount = { receipt: todoRows.filter(r => docKind(r) === 'receipt').length, invoice: todoRows.filter(r => docKind(r) === 'invoice').length };
  const needle = q.trim().toLowerCase();
  const shown = receipts
    .filter(r => (onlyEmail ? ((showHandled || isTodo(r)) && (!onlyUnread || isUnread(r))) : isTodo(r) && (!kind || docKind(r) === kind)))
    .filter(r => !needle || (onlyEmail
      ? [r.inbox?.from, r.inbox?.subject]
      : [r.supplier, r.description, r.date, r.amount != null ? String(r.amount) : '', r.ocrDraft?.form?.supplier, r.inbox?.from, r.inbox?.subject, r.inbox?.fileName, r.uploadedBy?.name]
    ).some(v => String(v || '').toLowerCase().includes(needle)));
  // Sidor med sidfot (ListFooter, 2026-12-05); mejlvyn som förut.
  const paged = usePaged(shown, onlyEmail ? undefined : lp.pageSize);
  const pager = onlyEmail ? { ...paged, pageRows: lp.pageSize ? shown.slice(0, lp.pageSize) : shown } : paged;
  const deletable = (r) => ['unhandled', 'pending'].includes(statusOf(r));
  const pickable = shown.filter(deletable);
  const allPicked = pickable.length > 0 && pickable.every(r => picked.has(r.id));
  const togglePick = (id) => setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const deletePicked = async () => {
    const ids = [...picked].filter(id => pickable.some(r => r.id === id));
    if (!ids.length) return;
    if (!(await confirmDialog(tr('underlag.trashManyConfirm', { n: ids.length })))) return;
    onDeleteMany?.(ids);
    setPicked(new Set());
  };
  // Förhandsvisningen: ↑/↓ byter underlag, Enter öppnar det, Esc stänger.
  const shownIds = shown.map(r => r.id);
  const shownKey = shownIds.join('|');
  useEffect(() => {
    if (!onPreview || !previewId) return undefined;
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      const i = shownIds.indexOf(previewId);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const next = shownIds[Math.min(shownIds.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (next) onPreview(next);
      } else if (e.key === 'Enter') { e.preventDefault(); onOpen(previewId, shownIds); }
      else if (e.key === 'Escape') { onPreview(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewId, shownKey, onPreview]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = async () => { if (refreshing) return; setRefreshing(true); try { await onRefresh?.(); } finally { setTimeout(() => setRefreshing(false), 600); } };
  return (
    <div className={`ut${std ? ' ut--std' : ''}`}>
      {std && (
        <div className="lfb ut-std-bar">
          <div className="lfb-row" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="lfb-primary">
              <div className="lfb-searchrow">
                <div style={{ position: 'relative' }}>
                  <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={onlyEmail ? tr('underlag.searchSender') : tr('underlag.search')} aria-label={onlyEmail ? tr('underlag.searchSender') : tr('underlag.search')} style={{ ...listSearchInputStyle, width: '240px' }} />
                </div>
                {onlyEmail
                  ? <ChipFilter label={tr('underlag.navMail')} value={onlyUnread ? 'unread' : 'all'} onChange={(id) => setOnlyUnread(id === 'unread')} items={[['all', tr('underlag.allMail')], ['unread', tr('underlag.unreadMail'), unreadIds.length]]} />
                  : <ChipFilter label={tr('underlag.kindReceipts')} value={kind || 'all'} onChange={(id) => { setKind(id === 'all' ? null : id); setPicked(new Set()); }} items={[['all', tr('underlag.revAll'), counts.todo], ['receipt', tr('underlag.kindReceipts'), kindCount.receipt], ['invoice', tr('underlag.kindInvoices'), kindCount.invoice]]} />}
              </div>
            </div>
            {onlyEmail && <label className="ut-toggle"><span className="ut-switch"><input type="checkbox" checked={showHandled} onChange={e => setShowHandled(e.target.checked)} /><span /></span>{tr('underlag.showHandled')}</label>}
            <span className="lfb-count" style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{tr('underlag.total', { n: shown.length })}</span>
          </div>
        </div>
      )}
      {!std && (<>
      <div className="ut-head ut-head-row">
        <div>
          <h1>{onlyEmail ? tr('underlag.navMail') : tr('nav.underlag')}</h1>
          <p>{onlyEmail ? tr('underlag.mailIntro2') : tr('underlag.introUnderlag')}</p>
        </div>
        <div className="ut-head-links">
          <button type="button" className="ut-link" onClick={onMailIn}><Info size={15} /> {tr('underlag.mailIn')}</button>
          {onlyEmail
            ? onSenders && <button type="button" className="ut-pillbtn" onClick={onSenders}><Cog size={14} /> {tr('underlag.manageAllSenders')}</button>
            : onRefresh && <button type="button" className="ut-link" onClick={refresh} disabled={refreshing}><RotateCcw size={15} className={refreshing ? 'ut-spin' : undefined} /> {tr('underlag.refresh')}</button>}
        </div>
      </div>
      {!onlyEmail && (() => {
        // Den här månaden: hur många underlag som är klara av alla som kommit in.
        const month = new Date().toISOString().slice(0, 7);
        const inMonth = receipts.filter(r => String(r.date || '').slice(0, 7) === month || (counts.todo && isTodo(r)));
        const done = inMonth.filter(r => statusOf(r) === 'booked').length;
        const total = done + counts.todo;
        if (!total) return null;
        const monthName = new Date().toLocaleDateString('sv-SE', { month: 'long' });
        return (
          <div className={`ut-todo-line${counts.todo === 0 ? ' is-done' : ''}`} title={tr('underlag.progressTitle')}>
            <span className="ut-todo-dot" aria-hidden="true">{counts.todo === 0 ? <CheckCircle2 size={15} /> : counts.todo}</span>
            <span className="ut-todo-text">
              <b>{counts.todo === 0 ? tr('underlag.todoLineDone') : counts.todo === 1 ? tr('underlag.todoLineOne') : tr('underlag.todoLineMany', { n: counts.todo })}</b>
              <small>{tr('underlag.todoLineMonth', { done, total, month: monthName })}</small>
            </span>
            <span className="ut-todo-bar" aria-hidden="true"><i style={{ width: `${Math.round((done / total) * 100)}%` }} /></span>
          </div>
        );
      })()}
      <div className="ut-toolbar">
      <div className="ut-bar">
        {onlyEmail ? (
          <>
            <button type="button" className="ut-link" onClick={() => onMarkSeen?.(unreadIds)} disabled={!unreadIds.length}><MailOpen size={15} /> {tr('underlag.markAllRead')}</button>
          </>
        ) : (
          <button type="button" className="ut-upload" onClick={onUpload}><UploadCloud size={16} /> {tr('underlag.uploadDocs')}</button>
        )}
        {onlyEmail && onRefresh && (
          <div className="ut-bar-right">
            <button type="button" className="ut-link" onClick={refresh} disabled={refreshing}><RotateCcw size={15} className={refreshing ? 'ut-spin' : undefined} /> {tr('underlag.refresh')}</button>
          </div>
        )}
      </div>
      <div className="ut-filters">
        {onlyEmail ? (
          <div className="ut-mail-filters">
            <div className="ut-seg" role="tablist">
              <button type="button" role="tab" aria-selected={!onlyUnread} className={!onlyUnread ? 'on' : undefined} onClick={() => setOnlyUnread(false)}>{tr('underlag.allMail')}</button>
              <button type="button" role="tab" aria-selected={onlyUnread} className={onlyUnread ? 'on' : undefined} onClick={() => setOnlyUnread(true)}>{tr('underlag.unreadMail')}{unreadIds.length > 0 ? ` (${unreadIds.length})` : ''}</button>
            </div>
            <label className="ut-toggle"><span className="ut-switch"><input type="checkbox" checked={showHandled} onChange={e => setShowHandled(e.target.checked)} /><span /></span>{tr('underlag.showHandled')}</label>
          </div>
        ) : (
          <div className="ut-chips">
            {[[null, tr('underlag.revAll'), counts.todo], ['receipt', tr('underlag.kindReceipts'), kindCount.receipt], ['invoice', tr('underlag.kindInvoices'), kindCount.invoice]].map(([id, label, n]) => (
              <button key={id || 'all'} type="button" className={`ut-chip${kind === id ? ' on' : ''}`} onClick={() => { setKind(id); setPicked(new Set()); }}>{label} ({n})</button>
            ))}
          </div>
        )}
        <div className="ut-search">
          <Search size={15} />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={onlyEmail ? tr('underlag.searchSender') : tr('underlag.search')} aria-label={onlyEmail ? tr('underlag.searchSender') : tr('underlag.search')} />
        </div>
        <ListSettingsButton onClick={() => setSettingsOpen(true)} className="ut-gear" />
      </div>
      </div>
      </>)}
      <ListSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} prefs={pageWidth ? { ...lp, width: pageWidth } : lp} onChange={(p) => { if (p.width && onPageWidth) onPageWidth(p.width); setLp(p); }} showWidth={Boolean(onPageWidth)}
        actions={[
          ...(onlyEmail ? [] : [{ key: 'upload', label: tr('underlag.uploadDocs'), icon: UploadCloud, onClick: onUpload }]),
          ...(onlyEmail && std ? [{ key: 'read', label: tr('underlag.markAllRead'), icon: MailOpen, onClick: () => onMarkSeen?.(unreadIds), disabled: !unreadIds.length }] : []),
          { key: 'mailin', label: tr('underlag.mailIn'), icon: Mail, onClick: onMailIn },
          ...(onRefresh ? [{ key: 'refresh', label: tr('underlag.refresh'), icon: RotateCcw, onClick: () => refresh() }] : []),
          ...(onSenders ? [{ key: 'settings', label: tr('underlag.navSettings'), icon: Cog, onClick: onSenders }] : []),
        ]}
        columns={[
          { key: 'type', label: tr('underlag.type') }, { key: 'amount', label: tr('underlag.colAmount') }, { key: 'arrived', label: tr('underlag.colArrived') },
          { key: 'read', label: tr('underlag.colRead') }, { key: 'from', label: tr('underlag.colFrom') }, { key: 'status', label: tr('underlag.colStatus') },
        ]} />
      {(!std || picked.size > 0) && <div className="ut-count">
        {picked.size > 0 ? (
          <>
            <span>{tr('underlag.pickedCount', { n: picked.size })}</span>
            <button type="button" className="ut-del" onClick={deletePicked}><Trash2 size={14} /> {tr('ui.ta_bort')}</button>
            <button type="button" className="ut-link" onClick={() => setPicked(new Set())}>{tr('ui.avbryt')}</button>
          </>
        ) : <span>{tr('underlag.total', { n: shown.length })}</span>}
      </div>}
      <div className="ut-table-wrap">
        <table className={['ut-table', lp.density === 'compact' && 'ut-compact', ...['type', 'amount', 'arrived', 'read', 'from', 'status'].filter(k => lp.cols[k] === false).map(k => `ut-no-${k}`)].filter(Boolean).join(' ')}>
          <thead>
            <tr>
              <th className="ut-c-check">
                <input type="checkbox" checked={allPicked} disabled={!pickable.length} onChange={() => setPicked(allPicked ? new Set() : new Set(pickable.map(r => r.id)))} aria-label={tr('underlag.pickAll')} />
              </th>
              <th>{onlyEmail ? tr('underlag.colSubject') : tr('underlag.colDoc')}</th>
              <th>{tr('underlag.type')}</th>
              <th className="ut-c-num">{tr('underlag.colAmount')}</th>
              <th>{tr('underlag.colArrived')}</th>
              <th>{tr('underlag.colRead')}</th>
              <th>{tr('underlag.colFrom')}</th>
              <th>{tr('underlag.colStatus')}</th>
            </tr>
          </thead>
          <tbody>
            {!onlyEmail && uploading.map(u => (
              <tr key={u.id} className="ut-uploading">
                <td className="ut-c-check" />
                <td><span className="ut-doc"><span className="ut-thumb"><span className="rc-row-thumb is-letter"><UploadCloud size={15} /></span></span><span className="ut-doc-text"><b>{u.file?.name || tr('underlag.unnamed')}</b><small>{tr('underlag.uploadingNow')}</small></span></span></td>
                <td colSpan={6}><span className="ut-up-bar"><i style={{ width: `${Math.round((u.progress || 0) * (u.progress > 1 ? 1 : 100))}%` }} /></span></td>
              </tr>
            ))}
            {shown.length === 0 && uploading.length === 0 && (
              <tr><td colSpan={8} className="ut-empty">
                {needle
                  ? <UtEmpty icon={Search} title={tr('underlag.noHits')} text={tr('underlag.noHitsText')} />
                  : onlyEmail
                    ? <UtEmpty icon={Mail} title={tr('underlag.noMailHere')} text={inboxAddress ? tr('underlag.noMailText', { address: inboxAddress }) : ''} />
                    : tab === 'todo'
                      ? <UtEmpty icon={CheckCircle2} title={tr('underlag.allDone')} text={tr('underlag.emptyTodo')} action={<button type="button" className="ut-upload ut-upload-sm" onClick={onUpload}><UploadCloud size={15} /> {tr('underlag.uploadDocs')}</button>} />
                      : <UtEmpty title={tr('underlag.empty')} />}
              </td></tr>
            )}
            {pager.pageRows.map(r => {
              const s = statusOf(r);
              const src = sourceLabel(r);
              const rs = readState(r, s, readingId);
              const meta = STATUS_META[s];
              const amount = r.amount ? Math.abs(r.amount) : parseAmount(r.ocrDraft?.form?.amount);
              const name = r.supplier || r.description || r.ocrDraft?.form?.supplier || r.inbox?.fileName || tr('underlag.unnamed');
              const sender = r.inbox?.source === 'email' ? (r.inbox.from || '') : (r.uploadedBy?.name || '');
              return (
                <tr key={r.id} className={[picked.has(r.id) && 'picked', isUnread(r) && 'ut-unread', previewId === r.id && 'is-previewed'].filter(Boolean).join(' ') || undefined} onClick={() => (onPreview ? onPreview(r.id) : onOpen(r.id, shown.map(x => x.id)))} onDoubleClick={() => onOpen(r.id, shown.map(x => x.id))}>
                  <td className="ut-c-check" onClick={e => e.stopPropagation()}>
                    <input type="checkbox" checked={picked.has(r.id)} disabled={!deletable(r)} onChange={() => togglePick(r.id)} aria-label={name} />
                  </td>
                  <td>
                    <span className="ut-doc">
                      {isUnread(r) && <i className="ut-unread-dot" aria-label={tr('underlag.unread')} />}
                      <span className="ut-thumb"><ReceiptThumb receipt={r} /></span>
                      <span className="ut-doc-text">
                        {onlyEmail && r.inbox?.subject
                          ? <><b>{r.inbox.subject}</b><small>{name}</small></>
                          : <><b>{name}</b>{r.inbox?.subject && <small>{r.inbox.subject}</small>}</>}
                      </span>
                      {/* Telefon (2026-11-27): vem det kommer från som rubrik, inte filnamnet. */}
                      <span className="ut-doc-m">
                        <b>{r.supplier || r.ocrDraft?.form?.supplier || r.description || senderName(sender) || name}</b>
                        <small>{[arrivedLabel(r), r.inbox?.subject || ((r.supplier || r.ocrDraft?.form?.supplier || r.description || senderName(sender)) ? r.inbox?.fileName : '')].filter(Boolean).join(' · ')}</small>
                      </span>
                    </span>
                  </td>
                  <td className="ut-muted">{docKind(r) === 'invoice' ? tr('underlag.typeInvoice') : docKind(r) === 'receipt' ? tr('underlag.typeReceipt') : '–'}</td>
                  <td className="ut-c-num">{amount > 0 ? formatSEK(amount) : <span className="ut-noamt">–</span>}</td>
                  <td className="ut-muted">{arrivedLabel(r)}</td>
                  <td><span className={`ut-read ut-read-${rs.key}`}>{rs.text}</span></td>
                  <td className="ut-muted ut-from" title={[src.text, sender].filter(Boolean).join(' · ')}>
                    {src.kind === 'mail' ? <Mail size={13} /> : <UploadCloud size={13} />}
                    <span>{senderName(sender) || src.text}</span>
                  </td>
                  <td>{(() => {
                    // Obokfört: säg vad som återstår, inte bara "Ej hanterad".
                    const step = stepOf && (s === 'unhandled' || s === 'pending') ? stepOf(r) : null;
                    if (step) return <span className={`ut-status ut-step-${step}`}>{tr(`underlag.step_${step}`)}</span>;
                    return meta && <span className="ut-status" style={{ background: meta.bg, color: meta.color }}>{STATUS_SINGULAR[s] || meta.label}</span>;
                  })()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!onlyEmail && (
          <ListFooter total={shown.length} page={pager.page} pages={pager.pages} pageSize={lp.pageSize} onPage={pager.setPage} onPageSize={(n) => setLp({ pageSize: n })} />
        )}
      </div>
    </div>
  );
}

/** Mejl i Underlag som ett riktigt mejlprogram (2026-11-26, efter Accounted):
 * brevlistan till vänster, det öppna brevet till höger med avsändare, tid
 * och bilagorna som kort. Varje bilaga är ett eget underlag; brev med samma
 * avsändare och ämne som kom in inom två minuter visas som ett brev. */
function mailAddress(from) {
  const s = String(from || '');
  const m = /<([^>]+)>/.exec(s);
  return (m ? m[1] : s).trim();
}
function mailTime(ms, long = false) {
  if (!ms) return '';
  const d = new Date(ms);
  const now = new Date();
  if (long) return d.toLocaleString('sv-SE', { weekday: 'short', day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric', hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return tr('underlag.mcYesterday');
  return d.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}
function receivedMs(r) {
  const t = Date.parse(r.inbox?.receivedAt || '');
  if (t) return t;
  const ts = Number((/^exp_(\d{13})/.exec(String(r.id || '')) || [])[1]);
  return ts > 1.5e12 ? ts : (Date.parse(r.date || '') || 0);
}
function groupMails(rows) {
  const sorted = [...rows].sort((a, b) => receivedMs(b) - receivedMs(a));
  const mails = [];
  for (const r of sorted) {
    const from = mailAddress(r.inbox?.from || r.uploadedBy?.email).toLowerCase();
    const subject = String(r.inbox?.subject || '').trim();
    const at = receivedMs(r);
    const hit = mails.find(m => m.from === from && m.subject === subject && Math.abs(m.at - at) < 120000);
    if (hit) hit.items.push(r);
    else mails.push({ id: r.id, from, subject, at, items: [r], name: [senderName(r.inbox?.from || ''), r.uploadedBy?.name].find(n => n && !n.includes('@')) || '' });
  }
  for (const m of mails) m.items.sort((a, b) => receivedMs(a) - receivedMs(b));
  return mails;
}
// Mejlets text som PDF (inget bifogat) heter som ämnet.
function isBodyPdf(r, subject) {
  const n = String(r.inbox?.fileName || '');
  if (!(r.receiptType === 'application/pdf' || /\.pdf$/i.test(n))) return false;
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9åäö]+/g, '');
  const base = norm(n.replace(/\.pdf$/i, ''));
  return Boolean(base) && (norm(subject || 'Mejl').startsWith(base));
}

// Samma avsändare får alltid samma färg på sin cirkel (mobilens mejllista).
function senderHue(from = '') {
  let h = 0;
  for (const ch of String(from).toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function MailClient({ receipts: allRows, statusOf, stepOf, readingId, onMarkSeen, onOpen, onTrash, onRefresh, onSenders, onMailIn, inboxAddress, wide = true, onFile, verifications = [] }) {
  const [linking, setLinking] = useState(null); // underlaget som ska kopplas till en verifikation
  const rows = useMemo(() => allRows.filter(r => r.inbox?.source === 'email'), [allRows]);
  const mails = useMemo(() => groupMails(rows), [rows]);
  const [filter, setFilter] = useState('all'); // all | unread | todo
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [attId, setAttId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const isTodo = (r) => ['unhandled', 'pending'].includes(statusOf(r));
  const isUnread = (m) => Boolean(onMarkSeen) && m.items.some(r => !r.inbox.seenAt);
  const needle = q.trim().toLowerCase();
  const shown = mails
    .filter(m => filter === 'all' || (filter === 'unread' ? isUnread(m) : m.items.some(isTodo)))
    .filter(m => !needle || [m.name, m.from, m.subject, ...m.items.map(r => r.inbox?.fileName)].some(v => String(v || '').toLowerCase().includes(needle)));
  const counts = { unread: mails.filter(isUnread).length, todo: mails.filter(m => m.items.some(isTodo)).length };
  // Dator: första brevet är öppet direkt, som i ett mejlprogram.
  const open = shown.find(m => m.id === openId) || (wide ? shown[0] : null) || null;
  const att = open ? (open.items.find(r => r.id === attId) || open.items[0]) : null;
  const openMail = (m) => {
    setOpenId(m.id);
    setAttId(null);
  };
  useEffect(() => {
    // Läst först när man själv klickat på brevet, inte när det öppnas automatiskt.
    if (open && onMarkSeen && open.id === openId) {
      const ids = open.items.filter(r => !r.inbox.seenAt).map(r => r.id);
      if (ids.length) onMarkSeen(ids);
    }
  }, [open?.id, openId]); // eslint-disable-line react-hooks/exhaustive-deps
  // ↑/↓ byter brev, Enter öppnar bilagan för bokföring.
  const shownKey = shown.map(m => m.id).join('|');
  useEffect(() => {
    if (!wide) return undefined;
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      if (document.querySelector('[role="dialog"]')) return;
      const i = shown.findIndex(m => m.id === open?.id);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const next = shown[Math.min(shown.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (next) openMail(next);
      } else if (e.key === 'Enter' && att) { e.preventDefault(); onOpen(att.id, rows.map(r => r.id)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shownKey, open?.id, att?.id, wide]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = async () => { if (refreshing) return; setRefreshing(true); try { await onRefresh?.(); } finally { setTimeout(() => setRefreshing(false), 600); } };
  const markUnread = () => { if (open && onMarkSeen) { onMarkSeen(open.items.map(r => r.id), false); setOpenId(wide ? '__none__' : null); } };
  const trashMail = async () => {
    const ids = open.items.filter(isTodo).map(r => r.id);
    if (!ids.length) return;
    if (!(await confirmDialog(tr('underlag.trashManyConfirm', { n: ids.length })))) return;
    ids.forEach(id => onTrash?.(id));
    setOpenId(null);
  };
  const showReader = wide || Boolean(open);
  const showList = wide || !open;

  return (
    <div className={`mc${wide ? ' mc-wide' : ' mc-narrow'}`}>
      {showList && (
        <section className="mc-list" aria-label={tr('underlag.navMail')}>
          <div className="mc-list-head">
            <div className="mc-title">
              <h1>{tr('underlag.navMail')}</h1>
              <span className="mc-title-actions">
                {onRefresh && <button type="button" className="mc-icon" onClick={refresh} disabled={refreshing} title={tr('underlag.refresh')} aria-label={tr('underlag.refresh')}><RotateCcw size={16} className={refreshing ? 'ut-spin' : undefined} /></button>}
                {onSenders && <button type="button" className="mc-icon" onClick={onSenders} title={tr('underlag.navSettings')} aria-label={tr('underlag.navSettings')}><Cog size={16} /></button>}
              </span>
            </div>
            {inboxAddress && (
              <button type="button" className="mc-address" onClick={onMailIn} title={tr('underlag.mailIn')}>
                <Mail size={13} /><span>{inboxAddress}</span>
              </button>
            )}
            <div className="mc-search">
              <Search size={15} />
              <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('underlag.mcSearch')} aria-label={tr('underlag.mcSearch')} />
            </div>
            <div className="mc-tabs" role="tablist">
              {[['all', tr('underlag.mcAll'), null], ['unread', tr('underlag.mcUnread'), onMarkSeen ? counts.unread : null], ['todo', tr('underlag.mcTodo'), counts.todo]].filter(([id]) => id !== 'unread' || onMarkSeen).map(([id, label, n]) => (
                <button key={id} type="button" role="tab" aria-selected={filter === id} className={filter === id ? 'on' : undefined} onClick={() => setFilter(id)}>
                  {label}{n > 0 && <em>{n}</em>}
                </button>
              ))}
              {onMarkSeen && counts.unread > 0 && (
                <button type="button" className="mc-allread" onClick={() => onMarkSeen(rows.filter(r => !r.inbox.seenAt).map(r => r.id))} title={tr('underlag.markAllRead')} aria-label={tr('underlag.markAllRead')}><MailOpen size={15} /></button>
              )}
            </div>
          </div>
          <div className="mc-items">
            {shown.length === 0 && (
              <div className="mc-empty">
                <span className="ut-empty-ico">{needle ? <Search size={24} /> : <Mail size={24} />}</span>
                <strong>{needle ? tr('underlag.noHits') : filter === 'all' ? tr('underlag.mcEmpty') : tr('underlag.noMailHere')}</strong>
                {!needle && filter === 'all' && inboxAddress && <span>{tr('underlag.noMailText', { address: inboxAddress })}</span>}
              </div>
            )}
            {shown.map(m => {
              const unread = isUnread(m);
              const todo = m.items.filter(isTodo).length;
              const files = m.items.filter(r => !isBodyPdf(r, m.subject));
              return (
                <button key={m.id} type="button" className={['mc-item', unread && 'is-unread', open?.id === m.id && 'is-open'].filter(Boolean).join(' ')} onClick={() => openMail(m)}>
                  <span className="mc-item-av" aria-hidden="true" style={{ '--h': senderHue(m.from || m.name) }}>{(m.name || m.from || '?').trim().charAt(0).toUpperCase()}</span>
                  <span className="mc-item-top">
                    {unread && <i className="mc-dot" aria-label={tr('underlag.unread')} />}
                    <b className="mc-item-from">{m.name || m.from || tr('underlag.mcUnknown')}</b>
                    <time>{mailTime(m.at)}</time>
                  </span>
                  <span className="mc-item-subject">{m.subject || tr('underlag.mcNoSubject')}</span>
                  <span className="mc-item-foot">
                    {files.length > 0
                      ? <span className="mc-item-files"><Paperclip size={12} /><span>{files.length === 1 ? files[0].inbox?.fileName : tr('underlag.mcFiles', { n: files.length })}</span></span>
                      : <span className="mc-item-files"><FileText size={12} /><span>{tr('underlag.mcBodyOnly')}</span></span>}
                    {todo > 0
                      ? <span className="mc-pill is-todo">{tr('underlag.mcToBook', { n: todo })}</span>
                      : <span className="mc-pill is-done"><Check size={11} /> {tr('underlag.mcHandled')}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {showReader && (
        <section className="mc-reader" aria-label={tr('underlag.mcReader')}>
          {!open ? (
            <div className="mc-reader-empty">
              <span className="ut-empty-ico"><MailOpen size={26} /></span>
              <strong>{mails.length ? tr('underlag.mcPick') : tr('underlag.mcEmpty')}</strong>
              {!mails.length && inboxAddress && <span>{tr('underlag.noMailText', { address: inboxAddress })}</span>}
            </div>
          ) : (
            <>
              <div className="mc-reader-bar">
                {!wide && <button type="button" className="ut-back" onClick={() => setOpenId(null)}><ChevronLeft size={18} /> {tr('underlag.navMail')}</button>}
                <span className="mc-reader-tools">
                  {onMarkSeen && <button type="button" className="mc-icon" onClick={markUnread} title={tr('underlag.mcMarkUnread')} aria-label={tr('underlag.mcMarkUnread')}><Mail size={16} /></button>}
                  {onTrash && open.items.some(isTodo) && <button type="button" className="mc-icon" onClick={trashMail} title={tr('ui.ta_bort')} aria-label={tr('ui.ta_bort')}><Trash2 size={16} /></button>}
                </span>
              </div>
              <div className="mc-reader-scroll">
                <h2 className="mc-subject">{open.subject || tr('underlag.mcNoSubject')}</h2>
                <div className="mc-sender">
                  <span className="mc-avatar" aria-hidden="true">{(open.name || open.from || '?').trim().charAt(0).toUpperCase()}</span>
                  <span className="mc-sender-text">
                    <b>{open.name || open.from}</b>
                    <small>{open.name && open.from ? `${open.from} · ` : ''}{tr('underlag.mcTo', { address: inboxAddress || tr('underlag.mcInbox') })}</small>
                  </span>
                  <time className="mc-sender-time">{mailTime(open.at, true)}</time>
                </div>
                <div className="mc-atts" role="list">
                  {open.items.map(r => {
                    const s = statusOf(r);
                    const step = stepOf && isTodo(r) ? stepOf(r) : null;
                    const rs = readState(r, s, readingId);
                    const amount = r.amount ? Math.abs(r.amount) : parseAmount(r.ocrDraft?.form?.amount);
                    const kind = docKind(r);
                    const body = isBodyPdf(r, open.subject);
                    return (
                      <div key={r.id} role="listitem" className={`mc-att${att?.id === r.id ? ' is-on' : ''}`} onClick={() => setAttId(r.id)}>
                        <span className="mc-att-thumb"><ReceiptThumb receipt={r} /></span>
                        <span className="mc-att-text">
                          <b title={r.inbox?.fileName}>{body ? tr('underlag.mcBodyPdf') : (r.supplier || r.ocrDraft?.form?.supplier || r.inbox?.fileName || tr('underlag.unnamed'))}</b>
                          <small>{[kind === 'invoice' ? tr('underlag.typeInvoice') : kind === 'receipt' ? tr('underlag.typeReceipt') : null, amount > 0 ? formatSEK(amount) : null, isTodo(r) ? rs.text : null].filter(Boolean).join(' · ') || r.inbox?.fileName}</small>
                        </span>
                        {step
                          ? <button type="button" className="mc-att-btn" aria-label={tr('underlag.openAndBook')} onClick={e => { e.stopPropagation(); onOpen(r.id, rows.map(x => x.id)); }}><span className="mc-att-btn-long">{tr('underlag.openAndBook')}</span><span className="mc-att-btn-short">{tr('underlag.book')}</span> <ChevronRight size={15} /></button>
                          : <span className="mc-pill is-done"><Check size={11} /> {s === 'filed' && r.filedAs === 'verification' ? tr('underlag.filedToVerShort', { n: verifications.find(v => v.id === r.filedVerificationId)?.number || '' }) : (STATUS_SINGULAR[s] || tr('underlag.mcHandled'))}</span>}
                        {step && onFile && r.receiptUrl && (
                          <span className="mc-att-menu" onClick={e => e.stopPropagation()}>
                            <RowActionMenu ariaLabel={tr('underlag.moreFor', { name: r.inbox?.fileName || '' })} items={[
                              { key: 'book', label: tr('underlag.openAndBook'), icon: ChevronRight, onClick: () => onOpen(r.id, rows.map(x => x.id)) },
                              { key: 'doc', label: tr('underlag.saveAsDocument'), icon: FileText, onClick: () => onFile(r.id) },
                              { key: 'link', label: tr('underlag.linkToVer'), icon: Paperclip, onClick: () => setLinking(r) },
                              ...(onTrash ? [{ divider: true }, { key: 'trash', label: tr('ui.ta_bort'), icon: Trash2, variant: 'danger', onClick: () => onTrash(r.id) }] : []),
                            ]} />
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
                {att && (
                  <div className="mc-doc">
                    <DocumentPane key={att.id} url={att.receiptUrl} type={att.receiptType} name={att.inbox?.fileName} expandable fitPage emptyText={tr('underlag.pvNoFile')} />
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}
      {linking && (
        <LinkModal
          doc={{ name: linking.inbox?.fileName || tr('underlag.unnamed'), type: linking.receiptType || '', uploadedAt: linking.inbox?.receivedAt || null, url: linking.receiptUrl }}
          verifications={verifications}
          onClose={() => setLinking(null)}
          onPick={(verId) => { onFile?.(linking.id, { verificationId: verId }); setLinking(null); }}
        />
      )}
    </div>
  );
}

/** Förhandsvisning till höger i Underlag (2026-11-20): dokumentet med zoom,
 * de viktigaste uppgifterna och Öppna och bokför. Hela arbetsytan öppnas därifrån. */
function UnderlagPreview({ receipt: r, step, onOpen, onClose, onTrash }) {
  const amount = r.amount ? Math.abs(r.amount) : parseAmount(r.ocrDraft?.form?.amount);
  const name = r.supplier || r.description || r.ocrDraft?.form?.supplier || r.inbox?.fileName || tr('underlag.unnamed');
  const kind = docKind(r);
  const from = r.inbox?.source === 'email' ? r.inbox.from : r.uploadedBy?.name;
  return (
    <aside className="ut-pv" aria-label={tr('underlag.preview')}>
      <div className="ut-pv-head">
        <div className="ut-pv-title">
          <b title={name}>{name}</b>
          <span>{[kind === 'invoice' ? tr('underlag.typeInvoice') : kind === 'receipt' ? tr('underlag.typeReceipt') : null, amount > 0 ? formatSEK(amount) : null, arrivedLabel(r)].filter(Boolean).join(' · ')}</span>
        </div>
        <div className="ut-pv-actions">
          {onTrash && <button type="button" className="ut-pv-icon" onClick={onTrash} title={tr('ui.ta_bort')} aria-label={tr('ui.ta_bort')}><Trash2 size={16} /></button>}
          <button type="button" className="ut-pv-icon" onClick={onOpen} title={tr('underlag.expand')} aria-label={tr('underlag.expand')}><Maximize2 size={16} /></button>
          <button type="button" className="ut-pv-icon" onClick={onClose} title={tr('ui.stang')} aria-label={tr('ui.stang')}><X size={17} /></button>
        </div>
      </div>
      <div className="ut-pv-doc">
        <DocumentPane url={r.receiptUrl} type={r.receiptType} name={r.inbox?.fileName} expandable emptyText={tr('underlag.pvNoFile')} />
      </div>
      <div className="ut-pv-foot">
        <div className="ut-pv-meta">
          {step && <span className={`ut-status ut-step-${step}`}>{tr(`underlag.step_${step}`)}</span>}
          {from && <span className="ut-pv-from" title={from}>{r.inbox?.source === 'email' ? <Mail size={13} /> : <UploadCloud size={13} />} {senderName(from)}</span>}
        </div>
        <button type="button" className="ut-pv-open" onClick={onOpen}>{tr('underlag.openAndBook')} <ChevronRight size={16} /></button>
      </div>
    </aside>
  );
}

function ReceiptThumbImg({ url, onFail }) {
  const activeUrl = useSignedUrl(url);
  if (!activeUrl) return null;
  return (
    <img key={activeUrl} src={activeUrl} alt={tr('ui.kvitto')} loading="lazy" decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={onFail} />
  );
}
function ReceiptThumb({ receipt }) {
  const [failed, setFailed] = useState(false);
  const url = receipt.receiptUrl;
  const type = receipt.receiptType || '';
  const isPdf = type === 'application/pdf' || /\.pdf(\?|$)/i.test(url || '');
  const looksImage = type.startsWith('image/') || (!type && /\.(jpe?g|png|webp|heic|gif)(\?|$)/i.test(url || ''));
  if (url && looksImage && !failed) return <div className="rc-row-thumb is-photo"><ReceiptThumbImg url={url} onFail={() => setFailed(true)} /></div>;
  if (url && isPdf) return <div className="rc-row-thumb is-pdf"><span>PDF</span></div>;
  const letter = String(receipt.supplier || receipt.description || '?').trim().charAt(0).toUpperCase() || '?';
  return <div className="rc-row-thumb is-letter" aria-hidden="true">{letter}</div>;
}

export default function Expenses({
  expenses = [], accounts = [], verifications = [], projects = [], user,
  company, onUpdateCompany, onDeleteReceiptFolder,
  onAdd, onFixExpenseAccount, onSaveReceiptDetails, onSaveOcrDraft, onDeleteExpense, onReverseExpense,
  pageTitle, pageSubtitle,
  // Utbytbar uppladdningsfunktion — defaultar till den riktiga Storage-
  // uppladdningen för den inloggade appen (oförändrat beteende). Landnings-
  // sidans interaktiva demo (DemoWorkspace.jsx) skickar in en lokal
  // ersättning (t.ex. URL.createObjectURL) istället, så ett kvitto går att
  // dra in och se fungera utan att någon fil faktiskt når Supabase Storage
  // från en icke-inloggad besökare.
  uploadFn = uploadFileToStorage,
  // Underlag att koppla (2026-11-14): sparade utan avläsning.
  documents = [], onAddDocument, onLinkDocument, onDeleteDocument,
  // Underlag → Matcha mot transaktion.
  bankTransactions = [], onLinkBankRow,
  // Underlag → företagets inkorgsadress (api/inbox).
  companyId = null,
  // Papperskorgen (company.receiptTrash).
  receiptTrash = [], onTrashExpense, onRestoreExpense, onPurgeTrash,
  // Anställda: Vem betalade → En anställd (utlägg).
  employees = [],
  // Nya Underlag bara för konton som slagits på (App.jsx isNewUnderlagUser).
  newUnderlag = false,
  // Huvudmenyn är gömd i arbetsytan: Meny öppnar den (som Fortnox).
  onOpenMenu,
  // Granska → Öppna underlag ({ type: 'open_underlag', payload: { id } }).
  globalAction, clearGlobalAction,
  // Saknar underlag: fil eller pappersoriginal till en bokförd verifikation.
  onAttachToVerification,
  // Mejl: spara som dokument eller koppla till en verifikation (bokförs inte).
  onFileReceipt,
  // Mejl läst/oläst (inbox.seenAt).
  onMarkSeen,
}) {
  // -- Receipts State --
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState([]);
  const [detailReceiptId, setDetailReceiptId] = useState(null);
  // Förhandsvisningen till höger i Underlag (klick på en rad).
  const [previewId, setPreviewId] = useState(null);
  // Mobilens Ladda upp-knapp: Fota kvitto eller Välj fil.
  const [fabOpen, setFabOpen] = useState(false);
  useEffect(() => {
    if (globalAction?.type !== 'open_underlag') return;
    const id = globalAction.payload?.id;
    if (id) setDetailReceiptId(id);
    clearGlobalAction?.();
  }, [globalAction, clearGlobalAction]);
  // URL:en till ett kvitto som just laddats upp och ska öppnas så fort det
  // finns i listan. Se effekten längre ner.
  const [autoOpenUrl, setAutoOpenUrl] = useState(null);
  // Kvittolistan eller Underlag att koppla (egen sektion, 2026-11-14).
  const [showDocuments, setShowDocuments] = useState(false);
  const unlinkedCount = documents.filter(d => d && d.url && !d.linkedVerificationId).length;
  // Sista underlaget kopplat: tillbaka till kvittona.
  useEffect(() => { if (showDocuments && unlinkedCount === 0) setShowDocuments(false); }, [showDocuments, unlinkedCount]);
  const intervalsRef = useRef({});

  // -- Flikar, sök + statusfilter (Sida 27) --
  const [viewTab, setViewTab] = useState('all'); // 'all' | 'mine'
  const [statusFilter, setStatusFilter] = useState(null); // null | 'unhandled' | 'pending' | 'booked'
  const [query, setQuery] = useState('');
  // Månadsfilter: 'all' (kronologisk gruppering, September 2026/Augusti
  // 2026/…) eller '01'-'12' — då visas BARA den kalendermånaden, men från
  // ALLA år på en gång (kundönskemål: "show all in August ... from all
  // years"), grupperat per år istället för per år+månad (se groupReceipts
  // nedan).
  const [monthFilter, setMonthFilter] = useState('all');
  // Mappar — kundens EGNA, namngivna sätt att dela upp kvittona (kundönskemål,
  // ordagrant i sak: "de ska kunna välja hur de vill dela in dem, och
  // namnge varje mapp"). Ersätter den tidigare, påtvingade indelningen efter
  // kontokategori (bankimportens/OCR:ns hinkar, utils/accountCategories.js)
  // — den var aldrig menad som en filtreringsvy, bara en gissning om konto,
  // och gick inte att döpa om eller styra själv. Mapparna sparas på
  // företaget (company.receiptFolders), kvittots egen mappkoppling i
  // r.folderId — se App.jsx: handleSaveReceiptDetails/handleDeleteReceiptFolder.
  const folders = company?.receiptFolders || [];
  const [folderFilter, setFolderFilter] = useState(null); // null | mapp-id | '__unfiled__'
  const [folderManagerOpen, setFolderManagerOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [editingFolderId, setEditingFolderId] = useState(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const folderManagerAnchorRef = useRef(null);
  const folderManagerPanelRef = useRef(null);
  useDismissOnOutsideClick(folderManagerOpen, () => setFolderManagerOpen(false), folderManagerAnchorRef, folderManagerPanelRef);

  const addFolder = () => {
    const name = newFolderName.trim();
    if (!name) return;
    const id = `f_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    onUpdateCompany?.(c => ({ ...c, receiptFolders: [...(c?.receiptFolders || []), { id, name }] }));
    setNewFolderName('');
  };
  const renameFolder = (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onUpdateCompany?.(c => ({ ...c, receiptFolders: (c?.receiptFolders || []).map(f => f.id === id ? { ...f, name: trimmed } : f) }));
  };
  const removeFolder = async (folder) => {
    const inUse = expenses.some(e => e.folderId === folder.id);
    if (inUse && !(await confirmDialog(tr('ui.kvitton_i_laggs_tillbaka_som_osorterade_ta_bort', { name: folder.name }), { danger: true }))) return;
    onDeleteReceiptFolder?.(folder.id);
  };
  // Kundönskemål: "en vy där de bara ligger under varandra, inte uppdelat
  // per månad" — grupperingen är fin för en lång historik, men ibland vill
  // man bara se allt i en enda lista. Oberoende av monthFilter (man kan
  // fortfarande vilja se "bara augusti" OCH ha det platt).
  // Lista som standard (användarens val 2026-10-25); Grupperat går att välja,
  // och valet sparas i webbläsaren så att det står kvar nästa gång.
  const [flatView, setFlatViewState] = useState(() => {
    try { return localStorage.getItem(RECEIPTS_VIEW_KEY) !== 'grouped'; } catch { return true; }
  });
  const setFlatView = (flat) => {
    setFlatViewState(flat);
    try { localStorage.setItem(RECEIPTS_VIEW_KEY, flat ? 'list' : 'grouped'); } catch { /* privat läge: bara den här gången */ }
  };
  const [rcFiltersOpen, setRcFiltersOpen] = useState(false);

  useEffect(() => () => {
    // Städa upp alla pågående upload-timers om komponenten avmonteras
    Object.values(intervalsRef.current).forEach(clearInterval);
  }, []); // eslint-disable-line

  // Ett nyss uppladdat kvitto öppnas direkt i detaljvyn. Uppladdningen
  // lämnade förut efter sig en rad utan leverantör, belopp eller konto —
  // "kvitto utan namn" i listan — och det var upp till användaren att förstå
  // att raden måste klickas på. Filen ÄR ju det man håller på med, så vyn
  // där uppgifterna fylls i ska komma av sig själv.
  //
  // Vi kan inte öppna på ett id direkt efter onAdd: id:t sätts av föräldern
  // och posten finns inte i `expenses` förrän nästa render. Vi väntar därför
  // på att kvittot med den uppladdade URL:en faktiskt dyker upp.
  useEffect(() => {
    if (!autoOpenUrl) return;
    const added = expenses.find(e => e.type === 'receipt' && e.receiptUrl === autoOpenUrl);
    if (!added) return;
    setDetailReceiptId(added.id);
    setAutoOpenUrl(null);
  }, [expenses, autoOpenUrl]);

  const allReceipts = [...expenses.filter(e => e.type === 'receipt')].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  // "Alla kvitton"/"Mina kvitton" visas BARA när det finns kvitton från fler
  // än en person. Kundens invändning, ordagrant i sak: "jag ser ingen
  // skillnad, det ligger ju samma sak under båda" — och så är det: i ett
  // enmansföretag är flikarna två namn på exakt samma lista, alltså två
  // klick som aldrig kan leda någonstans. De hör hemma i ett delat konto
  // (flera anställda som laddar upp kvitton), inte hos alla.
  const uploaderIds = new Set(allReceipts.map(r => r.uploadedBy?.id).filter(Boolean));
  const showUploaderTabs = uploaderIds.size > 1;
  const effectiveTab = showUploaderTabs ? viewTab : 'all';

  // Flikval, sökning och statusfilter kombineras, nollställer aldrig
  // varandra — "Mina kvitton" + "Ej hanterade" ska t.ex. gå att visa
  // samtidigt.
  const tabFiltered = effectiveTab === 'mine' ? allReceipts.filter(r => r.uploadedBy?.id === user?.id) : allReceipts;

  // Sökningen går på det man faktiskt minns av ett kvitto: var man handlade,
  // vad det gällde, vilket konto det hamnade på eller ungefär vad det kostade.
  const verIndex = useMemo(() => receiptVerificationIndex(verifications), [verifications]);
  const missingCount = useMemo(() => missingUnderlag(verifications, new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10)).length, [verifications]);
  const accountNames = useMemo(() => new Map(accounts.map(a => [a.code, a.name])), [accounts]);
  // Sökfältet uppdateras direkt, listan när webbläsaren hinner.
  const deferredQuery = useDeferredValue(query);
  const q = deferredQuery.trim().toLowerCase();
  const searched = q
    ? tabFiltered.filter(r => {
      const accName = accountNames.get(r.costAccount);
      return [r.supplier, r.description, r.notes, r.costAccount, accName, r.date, r.amount]
        .filter(v => v !== undefined && v !== null && v !== '')
        .some(v => String(v).toLowerCase().includes(q));
    })
    : tabFiltered;

  // Månadsfiltrering slår igenom FÖRE statusräkningen, så pillren
  // ("Ej hanterade 3" osv) alltid räknar rätt mot det som faktiskt syns.
  const monthMatched = monthFilter === 'all' ? searched : searched.filter(r => (r.date || '').slice(5, 7) === monthFilter);

  const statusCounts = { unhandled: 0, pending: 0, booked: 0, reversed: 0 };
  monthMatched.forEach(r => { statusCounts[getReceiptStatus(r, verIndex)]++; });
  const statusMatched = statusFilter ? monthMatched.filter(r => getReceiptStatus(r, verIndex) === statusFilter) : monthMatched;

  // Mapp-id för ett kvitto, '__unfiled__' om det inte lagts i någon mapp än.
  const folderIdOf = (r) => r.folderId || '__unfiled__';
  const folderCounts = new Map();
  statusMatched.forEach(r => {
    const id = folderIdOf(r);
    folderCounts.set(id, (folderCounts.get(id) || 0) + 1);
  });
  const receiptsList = folderFilter ? statusMatched.filter(r => folderIdOf(r) === folderFilter) : statusMatched;
  // Ett företag med flera års kvitton ritade förut alla rader på en gång,
  // och om igen vid varje tangenttryck i sökningen. Nu visas de första och
  // resten med en knapp; ett nytt urval börjar om från början.
  const [shownCount, setShownCount] = useState(RECEIPTS_PAGE);
  useEffect(() => { setShownCount(RECEIPTS_PAGE); }, [q, effectiveTab, monthFilter, statusFilter, folderFilter]);
  const detailReceipt = detailReceiptId ? allReceipts.find(r => r.id === detailReceiptId) : null;
  const previewReceipt = previewId ? allReceipts.find(r => r.id === previewId) : null;
  useEffect(() => {
    if (onMarkSeen && previewReceipt?.inbox?.source === 'email' && !previewReceipt.inbox.seenAt) onMarkSeen([previewReceipt.id]);
  }, [previewReceipt?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (onMarkSeen && detailReceipt?.inbox?.source === 'email' && !detailReceipt.inbox.seenAt) onMarkSeen([detailReceipt.id]);
  }, [detailReceipt?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nya underlag läses av ett i taget så fort Underlag är öppet (se
  // needsAutoRead). Den som håller på att läsas visas som "Läses av" i listan.
  const [autoReading, setAutoReading] = useState(null);
  const autoBusyRef = useRef(false);
  const autoCtxRef = useRef({});
  autoCtxRef.current = { ownCompany: company, allReceipts, verifications, onSaveOcrDraft, detailId: detailReceiptId };
  useEffect(() => {
    if (!newUnderlag || autoBusyRef.current || !onSaveOcrDraft) return;
    const tried = autoReadTried();
    const next = allReceipts.find(r => needsAutoRead(r) && !tried.has(r.id) && r.id !== detailReceiptId);
    if (!next) return;
    autoBusyRef.current = true;
    markAutoReadTried(next.id);
    setAutoReading(next.id);
    autoReadDraft(next, autoCtxRef.current)
      .then(draft => {
        // Öppnade man underlaget under tiden läser kvittovyn själv: skriv inte över.
        if (autoCtxRef.current.detailId !== next.id) autoCtxRef.current.onSaveOcrDraft?.(next.id, draft);
      })
      .catch(err => console.warn('Avläsningen av ett nytt underlag misslyckades', err?.message))
      .finally(() => { autoBusyRef.current = false; setAutoReading(null); });
  }, [allReceipts, detailReceiptId, autoReading]); // eslint-disable-line react-hooks/exhaustive-deps
  // Arbetsytan (lista + underlag bredvid) på skärmar från 1100 px.
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1100);
  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= 1100);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [mailboxOpen, setMailboxOpen] = useState(false);
  // Notis i klockan för nya mejl (Inställningar för inkorgen), per webbläsare.
  const [inboxNotify, setInboxNotifyState] = useState(() => { try { return localStorage.getItem('bokix.inboxNotify') !== '0'; } catch { return true; } });
  const setInboxNotify = (v) => { setInboxNotifyState(v); try { localStorage.setItem('bokix.inboxNotify', v ? '1' : '0'); window.dispatchEvent(new Event('bokix-inbox-notify')); } catch { /* inget */ } };
  // Papperskorgen: äldre än 30 dagar tas bort för gott (filen också).
  useEffect(() => {
    const old = (receiptTrash || []).filter(r => r.trashedAt && Date.now() - Date.parse(r.trashedAt) > 30 * 86400000);
    if (old.length) onPurgeTrash?.(old.map(r => r.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(receiptTrash || []).length]);
  // Vänstermenyn i Underlag, som Fortnox: underlag, mejl, avsändare, brevlåda, papperskorg.
  const [uwView, setUwView] = useState('underlag');
  useEffect(() => { setPreviewId(null); }, [uwView]);
  // ← och → bläddrar mellan underlagen när man inte skriver i ett fält.
  const goNavRef = useRef(null);
  useEffect(() => {
    if (!detailReceiptId) return undefined;
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || ['input', 'textarea', 'select'].includes(tag) || e.target?.isContentEditable) return;
      if (document.querySelector('.uw-match-overlay, .confirm-dialog-overlay')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); goNavRef.current?.(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); goNavRef.current?.(-1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailReceiptId]);
  // Ordningen i tabellen när ett underlag öppnades: föregående och nästa.
  const [navIds, setNavIds] = useState([]);
  const [mailInOpen, setMailInOpen] = useState(false);
  const [utSettingsOpen, setUtSettingsOpen] = useState(false);
  // Smal eller Bred för hela Underlag (alla flikar), som på de andra sidorna.
  const [utWidth, setUtWidthState] = useState(() => { let old = null; try { old = localStorage.getItem('bokix.underlag.width'); } catch { /* privat läge */ } return readPageWidth(old); });
  const setUtWidth = (w) => { setUtWidthState(w); writePageWidth(w); };
  const { info: inboxInfo, saveSenders, reload: reloadInbox } = useInboxAddress(newUnderlag ? companyId : null, { poll: mailboxOpen || uwView === 'mailbox' });
  // Den gamla listan finns kvar bakom "Visa som lista". Valet sparas i webbläsaren.
  const [listView, setListViewState] = useState(() => { try { return localStorage.getItem('bokix.underlagView') === 'list'; } catch { return false; } });
  const setListView = (v) => { setListViewState(v); try { localStorage.setItem('bokix.underlagView', v ? 'list' : 'workspace'); } catch { /* inget */ } };
  // Efter sparning: nästa underlag som ska göras, annars tillbaka till listan.
  const nextAfter = (id) => {
    const todo = receiptsList.filter(r => r.id !== id && ['unhandled', 'pending'].includes(getReceiptStatus(r, verIndex)));
    setDetailReceiptId(todo[0]?.id || null);
  };

  // ── Drag & drop / filhantering ──
  // Sätt bara state när det FAKTISKT ändras — dragover fyras av
  // kontinuerligt medan filen svävar över ytan.
  const handleDragOver = (e) => { e.preventDefault(); if (!isDragging) setIsDragging(true); };
  const handleDragLeave = (e) => { e.preventDefault(); setIsDragging(false); };
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) handleFiles(Array.from(e.dataTransfer.files));
  };
  const handleFileInput = (e) => {
    if (e.target.files?.length) handleFiles(Array.from(e.target.files));
    e.target.value = '';
  };

  const [fileErrors, setFileErrors] = useState([]);

  // Laddar upp en enskild fil direkt till Storage och lägger till kvittot i
  // listan så fort uppladdningen är klar — INTE efter att ett formulär
  // fyllts i (Sida 34). Fälten är tomma till att börja med; kvittot hamnar
  // därför i "Ej hanterade" precis som ett kvitto med saknat konto redan
  // gör idag, tills användaren öppnar detaljvyn och sparar.
  const uploadReceipt = (file, openWhenDone = false) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    setUploadingFiles(prev => [...prev, { id, file, progress: 0 }]);

    // Simulerad progress medan den riktiga uppladdningen pågår — Supabase
    // JS-klienten ger ingen tillförlitlig progress-event för Storage-
    // uppladdningar, så indikatorn klättrar mot 90% och hoppar först till
    // 100% när uppladdningen faktiskt är klar, istället för att låtsas
    // vara exakt eller stå still helt under tiden.
    let p = 0;
    const interval = setInterval(() => {
      p = Math.min(p + 12, 90);
      setUploadingFiles(curr => curr.map(x => x.id === id ? { ...x, progress: p } : x));
    }, 150);
    intervalsRef.current[id] = interval;

    const finish = () => {
      clearInterval(interval);
      delete intervalsRef.current[id];
      setUploadingFiles(curr => curr.filter(x => x.id !== id));
    };

    uploadFn(user.id, file, 'receipts')
      .then(receiptUrl => {
        finish();
        captureEvent('kvitto_uppladdat', { filtyp: file.type === 'application/pdf' ? 'pdf' : 'bild' });
        onAdd?.({
          type: 'receipt', date: new Date().toISOString().split('T')[0], description: '', supplier: '',
          amount: 0, netAmount: 0, vatAmount: 0, vatRate: 25, costAccount: '',
          receiptUrl, receiptType: file.type,
          // Sida 27: krävs för att kunna skilja "Alla kvitton" från "Mina
          // kvitton" och visa vem som laddat upp vad i ett flerpersonskonto.
          uploadedBy: user?.id ? {
            id: user.id,
            name: [user?.user_metadata?.first_name, user?.user_metadata?.last_name].filter(Boolean).join(' '),
            email: user?.email || '',
          } : null,
        });
        if (openWhenDone) setAutoOpenUrl(receiptUrl);
      })
      .catch(err => {
        finish();
        const msg = /bucket not found/i.test(err.message || '')
          ? tr('ui.bildlagring_ar_inte_konfigurerad_i_supabase_proj', { name: file.name })
          : tr('ui.kunde_inte_laddas_upp', { name: file.name, message: err.message });
        setFileErrors(prev => [...prev, msg]);
      });
  };

  const validateFiles = (files) => {
    const errors = [];
    if (files.length > MAX_FILES) {
      errors.push(tr('ui.max_filer_at_gangen_bara_de_forsta_laddas_upp', { MAX_FILES, MAX_FILES1: MAX_FILES }));
    }
    const toProcess = files.slice(0, MAX_FILES);
    const valid = [];
    toProcess.forEach(f => {
      if (!ACCEPTED_TYPES.includes(f.type)) {
        errors.push(tr('ui.filformatet_stods_inte_endast_jpg_png_webp_heic', { name: f.name }));
      } else if (f.size > MAX_FILE_MB * 1024 * 1024) {
        errors.push(tr('ui.filen_ar_for_stor_max_mb', { name: f.name, MAX_FILE_MB }));
      } else {
        valid.push(f);
      }
    });
    setFileErrors(errors);
    if (valid.length === 0) return [];
    if (!user?.id) { setFileErrors(prev => [...prev, tr('ui.inloggad_for_kvitton')]); return []; }
    return valid;
  };

  // Spara utan att läsa av: filen laddas upp och hamnar i Underlag att
  // koppla, ingen avläsning (sparar också Googles kvot).
  const handleRawFiles = (files) => {
    validateFiles(files).forEach(file => {
      uploadFn(user.id, file, 'documents')
        .then(url => onAddDocument?.(newDocument({ url, name: file.name, type: file.type }, user.id)))
        .catch(err => setFileErrors(prev => [...prev, tr('ui.kunde_inte_laddas_upp', { name: file.name, message: err.message })]));
    });
  };
  // Läs av som kvitto: samma fil blir ett kvitto och öppnas, då läses den av.
  const readDocumentAsReceipt = (doc) => {
    onAdd?.({
      type: 'receipt', date: new Date().toISOString().split('T')[0], description: '', supplier: '',
      amount: 0, netAmount: 0, vatAmount: 0, vatRate: 25, costAccount: '',
      receiptUrl: doc.url, receiptType: doc.type || '',
      uploadedBy: user?.id ? { id: user.id, name: [user?.user_metadata?.first_name, user?.user_metadata?.last_name].filter(Boolean).join(' '), email: user?.email || '' } : null,
    });
    onDeleteDocument?.(doc.id, { keepFile: true });
    setAutoOpenUrl(doc.url);
  };

  const handleFiles = (files) => {
    const valid = validateFiles(files);
    if (valid.length === 0) return;
    // En hel mapp med kvitton ska inte kasta upp en modal per fil — då är
    // man i "tömma telefonen"-läget och vill se listan växa. Ett ensamt
    // kvitto är däremot alltid ett kvitto man tänkt fylla i på en gång.
    const openWhenDone = valid.length === 1;
    valid.forEach(f => uploadReceipt(f, openWhenDone));
  };

  // ── Rätta konto manuellt på en post som saknar kontering ──
  const [fixingId, setFixingId] = useState(null);
  const [fixAccount, setFixAccount] = useState('');
  const applyFix = (id) => {
    if (!fixAccount) return;
    onFixExpenseAccount?.(id, fixAccount);
    setFixingId(null);
    setFixAccount('');
  };

  // Telefon och smal skärm (2026-11-20): samma Underlag, men ett öppnat
  // underlag visas i den vanliga helskärmsrutan i stället för bredvid listan.
  if (newUnderlag && (wide ? (detailReceipt || !listView) : !detailReceipt)) {
    const navPos = detailReceipt ? navIds.indexOf(detailReceipt.id) : -1;
    const goNav = (step) => { const id = navIds[navPos + step]; if (id) setDetailReceiptId(id); };
    goNavRef.current = goNav;
    return (
      <div className={`uw-wrap ut-wrap${isDragging ? ' uw-dropping' : ''}`} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
        {isDragging && (
          <div className="ut-drop" aria-hidden="true">
            <div className="ut-drop-box">
              <span className="ut-empty-ico"><UploadCloud size={28} /></span>
              <strong>{tr('underlag.dropTitle')}</strong>
              <span>{tr('underlag.dropText')}</span>
            </div>
          </div>
        )}
        {mailInOpen && <MailInDialog info={inboxInfo} onClose={() => setMailInOpen(false)} onSettings={() => { setMailInOpen(false); setUwView('mailbox'); }} onTrash={() => { setMailInOpen(false); setUwView('trash'); }} />}
        {mailboxOpen && <MailboxDialog info={inboxInfo} onSaveSenders={saveSenders} onClose={() => setMailboxOpen(false)} onUpload={() => document.getElementById('uw-upload').click()} />}
        <input type="file" id="uw-upload" style={{ display: 'none' }} multiple accept={ACCEPT_ATTR} onChange={handleFileInput} />
        {/* Telefon: en flytande kameraknapp i stället för Ladda upp-knappen. */}
        <input type="file" id="uw-camera" style={{ display: 'none' }} accept="image/*" capture="environment" onChange={handleFileInput} />
        {!wide && !detailReceipt && uwView === 'underlag' && (
          <>
            {fabOpen && <div className="ut-fab-backdrop" onClick={() => setFabOpen(false)} />}
            {fabOpen && (
              <div className="ut-fab-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => { setFabOpen(false); document.getElementById('uw-camera').click(); }}><Camera size={19} /> {tr('ui.fota_kvitto')}</button>
                <button type="button" role="menuitem" onClick={() => { setFabOpen(false); document.getElementById('uw-upload').click(); }}><Paperclip size={19} /> {tr('underlag.fabChooseFile')}</button>
              </div>
            )}
            <button type="button" className="rc-phone-camera page-fab ut-fab" aria-expanded={fabOpen} onClick={() => setFabOpen(v => !v)}>
              {fabOpen ? <X size={22} /> : <UploadCloud size={22} />} {tr('underlag.fabUpload')}
            </button>
          </>
        )}
        {!detailReceipt ? (
          <div className={`ut-std${utWidth === 'narrow' ? ' lt-page-narrow' : ''}`}>
            {/* Samma sidhuvud som de andra listsidorna (2026-11-26): rubrik,
                kugghjul, flikar och Ladda upp; ingen egen undermeny längre. */}
            {(() => {
              const todo = receiptsList.filter(r => ['unhandled', 'pending'].includes(getReceiptStatus(r, verIndex))).length;
              const mail = onMarkSeen
                ? receiptsList.filter(r => r.inbox?.source === 'email' && !r.inbox.seenAt).length
                : receiptsList.filter(r => r.inbox?.source === 'email' && ['unhandled', 'pending'].includes(getReceiptStatus(r, verIndex))).length;
              const items = [
                { id: 'underlag', label: tr('nav.underlag'), badge: todo },
                { id: 'mail', label: tr('underlag.navMail'), badge: mail },
                ...(onAttachToVerification ? [{ id: 'missing', label: tr('underlag.navMissingShort'), badge: missingCount }] : []),
                ...(receiptTrash.length > 0 || uwView === 'trash' ? [{ id: 'trash', label: tr('underlag.navTrash'), badge: receiptTrash.length }] : []),
                ...(uwView === 'mailbox' || uwView === 'senders' ? [{ id: uwView, label: tr('underlag.navSettings') }] : []),
              ];
              // Bokför klara (2026-12-02, från Granskning): underlag med säkert
              // kontoförslag bokförs i en klump efter en fråga.
              const ready = uwView === 'underlag' && onFixExpenseAccount
                ? receiptsList.filter(r => getReceiptStatus(r, verIndex) === 'unhandled' && underlagStep(r, expenses) === 'ready')
                : [];
              const bookReady = async () => {
                if (!(await confirmDialog(tr('underlag.bookReadyConfirm', { n: ready.length })))) return;
                ready.forEach(r => { const s = suggestAccount(r, expenses); if (s.confident && s.account) onFixExpenseAccount(r.id, s.account, { method: 'bulk' }); });
              };
              return (
                <ListPageHeader
                  title={tr('nav.underlag')}
                  onSettings={() => setUtSettingsOpen(true)}
                  actions={[
                    ...(ready.length > 0 ? [{ key: 'book-ready', label: tr('underlag.bookReady', { n: ready.length }), icon: CheckCircle2, onClick: bookReady, variant: wide ? 'secondary' : 'primary' }] : []),
                    ...(wide && uwView === 'underlag' ? [{ key: 'upload', label: tr('underlag.uploadDocs'), icon: UploadCloud, onClick: () => document.getElementById('uw-upload').click(), variant: 'primary' }] : []),
                  ]}
                  tabs={{ items, activeId: uwView, onChange: setUwView }}
                />
              );
            })()}
            {uwView !== 'underlag' && (
              <ListSettings open={utSettingsOpen} onClose={() => setUtSettingsOpen(false)} prefs={{ cols: {}, density: 'normal', width: utWidth, pageSize: 50 }} onChange={(p) => { if (p.width) setUtWidth(p.width); }} showPerPage={false}
                actions={[
                  { key: 'upload', label: tr('underlag.uploadDocs'), icon: UploadCloud, onClick: () => document.getElementById('uw-upload').click() },
                  { key: 'mailin', label: tr('underlag.mailIn'), icon: Mail, onClick: () => setMailInOpen(true) },
                  { key: 'settings', label: tr('underlag.navSettings'), icon: Cog, onClick: () => setUwView('mailbox') },
                ]} />
            )}
            <div className="ut-main ut-std-main">
              {uwView === 'mail' && (
                <MailClient
                  wide={wide}
                  receipts={receiptsList}
                  statusOf={(r) => getReceiptStatus(r, verIndex)}
                  stepOf={(r) => underlagStep(r, expenses)}
                  readingId={autoReading}
                  onMarkSeen={onMarkSeen}
                  onOpen={(id, ids) => { setNavIds(ids); setDetailReceiptId(id); }}
                  onTrash={(id) => (onTrashExpense ? onTrashExpense(id) : onDeleteExpense?.(id))}
                  onRefresh={async () => { window.dispatchEvent(new Event('bokix:inbox-pull')); await reloadInbox?.(); }}
                  onSenders={() => setUwView('mailbox')}
                  onMailIn={() => setMailInOpen(true)}
                  inboxAddress={inboxInfo?.address}
                  onFile={onFileReceipt}
                  verifications={verifications}
                />
              )}
              {uwView === 'underlag' && (
                <div className={`ut-pv-wrap${previewReceipt ? ' on' : ''}`}>
                <UnderlagTable
                  previewId={previewReceipt?.id || null}
                  onPreview={wide ? setPreviewId : undefined}
                  key={uwView}
                  uploading={uploadingFiles}
                  receipts={receiptsList}
                  statusOf={(r) => getReceiptStatus(r, verIndex)}
                  stepOf={(r) => underlagStep(r, expenses)}
                  readingId={autoReading}
                  onOpen={(id, ids) => { setNavIds(ids); setDetailReceiptId(id); }}
                  onDeleteMany={(ids) => ids.forEach(id => (onTrashExpense ? onTrashExpense(id) : onDeleteExpense?.(id)))}
                  onUpload={() => document.getElementById('uw-upload').click()}
                  onMailIn={() => setMailInOpen(true)}
                  onSenders={() => setUwView('mailbox')}
                  onRefresh={async () => { window.dispatchEvent(new Event('bokix:inbox-pull')); await reloadInbox?.(); }}
                  onMarkSeen={onMarkSeen}
                  inboxAddress={inboxInfo?.address}
                  std
                  settingsOpen={utSettingsOpen}
                  onSettingsOpenChange={setUtSettingsOpen}
                  pageWidth={utWidth}
                  onPageWidth={setUtWidth}
                />
                {previewReceipt && (
                  <UnderlagPreview
                    key={previewReceipt.id}
                    receipt={previewReceipt}
                    step={['unhandled', 'pending'].includes(getReceiptStatus(previewReceipt, verIndex)) ? underlagStep(previewReceipt, expenses) : null}
                    onOpen={() => { setNavIds(receiptsList.map(x => x.id)); setDetailReceiptId(previewReceipt.id); setPreviewId(null); }}
                    onClose={() => setPreviewId(null)}
                    onTrash={['unhandled', 'pending'].includes(getReceiptStatus(previewReceipt, verIndex)) ? async () => { if (await confirmDialog(tr('underlag.trashManyConfirm', { n: 1 }))) { (onTrashExpense ? onTrashExpense(previewReceipt.id) : onDeleteExpense?.(previewReceipt.id)); setPreviewId(null); } } : null}
                  />
                )}
                </div>
              )}
              {uwView === 'senders' && (
                <MailboxView initialTab="senders" info={inboxInfo} notify={inboxNotify} onNotify={setInboxNotify} onSaveSenders={saveSenders} receipts={[...allReceipts, ...receiptTrash]} ownEmail={user?.email || ''} />
              )}
              {uwView === 'mailbox' && (
                <MailboxView info={inboxInfo} notify={inboxNotify} onNotify={setInboxNotify} onSaveSenders={saveSenders} receipts={[...allReceipts, ...receiptTrash]} ownEmail={user?.email || ''} />
              )}
              {uwView === 'missing' && (
                <MissingView
                  verifications={verifications}
                  onAttach={async (verId, file) => {
                    const url = await uploadFn(user.id, file, 'documents');
                    onAttachToVerification?.(verId, { url, name: file.name, type: file.type || '' });
                  }}
                  onPaper={(verId) => onAttachToVerification?.(verId, { originalLocation: tr('underlag.missPaperValue') })}
                />
              )}
              {uwView === 'trash' && (
                <TrashView items={receiptTrash} onRestore={onRestoreExpense} onPurge={onPurgeTrash} />
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="ut-detail-top">
              <span className="ut-detail-left">
                {onOpenMenu && <button type="button" className="ut-menu-btn" onClick={onOpenMenu}><Menu size={17} /> {tr('underlag.menu')}</button>}
                <button type="button" className="ut-back" onClick={() => setDetailReceiptId(null)}><ChevronLeft size={18} /> {tr('nav.underlag')}</button>
              </span>
              {navPos >= 0 && navIds.length > 1 && (
                <span className="ut-nav">
                  <span className="ut-pager">
                    <button type="button" onClick={() => goNav(-1)} disabled={navPos <= 0} aria-label={tr('underlag.prev')} title={tr('underlag.prev')}><ChevronLeft size={18} /></button>
                    <span className="ut-pager-pos">{tr('underlag.navPos', { i: navPos + 1, n: navIds.length })}</span>
                    <button type="button" onClick={() => goNav(1)} disabled={navPos >= navIds.length - 1} aria-label={tr('underlag.next')} title={tr('underlag.next')}><ChevronRight size={18} /></button>
                  </span>
                </span>
              )}
            </div>
            <div className="uw-split ut-split">
              <div className="uw-detail">
                <ReceiptDetailModal
                  inline
                  employees={employees}
                  bankTransactions={bankTransactions}
                  onLinkBankRow={onLinkBankRow}
                  vatExempt={isVatExempt(company)}
                  ownCompany={company}
                  key={detailReceipt.id}
                  receipt={detailReceipt}
                  accounts={accounts}
                  projects={projects}
                  folders={folders}
                  allReceipts={allReceipts}
                  verifications={verifications}
                  status={getReceiptStatus(detailReceipt, verIndex)}
                  onSave={(id, values) => onSaveReceiptDetails?.(id, values)}
                  onSaveOcrDraft={(id, draft) => onSaveOcrDraft?.(id, draft)}
                  onDelete={(id) => (onTrashExpense ? onTrashExpense(id) : onDeleteExpense?.(id))}
                  onReverse={(id) => onReverseExpense?.(id)}
                  onClose={() => setDetailReceiptId(null)}
                  onSaved={() => nextAfter(detailReceipt.id)}
                />
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--bg-page)' }}>

      {/* ── Sidhuvud (samma mönster som Kunder/Anställda och lön m.fl., Sida 43) ──
          Uppladdning, sök och filter flyttade IN i sidhuvudet (kundfeedback:
          "mer plats för kvittona, sök och filter mer upp") — sidhuvudet är
          fast (skrollar aldrig bort, samma som på alla listsidor), så allt
          som ligger här är alltid nåbart, och innehållsytan under kan börja
          med listan direkt istället för att kliva genom fyra separata
          block (rubrik, uppladdning, sökrad, filterrad) innan man ens ser
          ett kvitto. */}
      <ListPageHeader title={pageTitle || tr('ui.kvitton')} subtitle={pageSubtitle} actions={wide && newUnderlag ? [{ key: 'ws', label: tr('underlag.workspace'), onClick: () => setListView(false), variant: 'primary' }] : []}>
        <div style={{ marginTop: '14px' }}>
          {/* Telefon: i stället för dra-och-släpp-ytan (som inte går att dra
              något till på en telefon) en stor kameraknapp som öppnar kameran
              direkt (capture="environment") och en knapp för bilder och PDF:er
              som redan finns i telefonen. Samma handleFileInput som ytan. */}
          <div className="rc-phone-capture">
            <input type="file" id="receipt-camera" style={{ display: 'none' }} accept="image/*" capture="environment" onChange={handleFileInput} />
            <button type="button" className="rc-phone-camera page-fab" onClick={() => document.getElementById('receipt-camera').click()}>
              <Camera size={22} /> {tr('ui.fota_kvitto')}
            </button>
            <button type="button" className="rc-phone-file" onClick={() => document.getElementById('receipt-upload').click()}>
              <Paperclip size={18} /> {tr('ui.valj_fil')}
            </button>
          </div>
          {/* Uppladdningen (omgjord 2026-11-14): en yta, en rad om vad som
              går att ladda upp och att papperet får slängas, och ett val om
              Bokix ska läsa av filen. Avstängt hamnar filerna i Underlag att
              koppla. En hel mapp är en liten länk, den används sällan. */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => document.getElementById('receipt-upload').click()}
            className={`rc-drop${isDragging ? ' rc-drop-on' : ''}`}
            style={{ marginBottom: 0 }}
          >
            <input type="file" id="receipt-upload" style={{ display: 'none' }} multiple accept={ACCEPT_ATTR} onChange={handleFileInput} />
            {/* Mappval kräver ett eget, separat <input> — webkitdirectory kan
                inte slås på/av dynamiskt på samma inputelement som filval. */}
            <input type="file" id="receipt-upload-folder" style={{ display: 'none' }} multiple webkitdirectory="" directory="" onChange={handleFileInput} />
            <input type="file" id="receipt-upload-raw" style={{ display: 'none' }} multiple accept={ACCEPT_ATTR} onClick={e => e.stopPropagation()} onChange={e => { if (e.target.files?.length) { handleRawFiles(Array.from(e.target.files)); setShowDocuments(true); } e.target.value = ''; }} />
            <span className="rc-drop-icon"><UploadCloud size={19} color={BRAND.greenDark} /></span>
            <span className="rc-drop-text">
              <span className="rc-drop-title">{isDragging ? tr('ui.slapp_filerna_har') : tr('ui.ladda_upp_kvitton')}</span>
              <span className="rc-drop-hint">
                {tr('docs.drop_hint', { mb: MAX_FILE_MB })}{' '}
                <button type="button" className="rc-drop-link" onClick={e => { e.stopPropagation(); document.getElementById('receipt-upload-folder').click(); }}>{tr('docs.valj_mapp')}</button>
                {onAddDocument && (
                  <>
                    {' · '}
                    <button type="button" className="rc-drop-link" title={tr('docs.spara_utan_hint')} onClick={e => { e.stopPropagation(); document.getElementById('receipt-upload-raw').click(); }}>{tr('docs.spara_utan')}</button>
                  </>
                )}
              </span>
            </span>
          </div>
          {/* BFL 7 kap. 6 § (sedan 1 juli 2024): papperet får förstöras när
              bilden är överförd utan risk att uppgifter ändras eller försvinner.
              Står i uppladdningsytan på dator; på telefon (där ytan är en smal
              rad utan text) står den här. */}
          {onAddDocument && (
            <button type="button" className="rc-raw-link" onClick={() => document.getElementById('receipt-upload-raw').click()}>{tr('docs.spara_utan_lank')}</button>
          )}

          {fileErrors.length > 0 && (
            <div style={{ background: 'var(--status-red-bg)', border: '1px solid var(--status-red-bg)', borderRadius: '8px', padding: '12px 16px', marginTop: '12px' }}>
              {fileErrors.map((msg, i) => (
                <div key={i} style={{ fontSize: '13px', color: 'var(--status-red-text)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertCircle size={14} /> {msg}
                </div>
              ))}
            </div>
          )}

          {/* Uploading states */}
          {uploadingFiles.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
              {uploadingFiles.map(f => (
                <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: '16px', background: 'var(--bg-card)', padding: '16px', borderRadius: '8px', border: '1px solid var(--border)' }}>
                  <FileText size={24} color="var(--text-muted)" />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '13px', fontWeight: 500 }}>
                      <span>{f.file.name}</span>
                      <span>{f.progress}%</span>
                    </div>
                    <div style={{ height: '6px', background: 'var(--gray-200)', borderRadius: '999px', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${f.progress}%`, background: BRAND.green, transition: 'width 0.15s' }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Verktygsraden: sök + Alla/Mina + statusfilter + månad, allt i
              samma rad (radbryter på smal skärm). Sökningen är parad med
              filtren istället för med en rubrik, eftersom det ÄR ett
              filter — samma sak som statuspillren gör. */}
          <div className={`rc-toolbar${rcFiltersOpen ? ' is-open' : ''}`} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '14px', flexWrap: 'wrap' }}>
            <div className="rc-search" style={{ flex: '1 1 220px' }}>
              <Search size={14} color="var(--text-muted)" style={{ flexShrink: 0 }} />
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={tr('ui.sok_leverantor_konto_eller_belopp')}
                aria-label={tr('ui.sok_bland_kvitton')}
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label={tr('ui.rensa_sokning')} className="rc-search-clear">
                  <X size={13} />
                </button>
              )}
            </div>
            {/* Telefon: månad och vy ligger bakom Filter (index.css, rc-toolbar). */}
            <button type="button" className="rc-tb-toggle" onClick={() => setRcFiltersOpen(v => !v)} aria-expanded={rcFiltersOpen}>
              <SlidersHorizontal size={15} /> {tr('shared.filterBar.filter')}
              {/* Bara månadsfiltret räknas; Lista/Grupperat och Alla/Mina är val av vy (användaren 2026-10-25). */}
              {monthFilter !== 'all' && <span className="lfb-toggle-badge">1</span>}
            </button>

            {showUploaderTabs && (
              <div className="rc-segmented rc-tb-extra">
                {[{ id: 'all', label: tr('ui.alla') }, { id: 'mine', label: tr('ui.mina') }].map(t => (
                  <button
                    key={t.id}
                    onClick={() => setViewTab(t.id)}
                    className={effectiveTab === t.id ? 'active' : ''}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}

            {/* Månadsväljaren: "Alla månader" grupperar kronologiskt
                (September 2026, Augusti 2026, …) — väljer man t.ex. Augusti
                visas ALLA augustikvitton oavsett år, grupperat per år
                istället (kundönskemål: "show all in August ... from all
                years"). */}
            <select
              className="rc-tb-extra"
              value={monthFilter}
              onChange={e => setMonthFilter(e.target.value)}
              aria-label={tr('ui.filtrera_pa_manad')}
              style={{ height: '34px', padding: '0 10px', border: '1px solid var(--border)', borderRadius: '9px', background: 'var(--bg-card)', color: 'var(--text-main)', fontSize: '12.5px', fontWeight: 600, fontFamily: 'inherit', flexShrink: 0 }}
            >
              <option value="all">{tr('ui.alla_manader')}</option>
              {MONTH_NAMES.map(m => <option key={m.v} value={m.v}>{m.label} {tr('ui.alla_ar')}</option>)}
            </select>

            {/* Grupperat (rubriker per månad/år) kontra en enda platt lista
                — oberoende av månadsfiltret ovan. */}
            <div className="rc-segmented rc-tb-extra">
              <button onClick={() => setFlatView(true)} className={flatView ? 'active' : ''}>{tr('ui.lista')}</button>
              <button onClick={() => setFlatView(false)} className={!flatView ? 'active' : ''}>{tr('ui.grupperat')}</button>
            </div>

            {/* Status- och mappchips: en rad som går att svepa på telefon. */}
            <div className="rc-chips">
            {onLinkDocument && unlinkedCount > 0 && (
              <>
                <button
                  type="button"
                  className={`rc-docs-chip${showDocuments ? ' is-active' : ''}`}
                  onClick={() => setShowDocuments(v => !v)}
                  aria-pressed={showDocuments}
                >
                  {tr('docs.chip')}
                  <span className="rc-docs-chip-count">{unlinkedCount}</span>
                </button>
                <span className="rc-toolbar-divider" />
              </>
            )}
            {Object.values(statusCounts).some(c => c > 0) && (
              <>
                {(showUploaderTabs) && <span className="rc-toolbar-divider" />}
                {Object.entries(STATUS_META).map(([key, meta]) => {
                  const count = statusCounts[key] || 0;
                  if (count === 0) return null;
                  const isActive = statusFilter === key;
                  return (
                    <button
                      key={key}
                      onClick={() => { setShowDocuments(false); setStatusFilter(f => f === key ? null : key); }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '5px', padding: '4px 10px',
                        background: meta.bg, border: `1.5px solid ${isActive ? meta.color : 'transparent'}`,
                        borderRadius: '999px', fontSize: '12px', fontWeight: 600,
                        color: meta.color, cursor: 'pointer', fontFamily: 'inherit',
                      }}
                    >
                      {meta.label}
                      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 16, height: 16, padding: '0 4px', borderRadius: '999px', fontSize: '10px', fontWeight: 700, background: 'var(--status-chip-bg)', color: meta.color }}>{count}</span>
                    </button>
                  );
                })}
              </>
            )}

            {/* Mappar — kundens egna, namngivna sätt att dela upp kvittona
                (ersätter den gamla, påtvingade kontokategori-indelningen,
                se kommentaren vid folders ovan). Mappillren syns bara när
                det faktiskt finns en mapp att filtrera på; mapp-knappen är
                alltid synlig men bara EN liten knapp, inte en egen rad —
                den enda platsen som tar plats när ingen mapp finns än. */}
            {folders.length > 0 && <span className="rc-toolbar-divider" />}
            {folders.map(folder => {
              const count = folderCounts.get(folder.id) || 0;
              if (count === 0 && folderFilter !== folder.id) return null;
              const isActive = folderFilter === folder.id;
              return (
                <button
                  key={folder.id}
                  onClick={() => setFolderFilter(f => f === folder.id ? null : folder.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '5px', padding: '4px 10px',
                    background: 'var(--bg-muted)', border: `1.5px solid ${isActive ? 'var(--text-main)' : 'transparent'}`,
                    borderRadius: '999px', fontSize: '12px', fontWeight: 600,
                    color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'inherit',
                  }}
                >
                  {folder.name}
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 16, height: 16, padding: '0 4px', borderRadius: '999px', fontSize: '10px', fontWeight: 700, background: 'var(--status-chip-bg)', color: 'var(--text-secondary)' }}>{count}</span>
                </button>
              );
            })}
            {folders.length > 0 && (folderCounts.get('__unfiled__') || 0) > 0 && (
              <button
                onClick={() => setFolderFilter(f => f === '__unfiled__' ? null : '__unfiled__')}
                style={{
                  display: 'flex', alignItems: 'center', gap: '5px', padding: '4px 10px',
                  background: 'var(--bg-muted)', border: `1.5px solid ${folderFilter === '__unfiled__' ? 'var(--text-main)' : 'transparent'}`,
                  borderRadius: '999px', fontSize: '12px', fontWeight: 600,
                  color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'inherit',
                }}
              >
                {tr('ui.osorterat')}
                <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 16, height: 16, padding: '0 4px', borderRadius: '999px', fontSize: '10px', fontWeight: 700, background: 'var(--status-chip-bg)', color: 'var(--text-secondary)' }}>{folderCounts.get('__unfiled__')}</span>
              </button>
            )}
            {/* Mappar (2026-11-14): de flesta behöver dem inte, så knappen visas bara
                för den som redan har skapat mappar och behöver hantera dem. */}
            {folders.length > 0 && (
            <button
              ref={folderManagerAnchorRef}
              type="button"
              onClick={() => setFolderManagerOpen(v => !v)}
              title={tr('ui.skapa_och_hantera_mappar')}
              style={{
                display: 'flex', alignItems: 'center', gap: '5px', padding: '4px 10px',
                background: folderManagerOpen ? 'var(--bg-muted)' : 'none',
                border: 'none', borderRadius: '999px', fontSize: '12px', fontWeight: 600,
                color: 'var(--text-secondary)', cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              <FolderPlus size={13} /> {folders.length === 0 ? tr('ui.skapa_en_mapp') : tr('ui.mappar')}
            </button>
            )}
            </div>
            <AnchoredDropdown anchorRef={folderManagerAnchorRef} panelRef={folderManagerPanelRef} open={folderManagerOpen} minWidth={230} maxHeight={340}>
              <div style={{ padding: '10px' }}>
                <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '8px' }}>
                  {tr('ui.mappar')}
                </div>
                {folders.length === 0 ? (
                  <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginBottom: '10px', lineHeight: 1.5 }}>
                    {tr('ui.ingen_mapp_an_skapa_en_nedan_och_lagg_kvitton_i')}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginBottom: '10px' }}>
                    {folders.map(folder => (
                      <div key={folder.id} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {editingFolderId === folder.id ? (
                          <input
                            autoFocus
                            value={editingFolderName}
                            onChange={e => setEditingFolderName(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter') { renameFolder(folder.id, editingFolderName); setEditingFolderId(null); }
                              if (e.key === 'Escape') setEditingFolderId(null);
                            }}
                            onBlur={() => { renameFolder(folder.id, editingFolderName); setEditingFolderId(null); }}
                            style={{ flex: 1, padding: '5px 7px', border: '1px solid var(--primary)', borderRadius: '6px', fontSize: '12.5px', fontFamily: 'inherit', background: 'var(--bg-card)', color: 'var(--text-main)' }}
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => { setEditingFolderId(folder.id); setEditingFolderName(folder.name); }}
                            title={tr('ui.byt_namn')}
                            style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left', padding: '5px 7px', border: 'none', background: 'none', borderRadius: '6px', fontSize: '12.5px', color: 'var(--text-main)', cursor: 'pointer', fontFamily: 'inherit' }}
                          >
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{folder.name}</span>
                            <Pencil size={11} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                          </button>
                        )}
                        <button type="button" onClick={() => removeFolder(folder)} aria-label={tr('ui.ta_bort_mappen', { name: folder.name })} title={tr('ui.ta_bort_mapp')} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '5px', display: 'flex', flexShrink: 0 }}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    value={newFolderName}
                    onChange={e => setNewFolderName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') addFolder(); }}
                    placeholder={tr('ui.ny_mapp_t_ex_resor')}
                    style={{ flex: 1, minWidth: 0, padding: '6px 8px', border: '1px solid var(--border)', borderRadius: '6px', fontSize: '12.5px', fontFamily: 'inherit', background: 'var(--bg-card)', color: 'var(--text-main)' }}
                  />
                  <button
                    type="button"
                    onClick={addFolder}
                    disabled={!newFolderName.trim()}
                    style={{ padding: '6px 10px', background: BRAND.green, border: 'none', borderRadius: '6px', color: 'white', fontWeight: 600, fontSize: '12.5px', fontFamily: 'inherit', cursor: newFolderName.trim() ? 'pointer' : 'default', opacity: newFolderName.trim() ? 1 : 0.5, flexShrink: 0 }}
                  >
                    {tr('ui.lagg_till')}
                  </button>
                </div>
              </div>
            </AnchoredDropdown>
          </div>

        </div>
      </ListPageHeader>

      {/* Yttre behållaren har ingen padding så tomt-läget (EmptyReceiptsState)
          sitter flush mot sidhuvudet och sidomenyn, precis som Kontakter/Offerter/
          Bokföring (facit). När kvitton finns har listan sin egen padding. */}
      <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
        {/* Underlag att koppla är en egen sektion (etiketten Att koppla i
            verktygsraden), inte ett kort ovanför kvittona. */}
        {onLinkDocument && showDocuments && unlinkedCount > 0 && (
          <div className="rc-docs-slot">
            <DocumentsToLink
              documents={documents}
              verifications={verifications}
              onLink={onLinkDocument}
              onReadAsReceipt={readDocumentAsReceipt}
              onDelete={(id) => onDeleteDocument?.(id)}
            />
          </div>
        )}
        {showDocuments && unlinkedCount > 0 ? null : receiptsList.length === 0 ? (
          <EmptyReceiptsState
            isFilteredEmpty={q || allReceipts.length > 0}
            text={
              q ? tr('ui.inga_kvitton_matchar', { v0: query.trim() })
                : allReceipts.length > 0 ? tr('ui.inga_kvitton_matchar_det_har_filtret')
                  : undefined
            }
          />
        ) : (
          <div style={{ padding: '10px 14px 20px' }}>
            {(() => {
              // Gruppera per månad — men bara när listan faktiskt SPÄNNER över
              // fler än en, annars är en ensam "September 2026"-rubrik bara
              // brus ovanför tre kvitton från samma månad. En riktigt lång
              // lista (flera år av kvitton) är exakt där en sån rubrik hjälper
              // mest: man skannar efter månaden, inte efter en enskild rad.
              // Är ett specifikt kalendermånadsfilter aktivt (t.ex. Augusti)
              // grupperas det som återstår per ÅR istället — månaden är redan
              // bestämd, det som skiljer raderna åt är vilket år de är från.
              const groupByYear = monthFilter !== 'all';
              const groups = new Map();
              receiptsList.forEach(r => {
                const key = groupByYear ? ((r.date || '').slice(0, 4) || tr('ui.okant')) : ((r.date || '').slice(0, 7) || tr('ui.okant'));
                if (!groups.has(key)) groups.set(key, []);
                groups.get(key).push(r);
              });
              // "Lista"-läget (flatView) slår alltid av rubrikerna, oavsett hur
              // många grupper det annars hade blivit — allt ligger under
              // varandra i en enda lista.
              const showGroups = !flatView && groups.size > 1;
              const sections = showGroups ? [...groups.entries()] : [[null, receiptsList]];
              const groupLabel = (key) => key === 'okänt' ? tr('ui.utan_datum') : (groupByYear ? key : formatMonthLabel(key));
              // Rubrikerna räknar hela månaden, raderna slutar vid shownCount.
              let budget = shownCount;
              const visibleSections = [];
              for (const [monthKey, items] of sections) {
                if (budget <= 0) break;
                visibleSections.push([monthKey, items, items.slice(0, budget)]);
                budget -= items.length;
              }
              const left = receiptsList.length - shownCount;

              return (<>{visibleSections.map(([monthKey, items, rows], i) => (
                <div key={monthKey || 'flat'}>
                  {monthKey && (
                    <div className={`rc-month-head${i === 0 ? ' rc-month-head--first' : ''}`}>
                      <span>{groupLabel(monthKey)}</span>
                      <span className="rc-month-total">
                        {items.length} {items.length === 1 ? tr('ui.kvitto_2') : tr('ui.kvitton_2')} · {formatSEK(items.reduce((s, r) => s + (r.amount || 0), 0))}
                      </span>
                    </div>
                  )}
                  <div className="rc-group" style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: showGroups ? '16px' : 0 }}>
                    {rows.map(r => {
                      const status = getReceiptStatus(r, verIndex);
                      const categoryName = accountNames.get(r.costAccount);
                      const folderName = r.folderId ? folders.find(f => f.id === r.folderId)?.name : null;
                      // Vem som laddade upp är bara intressant när det finns fler
                      // än en person att skilja på (samma resonemang som ovan).
                      const uploaderName = showUploaderTabs && effectiveTab === 'all' ? displayUploaderName(r.uploadedBy) : null;
                      return (
                        <div
                          key={r.id}
                          data-receipt-id={r.id}
                          onClick={() => setDetailReceiptId(r.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDetailReceiptId(r.id); } }}
                          className="rc-row"
                        >
                          <ReceiptThumb receipt={r} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: '13.5px', fontWeight: 500, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.supplier || r.description || tr('ui.namnlost_kvitto')}</div>
                            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{formatDate(r.date)}{categoryName ? ` · ${categoryName}` : ''}{folderName ? ` · ${folderName}` : ''}</div>
                            {uploaderName && <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '1px' }}>{tr('ui.uppladdat_av')} {uploaderName}</div>}
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div style={{ fontSize: '13.5px', fontWeight: 500, color: 'var(--text-main)' }}>{formatSEK(r.amount)}</div>
                            {r.foreignCurrency && <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>{amountToInput(r.foreignCurrency.amount)} {r.foreignCurrency.code}</div>}
                            {status === 'reversed' ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', justifyContent: 'flex-end', fontSize: '11.5px', color: BRAND.grayText, fontWeight: 600, marginTop: '2px' }}>
                                <RotateCcw size={12} /> {tr('ui.rattad')}
                              </div>
                            ) : status === 'booked' ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', justifyContent: 'flex-end', fontSize: '11.5px', color: BRAND.greenDark, fontWeight: 600, marginTop: '2px' }}>
                                <CheckCircle2 size={12} /> {tr('ui.bokford')}
                              </div>
                            ) : status === 'pending' ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', justifyContent: 'flex-end', fontSize: '11.5px', color: BRAND.grayText, fontWeight: 600, marginTop: '2px' }}>
                                <Clock size={12} /> {tr('ui.pagaende')}
                              </div>
                            ) : fixingId === r.id ? (
                              <div onClick={e => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                                <div style={{ width: 180 }}>
                                  <AccountSearch value={fixAccount} onChange={setFixAccount} accounts={accounts} placeholder={tr('ui.valj_konto')} />
                                </div>
                                <button onClick={() => applyFix(r.id)} style={{ padding: '5px 10px', background: BRAND.green, color: 'white', border: 'none', borderRadius: '6px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>{tr('ui.spara')}</button>
                              </div>
                            ) : (
                              <button
                                onClick={e => { e.stopPropagation(); setFixingId(r.id); setFixAccount(''); }}
                                title={tr('ui.kunde_inte_bokforas_automatiskt_konto_saknas')}
                                style={{ display: 'flex', alignItems: 'center', gap: '4px', justifyContent: 'flex-end', background: 'none', border: 'none', color: BRAND.amberText, fontSize: '11.5px', fontWeight: 600, cursor: 'pointer', padding: 0, marginLeft: 'auto', marginTop: '2px' }}
                              >
                                <AlertCircle size={12} /> {tr('ui.granska')}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              {left > 0 && (
                <div style={{ display: 'flex', justifyContent: 'center', paddingTop: '6px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setShownCount(c => c + RECEIPTS_PAGE)}>
                    {tr('ui.visa_fler_kvitton', { n: Math.min(RECEIPTS_PAGE, left), left })}
                  </button>
                </div>
              )}
              </>);
            })()}
          </div>
        )}
      </div>

      {detailReceipt && (
        <ReceiptDetailModal
          vatExempt={isVatExempt(company)}
          ownCompany={company}
          key={detailReceipt.id}
          receipt={detailReceipt}
          accounts={accounts}
          projects={projects}
          folders={folders}
          allReceipts={allReceipts}
          verifications={verifications}
          status={getReceiptStatus(detailReceipt, verIndex)}
          onSave={(id, values) => onSaveReceiptDetails?.(id, values)}
          onSaveOcrDraft={(id, draft) => onSaveOcrDraft?.(id, draft)}
          onDelete={(id) => onDeleteExpense?.(id)}
          onReverse={(id) => onReverseExpense?.(id)}
          onClose={() => setDetailReceiptId(null)}
        />
      )}
    </div>
  );
}
