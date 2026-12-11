// Ladda ner alla underlag (2026-11-13). En zip-fil per räkenskapsår (eller
// hela bokföringen) med varje verifikations underlag, namngivet efter
// verifikationen ("A031.pdf"), och en förteckning i Excel som visar vilken
// fil som hör till vilken verifikation och vilka som saknar underlag. Det är
// vad en revisor behöver, och vad den som flyttar till ett annat program
// behöver ta med sig (SIE-filen innehåller bara siffrorna).
import { hasUnderlag } from './reportLedgers';
import { createZip } from './zipStore';
import { buildWorkbook } from './excelExport';
import { getSignedStorageUrl } from './signedUrls';
import type { LedgerVerification } from './reportLedgers';

type XlsxModule = typeof import('xlsx');
type Range = { from: string; to: string } | null | undefined;
type Attachment = { url?: string; attachmentUrl?: string; name?: string; attachmentName?: string; type?: string; attachmentType?: string };
type UnderlagVerification = LedgerVerification & { number?: string | number | null; description?: string; attachmentName?: string; attachmentType?: string; attachments?: Attachment[] | unknown; originalLocation?: string };
type UnderlagFile = { url: string; name?: string; type?: string; fileName: string; number: string | number; date: string; description: string };
type IndexRow = { number: string | number; date: string; description: string; file: string; status: string };
export interface UnderlagZipResult { zip: Uint8Array<ArrayBuffer>; fileCount: number; failed: number; missing: number }

const isBooked = (v: { status?: string } | null | undefined) => (v?.status || 'booked') !== 'draft';
const day = (s: unknown) => String(s || '').slice(0, 10);

function extOf(name: unknown, type: string | undefined): string {
  const fromName = /\.([a-z0-9]{1,5})(?:\?|$)/i.exec(String(name || ''));
  if (fromName) return fromName[1].toLowerCase();
  if (/pdf/i.test(type || '')) return 'pdf';
  if (/png/i.test(type || '')) return 'png';
  if (/webp/i.test(type || '')) return 'webp';
  return 'jpg';
}

/** Filerna som hör till verifikationerna i intervallet, med filnamn i zip:en. */
export function collectUnderlag(verifications: UnderlagVerification[] | null | undefined, range: Range): { files: UnderlagFile[]; index: IndexRow[]; verificationCount: number } {
  const vers = (verifications || [])
    .filter(v => isBooked(v) && v.date && (!range || (day(v.date) >= range.from && day(v.date) <= range.to)))
    .sort((a, b) => day(a.date).localeCompare(day(b.date)) || String(a.number || '').localeCompare(String(b.number || ''), 'sv', { numeric: true }));
  const used = new Set<string>();
  const files: UnderlagFile[] = [];
  const index: IndexRow[] = [];
  for (const v of vers) {
    const list: Array<{ url: string; name?: string; type?: string }> = [];
    if (v.attachmentUrl) list.push({ url: v.attachmentUrl, name: v.attachmentName, type: v.attachmentType });
    for (const a of (Array.isArray(v.attachments) ? v.attachments : []) as Array<Attachment | null | undefined>) {
      const url = a?.url || a?.attachmentUrl;
      if (url && url !== v.attachmentUrl) list.push({ url, name: a.name || a.attachmentName, type: a.type || a.attachmentType });
    }
    const base = String(v.number || 'utan-nummer').replace(/[^\wåäöÅÄÖ-]+/g, '_');
    list.forEach((f, i) => {
      let fileName = `${base}${list.length > 1 ? `-${i + 1}` : ''}.${extOf(f.name || f.url, f.type)}`;
      let n = 2;
      while (used.has(fileName)) fileName = `${base}-${n++}.${extOf(f.name || f.url, f.type)}`;
      used.add(fileName);
      files.push({ ...f, fileName, number: v.number || '', date: day(v.date), description: v.description || '' });
    });
    if (list.length === 0) {
      index.push({ number: v.number || '', date: day(v.date), description: v.description || '', file: '', status: hasUnderlag(v) ? (v.originalLocation ? `Finns: ${v.originalLocation}` : 'Skapad av Bokix') : 'Saknar underlag' });
    }
  }
  return { files, index, verificationCount: vers.length };
}

const asDate = (iso: unknown) => { const [y, m, d] = String(iso).split('-').map(Number); return y ? new Date(Date.UTC(y, m - 1, d)) : ''; };

