// Underlag att koppla (2026-11-14). Kvitton och fakturor som sparats utan
// avläsning ligger i company.documents tills de kopplas till en
// verifikation. Lagen kräver att verifikationen visar var underlaget finns
// (BFL 5 kap. 7 §), så en fil som aldrig kopplas räcker inte; därför
// påminner Bokix om filer som legat länge.
//
// Post: { id, url, name, type, uploadedAt, uploadedBy, linkedVerificationId?, linkedAt? }
import { hasUnderlag } from './reportLedgers';
import type { LedgerVerification } from './reportLedgers';

export interface LooseDocument {
  id: string;
  url?: string;
  name?: string;
  type?: string;
  uploadedAt?: string;
  uploadedBy?: string | null;
  linkedVerificationId?: unknown;
  linkedAt?: string;
}

type AttachmentFile = { url?: string; name?: string; type?: string };
type LinkableVerification = LedgerVerification & { id?: unknown; attachmentName?: string; attachmentType?: string; attachments?: AttachmentFile[] | unknown };

export const STALE_DAYS: number = 30;

const day = (s: unknown) => String(s || '').slice(0, 10);

export function newDocument({ url, name, type }: { url?: string; name?: string; type?: string }, uploadedBy: string | null = null, now: Date = new Date()): LooseDocument {
  return {
    id: `doc_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
    url, name: name || 'Underlag', type: type || '',
    uploadedAt: now.toISOString(),
    uploadedBy,
  };
}

export function unlinkedDocuments<D extends Partial<LooseDocument>>(documents: Array<D | null | undefined> | null | undefined): D[] {
  return (documents || []).filter((d): d is D => Boolean(d && d.url && !d.linkedVerificationId));
}

/** Okopplade underlag som legat mer än STALE_DAYS dagar. */
export function staleDocuments<D extends Partial<LooseDocument>>(documents: Array<D | null | undefined> | null | undefined, now: Date = new Date(), days: number = STALE_DAYS): D[] {
  const limit = now.getTime() - days * 86400000;
  return unlinkedDocuments(documents).filter(d => new Date(d.uploadedAt as string).getTime() < limit);
}

/** Ett datum i filnamnet ("2026-03-15", "20260315" eller "15-03-2026"), annars null. */
export function dateFromName(name: unknown): string | null {
  const s = String(name || '');
  let m = /(20\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /(0[1-9]|[12]\d|3[01])[-_.](0[1-9]|1[0-2])[-_.](20\d{2})/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

/**
 * Verifikationer som underlaget troligen hör till: bokförda, utan underlag,
 * närmast datumet i filnamnet (eller uppladdningsdagen). Högst `limit`.
 */
export function suggestVerifications<V extends LedgerVerification>(doc: { name?: string; uploadedAt?: string } | null | undefined, verifications: V[] | null | undefined, limit: number = 5): V[] {
  const target = dateFromName(doc?.name) || day(doc?.uploadedAt);
  const t = target ? Date.parse(target) : NaN;
  return (verifications || [])
    .filter(v => (v.status || 'booked') !== 'draft' && v.date && !hasUnderlag(v))
    .map(v => ({ v, dist: isNaN(t) ? 0 : Math.abs(Date.parse(day(v.date)) - t) }))
    .sort((a, b) => a.dist - b.dist || String(b.v.date).localeCompare(String(a.v.date)))
    .slice(0, limit)
    .map(x => x.v);
}

/**
 * Kopplar underlaget till verifikationen. Har verifikationen redan en fil
 * läggs den nya i `attachments`. Returnerar { verifications, documents }.
 */
export function linkDocument<V extends LinkableVerification, D extends LooseDocument>(
  verifications: V[],
  documents: D[],
  docId: unknown,
  verificationId: unknown,
  now: Date = new Date(),
): { verifications: V[]; documents: D[] } {
  const doc = (documents || []).find(d => d.id === docId);
  if (!doc) return { verifications, documents };
  const file: AttachmentFile = { url: doc.url, name: doc.name, type: doc.type };
  const nextVers = (verifications || []).map(v => {
    if (v.id !== verificationId) return v;
    if (!v.attachmentUrl) return { ...v, attachmentUrl: doc.url, attachmentName: doc.name, attachmentType: doc.type || '' };
    return { ...v, attachments: [...(Array.isArray(v.attachments) ? v.attachments : []), file] };
  });
  const nextDocs = documents.map(d => (d.id === docId ? { ...d, linkedVerificationId: verificationId, linkedAt: now.toISOString() } : d));
  return { verifications: nextVers, documents: nextDocs };
}
