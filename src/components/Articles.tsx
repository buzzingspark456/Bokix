import { readPageWidth } from './shared/ListSettings';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Download, Upload, Trash2, Pencil, Check, AlertTriangle, Search, ChevronDown, ChevronRight } from './icons';
import ListPageHeader, { ListFilterBar, listSearchInputStyle } from './shared/ListPageHeader';
import ListTable from './shared/ListTable';
import { AccountSearch } from './shared/SearchInputs';
import { confirmDialog } from './shared/ConfirmDialog';
import { showUndo, restoreAt } from './shared/undoToast';
import { articlesToCsv, parseArticleImport, legacyCsvToArticles, downloadCsv } from '../utils/csvRegister';
import ArticleImportPreview from './ArticleImportPreview';
import ArticlesRegister from './ArticlesRegister';
import ArticleForm, { nextArticleNumber } from './ArticleForm';
import InventoryNew from './Inventory';
import InventoryLegacy from './InventoryLegacy';
import PricingToolNew from './PricingTool';
import PricingToolLegacy from './PricingToolLegacy';
import { t } from '../i18n';
import { MobileFormMode, MobileFormBar } from './shared/MobileForm';
import { numberFormat } from '../utils/intlCache';
import type { ComponentProps } from 'react';
import type { Account, Invoice, Verification } from '../types/domain';
import type { Article } from './ArticleForm';

type RegisterProps = ComponentProps<typeof ArticlesRegister>;
type ImportPreview = { fileName: string; imported: Article[]; skippedInactive: number };

