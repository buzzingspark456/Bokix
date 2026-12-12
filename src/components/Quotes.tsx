import React, { useState, useRef, useEffect } from 'react';
import { isVatExempt } from '../utils/vatRegistration';
import { NavQuotesIcon, Plus, FileText, Check, X, Download, Trash2, Send, Eye, ZoomIn, ZoomOut, Paperclip, Search, ChevronDown, ChevronRight, Printer, Pencil, Copy, CheckCircle2, XCircle, RotateCcw, ClipboardList } from './icons';
import PaperFit from './shared/PaperFit';
import ArticleCombobox from './shared/ArticleCombobox';
import DocSplit from './shared/DocSplit';
import InvoiceDocument, { DEFAULT_INVOICE_TEMPLATE, INVOICE_TEMPLATES } from './InvoiceDocument';
import { uploadTempMailFile, deleteTempMailFile } from '../utils/fileUpload';
import { exportInvoicePdf, getInvoicePdfBase64, printInvoicePdf } from '../utils/exportInvoicePdf';
import { sendInvoiceEmail } from '../emailApi';
import { BRAND } from '../utils/brandColors';
import ListPageHeader, { ListFilterBar, listSearchInputStyle } from './shared/ListPageHeader';
import { STRONG_PAID, STRONG_UNPAID, STRONG_OVERDUE, STRONG_DRAFT } from './shared/invoiceStatusStyle';
import RowActionMenu from './shared/RowActionMenu';
import ListTable from './shared/ListTable';
import ListSettings, { useListPrefs } from './shared/ListSettings';
import { isAdminPreview } from '../utils/adminPreview';
import { downloadCsv } from '../utils/csvRegister';
import { confirmDialog } from './shared/ConfirmDialog';
import { showUndo, restoreAt } from './shared/undoToast';
import { useMobileForm, MobileFormBar } from './shared/MobileForm';
import { t } from '../i18n';
import { numberFormat, dateTimeFormat } from '../utils/intlCache';
import { sendableEmail } from '../utils/validators';
import { getNextQuoteNumber } from '../utils/quoteNumbering';
import type { User } from '@supabase/supabase-js';
import type { Article, CompanySettings, Contact, Invoice, InvoiceRow, Saved } from '../types/domain';
import type { RowAction } from './shared/RowActionMenu';
import type { ListColumn } from './shared/ListTable';

/** En rad i offertformuläret: priset och momsen som de skrivs. */
type QuoteFormRow = { description: string; price: number | string; qty: number | string; unit: string; vat: number | string; discount: number | string; deduction: string; articleId?: string; articleNumber?: string };
/** En bilaga i mejlet: en vald fil (file) eller en äldre sparad (url). */
type MailAttachment = { id: string; name: string; size?: number; type?: string; url?: string; file?: File; uploading?: boolean; error?: string };
/** Mallvalet som fryses när offerten sparas första gången. */
type TemplateSnapshot = { templateId: string; accentColor: string; logoUrl: string; logoSize: string; logoPosition: string; logoPlate: boolean; showCompanyName: boolean; footerText: string };
/** En sparad offert (company.quotes). */
export interface Quote extends Saved<Invoice> {
  customerContactPerson?: string; emailMessage?: string; emailAttachments?: MailAttachment[];
  paymentTermsDays?: number | string; lateInterestPercent?: number; invoiceTemplateSnapshot?: TemplateSnapshot;
  acceptedAt?: string; rejectedAt?: string; invoiceId?: string; invoicedAt?: string; emailLog?: unknown;
  rows?: Array<InvoiceRow & { deduction?: string; articleId?: string }>;
}
type QuoteData = Partial<Quote>;
type QuoteProject = { id: string; name: string; [key: string]: unknown };
type GlobalAction = { type?: string; payload?: { id?: string; [key: string]: unknown } } | null;

const fmtSEK = (val: number | null | undefined) => numberFormat('sv-SE', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(val || 0);
const fmtDateSv = (d: string | undefined) => { if (!d) return ''; try { return dateTimeFormat('sv-SE').format(new Date(d)); } catch { return d; } };
const escapeHtml = (s: unknown) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const emptyRow = (vat: number | string = 25): QuoteFormRow => ({ description: '', price: '', qty: 1, unit: 'st', vat, discount: 0, deduction: 'none' });
// Momssats ur en rad. Bugkritiskt: tidigare "Number(r.vat) || 25", som gjorde
// en momsfri rad (0 %) till 25 %.
const rowVatRate = (vat: unknown) => (vat === '' || vat == null || !Number.isFinite(Number(vat)) ? 25 : Number(vat));

// Sida 40: Enhet-dropdown på offertrader — vanligast förekommande enheter i
// svensk fakturering/offerering, "st" som förval.
const ROW_UNITS = ['st', 'tim', 'kr', 'm', 'm²', 'kg', 'dag'];
const VAT_RATES = [25, 12, 6, 0];
const DEDUCTION_OPTIONS = [
  { value: 'none', label: t('ui.inget_avdrag') },
  { value: 'rot', label: 'ROT' },
  { value: 'rut', label: 'RUT' },
  { value: 'green', label: t('ui.gront_avdrag') },
];

// Bilagor i mejlet (Sida 40) — samma godkända filtyper som redan etablerat
// för uppladdning i appen (Expenses.jsx: kvitton). Filerna ligger i webbläsaren
// tills man trycker Skicka. Då laddas de upp tillfälligt, eftersom Vercel bara tar
// 4,5 MB per anrop, och servern raderar dem direkt efter utskicket
// (api/email/_attachments.js). De sparas aldrig på offerten. Äldre offerter kan
// ha sparade filer (`url`), de går fortsatt med som länkar.
const ATTACHMENT_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
const ATTACHMENT_ACCEPT_ATTR = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';
const MAX_ATTACHMENTS_TOTAL_MB = 15;

// Standardpunkter för "Övriga villkor" — vanlig branschsed på en offert
// (ansvarsbegränsning, giltighetstid, vad som ingår). Bara ett startförslag,
// fritt att redigera eller radera per offert.
const DEFAULT_OTHER_TERMS = [
  'Offerten gäller i 30 dagar',
  'Ändringar utöver offert kan påverka priset',
  'Endast arbete enligt offert ingår',
  'Ansvarsbegränsning: Ansvar begränsas till offertens totala belopp.',
].join('\n');


/** "Förfallen" är inget en människa sätter — den räknas fram (skickad men
 * giltighetstiden har passerat) precis som förfallna fakturor i
 * Invoices.jsx, istället för att stå kvar som "Skickad" för evigt. */
const getDisplayStatus = (q: { status?: string; dueDate?: string }) => {
  if (q.status === 'sent' && q.dueDate && new Date(q.dueDate) < new Date()) return 'expired';
  return q.status || 'draft';
};

// Radernas bakgrund i listan, som kundfakturorna: grön för accepterad och
// fakturerad, gul för väntar på svar, röd för avvisad och utgången.
const QUOTE_ROW_BG: Record<string, string> = {
  accepted: 'var(--row-paid-bg)', invoiced: 'var(--status-green-bg)',
  sent: 'var(--row-unpaid-bg)', expired: 'var(--row-overdue-bg)', rejected: 'var(--status-red-bg)',
  draft: 'var(--bg-muted)',
};

const getStatusStyle = (status: string) => {
  // Samma toner som filterraden och kundfakturorna (2026-11-20).
  switch (status) {
    case 'accepted': return { bg: STRONG_PAID.bg, color: STRONG_PAID.text, label: t('ui.accepterad') };
    case 'invoiced': return { bg: 'var(--status-green-bg)', color: 'var(--status-green-text)', label: t('ui.offert_fakturerad') };
    case 'sent': return { bg: STRONG_UNPAID.bg, color: STRONG_UNPAID.text, label: t('ui.q_filter_vantar') };
    case 'rejected': return { bg: 'var(--status-red-bg)', color: 'var(--status-red-text)', label: t('ui.avvisad') };
    case 'expired': return { bg: STRONG_OVERDUE.bg, color: STRONG_OVERDUE.text, label: t('ui.q_filter_utgangen') };
    default: return { bg: STRONG_DRAFT.bg, color: STRONG_DRAFT.text, label: t('ui.utkast') };
  }
};

const buttonStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px',
  background: 'var(--accent)', border: 'none', borderRadius: '9px', fontSize: '13px',
  fontWeight: 600, cursor: 'pointer', color: 'white', transition: 'all 0.15s'
};

const outlineBtnStyle: React.CSSProperties = {
  ...buttonStyle, background: 'var(--bg-card)', border: '1px solid var(--border)', color: 'var(--text-main)'
};

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '9px 12px', border: '1px solid var(--border)', borderRadius: '9px',
  fontSize: '14px', color: 'var(--text-main)', background: 'var(--bg-card)', outline: 'none',
  transition: 'all 0.15s', fontFamily: 'inherit', boxSizing: 'border-box'
};

const toolbarBtnStyle = (active: boolean): React.CSSProperties => ({
  display: 'flex', alignItems: 'center', gap: '7px', padding: '10px 16px',
  background: active ? 'var(--status-blue-bg)' : 'var(--bg-card)', border: `1px solid ${active ? 'var(--status-blue-bg)' : 'var(--border)'}`,
  borderRadius: '9px', fontSize: '13.5px', fontWeight: 600, color: active ? 'var(--status-blue-text)' : 'var(--text-main)',
  cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0, transition: 'all 0.15s',
});

/**
 * Offertens redigerare — EGEN SIDA (ersätter hela listvyn, precis som
 * InvoiceForm i Invoices.jsx), inte en modal längre. Den gamla modalen hade
 * en liten sidopanel-förhandsvisning (360px, `transform: scale(0.88)`) som
 * i praktiken tvingade .a4-paper — normalt ~794px bred med 18mm padding —
 * ner till en absurt smal yta. Resultatet var en hopklämd tumnagel där text
 * radbröts konstigt, exakt samma symptom Invoices.jsx redan dokumenterat
 * löste för fakturor (se `.a4-document-preview`-kommentaren där): byt en
 * evigt-för-liten inline-tumnagel mot en riktig, full A4-bred, zoombar
 * förhandsgranskning som öppnas på begäran. Samma lösning återanvänds här
 * rakt av — samma CSS-klass, samma mönster, samma mobilanpassning.
 */
