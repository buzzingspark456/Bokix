import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Receipt, X, ZoomIn, ZoomOut, ExternalLink, Maximize2 } from '../icons';
import { useSignedUrl } from '../../utils/signedUrls';
import { t } from '../../i18n';
import { loadPdfjs } from '../../utils/pdfjs';
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';

// PDF:en ritas med pdf.js, sida för sida i rutans bredd (2026-11-17).
// Webbläsarens egen visare visade en miniatyrspalt och klippte sidan i en
// smal ruta. Går ritningen inte (gammal webbläsare, nätfel) används den
// ändå, som reserv.
const MAX_PDF_PAGES = 20;
function PdfPages({ url, label, fallback, fitPage = false, zoom = 1 }: { url: string; label: string; fallback: React.ReactElement; fitPage?: boolean; zoom?: number }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | null = null;
    setDoc(null);
    setFailed(false);
    loadPdfjs()
      .then(pdfjs => { task = pdfjs.getDocument({ url }); return task!.promise; })
      .then(d => { if (!cancelled) setDoc(d); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; try { task?.destroy(); } catch { /* inget */ } };
  }, [url]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // fitPage (Mejl, 2026-11-27): bredden väljs så att hela första sidan ryms
    // på höjden också, ingen skrollning. Annars sidans bredd som förut.
    let ratio = 0;
    const measure = () => {
      const byWidth = Math.floor(el.clientWidth - 36);
      if (!fitPage || !ratio) return Math.max(fitPage ? 120 : 200, byWidth);
      return Math.max(120, Math.min(byWidth, Math.floor((el.clientHeight - 28) * ratio)));
    };
    const ro = new ResizeObserver(() => {
      clearTimeout(timer!);
      timer = setTimeout(() => setWidth(measure()), 120);
    });
    ro.observe(el);
    if (fitPage && doc) {
      doc.getPage(1).then(p => { const v = p.getViewport({ scale: 1 }); ratio = v.width / v.height; setWidth(measure()); }).catch(() => setWidth(measure()));
    } else setWidth(measure());
    return () => { clearTimeout(timer!); ro.disconnect(); };
  }, [doc]);

  if (failed) return fallback;
  return (
    <div ref={boxRef} className={`dv-pdf${fitPage && zoom === 1 ? ' dv-pdf-fit' : ''}${zoom > 1 ? ' dv-pdf-zoomed' : ''}`} aria-label={label}>
      {!doc && <span className="dv-pdf-wait">{t('ui.hamtar_underlaget')}</span>}
      {doc && width > 0 && Array.from({ length: Math.min(doc.numPages, MAX_PDF_PAGES) }, (_, i) => (
        <PdfPage key={i} doc={doc} pageNumber={i + 1} width={width} zoom={zoom} onFail={() => setFailed(true)} />
      ))}
    </div>
  );
}

function PdfPage({ doc, pageNumber, width, zoom = 1, onFail }: { doc: PDFDocumentProxy; pageNumber: number; width: number; zoom?: number; onFail: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    let renderTask: RenderTask | null = null;
    doc.getPage(pageNumber).then(page => {
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      // Högst 1,6 gånger sidans egen storlek: en liten sida i en bred ruta
      // blir annars suddig och onödigt stor.
      // Zoom (2026-12-06): samma knappar som för bilder, i steg av passad bredd.
      const cssWidth = Math.min(width, base.width * 1.6) * zoom;
      const scale = cssWidth / base.width;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: scale * ratio });
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = `${Math.floor(cssWidth)}px`;
      canvas.style.height = `${Math.floor(cssWidth * base.height / base.width)}px`;
      renderTask = page.render({ canvasContext: canvas.getContext('2d')!, viewport, canvas });
      return renderTask.promise;
    }).catch(err => { if (!cancelled && err?.name !== 'RenderingCancelledException') onFail(); });
    return () => { cancelled = true; try { renderTask?.cancel(); } catch { /* inget */ } };
  }, [doc, pageNumber, width, zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={canvasRef} />;
}