const fmt = (val: number | string | null | undefined) => numberFormat('sv-SE', { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format((val || 0) as number);

const inp: React.CSSProperties = {
  width: '100%', padding: '9px 12px', border: '1px solid var(--border)', borderRadius: '9px',
  fontSize: '14px', color: 'var(--text-main)', background: 'var(--bg-card)', outline: 'none',
  transition: 'all 0.15s', fontFamily: 'inherit', boxSizing: 'border-box',
};
const lbl: React.CSSProperties = { display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px', color: 'var(--text-main)' };
const req = <span style={{ color: 'var(--status-red-text)' }}> *</span>;

// Samma kort-sektionsmönster som Contacts.jsx (CustomerForm: "Ny kund") —
// se kommentaren vid redigeringsläget nedan för varför.
const sectionStyle: React.CSSProperties = { background: 'var(--bg-card)', borderRadius: '12px', border: '1px solid var(--border)', padding: '20px', marginBottom: '16px' };
const sectionTitleStyle: React.CSSProperties = { fontSize: '13px', fontWeight: 700, color: 'var(--text-main)', margin: '0 0 16px', textTransform: 'uppercase', letterSpacing: '0.03em' };
// gridTemplateColumns lever i CSS-klassen .form-row-2 (index.css), inte här
// — se samma kommentar i Contacts.jsx för varför (mobilens 1-kolumns-
// överskrivning kan annars inte nå en inline style).
const grid2: React.CSSProperties = { display: 'grid', gap: '16px' };

const UNITS = ['st', 'tim', 'kr', 'm', 'm²', 'kg', 'dag'];
const ROT_RUT_OPTIONS = [
  { value: 'none', label: t('ui.ingen') },
  { value: 'rot', label: 'ROT' },
  { value: 'rut', label: 'RUT' },
];

const newArticleId = () => (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `art_${Date.now()}_${Math.random().toString(36).slice(2)}`;

const emptyArticle = (): Article => ({
  type: 'tjanst', articleNumber: '', description: '', descriptionEn: '',
  unitPrice: 0, purchasePrice: '', unit: 'st', vatRate: 25, account: '3001',
  ean: '', rotRut: 'none', notes: '',
});

/**
 * Produkt-/artikelregistret — tidigare en liten modal (`ArticleRegisterModal`
 * i Invoices.jsx) man bara hittade via en diskret textlänk. Kundönskemål:
 * en riktig, hittbar sida ("en site där det står artiklar") som nås direkt
 * från profilmenyn (App.jsx), och samma register ska gå att välja från BÅDE
 * fakturor (Invoices.jsx: findArticleByNumber/applyArticleToRow) OCH offerter
 * (Quotes.jsx: matchar på benämning, se den filens findArticleByDescription).
 *
 * Kundfeedback (två omgångar):
 * 1) Formuläret kändes tomt (bara Artikelnr/Konto/Benämning/Pris/Moms) —
 *    bytte Artikelnr från obligatoriskt till valfritt "Fler fält"-fält
 *    (Benämning är den riktiga identiteten nu, som Fortnox/Bokio) och la
 *    till fler fält (Typ, Enhet, Inköpspris, EAN, ROT/RUT, Anteckningar,
 *    engelsk benämning).
 * 2) "Sökfältet ska vara i headern, ingen padding på sidorna, listan ska
 *    ligga direkt under headern" — bytte den fristående sökraden + en
 *    hemsnickrad <table> mot EXAKT samma "facit"-mönster som Offerter/
 *    Bokföring/Bank redan använder: ListPageHeader → ListFilterBar (sökfältet
 *    bor DÄR, i samma kort som headern, inte löst i innehållsytan) → en
 *    flush ListTable utan padding runt. Redigeringsläget blev av samma skäl
 *    en EGEN sida (egen ListPageHeader med Avbryt/Spara) istället för ett
 *    inline-kort ovanpå listan — samma mönster som QuoteEditor (Quotes.jsx).
 *
 * Samma company-data-fält (`articles`/`setArticles`) som redan finns i
 * App.jsx. Identitet: `id` (ny, tilldelas här) är den riktiga nyckeln —
 * Artikelnr är bara en valfri, mänsklig etikett numera och kan vara tomt.
 * Redigering/borttagning spårar den FAKTISKA arrayobjekt-referensen
 * (`editingOriginal`/`remove(a)` filtrerar på `x !== a`) istället för att
 * anta att id eller artikelnr finns — funkar därför även för gamla poster
 * som sparades innan `id` fanns.
 */
export default function Articles({ articles = [], setArticles, accounts = [], company, verifications = [], invoices = [], expenses = [], onAddVerification, setCompanyInfo, v2 = false, tradeIncluded = true, onShopifyImport = null, channelDays = [], channelAvailable = false, marginOn = false }: {
  articles?: Article[]; setArticles: RegisterProps['setArticles']; accounts?: Account[]; company: RegisterProps['company'] & ComponentProps<typeof PricingToolNew>['company'];
  verifications?: Verification[]; invoices?: Invoice[]; expenses?: ComponentProps<typeof InventoryNew>['expenses']; onAddVerification: ComponentProps<typeof InventoryNew>['onAddVerification'];
  setCompanyInfo?: RegisterProps['setCompanyInfo'] & ComponentProps<typeof PricingToolNew>['setCompanyInfo'];
  v2?: boolean; tradeIncluded?: boolean; onShopifyImport?: (() => Promise<{ articles?: Article[] }>) | null;
  channelDays?: RegisterProps['channelDays']; channelAvailable?: boolean; marginOn?: boolean;
}) {
  // Nya Lager och Prissättning bara för admin än så länge (2026-11-22).
  const Inventory = v2 ? InventoryNew : InventoryLegacy;
  const PricingTool = v2 ? PricingToolNew : PricingToolLegacy;
  // Flikar: Artiklar (registret), Lager (lagerlogg + värdering) och
  // Prissättning. De två sista behöver företagsdata och bokföring — utan
  // dem (t.ex. demoläget) visas bara registret.
  const [tab, setTab] = useState('articles');
  // Sidbredd (Smal/Bred) från artikellistans inställningar gäller alla tre flikarna.
  const readWidth = () => { let old; try { old = JSON.parse(localStorage.getItem('bokix.artReg.prefs') || '{}').width; } catch { /* privat läge */ } return readPageWidth(old, 'wide'); };
  const [pageWidth, setPageWidth] = useState(readWidth);
  const [regSettingsOpen, setRegSettingsOpen] = useState(false);
  useEffect(() => {
    const onPrefs = (e: Event) => setPageWidth((e as CustomEvent<{ width?: string }>).detail?.width === 'narrow' ? 'narrow' : 'wide');
    window.addEventListener('bokix:artprefs', onPrefs);
    return () => window.removeEventListener('bokix:artprefs', onPrefs);
  }, []);
  // Smal sidbredd sätts på hela sidan (lt-page-narrow), även sidhuvudet.
  const widthClass = '';
  const [editing, setEditing] = useState<Article | null>(null);
  const [editingOriginal, setEditingOriginal] = useState<Article | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [importMsg, setImportMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null); // { fileName, imported, skippedInactive }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return articles;
    return articles.filter(a =>
      (a.articleNumber || '').toLowerCase().includes(q) ||
      (a.description || '').toLowerCase().includes(q) ||
      (a.ean || '').toLowerCase().includes(q)
    );
  }, [articles, search]);

  const startNew = () => {
    // Admin: nästa lediga artikelnummer och den typ som är vanligast i registret.
    const base = emptyArticle();
    if (v2) {
      const goodsN = articles.filter(a => a.type === 'vara').length;
      Object.assign(base, { unitPrice: '', articleNumber: nextArticleNumber(articles), type: goodsN > articles.length - goodsN ? 'vara' : 'tjanst' });
    }
    setEditing(base); setEditingOriginal(null); setMoreOpen(false);
  };
  const startEdit = (a: Article) => {
    setEditing({ ...emptyArticle(), ...a });
    setEditingOriginal(a);
    setMoreOpen(Boolean((a.articleNumber || a.descriptionEn || a.purchasePrice || a.ean || (a.rotRut && a.rotRut !== 'none') || a.notes)));
  };
  const cancelEdit = () => { setEditing(null); setEditingOriginal(null); };

  const handleExportCsv = () => downloadCsv(`artiklar_${new Date().toISOString().split('T')[0]}.csv`, articlesToCsv(articles, { legacy: !v2 }));
  const handleImportClick = () => importFileRef.current?.click();
  // Hämta från Shopify (2026-12-08): butikens produkter, samma förhandsvisning som en fil.
  const handleShopifyImport = onShopifyImport ? async () => {
    setImportMsg({ type: 'success', text: t('shopify.productsLoading') });
    try {
      const { articles: imported = [] } = await onShopifyImport();
      setImportMsg(null);
      if (!imported.length) { setImportMsg({ type: 'error', text: t('shopify.productsEmpty') }); setTimeout(() => setImportMsg(null), 6000); return; }
      if (v2) setImportPreview({ fileName: 'Shopify', imported, skippedInactive: 0 });
      else applyImport(imported);
    } catch (err) {
      setImportMsg({ type: 'error', text: t('ui.kunde_inte_importera', { message: (err as Error).message }) });
      setTimeout(() => setImportMsg(null), 6000);
    }
  } : null;
  // Uppdaterar (matchar på artikelnr, när satt) om artikeln redan finns,
  // annars läggs en ny till — rader utan artikelnr i CSV:n blir alltid nya.
  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files![0];
    if (!file) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        // UTF-8 i första hand; annars Windows-1252 (äldre export från andra program).
        let text;
        try { text = new TextDecoder('utf-8', { fatal: true }).decode(ev.target!.result as ArrayBuffer); }
        catch { text = new TextDecoder('windows-1252').decode(ev.target!.result as ArrayBuffer); }
        const { articles: imported, skippedInactive } = v2 ? parseArticleImport(text) : { articles: legacyCsvToArticles(text), skippedInactive: 0 };
        if (imported.length === 0) throw new Error(t('ui.inga_giltiga_rader_hittades_kraver_minst_en_bena'));
        // Först en förhandsvisning (ArticleImportPreview), inget sparas än.
        if (v2) setImportPreview({ fileName: file.name, imported, skippedInactive });
        else applyImport(imported); // kunderna: direkt som förut (förhandsvisningen bara admin än)
      } catch (err) {
        setImportMsg({ type: 'error', text: t('ui.kunde_inte_importera', { message: (err as Error).message }) });
        setTimeout(() => setImportMsg(null), 6000);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  // Uppdaterar (matchar på artikelnr, när satt) om artikeln redan finns,
  // annars läggs en ny till. Räknas här och inte i en setArticles-funktion,
  // som körs först vid nästa rendering (antalen blev 0 i meddelandet).
  const applyImport = (imported: Article[]) => {
    const next = [...articles];
    let added = 0, updated = 0;
    imported.forEach(item => {
      const num = (item.articleNumber || '').trim().toLowerCase();
      let idx = num ? next.findIndex(a => (a.articleNumber || '').trim().toLowerCase() === num) : -1;
      // Shopify-varianter utan SKU känns igen på variantens id.
      if (idx === -1 && item.shopifyVariantId) idx = next.findIndex(a => a.shopifyVariantId === item.shopifyVariantId);
      // Befintlig artikel: fält som filen inte har (lager, bilder m.m.) behålls.
      const withId = idx !== -1 ? { ...next[idx], ...item, id: next[idx].id || newArticleId() } : { id: newArticleId(), ...item };
      if (idx === -1) { next.push(withId); added++; }
      else { next[idx] = withId; updated++; }
    });
    setArticles(next);
    setImportPreview(null);
    setImportMsg({ type: 'success', text: t('ui.ny_uppdaterad', { added, v1: added === 1 ? '' : 'a', updated, v3: updated === 1 ? '' : 'e' }) });
    setTimeout(() => setImportMsg(null), 6000);
  };

  const save = () => {
    const description = (editing!.description || '').trim();
    if (!description) return;
    const toNum = (v: unknown) => Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')) || 0;
    const next = { ...editing, description, articleNumber: (editing!.articleNumber || '').trim(), id: editing!.id || newArticleId(),
      unitPrice: toNum(editing!.unitPrice), purchasePrice: editing!.purchasePrice === '' || editing!.purchasePrice == null ? '' : toNum(editing!.purchasePrice) };
    setArticles(prev => {
      const idx = editingOriginal ? prev.indexOf(editingOriginal) : -1;
      if (idx !== -1) return prev.map((a, i) => i === idx ? next : a);
      return [...prev, next];
    });
    cancelEdit();
  };

  const remove = async (a: Article) => {
    const label = a.description || a.articleNumber || 'artikeln';
    // Tas bort direkt, med Ångra i notisen (shared/undoToast.js). Redan
    // sparade fakturor och offerter påverkas inte.
    const index = articles.indexOf(a);
    setArticles(prev => prev.filter(x => x !== a));
    showUndo({ message: t('ui.undo_borttagen', { name: label }), onUndo: () => setArticles(prev => restoreAt(prev, a, index)) });
  };

  // ── Redigeringsläge: kundfeedback ("ska se ut som Ny kund, inte så mycket
  // tomrum") — samma inline-mönster som Contacts.jsx (CustomerForm): en
  // enkel "← Tillbaka | Ny artikel"-rad, inga egna ListPageHeader/sidbyte,
  // och fälten grupperade i kompakta kort-sektioner (sectionStyle) med en
  // 2-kolumns-grid istället för en smal, flytande maxWidth-ruta mitt i en
  // annars tom sida. ──
  if (editing && v2) {
    return (
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', background: 'var(--bg-page)' }}>
        <ArticleForm article={editing} setArticle={setEditing as (update: (prev: Article) => Article) => void} isNew={!editingOriginal} articles={articles} accounts={accounts} onSave={save} onCancel={cancelEdit} />
      </div>
    );
  }
  if (editing) {
    const canSave = Boolean(editing.description!.trim());
    return (
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', background: 'var(--bg-page)' }}>
        <div className="mform-page" style={{ padding: '24px' }}>
          <MobileFormMode />
          <div className="mform-head" style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
            <button type="button" className="mform-back" onClick={cancelEdit} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: '13px', padding: 0 }}>
              <span className="mform-back-desk">{t('ui.tillbaka')}</span><span className="mform-back-phone">{t('ui.avbryt')}</span>
            </button>
            <span className="mform-sep" style={{ color: 'var(--border)' }}>|</span>
            <h2 className="mform-title" style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
              {editingOriginal ? t('ui.andra_artikel') : t('ui.ny_artikel')}
            </h2>
          </div>
          <MobileFormBar>
            <button type="submit" form="article-form" className="mform-bar-primary" disabled={!canSave}>{t('ui.spara_artikel')}</button>
          </MobileFormBar>

          <form id="article-form" onSubmit={e => { e.preventDefault(); save(); }}>
            <div style={sectionStyle}>
              <h3 style={sectionTitleStyle}>{t('ui.grunduppgifter')}</h3>
              <div className="form-row-2" style={grid2}>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={lbl}>{t('ui.benamning')}{req}</label>
                  <input style={inp} value={editing.description} onChange={e => setEditing(s => ({ ...s!, description: e.target.value }))} placeholder={t('ui.t_ex_konsulttimme')} />
                </div>
                <div>
                  <label style={lbl}>{t('ui.typ')}</label>
                  <select style={inp} value={editing.type} onChange={e => setEditing(s => ({ ...s!, type: e.target.value }))}>
                    <option value="vara">{t('ui.vara')}</option>
                    <option value="tjanst">{t('ui.tjanst')}</option>
                  </select>
                </div>
                <div>
                  <label style={lbl}>{t('ui.enhet')}</label>
                  <select style={inp} value={editing.unit} onChange={e => setEditing(s => ({ ...s!, unit: e.target.value }))}>
                    {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div>
                  <label style={lbl}>{t('ui.pris_exkl_moms')}{req}</label>
                  <div style={{ position: 'relative' }}>
                    <input type="number" style={{ ...inp, paddingRight: '44px' }} value={editing.unitPrice} onChange={e => setEditing(s => ({ ...s!, unitPrice: Number(e.target.value) }))} />
                    <span style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600 }}>{t('ui.sek')}</span>
                  </div>
                </div>
                <div>
                  <label style={lbl}>{t('ui.moms')}</label>
                  <select style={inp} value={editing.vatRate} onChange={e => setEditing(s => ({ ...s!, vatRate: Number(e.target.value) }))}>
                    {[0, 6, 12, 25].map(r => <option key={r} value={r}>{r} %</option>)}
                  </select>
                </div>
              </div>
            </div>

            <div style={sectionStyle}>
              <h3 style={sectionTitleStyle}>{t('ui.bokforing')}</h3>
              <label style={lbl}>{t('ui.bokforingskonto')}</label>
              <AccountSearch value={editing.account} onChange={code => setEditing(s => ({ ...s!, account: code }))} accounts={accounts} placeholder={t('ui.sok_konto')} />
            </div>

            <div style={sectionStyle}>
              <button
                type="button"
                onClick={() => setMoreOpen(v => !v)}
                style={{ display: 'flex', alignItems: 'center', gap: '4px', padding: 0, background: 'none', border: 'none', cursor: 'pointer', ...sectionTitleStyle, marginBottom: moreOpen ? '16px' : 0 }}
              >
                {moreOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {t('ui.fler_falt')}
              </button>
              {moreOpen && (
                <div className="form-row-2" style={grid2}>
                  <div>
                    <label style={lbl}>{t('ui.artikelnummer')}</label>
                    <input style={inp} value={editing.articleNumber} onChange={e => setEditing(s => ({ ...s!, articleNumber: e.target.value }))} placeholder={t('ui.t_ex_1001')} />
                  </div>
                  <div>
                    <label style={lbl}>{t('ui.inkopspris')}</label>
                    <input type="number" style={inp} value={editing.purchasePrice} onChange={e => setEditing(s => ({ ...s!, purchasePrice: e.target.value === '' ? '' : Number(e.target.value) }))} />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={lbl}>{t('ui.benamning_engelska')}</label>
                    <input style={inp} value={editing.descriptionEn} onChange={e => setEditing(s => ({ ...s!, descriptionEn: e.target.value }))} placeholder={t('ui.t_ex_consulting_hour')} />
                  </div>
                  <div>
                    <label style={lbl}>{t('ui.ean_streckkod')}</label>
                    <input style={inp} value={editing.ean} onChange={e => setEditing(s => ({ ...s!, ean: e.target.value }))} placeholder={t('ui.t_ex_7350000000000')} />
                  </div>
                  <div>
                    <label style={lbl}>{t('ui.rot_rut')}</label>
                    <select style={inp} value={editing.rotRut} onChange={e => setEditing(s => ({ ...s!, rotRut: e.target.value }))}>
                      {ROT_RUT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={lbl}>{t('ui.anteckningar')}</label>
                    <textarea style={{ ...inp, resize: 'vertical', minHeight: '64px' }} value={editing.notes} onChange={e => setEditing(s => ({ ...s!, notes: e.target.value }))} placeholder={t('ui.interna_anteckningar_om_artikeln')} />
                  </div>
                </div>
              )}
            </div>

            <div className="mform-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button type="button" onClick={cancelEdit} style={{ padding: '9px 18px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', fontWeight: 600, color: 'var(--text-main)', cursor: 'pointer' }}>
                {t('ui.avbryt')}
              </button>
              <button type="submit" disabled={!canSave} style={{ padding: '9px 18px', background: 'var(--accent)', border: 'none', borderRadius: '8px', fontSize: '14px', fontWeight: 600, color: 'white', cursor: canSave ? 'pointer' : 'not-allowed', opacity: canSave ? 1 : 0.6 }}>
                {t('ui.spara_artikel')}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // ── Listläge: samma "facit" som Offerter/Bokföring/Bank — sökfältet bor
  // i ListFilterBar (en del av headerkortet), och listan sitter flush direkt
  // under, utan sidopadding. ──
  return (
    <div className={v2 ? (pageWidth === 'narrow' ? 'lt-page-narrow' : 'lt-page-wide-cap') : undefined} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--bg-page)' }}>
      <ListPageHeader
        title={tradeIncluded ? t('nav.articles') : t('nav.articlesOnly')}
        onSettings={v2 && tab === 'articles' ? () => setRegSettingsOpen(true) : null}
        tabs={setCompanyInfo && tradeIncluded ? {
          items: [{ id: 'articles', label: t('ui.artiklar') }, { id: 'inventory', label: t('ui.lager') }, { id: 'pricing', label: t('ui.prissattning') }],
          activeId: tab, onChange: setTab,
        } : undefined}
        actions={tab !== 'articles' && tradeIncluded ? [] : [
          // Admin: Importera och Exportera finns i listans inställningar (2026-11-24).
          ...(v2 ? [] : [
            { label: t('ui.exportera'), icon: Download, onClick: handleExportCsv, variant: 'secondary' },
            { label: t('ui.importera'), icon: Upload, onClick: handleImportClick, variant: 'secondary' },
          ]),
          { label: t('ui.ny_artikel'), icon: Plus, onClick: startNew, variant: 'primary' },
        ]}
      >
        {importMsg && (
          <div style={{ margin: '12px 0 0', padding: '8px 12px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', background: importMsg.type === 'success' ? 'var(--status-green-bg)' : 'var(--status-red-bg)', color: importMsg.type === 'success' ? 'var(--status-green-text)' : 'var(--status-red-text)' }}>
            {importMsg.type === 'success' ? <Check size={14} /> : <AlertTriangle size={14} />}
            {importMsg.text}
          </div>
        )}
      </ListPageHeader>
      <input type="file" ref={importFileRef} accept=".csv" style={{ display: 'none' }} onChange={handleImportFile} />
      {importPreview && (
        <ArticleImportPreview {...importPreview} existing={articles} onConfirm={applyImport} onCancel={() => setImportPreview(null)} />
      )}

      {tradeIncluded && tab === 'inventory' && setCompanyInfo && (
        <div className={`art-tab${widthClass}`} style={{ flex: 1, overflowY: 'auto' }}>
          <Inventory channelDays={channelDays} channelAvailable={channelAvailable} marginOn={marginOn} articles={articles} invoices={invoices} expenses={expenses} company={company} verifications={verifications} onAddVerification={onAddVerification} setCompanyInfo={setCompanyInfo} onAddArticle={() => { setTab('articles'); setEditing({ ...emptyArticle(), type: 'vara' }); setEditingOriginal(null); setMoreOpen(true); }} />
        </div>
      )}
      {tradeIncluded && tab === 'pricing' && setCompanyInfo && (
        <div className={`art-tab${widthClass}`} style={{ flex: 1, overflowY: 'auto' }}>
          <PricingTool articles={articles} setArticles={setArticles} company={company} setCompanyInfo={setCompanyInfo} />
        </div>
      )}

      {(tab === 'articles' || !tradeIncluded) && v2 && (
        <div className={`art-tab${widthClass}`} style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
          <ArticlesRegister
            channelDays={channelDays}
            articles={articles} setArticles={setArticles} company={company} setCompanyInfo={setCompanyInfo} invoices={invoices}
            onEdit={startEdit} onNew={startNew}
            onDuplicate={(a: Article) => { setEditing({ ...emptyArticle(), ...a, id: undefined, articleNumber: v2 ? nextArticleNumber(articles) : '', description: `${a.description} ${t('artReg.copySuffix')}` }); setEditingOriginal(null); setMoreOpen(true); }} onImport={handleImportClick} onShopifyImport={handleShopifyImport} onExport={handleExportCsv} showStock={tradeIncluded}
            {...(v2 ? { settingsOpen: regSettingsOpen, onSettingsOpenChange: setRegSettingsOpen } : {})} />
        </div>
      )}
      {tab === 'articles' && !v2 && <ListFilterBar count={filtered.length} countLabel={filtered.length === 1 ? t('ui.artikel_2') : t('ui.artiklar_2')}>
        <div style={{ position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input type="text" placeholder={t('ui.sok_benamning_artikelnr_eller_ean')} value={search} onChange={e => setSearch(e.target.value)} style={listSearchInputStyle} />
        </div>
      </ListFilterBar>}

      {/* Flush direkt under filterraden, ingen padding — samma "facit" som
          Offerter/Bokföring/Bank. */}
      {tab === 'articles' && !v2 && <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
        <ListTable
          rowKey={a => (a.id || a.articleNumber) as string}
          rows={filtered}
          onRowClick={startEdit}
          emptyMessage={articles.length === 0 ? t('ui.inga_artiklar_sparade_annu_lagg_till_din_forsta') : t('ui.inga_artiklar_matchar_sokningen')}
          mobileList={a => ({
            primary: a.description,
            amount: `${fmt(a.unitPrice)} kr`,
            meta: a.articleNumber ? t('ui.moms_3', { articleNumber: a.articleNumber, vatRate: a.vatRate }) : t('ui.moms_2', { vatRate: a.vatRate }),
          })}
          columns={[
            { key: 'description', label: t('ui.benamning'), fontWeight: 600, color: 'var(--text-main)', render: a => a.description },
            { key: 'articleNumber', label: t('ui.artikelnr'), render: a => a.articleNumber || '—' },
            { key: 'unitPrice', label: t('ui.pris'), align: 'right', color: 'var(--text-main)', render: a => `${fmt(a.unitPrice)} kr` },
            { key: 'vatRate', label: t('ui.moms'), align: 'right', render: a => `${a.vatRate}%` },
            {
              key: 'actions', label: '', align: 'right', width: 80,
              render: a => (
                <span onClick={e => e.stopPropagation()}>
                  <button onClick={() => startEdit(a)} title={t('ui.andra')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)', marginRight: '10px', padding: '2px' }}><Pencil size={14} /></button>
                  <button onClick={() => remove(a)} title={t('ui.ta_bort')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ef4444', padding: '2px' }}><Trash2 size={14} /></button>
                </span>
              ),
            },
          ]}
        />
      </div>}
    </div>
  );
}