function QuoteEditor({ activeCompanyId, quote, quotes, contacts, projects = [], company, user, articles = [], articleSearch = false, onSave, onClose, onConvert, onMakeOrder = null, onOpenOrder = null, onOpenInvoice, onSyncBeforeServerCall, onPersist }: {
  activeCompanyId?: string | null; quote: Quote | null | undefined; quotes: Quote[]; contacts: Saved<Contact>[]; projects?: QuoteProject[];
  company: CompanySettings | null | undefined; user?: User | null; articles?: Article[]; articleSearch?: boolean;
  onSave: (data: QuoteData) => void; onClose: () => void; onConvert: ((e: React.MouseEvent | null, latest?: QuoteData | null) => void) | null;
  onMakeOrder?: ((e: React.MouseEvent | null, latest?: QuoteData | null) => void) | null; onOpenOrder?: (() => void) | null;
  onOpenInvoice: (invoiceId: string) => void; onSyncBeforeServerCall?: () => unknown; onPersist?: ((data: QuoteData) => void) | null;
}) {
  useMobileForm();
  const [customerId, setCustomerId] = useState(quote?.customerId || '');
  const [customerName, setCustomerName] = useState(quote?.customerName || '');
  const [date, setDate] = useState(quote?.date || new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(() => {
    if (quote?.dueDate) return quote.dueDate;
    const d = new Date(); d.setDate(d.getDate() + 30);
    return d.toISOString().split('T')[0];
  });
  // Inte momsregistrerat: offerten har ingen moms (se utils/vatRegistration.js).
  const vatExempt = isVatExempt(company);
  const [rows, setRows] = useState<QuoteFormRow[]>(() => (quote?.rows && quote.rows.length > 0)
    ? quote.rows.map(r => ({
        description: r.description || '', price: r.unitPrice ?? '', qty: r.qty ?? 1, unit: r.unit || 'st',
        vat: r.vatRate ?? 25, discount: r.discount ?? 0, deduction: r.deduction || 'none',
        ...(r.articleNumber ? { articleId: r.articleId || '', articleNumber: r.articleNumber } : {}),
      }))
    : [emptyRow(vatExempt ? 0 : 25)]);
  const [status, setStatus] = useState(quote?.status || 'draft');
  const [currency, setCurrency] = useState(quote?.currency || 'SEK');
  // Engångskund — en offert till någon som inte (ännu) är en sparad kund,
  // utan att tvinga fram ett kundkort först. Startläget speglar vad offerten
  // redan har: en sparad offert med kundId var uppenbarligen kopplad till en
  // riktig kund, en ny offert utan kontakter alls kan bara vara engångskund.
  const [isOneTimeCustomer, setIsOneTimeCustomer] = useState(!quote?.customerId);
  // Kundens uppgifter som EGNA fält på offerten (inte bara en referens till
  // kundkortet) — dels för engångskunder som saknar kort, dels för att en
  // enskild offert ska kunna avvika från kundkortet (t.ex. en tillfällig
  // leveransadress) utan att det ändrar kundens sparade uppgifter. Fylls i
  // automatiskt från kundkortet när en sparad kund väljs (se useEffect
  // nedan), men rörs inte igen efter det — samma "fyll i en gång, sluta
  // sedan lägga sig i" som emailToInput redan gör.
  const [customerEmail, setCustomerEmail] = useState(quote?.customerEmail || '');
  const [customerAddress, setCustomerAddress] = useState(quote?.customerAddress || '');
  const [customerOrgNr, setCustomerOrgNr] = useState(quote?.customerOrgNr || '');
  const [customerContactPerson, setCustomerContactPerson] = useState(quote?.customerContactPerson || '');
  // Rent intern metadata — visas aldrig på själva dokumentet, bara i
  // formuläret. Samma princip som Vår referens/Er referens i Invoices.jsx
  // (InvoiceForm), som inte heller trycks på fakturan.
  // Referens/Projekt (Sida 40) är nu en KOPPLING mot det riktiga
  // projektregistret (Sida 16, Projects.jsx) istället för fri text.
  // `projectRef` (gammal fritext) läses ändå kvar en sista gång som
  // fallback-visning för offerter sparade innan kopplingen fanns.
  const [projectId, setProjectId] = useState(quote?.projectId || '');
  const legacyProjectRef = !quote?.projectId ? (quote?.projectRef || '') : '';
  const [ourRef, setOurRef] = useState(quote?.ourRef || '');
  // Meddelande i mejlet (Sida 40) — eget fält, medvetet skilt från PDF:en.
  const [emailMessage, setEmailMessage] = useState(quote?.emailMessage || '');
  // Bilagor i mejlet (Sida 40) — se konstanterna ovan för varför de laddas
  // upp till lagring och skickas som länkar istället för riktiga
  // MIME-bilagor. Varje post: { id, name, size, type, url, uploading, error }.
  const [attachments, setAttachments] = useState<MailAttachment[]>(() => (quote?.emailAttachments || []).map(a => ({ ...a, uploading: false, error: '' })));
  const [attachmentsError, setAttachmentsError] = useState('');
  const attachmentsFileInputRef = useRef<HTMLInputElement>(null);
  // Konsumentverkets/juridiskt förväntade offertinnehåll (leveranstid,
  // leverans- och betalningsvillkor) — skilt från Bankgiro/IBAN, som
  // medvetet UTELÄMNAS från offerten (se InvoiceDocument.jsx: en offert är
  // inget betalningskrav). Det här är bara VILLKOREN som skulle gälla om
  // kunden accepterar, inte en uppmaning att betala nu.
  // Leveransvillkor/Utförande (Sida 40) — fyra strukturerade fält istället
  // för ett enda fritextfält, så en offert faktiskt anger VAR och NÄR
  // arbetet utförs, inte bara en lös mening om leveranstid.
  const [workStartDate, setWorkStartDate] = useState(quote?.workStartDate || '');
  const [workEndDate, setWorkEndDate] = useState(quote?.workEndDate || '');
  const [workLocation, setWorkLocation] = useState(quote?.workLocation || '');
  const [deliveryDescription, setDeliveryDescription] = useState(quote?.deliveryDescription ?? quote?.deliveryTerms ?? '');
  // Betalningsvillkor (Sida 40) — betalningstid som ett RIKTIGT antal dagar
  // (förval 30, samma standard som Sida 5) istället för en fri textsträng,
  // och dröjsmålsränta som ett rent procenttal. Formaterade till läsbara
  // strängar för InvoiceDocument (`terms`/`lateInterest`) vid spara/förhandsgranska.
  const [paymentTermsDays, setPaymentTermsDays] = useState(quote?.paymentTermsDays ?? company?.paymentTermsDays ?? 30);
  const [lateInterestPercent] = useState(quote?.lateInterestPercent ?? 10);
  // Vad som inte ingår (Sida 40) — valfritt, skilt från "Övriga villkor"
  // (som är generella juridiska standardpunkter, inte projektspecifika
  // avgränsningar).
  const [notIncluded, setNotIncluded] = useState(quote?.notIncluded || '');
  // Fri text, en rad per punkt — renderas som punktlista på dokumentet
  // (InvoiceDocument.jsx: otherTerms.split('\n')). `??` (inte `||`) så att
  // ett medvetet tomt fält (användaren har raderat all text) inte tyst
  // återställs till standardtexten igen.
  // Ny offert: tomt (2026-11-20, grundaren). Standardvillkoren läggs till med
  // en knapp. Äldre offerter utan fältet behåller texten de skickades med.
  const [otherTerms, setOtherTerms] = useState(() => {
    // Utkast: tomt om inget eget skrivits (standardtexten räknas inte). En
    // skickad offert behåller texten den skickades med.
    if (!quote) return '';
    const draft = !quote.status || quote.status === 'draft';
    if (draft && (quote.otherTerms == null || quote.otherTerms === DEFAULT_OTHER_TERMS)) return '';
    return quote.otherTerms ?? DEFAULT_OTHER_TERMS;
  });

  // Kundfeedback: "så mycket grejer, gör det enklare" — de sex sektionerna
  // nedan (mejlmeddelande, bilagor, ej ingår, betalningsvillkor,
  // leveransvillkor, övriga villkor) är alla VALFRIA och gjorde en NY offert
  // till en skrämmande lång sida direkt. Fällda som förval för en ny offert;
  // öppnas automatiskt om en sparad offert redan har något ifyllt i dem, så
  // att redigering aldrig gömmer data som faktiskt finns.
  const [detailsOpen, setDetailsOpen] = useState(() => !!(
    quote?.emailMessage || (quote?.emailAttachments || []).length > 0 || quote?.notIncluded ||
    quote?.workStartDate || quote?.workEndDate || quote?.workLocation || quote?.deliveryDescription ||
    (quote?.paymentTermsDays != null && Number(quote.paymentTermsDays) !== Number(company?.paymentTermsDays ?? 30)) ||
    (quote?.otherTerms != null && quote.otherTerms !== DEFAULT_OTHER_TERMS && quote.otherTerms !== '')
  ));

  // Mallval/accentfärg fryses vid FÖRSTA sparningen (samma regel som
  // fakturor) — men går nu, till skillnad från tidigare, att faktiskt ändra
  // innan dess via förhandsgranskningens mallväljare istället för att bara
  // tyst ärva vad som råkar stå under Inställningar just nu.
  const [templateSnapshot, setTemplateSnapshot] = useState<TemplateSnapshot>(() => quote?.invoiceTemplateSnapshot || {
    templateId: company?.invoiceTemplateId || DEFAULT_INVOICE_TEMPLATE,
    accentColor: company?.invoiceAccentColor || '',
    logoUrl: company?.logoUrl || '',
    logoSize: company?.invoiceLogoSize || 'medium',
    logoPosition: company?.invoiceLogoPosition || '',
    logoPlate: company?.invoiceLogoPlate !== false,
    showCompanyName: company?.invoiceShowCompanyName ?? false,
    footerText: company?.invoiceFooterText || '',
  });

  const [showPreview, setShowPreview] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(1);
  useEffect(() => { if (showPreview) setPreviewZoom(1); }, [showPreview]);

  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [printBusy, setPrintBusy] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailSent, setEmailSent] = useState(false);
  const [emailToInput, setEmailToInput] = useState(quote?.customerEmail || '');
  // Skicka via e-post öppnar en ruta (2026-11-20), som fakturorna.
  const [showCompose, setShowCompose] = useState(false);
  const [emailSubject, setEmailSubject] = useState('');

  const previewRef = useRef<HTMLDivElement>(null);
  // Osynlig, alltid monterad kopia med fast 794px-bredd — PDF/mejl fångar
  // ALLTID denna, aldrig den synliga (ev. zoomade) förhandsgranskningen. Se
  // samma resonemang i Invoices.jsx (InvoiceForm) för varför.
  const captureRef = useRef<HTMLDivElement>(null);

  // Den valda kontaktens namn (om någon), annars engångskundens fritextnamn
  // — men allt annat (e-post/adress/org.nr/kontaktperson) kommer alltid från
  // fälten ovan, inte direkt från kontaktposten, så en override på DEN HÄR
  // offerten aldrig råkar skriva över kundkortet eller tvärtom.
  const selectedContact = contacts.find(c => c.id === customerId);
  const customer = {
    name: selectedContact?.name || customerName,
    email: customerEmail,
    address: customerAddress,
    orgNr: customerOrgNr,
    contactPerson: customerContactPerson,
  };
  // Fyller i alla fyra fälten (+ mejlmottagaren) från kundkortet varje gång
  // en annan sparad kund väljs — men rör dem inte igen efter det, så en
  // manuell ändring för just den här offerten inte tyst skrivs över.
  useEffect(() => {
    if (!selectedContact) return;
    setEmailToInput(selectedContact.email || '');
    setCustomerEmail(selectedContact.email || '');
    setCustomerAddress(selectedContact.address || '');
    setCustomerOrgNr(selectedContact.orgNr || '');
    setCustomerContactPerson(selectedContact.contactPerson || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  const previewNumber = quote?.invoiceNumber || getNextQuoteNumber(quotes);
  const previewRows = rows.map(r => ({
    ...(r.articleNumber ? { articleId: r.articleId || '', articleNumber: r.articleNumber } : {}),
    description: r.description, qty: Number(r.qty) || 1, unit: r.unit || 'st', unitPrice: Number(r.price) || 0,
    vatRate: vatExempt ? 0 : rowVatRate(r.vat), discount: Number(r.discount) || 0, deduction: r.deduction && r.deduction !== 'none' ? r.deduction : undefined,
  }));
  const totals = previewRows.reduce((acc, r) => {
    const net = r.qty * r.unitPrice * (1 - (r.discount || 0) / 100);
    return { net: acc.net + net, vat: acc.vat + net * (r.vatRate / 100), total: acc.total + net * (1 + r.vatRate / 100) };
  }, { net: 0, vat: 0, total: 0 });
  // Momsen bryts ner per momssats (rader kan blanda 25/12/6/0%) istället för
  // att alltid rubriceras "Moms 25%" — annars blir sammanställningen
  // missvisande så fort en enda rad använder en annan sats.
  const vatBreakdown = Object.entries(previewRows.reduce((acc: Record<number, number>, r) => {
    const net = r.qty * r.unitPrice * (1 - (r.discount || 0) / 100);
    if (!net) return acc;
    acc[r.vatRate] = (acc[r.vatRate] || 0) + net * (r.vatRate / 100);
    return acc;
  }, {})).sort((a, b) => Number(b[0]) - Number(a[0]));

  const addRow = () => setRows(r => [...r, emptyRow(vatExempt ? 0 : 25)]);
  const removeRow = (i: number) => setRows(r => r.filter((_, idx) => idx !== i));
  const updateRow = (i: number, field: string, val: unknown) => setRows(r => r.map((row, idx) => idx === i ? { ...row, [field]: val } : row));

  // Produktregistret (Articles.jsx, samma `articles` som Invoices.jsx redan
  // använder) — offertraderna har inget eget articleNumber-fält (annan
  // radform än fakturans, se emptyRow() ovan), så matchningen sker på
  // BESKRIVNING istället för artikelnr. Väljs en exakt träff (blur = klart
  // att skriva, samma "aldrig mitt i inmatningen"-princip som InvoiceForm)
  // fylls pris/moms i automatiskt.
  const findArticleByDescription = (text: string) => {
    const key = (text || '').trim().toLowerCase();
    if (!key) return null;
    return articles.find(a => (a.description || '').trim().toLowerCase() === key) || null;
  };
  const applyArticleToRow = (i: number, article: Article) => {
    setRows(r => r.map((row, idx) => idx === i ? {
      ...row,
      description: article.description || row.description,
      // Artikeln följer med (2026-11-24), så att order och faktura vet vilken
      // vara raden gäller även när två artiklar har samma benämning.
      ...(articleSearch ? { articleId: article.id || '', articleNumber: article.articleNumber || '' } : {}),
      price: article.unitPrice ?? row.price,
      vat: vatExempt ? 0 : (article.vatRate ?? row.vat),
      unit: article.unit ? (article.unit === 'h' ? 'tim' : article.unit) : row.unit,
    } : row));
  };

  // Formaterade strängar för InvoiceDocument — samma generiska `terms`/
  // `lateInterest`-fält som fakturans mall redan läser, byggda av de
  // strukturerade formulärfälten istället för att formuläret matar in
  // färdig text direkt.
  const formattedTerms = t('ui.dagar_netto', { v0: paymentTermsDays || 0 });
  const formattedLateInterest = t('ui.enligt_rantelagen', { v0: lateInterestPercent || 0 });

  // Delas av "Spara offert"-knappen och auto-spara-vid-utskick nedan
  // (handleSendEmail) — samma fält, bara olika `status`-override.
  const buildSaveData = (overrides: QuoteData = {}): QuoteData => ({
    customerId: isOneTimeCustomer ? '' : customerId,
    customerName: customer?.name || customerName, date, dueDate: dueDate || '',
    customerEmail, customerAddress, customerOrgNr, customerContactPerson,
    projectId, ourRef, emailMessage,
    emailAttachments: attachments.filter(a => a.url && !a.error).map(({ id, name, size, type, url }) => ({ id, name, size, type, url })),
    rows: previewRows, status, invoiceTemplateSnapshot: templateSnapshot,
    workStartDate, workEndDate, workLocation, deliveryDescription,
    paymentTermsDays: Number(paymentTermsDays) || 0, lateInterestPercent: Number(lateInterestPercent) || 0,
    terms: formattedTerms, lateInterest: formattedLateInterest,
    notIncluded, otherTerms, currency,
    ...overrides,
  });

  // Status sparas direkt (2026-11-20). Tidigare ändrades den bara på skärmen
  // och försvann om man inte tryckte Spara.
  const changeStatus = (next: string) => {
    setStatus(next);
    const stamp = new Date().toISOString().slice(0, 10);
    const extra = next === 'accepted' ? { acceptedAt: stamp } : next === 'rejected' ? { rejectedAt: stamp } : {};
    if (quote && onPersist) onPersist(buildSaveData({ status: next, ...extra }));
  };
  const defaultQuoteMessage = () => t('ui.offert_mejl_standard', { nr: previewNumber, amount: `${fmtSEK(totals.total)} ${currency}`, date: fmtDateSv(dueDate) });
  const openCompose = () => {
    setEmailError(''); setEmailSent(false);
    if (!emailToInput.trim()) setEmailToInput(customerEmail || customer?.email || '');
    setEmailSubject(`Offert ${previewNumber} från ${(company?.invoiceDisplayName || company?.name) || 'oss'}`);
    if (!emailMessage.trim()) setEmailMessage(defaultQuoteMessage());
    setShowCompose(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(buildSaveData());
  };

  const handlePrint = async () => {
    setPrintBusy(true); setPdfError('');
    try {
      await printInvoicePdf(captureRef.current);
    } catch (err) {
      console.error(err);
      setPdfError(t('ui.kunde_inte_skapa_pdf_forsok_igen'));
    } finally {
      setPrintBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    setPdfBusy(true); setPdfError('');
    try {
      await exportInvoicePdf(captureRef.current, `offert-${previewNumber}.pdf`);
    } catch (err) {
      console.error(err);
      setPdfError(t('ui.kunde_inte_skapa_pdf_forsok_igen'));
    } finally {
      setPdfBusy(false);
    }
  };

  // Samma delade backend-rutt som fakturor (se Quotes.jsx-historiken) — den
  // bryr sig aldrig om vilket dokument som skickas.
  const handleSendEmail = async () => {
    const to = emailToInput.trim();
    if (!to) { setEmailError(t('ui.ange_en_mottagaradress')); return; }
    if (!sendableEmail(to)) { setEmailError(t('ui.det_dar_ser_inte_ut_som_en_giltig_e_postadress')); return; }
    setEmailBusy(true); setEmailError(''); setEmailSent(false);
    let tempAttachments: Array<{ filename: string; path: string }> = [];
    try {
      const attachmentBase64 = await getInvoicePdfBase64(captureRef.current);
      // Meddelande i mejlet (Sida 40) ersätter standardstycket när
      // användaren skrivit något eget — annars samma standardtext som
      // tidigare, så ett tomt fält inte gör mejlet konstigt kort.
      const messageHtml = emailMessage.trim()
        ? `<p>${escapeHtml(emailMessage).replace(/\n/g, '<br/>')}</p>`
        : `<p>Bifogat finner du offert <strong>${previewNumber}</strong> på <strong>${fmtSEK(totals.total)} ${currency}</strong>, giltig till ${fmtDateSv(dueDate)}.</p>`;
      // Egna filer går med som riktiga bilagor och raderas direkt efter
      // utskicket. Bara äldre offerter har sparade filer, de skickas som länkar.
      const readyAttachments = attachments.filter(a => a.url && !a.error);
      const pendingFiles = attachments.filter(a => a.file);
      tempAttachments = await Promise.all(pendingFiles.map(async a => ({ filename: a.name, path: await uploadTempMailFile(user!.id, a.file!) })));
      const attachmentsHtml = readyAttachments.length > 0
        ? `<p>Bilagor:</p><ul>${readyAttachments.map(a => `<li><a href="${a.url}">${escapeHtml(a.name)}</a></li>`).join('')}</ul>`
        : '';
      // Eget meddelande (från rutan) skickas som det står; annars hälsning och avslutning runt standardstycket.
      const html = emailMessage.trim() ? `
        ${messageHtml}
        ${attachmentsHtml}
        <p>Med vänlig hälsning<br/>${(company?.invoiceDisplayName || company?.name) || ''}</p>
      ` : `
        <p>Hej${customer?.contactPerson ? ' ' + customer.contactPerson : ''},</p>
        ${messageHtml}
        ${attachmentsHtml}
        <p>Hör av dig om du har några frågor.</p>
        <p>Med vänlig hälsning<br/>${(company?.invoiceDisplayName || company?.name) || ''}</p>
      `;
      // Bugkritiskt: servern verifierar ägarskap mot Supabase, men App.jsx:s
      // debouncade sparning (2 s, startas om vid varje ändring) kan ligga
      // efter — ett nytt eller nyss ändrat företag kan då saknas där ännu,
      // vilket gav ett falskt "Du har inte längre åtkomst till det här
      // företaget." Tvingar fram en omedelbar synk (best effort) innan
      // utskicket, så servern ser samma data som skärmen visar.
      await onSyncBeforeServerCall?.();
      await sendInvoiceEmail({
        to,
        subject: emailSubject.trim() || `Offert ${previewNumber} från ${(company?.invoiceDisplayName || company?.name) || 'oss'}`,
        html,
        replyTo: company?.email || undefined,
        attachmentBase64,
        attachmentFilename: `offert-${previewNumber}.pdf`,
        tempAttachments,
        // Avsändaradressen avgörs server-side (Sida 33) utifrån den
        // inloggade användarens EGEN sparade företagsdata (säkerhetsfix —
        // se send-invoice.js), inte längre ett client-supplied
        // företagsobjekt. Skickar bara med ID:t.
        company_id: activeCompanyId,
      });
      setEmailSent(true);
      setShowCompose(false);
      // Ett utkast som faktiskt skickas till kunden är per definition inte
      // längre ett utkast. Sparas direkt.
      if (quote && (!quote.status || quote.status === 'draft' || status === 'draft')) changeStatus('sent'); else setStatus(s => (s === 'draft' ? 'sent' : s));
      // Kundfeedback: "skicka via post ska funka" — en helt ny, ännu
      // osparad offert krävde tidigare ett separat "Spara offert"-klick
      // FÖRST (knappen var disabled med bara en tooltip som förklaring),
      // annars hände synligt ingenting alls när man klickade Skicka.
      // Ett lyckat utskick sparar nu offerten automatiskt åt användaren —
      // men bara om den aldrig sparats än (`!quote`); en redan sparad
      // offert stannar kvar öppen som förut istället för att stängas.
      if (!quote) onSave(buildSaveData({ status: 'sent' }));
    } catch (err) {
      console.error(err);
      // Nådde anropet aldrig servern får filerna inte bli kvar.
      tempAttachments.forEach(a => deleteTempMailFile(a.path));
      setEmailError((err as Error).message || t('ui.kunde_inte_skicka_e_post'));
    } finally {
      setEmailBusy(false);
    }
  };

  // Bilagor i mejlet: typ och TOTAL storlek kontrolleras när filen väljs, eftersom
  // det är hela utskickets storlek som spelar roll (se konstanten ovan).
  const attachmentsTotalBytes = attachments.filter(a => a.file).reduce((sum, a) => sum + (a.size || 0), 0);
  const handleAddFiles = (fileList: FileList | null) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    const errors: string[] = [];
    let runningTotal = attachmentsTotalBytes;
    const toUpload: File[] = [];
    files.forEach(f => {
      if (!ATTACHMENT_ACCEPTED_TYPES.includes(f.type)) {
        errors.push(t('ui.filformatet_stods_inte_endast_jpg_png_webp_heic', { name: f.name }));
        return;
      }
      if (runningTotal + f.size > MAX_ATTACHMENTS_TOTAL_MB * 1024 * 1024) {
        errors.push(t('ui.skulle_gora_bilagorna_storre_an_totalt_mb', { name: f.name, MAX_ATTACHMENTS_TOTAL_MB }));
        return;
      }
      runningTotal += f.size;
      toUpload.push(f);
    });
    setAttachmentsError(errors.join(' '));
    if (toUpload.length === 0) return;
    setAttachments(prev => [...prev, ...toUpload.map(file => ({
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, name: file.name, size: file.size, type: file.type, file,
    }))]);
  };
  const removeAttachment = (id: string) => setAttachments(prev => prev.filter(a => a.id !== id));

  const displayStatus = quote ? getDisplayStatus({ ...quote, status }) : 'draft';
  const statusStyle = getStatusStyle(displayStatus);

  const documentProps = {
    invoice: { invoiceNumber: previewNumber, date, dueDate, workStartDate, workEndDate, workLocation, deliveryDescription, terms: formattedTerms, lateInterest: formattedLateInterest, notIncluded, otherTerms },
    customer, company, rows: previewRows, totals, currency, docLabel: 'OFFERT', docType: 'quote',
    template: templateSnapshot.templateId,
    accentColor: templateSnapshot.accentColor,
    logoUrl: templateSnapshot.logoUrl,
    logoSize: templateSnapshot.logoSize,
    logoPosition: templateSnapshot.logoPosition,
    logoPlate: templateSnapshot.logoPlate,
    showCompanyName: templateSnapshot.showCompanyName,
    footerText: templateSnapshot.footerText,
  };

  return (
    <div style={{ flex: 1, minHeight: 0, background: 'var(--bg-muted)', display: 'flex', flexDirection: 'column', animation: 'fadeIn 0.15s ease' }}>
      {/* Mobil: verktygsraden skrollar horisontellt istället för att
          radbryta till en hög, trång stapel. */}
      <style>{`
        .quote-toolbar { flex-wrap: wrap; }
        @media (max-width: 720px) {
          .quote-toolbar { flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch; }
          .quote-toolbar > * { flex-shrink: 0; }
        }
        .quote-preview-controls { flex-wrap: wrap; }
        @media (max-width: 640px) {
          .quote-preview-controls { flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch; padding-bottom: 2px; }
          .quote-preview-controls > * { flex-shrink: 0; }
        }
      `}</style>

      {/* ── Top bar ── */}
      <div className="mform-head" style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border)', padding: '16px 24px', display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', position: 'sticky', top: 0, zIndex: 10 }}>
        <button type="button" className="mform-back" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-main)', fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
          <span className="mform-back-desk">{t('ui.tillbaka')}</span><span className="mform-back-phone">{t('ui.avbryt')}</span>
        </button>
        <div className="mform-title" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <h1 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-main)', margin: 0 }}>{quote ? t('ui.offert', { previewNumber }) : t('ui.ny_offert')}</h1>
          <span style={{ padding: '4px 10px', background: statusStyle.bg, color: statusStyle.color, borderRadius: '20px', fontSize: '11px', fontWeight: 600 }}>{statusStyle.label}</span>
        </div>
        <div style={{ flex: 1, minWidth: '8px' }} />
        <div className="mform-head-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {emailError && <span className="doc-head-msg is-err">{emailError}</span>}
          {emailSent && !emailError && <span className="doc-head-msg">{t('ui.skickad')}</span>}
          <button type="button" onClick={onClose} style={outlineBtnStyle}>{t('ui.avbryt')}</button>
          {/* Skicka i sidhuvudet (2026-11-27), som på ordern: ingen egen rad bara för det. */}
          <button type="button" className="doc-head-send" onClick={openCompose} disabled={emailBusy} style={{ ...outlineBtnStyle, display: 'inline-flex', alignItems: 'center', gap: '6px', opacity: emailBusy ? 0.5 : 1 }}>
            <Send size={14} /> {emailBusy ? t('ui.skickar_2') : (quote?.status && quote.status !== 'draft' ? t('ui.skicka_igen') : t('ui.skicka_via_e_post'))}
          </button>
          <button type="button" onClick={handleSubmit} style={buttonStyle}><Check size={14} /> {quote ? t('ui.spara_andringar') : t('ui.spara_offert')}</button>
        </div>
      </div>
      <MobileFormBar>
        <button type="button" className="mform-bar-primary" onClick={handleSubmit}>{quote ? t('ui.spara_andringar') : t('ui.spara_offert')}</button>
      </MobileFormBar>

      {/* ── Åtgärdsrad: statusflöde, konvertering, e-post, PDF, förhandsgranska ── */}
      <div className={`quote-toolbar doc-toolbar q-toolbar-phone${quote ? '' : ' is-new'}`} style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border)', padding: '12px 24px', display: 'flex', alignItems: 'center', gap: '10px' }}>
        {quote && quote.status === 'invoiced' && quote.invoiceId && onOpenInvoice && (
          <button type="button" className="tb-status" onClick={() => onOpenInvoice(quote.invoiceId!)} style={toolbarBtnStyle(false)}><FileText size={13} /> {t('ui.visa_fakturan')}</button>
        )}
        {quote && quote.status !== 'invoiced' && displayStatus !== 'accepted' && onConvert && (
          <button type="button" className="tb-status" onClick={(e) => onConvert(e, buildSaveData())} style={{ ...toolbarBtnStyle(false), color: 'var(--accent-text)', borderColor: 'var(--status-green-bg)' }}><FileText size={13} /> {t('ui.konvertera_till_faktura')}</button>
        )}
        <div style={{ flex: 1, minWidth: '8px' }} />
        {emailError && <span style={{ fontSize: '11px', color: 'var(--status-red-text)', flexShrink: 0 }}>{emailError}</span>}
        {emailSent && !emailError && <span style={{ fontSize: '11px', color: 'var(--status-green-text)', fontWeight: 600, flexShrink: 0 }}>{t('ui.skickad')}</span>}
        <button
          type="button" className="tb-send" onClick={openCompose}
          disabled={emailBusy}
          style={{ ...toolbarBtnStyle(false), opacity: emailBusy ? 0.5 : 1, cursor: emailBusy ? 'not-allowed' : 'pointer' }}
        >
          <Send size={15} /> {emailBusy ? t('ui.skickar_2') : (quote?.status && quote.status !== 'draft' ? t('ui.skicka_igen') : t('ui.skicka_via_e_post'))}
        </button>
        {pdfError && <span style={{ fontSize: '11px', color: 'var(--status-red-text)', flexShrink: 0 }}>{pdfError}</span>}
        <button type="button" className="tb-pdf" onClick={handleDownloadPdf} disabled={pdfBusy} style={{ ...toolbarBtnStyle(false), opacity: pdfBusy ? 0.6 : 1 }}>
          <Download size={15} /> {pdfBusy ? t('ui.skapar_pdf') : t('ui.ladda_ner_pdf')}
        </button>
        <button type="button" className="tb-preview" onClick={() => setShowPreview(true)} style={toolbarBtnStyle(showPreview)}>
          <Eye size={15} /> {t('ui.forhandsgranska')}
        </button>
      </div>

      {/* ── Svaret från kunden (2026-11-20): tydligt vad som gäller och vad nästa steg är. ── */}
      {quote && (
        <div className={`q-status q-status-${displayStatus}`}>
          {(displayStatus === 'draft') && (
            <>
              <span className="q-status-text"><b>{t('ui.q_utkast')}</b> {t('ui.q_utkast_text')}</span>
              <button type="button" className="q-btn" onClick={() => changeStatus('sent')}>{t('ui.markera_som_skickad')}</button>
            </>
          )}
          {(displayStatus === 'sent' || displayStatus === 'expired') && (
            <>
              <span className="q-status-text"><b>{displayStatus === 'expired' ? t('ui.q_utgangen') : t('ui.q_vantar')}</b> {t('ui.q_vantar_text')}</span>
              <button type="button" className="q-btn q-btn-yes" onClick={() => changeStatus('accepted')}><Check size={15} /> {t('ui.q_accepterade')}</button>
              <button type="button" className="q-btn q-btn-no" onClick={() => changeStatus('rejected')}><X size={15} /> {t('ui.q_tackade_nej')}</button>
            </>
          )}
          {displayStatus === 'accepted' && (
            <>
              <span className="q-status-text"><b><Check size={15} /> {t('ui.q_accepterad_rubrik')}</b> {quote.acceptedAt ? t('ui.q_den', { date: fmtDateSv(quote.acceptedAt) }) : ''} {onMakeOrder ? t('so.quoteNext') : onOpenOrder ? t('so.quoteHasOrder') : t('ui.q_accepterad_text')}</span>
              {onMakeOrder && <button type="button" className="q-btn q-btn-primary" onClick={(e) => onMakeOrder(e, buildSaveData())}><ClipboardList size={15} /> {t('so.makeOrder')}</button>}
              {onOpenOrder && <button type="button" className="q-btn q-btn-primary" onClick={onOpenOrder}><ClipboardList size={15} /> {t('so.openOrder', { n: quote.orderNumber || '' })}</button>}
              {onConvert && !onOpenOrder && <button type="button" className={`q-btn${onMakeOrder ? '' : ' q-btn-primary'}`} onClick={(e) => onConvert(e, buildSaveData())}><FileText size={15} /> {t('ui.skapa_faktura')}</button>}
              <button type="button" className="q-link" onClick={() => changeStatus('sent')}>{t('ui.q_andra_svar')}</button>
            </>
          )}
          {displayStatus === 'rejected' && (
            <>
              <span className="q-status-text"><b><X size={15} /> {t('ui.q_avvisad_rubrik')}</b> {quote.rejectedAt ? t('ui.q_den', { date: fmtDateSv(quote.rejectedAt) }) : ''} {t('ui.q_avvisad_text')}</span>
              <button type="button" className="q-link" onClick={() => changeStatus('sent')}>{t('ui.q_andra_svar')}</button>
            </>
          )}
          {displayStatus === 'invoiced' && (
            <>
              <span className="q-status-text"><b><FileText size={15} /> {t('ui.offert_fakturerad')}</b> {t('ui.q_fakturerad_text')}</span>
              {quote.invoiceId && onOpenInvoice && <button type="button" className="q-btn" onClick={() => onOpenInvoice(quote.invoiceId!)}>{t('ui.visa_fakturan')}</button>}
            </>
          )}
          {quote.status !== 'invoiced' && displayStatus !== 'accepted' && onConvert && (
            <button type="button" className="q-convert" onClick={(e) => onConvert(e, buildSaveData())}><FileText size={14} /> {t('ui.konvertera_till_faktura')}</button>
          )}
          {quote.status === 'invoiced' && quote.invoiceId && onOpenInvoice && (
            <button type="button" className="q-convert" onClick={() => onOpenInvoice(quote.invoiceId!)}><FileText size={14} /> {t('ui.visa_fakturan')}</button>
          )}
        </div>
      )}

      {showCompose && (
        <div className="modal-overlay" onClick={() => !emailBusy && setShowCompose(false)}>
          <div className="modal-content" style={{ maxWidth: '620px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">{t('ui.skicka_offert')} {previewNumber}</h2>
              <button className="modal-close" onClick={() => setShowCompose(false)} disabled={emailBusy}><X size={18} /></button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label className="q-lbl">{t('ui.till_2')}</label>
                <input className="form-control" type="email" value={emailToInput} onChange={e => { setEmailToInput(e.target.value); setEmailError(''); }} placeholder={t('ui.mottagarens_epost_se')} />
              </div>
              <div>
                <label className="q-lbl">{t('ui.amne')}</label>
                <input className="form-control" value={emailSubject} onChange={e => setEmailSubject(e.target.value)} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px' }}>
                  <label className="q-lbl">{t('ui.meddelande')}</label>
                  <button type="button" className="q-link" onClick={() => setEmailMessage(defaultQuoteMessage())}>{t('ui.aterstall_standardtexten')}</button>
                </div>
                <textarea className="form-control" value={emailMessage} onChange={e => setEmailMessage(e.target.value)} rows={7} style={{ resize: 'vertical', lineHeight: 1.6 }} />
              </div>
              <div>
                <label className="q-lbl">{t('ui.bilagor_i_mejlet')}</label>
                <input type="file" ref={attachmentsFileInputRef} style={{ display: 'none' }} multiple accept={ATTACHMENT_ACCEPT_ATTR} onChange={e => { handleAddFiles(e.target.files); e.target.value = ''; }} />
                {attachments.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '8px' }}>
                    {attachments.map(a => (
                      <div key={a.id} className="q-att">
                        <Paperclip size={13} />
                        <span>{a.name} <small>({((a.size || 0) / (1024 * 1024)).toFixed(1)} {t('ui.mb_2')}</small>{a.error && <>: {a.error}</>}</span>
                        <button type="button" onClick={() => removeAttachment(a.id)} title={t('ui.ta_bort')}><X size={13} /></button>
                      </div>
                    ))}
                  </div>
                )}
                {attachmentsError && <div style={{ fontSize: '12px', color: 'var(--status-red-text)', marginBottom: '8px' }}>{attachmentsError}</div>}
                <button type="button" onClick={() => attachmentsFileInputRef.current?.click()} style={{ ...outlineBtnStyle, padding: '6px 12px', fontSize: '12px' }}><Paperclip size={13} /> {t('ui.lagg_till_fil')}</button>
              </div>
              <div className="q-note">{t('ui.q_pdf_foljer_med', { max: MAX_ATTACHMENTS_TOTAL_MB })}</div>
              {emailError && <div style={{ fontSize: '12.5px', color: 'var(--status-red-text)', fontWeight: 600 }}>{emailError}</div>}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowCompose(false)} disabled={emailBusy}>{t('ui.avbryt')}</button>
              <button className="btn btn-primary" onClick={handleSendEmail} disabled={emailBusy}><Send size={14} /> {emailBusy ? t('ui.skickar_2') : t('ui.skicka')}</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Formulär — täcker HELA sidan (bredd och höjd), inte ett smalt
             centrerat kort med tom grå/kräm bakgrund runt om. Exakt samma
             princip som Invoices.jsx (InvoiceForm) redan använder och
             dokumenterar uttryckligen — se kommentaren där: en centrerad
             maxWidth-låda mitt i en full-bredd sida lämnar enorma tomma fält
             på båda sidor, särskilt på breda skärmar. Sektioner separeras nu
             med en tunn linje istället för att vara ihopklämda i ett kort. ── */}
      <form onSubmit={handleSubmit} style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', background: 'var(--bg-card)' }}>
        <div style={{ flex: 1, minWidth: 0, minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
          {/* .form-row-stack (inte .form-row-2): dess mobilregel har
              !important och vinner faktiskt över den inline satta
              gridTemplateColumns — .form-row-2 saknar det och skulle klämma
              in alla fyra fälten på en rad även på en telefonskärm. */}
          {/* ── Kundinformation ── */}
          <div style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-light)' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '12px' }}>{t('ui.kundinformation')}</h3>

            {contacts.length > 0 && (
              <div style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: '8px', overflow: 'hidden', marginBottom: '16px' }}>
                {[{ id: false, label: t('ui.valj_kund_2') }, { id: true, label: t('ui.engangskund') }].map(opt => (
                  <button
                    key={String(opt.id)} type="button"
                    onClick={() => setIsOneTimeCustomer(opt.id)}
                    style={{
                      padding: '7px 14px', border: 'none', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer',
                      background: isOneTimeCustomer === opt.id ? 'var(--accent)' : 'var(--bg-card)',
                      color: isOneTimeCustomer === opt.id ? 'white' : 'var(--text-main)',
                    }}
                  >{opt.label}</button>
                ))}
              </div>
            )}

            <div className="form-row-stack" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px', marginBottom: '16px' }}>
              <div>
                {(!isOneTimeCustomer && contacts.length > 0) ? (
                  <>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.valj_kund_2')}</label>
                    <select
                      style={inputStyle}
                      value={customerId}
                      onChange={e => setCustomerId(e.target.value)}
                    >
                      <option value="">{t('ui.valj_kund')}</option>
                      {contacts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </>
                ) : (
                  <>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.kundnamn')}</label>
                    <input type="text" style={inputStyle} value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder={t('ui.foretagsnamn_ab')} required />
                  </>
                )}
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.e_postadress')}</label>
                <input type="email" style={inputStyle} value={customerEmail} onChange={e => setCustomerEmail(e.target.value)} placeholder={t('ui.kund_foretag_se')} />
              </div>
            </div>

            <div className="form-row-stack quote-address-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.adress_2')}</label>
                <input type="text" style={inputStyle} value={customerAddress} onChange={e => setCustomerAddress(e.target.value)} placeholder={t('ui.gatuadress_postnummer_ort')} />
              </div>
              <div className="form-row-stack" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.organisationsnummer')}</label>
                  <input type="text" style={inputStyle} value={customerOrgNr} onChange={e => setCustomerOrgNr(e.target.value)} placeholder="556123-4567" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.kontaktperson')}</label>
                  <input type="text" style={inputStyle} value={customerContactPerson} onChange={e => setCustomerContactPerson(e.target.value)} placeholder={t('ui.anna_andersson')} />
                </div>
              </div>
            </div>
          </div>

          {/* ── Offertinformation ── */}
          <div style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-light)' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '12px' }}>{t('ui.offertinformation')}</h3>
            <div className="form-row-stack" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginBottom: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.offertnummer')}</label>
                <div style={{ ...inputStyle, background: 'var(--bg-muted)', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center' }}>{previewNumber}</div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.referens_projekt')}</label>
                <select style={inputStyle} value={projectId} onChange={e => setProjectId(e.target.value)}>
                  <option value="">{t('ui.inget_projekt')}</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                {legacyProjectRef && (
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>{t('ui.tidigare_varde_fritext')} {legacyProjectRef}</div>
                )}
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.var_referens')}</label>
                <input type="text" style={inputStyle} value={ourRef} onChange={e => setOurRef(e.target.value)} placeholder={t('ui.erik_eriksson')} />
              </div>
            </div>
            <div className="form-row-stack" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.offertdatum')}</label>
                <input type="date" style={inputStyle} value={date} onChange={e => setDate(e.target.value)} required />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.giltig_till')}</label>
                <input type="date" style={inputStyle} value={dueDate} onChange={e => setDueDate(e.target.value)} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.valuta')}</label>
                <select style={inputStyle} value={currency} onChange={e => setCurrency(e.target.value)}>
                  {['SEK', 'NOK', 'EUR', 'USD', 'GBP'].map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-light)' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '12px' }}>
              <h3 style={{ fontSize: '14px', fontWeight: 600, margin: 0 }}>{t('ui.offertrader')}</h3>
              {/* Radräknare — uppdateras dynamiskt i takt med Lägg till/Ta bort rad. */}
              <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>{rows.length} {rows.length === 1 ? t('ui.rad_2') : t('ui.rader')}</span>
            </div>
            {/* Ingen scroll i sidled: när ytan blir smal går raden över till två
                nivåer och sedan till kort (index.css, @container quote-rows). */}
            <div className="quote-rows-scroll">
              <div className="quote-rows-min">
                <div className="quote-rows-header" style={{ display: 'grid', gridTemplateColumns: '2.2fr 0.8fr 0.8fr 1fr 0.8fr 0.9fr 1.1fr 1fr auto', gap: '10px', marginBottom: '6px', padding: '0 2px' }}>
                  {[t('ui.beskrivning'), t('ui.antal'), t('ui.enhet'), t('ui.pris_5'), t('ui.rabatt'), t('ui.moms_procent'), t('ui.avdrag_2'), t('ui.summa'), ''].map(h => (
                    <span key={h} style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>{h}</span>
                  ))}
                </div>
                {rows.map((row, i) => {
                  const rowSum = (Number(row.qty) || 0) * (Number(row.price) || 0) * (1 - (Number(row.discount) || 0) / 100);
                  return (
                    <div key={i} className="quote-row" style={{ display: 'grid', gridTemplateColumns: '2.2fr 0.8fr 0.8fr 1fr 0.8fr 0.9fr 1.1fr 1fr auto', gap: '10px', marginBottom: '10px', alignItems: 'center' }}>
                      <label className="qr-cell qr-desc"><span className="qr-lbl">{t('ui.beskrivning')}</span>
                      {/* Artikelregistret som förslag (shared/ArticleCombobox):
                          sök på benämning eller artikelnummer, pris, moms och
                          enhet fylls i. Skrivs en exakt benämning för hand
                          fylls de i när fältet lämnas, som förut. */}
                      <ArticleCombobox simple={!articleSearch} articles={articles} placeholder={articles.length && articleSearch ? t('ui.beskrivning_eller_artikel') : t('ui.beskrivning')} style={inputStyle} value={row.description}
                        onChange={v => setRows(rs => rs.map((row2, idx) => (idx === i ? { ...row2, description: v, ...(row2.articleId ? { articleId: '', articleNumber: '' } : {}) } : row2)))}
                        onPick={a => applyArticleToRow(i, a)}
                        inputProps={{ onBlur: e => { const hit = findArticleByDescription(e.target.value); if (hit) applyArticleToRow(i, hit); } }}
                        required />
                      </label>
                      <label className="qr-cell"><span className="qr-lbl">{t('ui.antal')}</span>
                      <input type="number" inputMode="decimal" placeholder={t('ui.antal')} style={inputStyle} value={row.qty}
                        onChange={e => updateRow(i, 'qty', e.target.value)} />
                      </label>
                      <label className="qr-cell"><span className="qr-lbl">{t('ui.enhet')}</span>
                      <select style={inputStyle} value={row.unit} onChange={e => updateRow(i, 'unit', e.target.value)}>
                        {(ROW_UNITS.includes(row.unit) || !row.unit ? ROW_UNITS : [...ROW_UNITS, row.unit]).map(u => <option key={u} value={u}>{u}</option>)}
                      </select>
                      </label>
                      <label className="qr-cell"><span className="qr-lbl">{t('ui.pris_2')}</span>
                      <input type="number" inputMode="decimal" placeholder={t('ui.pris_5')} style={inputStyle} value={row.price}
                        onChange={e => updateRow(i, 'price', e.target.value)} required />
                      </label>
                      <label className="qr-cell"><span className="qr-lbl">{t('ui.rabatt')}</span>
                      <input type="number" inputMode="decimal" placeholder={t('ui.rabatt')} style={inputStyle} value={row.discount}
                        onChange={e => updateRow(i, 'discount', e.target.value)} />
                      </label>
                      <label className="qr-cell"><span className="qr-lbl">{t('ui.moms')}</span>
                      {vatExempt ? (
                        <div style={{ ...inputStyle, background: 'var(--bg-muted)', color: 'var(--text-muted)' }} title={t('ui.foretaget_ar_inte_momsregistrerat')}>{t('ui.ingen_moms')}</div>
                      ) : (
                      <select style={inputStyle} value={row.vat} onChange={e => updateRow(i, 'vat', e.target.value)}>
                        {VAT_RATES.map(v => <option key={v} value={v}>{v}%</option>)}
                      </select>
                      )}
                      </label>
                      <label className="qr-cell qr-ded"><span className="qr-lbl">{t('ui.avdrag_2')}</span>
                      <select style={inputStyle} value={row.deduction} onChange={e => updateRow(i, 'deduction', e.target.value)}>
                        {DEDUCTION_OPTIONS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                      </select>
                      </label>
                      <div className="qr-cell qr-sum"><span className="qr-lbl">{t('ui.summa')}</span>
                      <div style={{ ...inputStyle, background: 'var(--bg-muted)', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>{fmtSEK(rowSum)}</div>
                      </div>
                      <button className="qr-remove" type="button" onClick={() => removeRow(i)} disabled={rows.length === 1} title={t('ui.ta_bort_rad')} style={{ padding: '6px', background: 'transparent', border: 'none', cursor: rows.length === 1 ? 'not-allowed' : 'pointer', color: rows.length === 1 ? 'var(--border)' : '#ef4444' }}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
            <button type="button" onClick={addRow} style={{ ...outlineBtnStyle, padding: '6px 12px', fontSize: '12px', marginTop: '4px', marginBottom: '16px' }}>{t('ui.lagg_till_rad_2')}</button>


            {/* Summeringsblock — samma "egen lätt bakgrund"-mönster som redan
                etablerat för fakturans sammanställningsbox (Invoices.jsx). */}
            <div style={{ background: 'var(--bg-muted)', border: '1px solid var(--border-light)', borderRadius: '8px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '4px', maxWidth: '360px', marginLeft: 'auto', fontSize: '13px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                <span>{t('ui.netto_exkl_moms')}</span><span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{fmtSEK(totals.net)} {currency}</span>
              </div>
              {vatBreakdown.map(([rate, amount]) => (
                <div key={rate} style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                  <span>{t('ui.moms')} {rate}%</span><span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{fmtSEK(amount)} {currency}</span>
                </div>
              ))}
              {!vatExempt && <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                <span>{t('ui.total_moms')}</span><span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{fmtSEK(totals.vat)} {currency}</span>
              </div>}
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '8px', marginTop: '4px', borderTop: '1px solid var(--border)' }}>
                <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>{t('ui.offertsumma')}</span>
                <span style={{ fontWeight: 800, fontSize: '16px', color: 'var(--text-main)' }}>{fmtSEK(totals.total)} {currency}</span>
              </div>
            </div>
          </div>

          {/* ── Fler detaljer — samlar de sex VALFRIA sektionerna (mejl,
                 bilagor, ej ingår, betalning, leverans, övriga villkor)
                 bakom en hopfällbar toggle istället för att alltid visa dem,
                 se detailsOpen ovan. ── */}
          <div style={{ padding: '16px 32px', borderBottom: '1px solid var(--border-light)' }}>
            <button
              type="button" onClick={() => setDetailsOpen(v => !v)}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontSize: '13px', fontWeight: 600, color: 'var(--accent-text)' }}
            >
              {detailsOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              {detailsOpen ? t('ui.dolj_fler_detaljer') : t('ui.fler_detaljer')}
            </button>
          </div>

          {detailsOpen && (
          <>
          {/* ── Vad som inte ingår (valfritt) — skilt från Övriga villkor:
                 det här är projektspecifika avgränsningar, inte generella
                 juridiska standardpunkter. ── */}
          <div style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-light)' }}>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.vad_som_inte_ingar_valfritt')}</label>
            <textarea
              style={{ ...inputStyle, resize: 'vertical', minHeight: '70px', lineHeight: 1.6, fontFamily: 'inherit', maxWidth: '640px' }}
              value={notIncluded} onChange={e => setNotIncluded(e.target.value)}
              placeholder={t('ui.t_ex_haltagning_malning_bortforsling_av_material')}
            />
          </div>

          {/* ── Betalning och leverans. Dröjsmålsränta står inte på en offert, och
                 start, slut och plats visas bara på offerter som redan har dem. ── */}
          <div style={{ padding: '24px 32px', borderBottom: '1px solid var(--border-light)' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 600, marginBottom: '12px' }}>{t('ui.betalning_och_leverans')}</h3>
            <div style={{ maxWidth: '640px' }}>
              <div style={{ maxWidth: '200px', marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.betalningstid_dagar')}</label>
                <input type="number" min="0" style={inputStyle} value={paymentTermsDays} onChange={e => setPaymentTermsDays(e.target.value)} placeholder="30" />
              </div>
              {(workStartDate || workEndDate || workLocation) && (
                <div className="form-row-stack" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginBottom: '16px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.startdatum')}</label>
                    <input type="date" style={inputStyle} value={workStartDate} onChange={e => setWorkStartDate(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.slutdatum')}</label>
                    <input type="date" style={inputStyle} value={workEndDate} onChange={e => setWorkEndDate(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.plats_for_arbete')}</label>
                    <input type="text" style={inputStyle} value={workLocation} onChange={e => setWorkLocation(e.target.value)} placeholder={t('ui.gatuadress_ort')} />
                  </div>
                </div>
              )}
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' }}>{t('ui.leverans')}</label>
              <input type="text" style={inputStyle} value={deliveryDescription} onChange={e => setDeliveryDescription(e.target.value)} placeholder={t('ui.t_ex_leverans_inom_2_3_veckor_fran_accepterad_of')} />
            </div>
          </div>

          <div style={{ padding: '24px 32px' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '10px', maxWidth: '640px', marginBottom: '6px' }}>
              <label style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>{t('ui.ovriga_villkor')} <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>{t('ui.valfritt_parentes')}</span></label>
              {!otherTerms.trim() && <button type="button" className="q-link" onClick={() => setOtherTerms(DEFAULT_OTHER_TERMS)}>{t('ui.q_lagg_till_standardvillkor')}</button>}
            </div>
            {/* Kundfeedback: "man ser knappt vad som står i Övriga villkor"
                — DEFAULT_OTHER_TERMS fyller fältet med FYRA rader text
                (giltighetstid, ansvarsbegränsning m.m.) redan från start,
                men rutans minHeight (86px) rymde bara ~3 rader — den fjärde
                skars av mitt i texten istället för att synas i sin helhet.
                120px rymmer alla fyra raderna direkt, ingen skrollning
                krävs för att läsa/redigera standardtexten. */}
            <textarea
              style={{ ...inputStyle, resize: 'vertical', minHeight: '120px', lineHeight: 1.6, fontFamily: 'inherit', maxWidth: '640px' }}
              value={otherTerms} onChange={e => setOtherTerms(e.target.value)}
              placeholder={t('ui.en_rad_per_punkt_visas_som_punktlista_pa_offerte')}
            />
          </div>
          </>
          )}
        </div>
        <DocSplit onEnlarge={() => setShowPreview(true)} onPrint={handlePrint} printing={printBusy} onDownload={handleDownloadPdf} downloading={pdfBusy}>
          <InvoiceDocument {...documentProps} />
        </DocSplit>
      </form>

      {/* ── Förhandsgranskning — fullskärmsmodal med riktig A4-bredd (samma
             InvoiceDocument-komponent PDF-exporten fångar) och zoom, istället
             för en evigt hopklämd sidopanel. Samma mönster som Invoices.jsx
             (InvoiceForm), samma CSS-klass (.a4-document-preview i
             index.css) — mobilanpassningen är redan löst där. ── */}
      {showPreview && (
        <div className="modal-overlay a4-preview-overlay" onClick={() => setShowPreview(false)}>
          <div className="modal-content a4-document-preview" onClick={e => e.stopPropagation()}>
            <div className="modal-header" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '10px', position: 'sticky', top: 0, zIndex: 5, background: 'var(--bg-card)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <h2 className="modal-title" style={{ fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('ui.forhandsgranskning_offert')} {previewNumber}</h2>
                <button className="modal-close" onClick={() => setShowPreview(false)} style={{ flexShrink: 0 }}><X size={18} /></button>
              </div>
              <div className="quote-preview-controls" style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                  {/* Kundfeedback (skärmdump, mörkt läge): den inaktiva pillrens
                      bakgrund var hårdkodad 'white' (inte en tema-medveten
                      var(--bg-card)) — en ljus, malplacerad fläck mot den
                      mörka rubrikraden i stället för att smälta in. Samma
                      bugg fanns INTE i Invoices.jsx:s motsvarande väljare
                      (redan var(--bg-card)) — rättat till samma mönster här.
                      "Grönt i alla, inte bara den valda": inaktiva pillar
                      fick dessutom en grön kant + grön text i stället för
                      det neutrala grå/svarta paret, så HELA gruppen läses
                      som en sammanhängande grön mallväljare. */}
                  {Object.values(INVOICE_TEMPLATES).map(tpl => {
                    const active = templateSnapshot.templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id} type="button" title={tpl.description}
                        onClick={() => setTemplateSnapshot(s => ({ ...s, templateId: tpl.id }))}
                        style={{
                          padding: '5px 10px', borderRadius: '999px', fontSize: '11.5px', fontWeight: 600, whiteSpace: 'nowrap',
                          border: `1.5px solid var(--accent)`,
                          background: active ? 'var(--accent)' : 'var(--bg-card)', color: active ? 'white' : 'var(--accent-text)', cursor: 'pointer',
                        }}
                      >{tpl.label}</button>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{t('ui.accentfarg')}</span>
                  <input
                    type="color"
                    value={templateSnapshot.accentColor || INVOICE_TEMPLATES[templateSnapshot.templateId]?.defaultAccent || '#000000'}
                    onChange={e => setTemplateSnapshot(s => ({ ...s, accentColor: e.target.value }))}
                    style={{ width: '32px', height: '24px', padding: '1px', border: '1px solid var(--border)', borderRadius: '4px', cursor: 'pointer', background: 'var(--bg-card)', flexShrink: 0 }}
                  />
                </div>
                <div className="preview-zoom-ctl" style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0, border: '1px solid var(--border)', borderRadius: '6px', padding: '2px' }}>
                  <button
                    type="button" onClick={() => setPreviewZoom(z => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))}
                    disabled={previewZoom <= 0.5} title={t('ui.zooma_ut')}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '26px', height: '26px', background: 'none', border: 'none', borderRadius: '4px', color: previewZoom <= 0.5 ? 'var(--border)' : 'var(--text-main)', cursor: previewZoom <= 0.5 ? 'not-allowed' : 'pointer' }}
                  ><ZoomOut size={14} /></button>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)', width: '38px', textAlign: 'center', flexShrink: 0 }}>{Math.round(previewZoom * 100)}%</span>
                  <button
                    type="button" onClick={() => setPreviewZoom(z => Math.min(2, Math.round((z + 0.1) * 10) / 10))}
                    disabled={previewZoom >= 2} title={t('ui.zooma_in')}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '26px', height: '26px', background: 'none', border: 'none', borderRadius: '4px', color: previewZoom >= 2 ? 'var(--border)' : 'var(--text-main)', cursor: previewZoom >= 2 ? 'not-allowed' : 'pointer' }}
                  ><ZoomIn size={14} /></button>
                </div>
                <div style={{ flex: 1, minWidth: '8px' }} />
                <button onClick={handlePrint} disabled={printBusy} style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '7px 12px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '6px', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', cursor: printBusy ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  <Printer size={13} /> {t('ui.skriv_ut')}
                </button>
                <button onClick={handleDownloadPdf} disabled={pdfBusy} style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '7px 12px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '6px', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', cursor: pdfBusy ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  <Download size={13} /> {pdfBusy ? t('ui.skapar_pdf') : t('ui.ladda_ner_pdf')}
                </button>
              </div>
            </div>
            {pdfError && <div style={{ fontSize: '12px', color: 'var(--status-red-text)', marginBottom: '10px' }}>{pdfError}</div>}
            <div style={{ overflow: 'auto', touchAction: 'pinch-zoom' }}>
              <div style={{ zoom: previewZoom, transition: 'zoom 0.15s ease' }}>
                <PaperFit>
                <InvoiceDocument
                  ref={previewRef}
                  invoice={{ invoiceNumber: previewNumber, date, dueDate, workStartDate, workEndDate, workLocation, deliveryDescription, terms: formattedTerms, lateInterest: formattedLateInterest, notIncluded, otherTerms }}
                  customer={customer}
                  company={company}
                  rows={previewRows}
                  totals={totals}
                  currency={currency}
                  docLabel="OFFERT"
                  docType="quote"
                  template={templateSnapshot.templateId}
                  accentColor={templateSnapshot.accentColor}
                  logoUrl={templateSnapshot.logoUrl}
                  logoSize={templateSnapshot.logoSize}
                  logoPosition={templateSnapshot.logoPosition}
                  logoPlate={templateSnapshot.logoPlate}
                  showCompanyName={templateSnapshot.showCompanyName}
                  footerText={templateSnapshot.footerText}
                />
                </PaperFit>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Osynlig, alltid monterad, oskalad — PDF/mejl fångar ALLTID denna. */}
      <div style={{ position: 'fixed', top: 0, left: '-9999px', width: '794px', pointerEvents: 'none' }} aria-hidden="true">
        <InvoiceDocument ref={captureRef} {...documentProps} />
      </div>
    </div>
  );
}