// ── Dokumentvisaren ─────────────────────────────────────────────────────
// EN visare för alla underlag i appen: kvittot i Utgifter (bredvid
// formuläret) och verifikationens bifogade underlag (i fullskärm). Två
// snarlika kopior hade garanterat divergerat — den ena fick zoom och
// inline-PDF, den andra blev kvar som "Visa PDF" i en ny flik, vilket var
// exakt skillnaden mellan de två ytorna innan den här filen fanns.
//
// Vad visaren gör, och varför:
//  - PDF renderas INLINE, inte som en länk. Poängen med att se underlaget
//    är att kunna läsa av belopp och datum medan man fyller i fälten; en
//    länk till en ny flik betyder att man lämnar formuläret för att göra
//    just det.
//  - Bilder går att zooma. Kvitton är fotade med mobilen, ofta sneda och
//    små, och en fit-to-box-bild räcker sällan för att läsa småtexten.
//  - Bakgrunden är en FAST mörk ton i båda teman. Ett dokument läses mot
//    en neutral, mörk platta i varje dokumentvisare som finns, och
//    underlag är nästan alltid vita.
//
// Zoomen sätter en BREDD i procent, inte transform: scale(). En skalad
// bild spiller ut utanför sin egen låda och blir oåtkomlig i en centrerad
// flexbox (det går inte att skrolla till kanterna); en bredare bild gör
// ytan faktiskt skrollbar. Se .dv-* i index.css.
//
// Zoomen går i steg om 10 procentenheter av den passade storleken (1 =
// "Passa"). Tidigare fasta steg (100 → 150 → 200 %) gjorde att det första
// trycket på + hoppade ett halvt varv för långt, särskilt på mobilen.
const FIT_ZOOM = 1;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
const ZOOM_STEP = 0.1;
const stepZoom = (z: number, dir: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((z + dir * ZOOM_STEP) * 10) / 10));
// Samma brytpunkt som kvittovyns staplade läge (index.css, max-width: 860px).
const isNarrowScreen = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 860px)').matches;

/** Filnamnet ur en Storage-URL, utan att fälla vyn på en trasig %-sekvens. */
function fileNameFromUrl(url: string | null | undefined, fallback: string) {
  if (!url) return fallback;
  const raw = url.split('/').pop()!.split('?')[0];
  if (!raw) return fallback;
  try { return decodeURIComponent(raw); } catch { return raw; }
}

/**
 * Dokumentpanelen: verktygsrad + visningsyta. Fyller sin förälder.
 *
 * `type` är filens MIME-typ när den är känd (receiptType/attachmentType).
 * Saknas den gissar vi på filändelsen i URL:en — ett underlag sparat innan
 * typen började lagras ska inte tappa sin förhandsvisning.
 */
/**
 * `highlight`: { box: { x, y, w, h } (andelar 0–1 av bilden), label } — en ruta
 * som ritas ovanpå en bild, där avläsningen hittade ett värde (kvittovyn,
 * Expenses.jsx). Bara för bilder: en PDF visas i webbläsarens egen visare,
 * där inget går att rita.
 */
// `initialZoom`: öppna på t.ex. 0.8 (80 % av passad storlek) så att hela
// underlaget syns med luft runt. Tills man själv zoomar är det 80 % av
// YTAN (följer med när ytan ändrar storlek), inte ett fast pixelmått.
// En PDF får samma zoom via #zoom=.
export interface DocumentHighlight { box?: { x: number; y: number; w: number; h: number } | null; label?: string | null }

interface DocumentPaneProps {
  url: string | null | undefined;
  type?: string | null;
  name?: string | null;
  emptyText?: React.ReactNode;
  className?: string;
  expandable?: boolean;
  imageTools?: React.ReactNode;
  highlight?: DocumentHighlight | null;
  initialZoom?: number;
  fitPage?: boolean;
}