/**
 * Hämtar filerna och bygger zip:en. `fetchFile(url)` ger filens bytes (går
 * att byta ut i test). Filer som inte går att hämta står i förteckningen.
 * Returnerar { zip: Uint8Array, fileCount, failed }.
 */
// folder: lägger underlagen i en mapp ("Underlag/"). extraFiles: fler filer
// först i zip:en (paketet till Skatteverket, utils/authorityPackage.js).
export async function buildUnderlagZip(
  verifications: UnderlagVerification[] | null | undefined,
  range: Range,
  { XLSX, fetchFile, onProgress, documents = [], folder = '', extraFiles = [] }: {
    XLSX?: XlsxModule;
    fetchFile: (url: string) => Promise<Uint8Array | undefined>;
    onProgress?: (done: number, total: number) => void;
    documents?: Array<{ url?: string; name?: string; uploadedAt?: string; linkedVerificationId?: unknown } | null | undefined>;
    folder?: string;
    extraFiles?: Array<{ name: string; data: Uint8Array }>;
  },
): Promise<UnderlagZipResult> {
  const collected = collectUnderlag(verifications, range);
  const index = collected.index;
  // Underlag som inte kopplats till någon verifikation än (utils/looseDocuments.js)
  // följer med i mappen Okopplade, så att inget saknas för revisorn.
  const loose = (documents || []).filter((d): d is { url: string; name?: string; uploadedAt?: string } => Boolean(d && d.url && !d.linkedVerificationId)).map((d, i) => ({
    url: d.url, fileName: `Okopplade/${String(i + 1).padStart(3, '0')}_${String(d.name || 'underlag').replace(/[\/:*?"<>|]+/g, '_')}`,
    number: '', date: String(d.uploadedAt || '').slice(0, 10), description: 'Ej kopplat till verifikation',
  }));
  const files = [...collected.files, ...loose];
  const zipFiles: Array<{ name: string; data: Uint8Array }> = [];
  const rows: IndexRow[] = [];
  let failed = 0;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    onProgress?.(i + 1, files.length);
    try {
      const data = await fetchFile(f.url);
      zipFiles.push({ name: folder + f.fileName, data: data as Uint8Array });
      rows.push({ number: f.number, date: f.date, description: f.description, file: f.fileName, status: 'Bifogad' });
    } catch {
      failed += 1;
      rows.push({ number: f.number, date: f.date, description: f.description, file: f.fileName, status: 'Kunde inte hämtas' });
    }
  }
  const all = [...rows, ...index].sort((a, b) => a.date.localeCompare(b.date) || String(a.number).localeCompare(String(b.number), 'sv', { numeric: true }));
  if (XLSX) {
    const wb = buildWorkbook(XLSX, [{
      name: 'Förteckning',
      columns: [
        { key: 'number', label: 'Verifikation', width: 12 }, { key: 'date', label: 'Datum', width: 11, type: 'date' },
        { key: 'description', label: 'Text', width: 40 }, { key: 'file', label: 'Fil', width: 18 }, { key: 'status', label: 'Underlag', width: 28 },
      ],
      rows: all.map(r => ({ ...r, date: asDate(r.date) })),
    }]);
    zipFiles.unshift({ name: `${folder}Forteckning.xlsx`, data: new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })) });
  }
  return { zip: createZip([...extraFiles, ...zipFiles]), fileCount: files.length - failed, failed, missing: index.filter(r => r.status === 'Saknar underlag').length };
}

/** Webbläsarversionen: hämtar via signerade länkar och laddar ner zip:en. */
export async function downloadUnderlagZip(
  verifications: UnderlagVerification[] | null | undefined,
  range: Range,
  fileLabel: string,
  onProgress?: (done: number, total: number) => void,
  documents: Array<{ url?: string; name?: string; uploadedAt?: string; linkedVerificationId?: unknown } | null | undefined> = [],
): Promise<UnderlagZipResult> {
  const XLSX = await import('xlsx');
  const fetchFile = async (url: string) => {
    const signed = await getSignedStorageUrl(url);
    const res = await fetch(signed);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  };
  const result = await buildUnderlagZip(verifications, range, { XLSX, fetchFile, onProgress, documents });
  const blob = new Blob([result.zip], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `underlag_${fileLabel}.zip`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return result;
}