export default function Quotes({ activeCompanyId, quotes = [], setQuotes, onConvert, onMakeOrder = null, orderIds = null, contacts = [], projects = [], company, user, globalAction, clearGlobalAction, handleGlobalAction, articles = [], onSyncBeforeServerCall, articleSearch = false }: {
  activeCompanyId?: string | null; quotes?: Quote[]; setQuotes: ((update: (prev: Quote[]) => Quote[]) => void) | null;
  onConvert?: ((quoteId: string, latest?: QuoteData | null) => { id?: string } | null | undefined) | null;
  onMakeOrder?: ((quoteId: string, latest?: QuoteData | null) => void) | null; orderIds?: Set<string> | null;
  contacts?: Saved<Contact>[]; projects?: QuoteProject[]; company: CompanySettings | null | undefined; user?: User | null;
  globalAction?: GlobalAction; clearGlobalAction: () => void; handleGlobalAction?: ((action: GlobalAction, tab: string) => void) | null;
  articles?: Article[]; onSyncBeforeServerCall?: () => unknown; articleSearch?: boolean;
}) {
  const [searchTerm, setSearchTerm] = useState('');
  // Statusfilter som Kundfakturor (2026-11-20), anpassat till offerter.
  const [statusFilter, setStatusFilter] = useState('all');
  // Kundönskemål: "en knapp där man kan se femton, trettio, femtio" — samma
  // visa-N-åt-gången-väljare som Kunder/Fakturering (ListFilterBar).
  const [pageSize, setPageSize] = useState<number | 'all'>(30);
  // Listans inställningar som i Artiklar (2026-11-24, bara admin än).
  const adminList = isAdminPreview();
  const [lp, setLp] = useListPrefs('bokix.quotes.prefs', { number: true, customer: true, date: true, validTo: false, status: true, total: true });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null); // null = ny offert, annars id på offerten som redigeras

  useEffect(() => {
    if (globalAction?.type === 'new_quote') {
      openNew();
      clearGlobalAction();
    }
    // Från en order: öppna offerten den kom från (2026-11-24).
    if (globalAction?.type === 'open_quote' && globalAction.payload?.id && quotes.some(q => q.id === globalAction.payload!.id)) {
      openEdit(quotes.find(q => q.id === globalAction.payload!.id)!);
      clearGlobalAction();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globalAction, clearGlobalAction]);

  const searched = quotes.filter(q => {
    if (!searchTerm) return true;
    const s = searchTerm.toLowerCase();
    const customerName = contacts.find(c => c.id === q.customerId)?.name || q.customerName || '';
    return customerName.toLowerCase().includes(s) || (q.invoiceNumber || '').toLowerCase().includes(s);
  });
  const statusCounts = searched.reduce((acc: Record<string, number>, q) => { const k = getDisplayStatus(q); acc[k] = (acc[k] || 0) + 1; return acc; }, {});
  const filtered = statusFilter === 'all' ? searched : searched.filter(q => getDisplayStatus(q) === statusFilter);
  const statusOptions: Array<{ value: string; label: string; bg?: string; color?: string; border?: string }> = [
    { value: 'all', label: t('ui.alla') },
    { value: 'draft', label: t('ui.utkast'), bg: STRONG_DRAFT.bg, color: STRONG_DRAFT.text, border: STRONG_DRAFT.border },
    { value: 'sent', label: t('ui.q_filter_vantar'), bg: STRONG_UNPAID.bg, color: STRONG_UNPAID.text },
    { value: 'expired', label: t('ui.q_filter_utgangen'), bg: STRONG_OVERDUE.bg, color: STRONG_OVERDUE.text },
    { value: 'accepted', label: t('ui.accepterad'), bg: STRONG_PAID.bg, color: STRONG_PAID.text },
    { value: 'rejected', label: t('ui.avvisad'), bg: 'var(--status-red-bg)', color: 'var(--status-red-text)' },
    { value: 'invoiced', label: t('ui.offert_fakturerad'), bg: 'var(--status-green-bg)', color: 'var(--status-green-text)' },
  ];
  const effPageSize = adminList ? (lp.pageSize || 'all') : pageSize;
  const visible = adminList || effPageSize === 'all' ? filtered : filtered.slice(0, effPageSize);

  const handleDelete = async (id: string, e?: React.MouseEvent | null) => {
    e?.stopPropagation();
    // Tas bort direkt, med Ångra i notisen (shared/undoToast.js).
    if (!setQuotes) return;
    const index = quotes.findIndex(q => q.id === id);
    const removed = quotes[index];
    setQuotes(prev => prev.filter(q => q.id !== id));
    if (removed) showUndo({ message: t('ui.undo_offert_borttagen'), onUndo: () => setQuotes(prev => restoreAt(prev, removed, index)) });
  };

  // Offerter och fakturor är separata listor (se App.jsx: normalizeStore/
  // handleConvertQuoteToInvoice) — precis som i Fortnox/Bokio, så att en
  // offert aldrig kan räknas som bokföringsunderlag av misstag. Konvertering
  // är därför inte längre "byt type-fält på samma post" utan en riktig flytt:
  // App.jsx skapar ett fakturautkast i `invoices` med ett RIKTIGT nästa
  // fakturanummer och märker offerten Fakturerad med länk till fakturan.
  // Utkastet bokförs först när det skapas på riktigt. Öppnar fakturan.
  const handleConvert = async (quote: Quote, e?: React.MouseEvent | null, latest: QuoteData | null = null) => {
    e?.stopPropagation();
    if (!(await confirmDialog(t('ui.konvertera_denna_offert_till_en_faktura'), { title: t('ui.konvertera_till_faktura'), confirmLabel: t('ui.konvertera') }))) return;
    if (!onConvert) return;
    const created = onConvert(quote.id, latest);
    setIsFormOpen(false);
    setEditingId(null);
    if (handleGlobalAction) handleGlobalAction(created?.id ? { type: 'open_invoice', payload: { id: created.id } } : null, 'invoices');
  };

  const openInvoice = (invoiceId: string) => {
    setIsFormOpen(false);
    setEditingId(null);
    if (handleGlobalAction) handleGlobalAction({ type: 'open_invoice', payload: { id: invoiceId } }, 'invoices');
  };

  const openNew = () => {
    setEditingId(null);
    setIsFormOpen(true);
  };

  const openEdit = (quote: Quote) => {
    setEditingId(quote.id);
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingId(null);
  };

  const editingQuote = editingId ? quotes.find(q => q.id === editingId) : null;

  const handleSaveQuote = (data: QuoteData) => {
    if (!setQuotes) return;
    if (editingId) {
      setQuotes(prev => prev.map(q => q.id === editingId ? { ...q, ...data } : q));
    } else {
      const newQuote: Quote = {
        id: `q_${Date.now()}`,
        type: 'quote',
        invoiceNumber: getNextQuoteNumber(quotes),
        status: 'draft',
        ...data,
      };
      setQuotes(prev => [newQuote, ...(prev || [])]);
    }
    closeForm();
  };

  // Tre-punktsmenyn i listan (2026-11-20), som kundfakturorna men för offerter.
  const setQuoteStatus = (q: Quote, next: string, e?: React.MouseEvent | null) => {
    e?.stopPropagation?.();
    const stamp = new Date().toISOString().slice(0, 10);
    const extra = next === 'accepted' ? { acceptedAt: stamp } : next === 'rejected' ? { rejectedAt: stamp } : {};
    setQuotes!(prev => prev.map(x => (x.id === q.id ? { ...x, status: next, ...extra } : x)));
  };
  const duplicateQuote = (q: Quote) => {
    const today = new Date().toISOString().slice(0, 10);
    const valid = new Date(); valid.setDate(valid.getDate() + 30);
    const { id, invoiceId, invoicedAt, acceptedAt, rejectedAt, emailLog, ...rest } = q;
    const copy: Quote = { ...rest, id: `q_${Date.now()}`, type: 'quote', invoiceNumber: getNextQuoteNumber(quotes), status: 'draft', date: today, dueDate: valid.toISOString().slice(0, 10) };
    setQuotes!(prev => [copy, ...(prev || [])]);
    setEditingId(copy.id);
    setIsFormOpen(true);
  };
  const exportQuotesCsv = (list: Quote[]) => {
    const esc = (v: unknown) => { const x = String(v ?? ''); return /[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
    const head = [t('ui.offertnr'), t('ui.kund'), t('ui.datum'), t('lset.validTo'), t('ui.status'), t('ui.belopp')];
    const lines = list.map(q => [q.invoiceNumber, contacts.find(c => c.id === q.customerId)?.name || q.customerName || '', q.date, q.dueDate || '', getStatusStyle(getDisplayStatus(q)).label, String(Math.round(getTotal(q) * 100) / 100).replace('.', ',')].map(esc).join(';'));
    downloadCsv(`offerter_${new Date().toISOString().slice(0, 10)}.csv`, '\ufeff' + [head.join(';'), ...lines].join('\r\n'));
  };

  // Ordern räknas bara om den finns kvar (en borttagen order släpper offerten).
  const hasOrder = (q: Quote | null | undefined) => Boolean(q?.orderId) && (!orderIds || orderIds.has(q!.orderId!));

  const buildQuoteMenu = (q: Quote) => {
    const st = getDisplayStatus(q);
    const items: RowAction[] = [{ key: 'open', label: t('ui.q_menu_oppna'), icon: Eye, onClick: () => openEdit(q) }];
    if (st !== 'invoiced') items.push({ key: 'edit', label: t('ui.redigera'), icon: Pencil, onClick: () => openEdit(q) });
    if (st === 'sent' || st === 'expired') {
      items.push({ key: 'accept', label: t('ui.q_accepterade'), icon: CheckCircle2, onClick: (e) => setQuoteStatus(q, 'accepted', e) });
      items.push({ key: 'reject', label: t('ui.q_tackade_nej'), icon: XCircle, onClick: (e) => setQuoteStatus(q, 'rejected', e) });
    }
    if (st === 'accepted' || st === 'rejected') items.push({ key: 'undo', label: t('ui.q_andra_svar'), icon: RotateCcw, onClick: (e) => setQuoteStatus(q, 'sent', e) });
    // Order (2026-11-24): gör offerten till en order, eller öppna ordern den blev.
    if (hasOrder(q) && handleGlobalAction) items.push({ key: 'order', label: t('so.openOrder', { n: q.orderNumber || '' }), icon: ClipboardList, onClick: () => handleGlobalAction({ type: 'open_order', payload: { id: q.orderId } }, 'orders') });
    else if (onMakeOrder && st !== 'invoiced' && st !== 'rejected') items.push({ key: 'make-order', label: t('so.makeOrder'), icon: ClipboardList, onClick: (e) => { e?.stopPropagation?.(); onMakeOrder(q.id); } });
    if (st === 'invoiced' && q.invoiceId) items.push({ key: 'invoice', label: t('ui.visa_fakturan'), icon: FileText, onClick: () => openInvoice(q.invoiceId!) });
    else if (onConvert && !hasOrder(q)) items.push({ key: 'convert', label: onMakeOrder ? t('ui.konvertera_till_faktura') : t('ui.skapa_faktura'), icon: FileText, onClick: (e) => handleConvert(q, e) });
    items.push({ key: 'copy', label: t('ui.q_kopiera'), icon: Copy, onClick: () => duplicateQuote(q) });
    if (st === 'draft') { items.push({ divider: true }); items.push({ key: 'sent', label: t('ui.markera_som_skickad'), icon: Send, onClick: (e) => setQuoteStatus(q, 'sent', e) }); }
    items.push({ divider: true });
    items.push({ key: 'delete', label: t('ui.ta_bort'), icon: Trash2, variant: 'danger', onClick: (e) => handleDelete(q.id, e) });
    return items;
  };

  const getTotal = (q: Quote) => {
    return (q.rows || []).reduce((sum, r) => {
      const net = ((r.qty || 1) as number) * ((r.unitPrice || 0) as number) * (1 - ((r.discount || 0) as number) / 100);
      return sum + net + net * (((r.vatRate || 0) as number) / 100);
    }, 0);
  };

  if (isFormOpen) {
    return (
      <QuoteEditor
        // Ny instans per offert som öppnas — annars återanvänder React samma
        // state (kund/rader/datum) mellan olika offerter, precis som
        // motsvarande bugkritiska kommentar i Invoices.jsx (InvoiceForm)
        // beskriver.
        key={editingId || 'new'}
        quote={editingQuote}
        quotes={quotes}
        contacts={contacts}
        projects={projects}
        company={company}
        user={user}
        articles={articles}
        articleSearch={articleSearch}
        activeCompanyId={activeCompanyId}
        onSave={handleSaveQuote}
        onClose={closeForm}
        onConvert={editingQuote ? (e, latest) => handleConvert(editingQuote, e, latest) : null}
        onMakeOrder={editingQuote && onMakeOrder && !hasOrder(editingQuote) ? (e, latest) => { e?.stopPropagation(); setIsFormOpen(false); setEditingId(null); onMakeOrder(editingQuote.id, latest); } : null}
        onOpenOrder={hasOrder(editingQuote) && handleGlobalAction ? () => { setIsFormOpen(false); setEditingId(null); handleGlobalAction({ type: 'open_order', payload: { id: editingQuote!.orderId } }, 'orders'); } : null}
        onPersist={(data) => editingId && setQuotes!(prev => prev.map(q => (q.id === editingId ? { ...q, ...data } : q)))}
        onOpenInvoice={openInvoice}
        onSyncBeforeServerCall={onSyncBeforeServerCall}
      />
    );
  }

  /* Header i samma mönster som Kunder/Anställda och lön/Projekt/Granskning/
     Bokföring (Sida 43) — egen bg-card-header som stannar kvar medan bara
     tabellen/tomt-läget scrollar under, istället för den tidigare platta
     kolumnen där hela sidan (inklusive titel och knapp) scrollade bort i ett. */
  return (
    <div className={adminList && lp.width === 'narrow' ? 'lt-page-narrow' : undefined} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--bg-page)' }}>
      <ListPageHeader
        title={t('ui.offerter')}
        onSettings={adminList ? () => setSettingsOpen(true) : null}
        subtitle={t('ui.skapa_offerter_med_samma_mall_som_dina_fakturor')}
        actions={[
          { key: 'new', label: t('ui.ny_offert'), icon: Plus, onClick: openNew, variant: 'primary' },
        ]}
      />
      {/* Sökfältet ligger kvar i sidhuvudets kort (ListFilterBar, samma
          mönster som Bokförings filterrad) istället för att flyta löst
          ovanför tabellen på sidbakgrunden. */}
      <ListFilterBar
        count={filtered.length}
        countLabel={filtered.length === 1 ? t('ui.offert_2') : t('ui.offerter_2')}
        pageSize={adminList ? undefined : pageSize}
        onPageSizeChange={adminList ? undefined : setPageSize}
      >
        <div style={{ position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input type="text" placeholder={t('ui.sok_offert_eller_kund')} value={searchTerm} onChange={e => setSearchTerm(e.target.value)} style={listSearchInputStyle} />
        </div>
      </ListFilterBar>
      <ListSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} prefs={lp} onChange={setLp}
        actions={[
          { key: 'new', label: t('ui.ny_offert'), icon: Plus, onClick: openNew },
          { key: 'export', label: t('lset.exportQuotes'), icon: Download, onClick: () => exportQuotesCsv(filtered), disabled: filtered.length === 0 },
        ]}
        columns={[
          { key: 'number', label: t('ui.offertnr') }, { key: 'customer', label: t('ui.kund') }, { key: 'date', label: t('ui.datum') },
          { key: 'validTo', label: t('lset.validTo') }, { key: 'status', label: t('ui.status') }, { key: 'total', label: t('ui.belopp') },
        ]} />
      {quotes.length > 0 && (
        <div className="inv-pills" style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border)', padding: '10px 20px', display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, flexWrap: 'wrap' }}>
          {statusOptions.map(opt => {
            const count = opt.value === 'all' ? searched.length : (statusCounts[opt.value] || 0);
            if (count === 0 && opt.value !== statusFilter && opt.value !== 'all') return null;
            const isActive = statusFilter === opt.value;
            const neutral = opt.value === 'all';
            return (
              <button
                key={opt.value} type="button" onClick={() => setStatusFilter(opt.value)} aria-pressed={isActive}
                style={{
                  display: 'flex', alignItems: 'center', gap: '7px', padding: '4px 12px', minHeight: '30px', boxSizing: 'border-box', whiteSpace: 'nowrap',
                  background: neutral ? (isActive ? 'var(--bg-muted)' : 'transparent') : opt.bg,
                  border: opt.border || '1px solid transparent',
                  boxShadow: isActive ? '0 0 0 2px var(--bg-card), 0 0 0 3.5px ' + (neutral ? 'var(--text-secondary)' : opt.color) : 'none',
                  borderRadius: '999px', fontSize: '12px', fontWeight: isActive ? 700 : 600,
                  color: neutral ? 'var(--text-secondary)' : opt.color, cursor: 'pointer', fontFamily: 'inherit',
                }}
              >
                {opt.label}
                <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 16, height: 16, padding: '0 4px', borderRadius: '999px', fontSize: '10px', fontWeight: 700, background: opt.color === '#ffffff' ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.08)', color: neutral ? 'var(--text-secondary)' : opt.color }}>{count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Ingen padding längre — matchar "facit" (Bokföring/Verifikationer):
          tabellen sitter flush direkt under filterraden. Tomt-läget nedan
          behåller sin egen marginal (`margin`) eftersom det är ett
          fristående kort, inte en full-bredd-tabell. */}
      <div className={adminList ? `lt-wrap${lp.density === 'compact' ? ' lt-compact' : ''}` : undefined} style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
        {/* TABLE — bugkritiskt (kundfeedback, "white space"-genomgången): en
            tom lista visade tidigare bara EN paddad tabellrad ("Inga offerter
            skapade") längst upp i sidan, med hela resten av sidhöjden kvar som
            ren sidbakgrund under — den ensamma raden hade ingen egen flex-höjd
            att centrera sig i (den satt inuti tabellskalet, som i sig bara är
            lika hög som sitt innehåll). Precis samma mönster som Invoices.jsx
            redan löste rätt med `InvoiceEmptyState` (flex:1 + centrerat) —
            tomt tillstånd renderas nu som ett eget flex:1-block istället för
            att tvingas in i en tabellrad, så det centreras i den lediga ytan
            i stället för att kännas som ett trasigt, för glest ifyllt kort. */}
        {filtered.length === 0 ? (
          // Kundönskemål ("Fakturor är det som ser bra ut"): ingen egen
          // marginal/kant längre — fyller ytan flush mot filterraden och
          // sidorna, samma mönster som Fakturors tomma läge. Har nu även en
          // egen "Ny offert"-knapp (som Kontakters tomma läge) i stället
          // för att bara peka på knappen i headern ovanför.
          <div style={{
            flex: 1, minHeight: '320px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            gap: '10px', padding: '40px', textAlign: 'center',
            background: 'var(--bg-card)',
          }}>
            <div style={{ width: 56, height: 56, borderRadius: '999px', background: searchTerm ? 'var(--border-light)' : 'var(--bg-muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: searchTerm ? 'var(--text-muted)' : BRAND.green, marginBottom: '4px' }}>
              <NavQuotesIcon size={26} />
            </div>
            <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-main)' }}>
              {searchTerm ? t('ui.inga_offerter_matchar_din_sokning') : t('ui.inga_offerter_skapade')}
            </div>
            <div style={{ fontSize: '13.5px', color: 'var(--text-muted)', maxWidth: '320px' }}>
              {searchTerm ? t('ui.prova_att_rensa_sokningen_ovan') : t('ui.skapa_din_forsta_offert_for_att_komma_igang')}
            </div>
            {!searchTerm && (
              <button type="button" onClick={openNew} style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', padding: '10px 20px', marginTop: '8px', background: 'var(--accent)', color: 'white', border: 'none', borderRadius: '9px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>
                <Plus size={16} /> {t('ui.ny_offert')}
              </button>
            )}
          </div>
        ) : (
        /* Kundfeedback: en populerad (om än kort) lista ska inte centreras
           lodrätt — bara det helt tomma läget ovan. */
        <ListTable
          rowKey={q => q.id}
          onRowClick={openEdit}
          rowStyle={q => ({ background: QUOTE_ROW_BG[getDisplayStatus(q)] || undefined })}
          rows={visible}
          mobileList={q => {
            const s = getStatusStyle(getDisplayStatus(q));
            // Kundfeedback (skärmdump): raden inleddes med "—" så fort ingen
            // kund var vald — och en offert utan kund är just den man behöver
            // hitta igen. Offertnumret bär identiteten i stället, och att
            // kunden saknas står i klartext på metaraden.
            const customerName = contacts.find(c => c.id === q.customerId)?.name || q.customerName;
            const metaRest = `${q.date || ''}${q.dueDate ? ` · giltig t.o.m. ${q.dueDate}` : ''}`;
            return {
              dot: s.color,
              primary: customerName || `Offert ${q.invoiceNumber || ''}`.trim(),
              amount: `${getTotal(q).toLocaleString('sv-SE', { maximumFractionDigits: 0 })} kr`,
              meta: customerName
                ? `${q.invoiceNumber || '—'} · ${metaRest}`
                : t('ui.ingen_kund_vald_2', { metaRest }),
              pill: <span style={{ padding: '2px 8px', background: s.bg, color: s.color, borderRadius: '999px', fontSize: '10.5px', fontWeight: 700 }}>{s.label}</span>,
              // Åtgärdskolumnen (skapa faktura / ta bort) fanns bara i
              // desktoptabellen — på telefonen gick en offert därför att läsa
              // men inte att göra något med. Kundfeedback: "man får ej info …
              // ska vara bra som fakturering". Samma två handlers som
              // kolumnen använder, ingen egen logik. Ligger bakom ett svep åt
              // vänster (SwipeRow) i stället för som knappar på varje rad;
              // Skapa faktura finns också inne i offerten.
              swipeActions: [
                { key: 'convert', label: t('ui.skapa_faktura'), icon: FileText, tone: 'accent', onClick: (e) => handleConvert(q, e) },
                { key: 'delete', label: t('ui.ta_bort'), icon: Trash2, tone: 'danger', onClick: (e) => handleDelete(q.id, e) },
              ],
            };
          }}
          pageSize={adminList ? lp.pageSize : undefined}
          onPageSizeChange={adminList ? (n) => setLp({ pageSize: n }) : undefined}
          columns={([
            {
              key: 'invoiceNumber', label: t('ui.offertnr'), fontWeight: 600, color: 'var(--text-main)', render: q => (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <NavQuotesIcon size={16} color="var(--text-muted)" /> {q.invoiceNumber || '—'}
                </div>
              ),
            },
            { key: 'customer', label: t('ui.kund'), fontWeight: 500, wrap: true, render: q => contacts.find(c => c.id === q.customerId)?.name || q.customerName || '—' },
            { key: 'date', label: t('ui.datum'), render: q => q.date },
            ...(adminList && lp.cols.validTo ? [{ key: 'validTo', label: t('lset.validTo'), render: (q: Quote) => q.dueDate || '—' }] : []),
            {
              key: 'status', label: t('ui.status'), render: q => {
                const s = getStatusStyle(getDisplayStatus(q));
                return <span style={{ padding: '4px 10px', background: s.bg, color: s.color, borderRadius: '20px', fontSize: '11px', fontWeight: 600 }}>{s.label}</span>;
              },
            },
            { key: 'total', label: t('ui.belopp'), align: 'right', fontWeight: 500, render: q => `${getTotal(q).toLocaleString('sv-SE', { maximumFractionDigits: 0 })} kr` },
            {
              key: 'actions', label: '', align: 'right', width: '48px', render: q => (
                <span onClick={e => e.stopPropagation()}><RowActionMenu ariaLabel={t('ui.q_menu_aria', { n: q.invoiceNumber || '' })} items={buildQuoteMenu(q)} /></span>
              ),
            },
          ] as ListColumn<Quote>[]).filter(c => !adminList || c.key === 'actions' || c.key === 'validTo' || lp.cols[({ invoiceNumber: 'number', customer: 'customer', date: 'date', status: 'status', total: 'total' } as Record<string, string>)[c.key]] !== false)}
        />
        )}
      </div>
    </div>
  );
}