export function DocumentPane({ url, type, name, emptyText, className = '', expandable = false, imageTools = null, highlight = null, initialZoom = FIT_ZOOM, fitPage = false }: DocumentPaneProps) {
  const activeUrl = useSignedUrl(url);
  const [zoom, setZoom] = useState(initialZoom);
  // true = startzoomen gäller fortfarande, räknad som andel av ytan.
  const [relative, setRelative] = useState(true);
  const fitLike = relative || zoom === FIT_ZOOM;
  const [imgFailed, setImgFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  // Var motivet (själva bilden, inte elementets låda) ligger i visarytan.
  const [imgRect, setImgRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const measureImgRect = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) { setImgRect(null); return; }
    const elW = img.clientWidth; const elH = img.clientHeight;
    let w = elW; let h = elH;
    if (img.classList.contains('dv-img-fit')) {
      const ratio = img.naturalWidth / img.naturalHeight;
      if (elW / elH > ratio) { h = elH; w = elH * ratio; } else { w = elW; h = elW / ratio; }
    }
    setImgRect({ left: img.offsetLeft + (elW - w) / 2, top: img.offsetTop + (elH - h) / 2, width: w, height: h });
  };
  // Bildens SYNLIGA bredd i "Passa"-läget, så att 110 % blir 10 % större än vad
  // man ser just nu. Bildelementet fyller hela ytan och ritar motivet med
  // object-fit: contain, så elementets egen bredd är större än det synliga
  // kvittot (ett stående kvitto får tomt på sidorna). Mäts elementet direkt
  // hoppar första zoomsteget långt förbi det man såg. Därför räknas
  // contain-storleken ut ur bildens egna proportioner.
  const fitWidthRef = useRef(0);
  const measureFitWidth = () => {
    const img = imgRef.current;
    if (!img) return 0;
    const box = img.getBoundingClientRect();
    const { naturalWidth: nw, naturalHeight: nh } = img;
    if (!nw || !nh || !box.width || !box.height) return box.width;
    return Math.min(box.width, (box.height * nw) / nh);
  };
  const changeZoom = (dir: number) => {
    // I startläget är bilden ritad i `zoom` av ytan, så den passade
    // bredden är det man ser delat med zoomen.
    if (relative) { fitWidthRef.current = measureFitWidth() / (zoom || 1); setRelative(false); }
    else if (zoom === FIT_ZOOM) fitWidthRef.current = measureFitWidth();
    setZoom(stepZoom(zoom, dir));
  };

  // Ny fil i samma panel: börja om från passa-i-rutan och ge en bild som
  // förut misslyckades en ny chans.
  useEffect(() => { setZoom(initialZoom); setRelative(true); setImgFailed(false); setExpanded(false); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  // Den signerade länken kommer strax efter `url` (se useSignedUrl). Ett
  // fel på en tidigare länk ska inte fastna när den giltiga väl är här.
  useEffect(() => { setImgFailed(false); }, [activeUrl]);
  // Privat fil som fortfarande signeras: visa ingenting som kan misslyckas.
  const pending = Boolean(url) && !activeUrl;

  const kind = useMemo(() => {
    if (!url) return 'none';
    if (type?.startsWith('image/')) return 'image';
    if (type === 'application/pdf') return 'pdf';
    const ext = (url.split('?')[0].split('.').pop() || '').toLowerCase();
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif'].includes(ext)) return 'image';
    if (ext === 'pdf') return 'pdf';
    return 'unknown';
  }, [url, type]);

  const label = name || fileNameFromUrl(url, 'Underlag');
  const isImage = kind === 'image' && !imgFailed;
  const isPdf = kind === 'pdf' && !pending;

  // Måtten ändras med zoom, fönsterstorlek och när bilden laddats klart.
  useEffect(() => {
    const img = imgRef.current;
    if (!isImage || !img || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => measureImgRect());
    ro.observe(img);
    measureImgRect();
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isImage, activeUrl, zoom]);
  // Inzoomat: skrolla så att den markerade raden syns.
  useEffect(() => {
    if (highlight && !fitLike) markRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [highlight, zoom]);

  return (
    <div className={`dv-doc ${className}`.trim()}>
      <div className="dv-bar">
        <span className="dv-name" title={label}>
          <FileText size={14} style={{ flexShrink: 0, opacity: 0.7 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{url ? label : t('ui.inget_underlag')}</span>
        </span>
        <span className="dv-tools">
          {/* Egna knappar för en bild, t.ex. Justera kanter i kvittovyn. */}
          {isImage && imageTools}
          {(isImage || isPdf) && (
            <>
              <button type="button" className="dv-btn" onClick={() => (isPdf ? setZoom(z => stepZoom(z, -1)) : changeZoom(-1))} disabled={zoom <= ZOOM_MIN} aria-label={t('ui.zooma_ut')} title={t('ui.zooma_ut')}>
                <ZoomOut size={15} />
              </button>
              <span className="dv-zoom">{zoom === FIT_ZOOM ? t('ui.passa') : `${Math.round(zoom * 100)}%`}</span>
              <button type="button" className="dv-btn" onClick={() => (isPdf ? setZoom(z => stepZoom(z, 1)) : changeZoom(1))} disabled={zoom >= ZOOM_MAX} aria-label={t('ui.zooma_in')} title={t('ui.zooma_in')}>
                <ZoomIn size={15} />
              </button>
            </>
          )}
          {expandable && url && (
            <button type="button" className="dv-btn dv-expand" onClick={() => setExpanded(true)} aria-label={t('ui.visa_i_helskarm')} title={t('ui.visa_i_helskarm')}>
              <Maximize2 size={14} /> <span className="dv-expand-label">{t('ui.helskarm')}</span>
            </button>
          )}
          {activeUrl && (
            <a className="dv-btn" href={activeUrl} target="_blank" rel="noopener noreferrer" title={t('ui.oppna_filen_i_en_ny_flik')}>
              <ExternalLink size={14} /> {t('ui.oppna')}
            </a>
          )}
        </span>
      </div>

      <div className="dv-body" style={kind === 'pdf' ? { padding: 0 } : { position: 'relative' }}>
        {pending ? (
          <div className="dv-empty"><span>{t('ui.hamtar_underlaget')}</span></div>
        ) : isImage ? (
          <img
            ref={imgRef}
            className={`dv-img${fitLike ? ' dv-img-fit' : ''}`}
            src={activeUrl as string | undefined}
            alt={label}
            onError={() => setImgFailed(true)}
            onLoad={measureImgRect}
            // På mobil öppnar ett tryck på kvittot helskärmsvyn, där det går
            // att zooma och panorera utan att formuläret ligger i vägen.
            onClick={expandable && fitLike && isNarrowScreen() ? () => setExpanded(true) : undefined}
            style={fitLike
              ? { ...(expandable ? { cursor: 'zoom-in' } : {}), ...(zoom !== FIT_ZOOM ? { width: `${zoom * 100}%`, height: `${zoom * 100}%` } : {}) }
              : { width: fitWidthRef.current ? `${Math.round(fitWidthRef.current * zoom)}px` : `${zoom * 100}%`, maxWidth: 'none', maxHeight: 'none' }}
          />
        ) : kind === 'pdf' ? (
          <PdfPages url={activeUrl as string} label={label} fitPage={fitPage} zoom={zoom} fallback={<iframe className="dv-frame" src={initialZoom !== FIT_ZOOM ? `${activeUrl}#zoom=${Math.round(initialZoom * 100)}&navpanes=0` : `${activeUrl}#navpanes=0&view=FitH`} title={label} />} />
        ) : (
          <div className="dv-empty">
            <Receipt size={38} strokeWidth={1.5} />
            <span>
              {imgFailed
                ? t('ui.bilden_gar_inte_att_visa_i_den_har_webblasaren_t')
                : url
                  ? t('ui.filformatet_gar_inte_att_forhandsvisa_har_oppna')
                  : emptyText || t('ui.inget_underlag_ar_sparat_har_annu')}
            </span>
          </div>
        )}
        {isImage && highlight?.box && imgRect && (
          <div
            ref={markRef}
            className="dv-mark"
            aria-hidden="true"
            style={{
              left: imgRect.left + highlight.box.x * imgRect.width - 4,
              top: imgRect.top + highlight.box.y * imgRect.height - 3,
              width: highlight.box.w * imgRect.width + 8,
              height: highlight.box.h * imgRect.height + 6,
            }}
          >
            {highlight.label && <span className="dv-mark-label">{highlight.label}</span>}
          </div>
        )}
      </div>
      {expanded && <DocumentLightbox url={url} type={type} name={name} onClose={() => setExpanded(false)} />}
    </div>
  );
}

/**
 * Samma panel, men som en egen helskärmsvy ovanpå sidan — för ytor där
 * underlaget inte får plats bredvid formuläret (verifikationens
 * "Visa i fullstorlek"). Esc stänger, precis som andra modaler i appen.
 */
export function DocumentLightbox({ url, type, name, onClose }: { url: string | null | undefined; type?: string | null; name?: string | null; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="dv-lightbox" role="dialog" aria-modal="true" aria-label={name || t('ui.kvitto_eller_fil')}>
      <DocumentPane url={url} type={type} name={name} />
      <button type="button" className="dv-close" onClick={onClose} aria-label={t('ui.stang')}>
        <X size={18} />
      </button>
    </div>
  );
}

export default DocumentPane;
