// Kvittoläsning med Google Cloud Vision (/api/ocr-vision, EU). Beslut
// 2026-10-24: i appen läses kvitton, både foton och PDF:er, BARA av Vision,
// upp till 50 000 läsningar i månaden (räknas på servern). Är kvoten slut
// (429) eller svarar Vision inte blir det "Kunde inte läsas"; den egna
// läsningen (Tesseract) tar inte över. Texten tolkas av parseReceiptText.
import { supabase as client } from '../supabaseClient';
import type { SupabaseClient } from '@supabase/supabase-js';

// supabaseClient.js ger en tom ersättare utan nycklar (lokalt); här används den riktiga typen.
const supabase = client as SupabaseClient;
import { reportOcrError } from './errorReporting';
import { rowsFromLayout } from './visionRows';

const CLOUD_TIMEOUT_MS = 20000;
// Svarade servern att månadens kvot är slut skickas inget mer under besöket,
// så att ingen bild laddas upp i onödan.
let quotaReached = false;
// Hur senaste Vision-försöket gick ('ok', 'kvot slut', 'svarade 403' …), för
// felrapporten när hela avläsningen misslyckas (se ocrCache.js).
let lastCloudStatus = '';
// Företaget kvittona läses för (sätts av App.jsx), så att servern räknar mot
// rätt plan. Nås planens gräns sägs det till en gång per besök.
let ocrCompanyId = '';
export const setOcrCompany = (id: string | null | undefined): void => { if (id !== ocrCompanyId) { ocrCompanyId = id || ''; quotaReached = false; } };
export const lastCloudReadStatus = (): string => lastCloudStatus;
const docType = (doc: { kind?: string } | null | undefined) => (doc?.kind === 'pdf' ? 'pdf' : 'bild');

/** Behöver avläsningen hjälp? Oläsbart, inget belopp, gissat belopp eller moms som inte går ihop. */
export function needsCloudReading(parsed: { unreadable?: unknown; notReceipt?: unknown; amount?: unknown; amountGuessed?: unknown; vatMismatch?: unknown } | null | undefined): boolean {
  if (!parsed) return false;
  if (parsed.unreadable) return true;
  if (parsed.notReceipt) return false;
  return !parsed.amount || Boolean(parsed.amountGuessed) || Boolean(parsed.vatMismatch);
}

/**
 * Läser dokumentet med Vision. Returnerar { text, lines } (lines: raderna med
 * läge på fotot, för markeringarna i kvittovyn), eller null om det inte gick
 * eller kvoten är slut (då blir det "Kunde inte läsas", se ocrCache.js).
 */
export async function readWithCloud(input: File | Blob, { quad = null }: { quad?: unknown } = {}): Promise<{ text: string; lines: unknown[] | null } | null> {
  if (quotaReached) { lastCloudStatus = 'kvot slut'; return null; }
  let doc: { kind: string; content: unknown } | null = null;
  try {
    const { documentForCloud, laterPdfPagesText } = await import('./ocrReceipt');
    // ocrReceipt.js är fortfarande JS och typar quad som null.
    doc = await (documentForCloud as (i: File | Blob, o: { quad?: unknown }) => ReturnType<typeof documentForCloud>)(input, { quad });
    if (!doc) { lastCloudStatus = 'inte skickad (för stor eller okänd fil)'; return null; }
    const { data: { session } = { session: null } } = await supabase.auth.getSession();
    if (!session?.access_token) { lastCloudStatus = 'inte inloggad'; return null; }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CLOUD_TIMEOUT_MS);
    try {
      const response = await fetch('/api/ocr-vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ [doc.kind]: doc.content, company_id: ocrCompanyId || undefined }),
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 429 && (payload?.code === 'quota' || payload?.code === 'plan_quota')) quotaReached = true;
      if (response.status === 429 && payload?.code === 'plan_quota' && typeof window !== 'undefined') {
        // Kom ihåg att gränsen nåddes den här månaden, så att Köp 100 till
        // visas under Prenumeration → Användning (OcrTopupCard.jsx).
        try { localStorage.setItem(`bokix.ocrQuota.${ocrCompanyId || '-'}`, new Date().toISOString().slice(0, 7)); } catch { /* privat läge */ }
        window.dispatchEvent(new CustomEvent('bokix:ocr-plan-quota', { detail: { limit: payload.limit, plan: payload.plan, message: payload.error } }));
      }
      if (!response.ok) {
        lastCloudStatus = quotaReached ? 'kvot slut' : `svarade ${response.status}`;
        // Kvoten är ett väntat läge; allt annat ska synas i /internal.
        if (!quotaReached) reportOcrError(`Vision svarade ${response.status}`, { fileType: docType(doc), cloud: String(payload?.error || '') });
        return null;
      }
      const text = typeof payload?.text === 'string' && payload.text.trim() ? payload.text : null;
      lastCloudStatus = text ? 'ok' : 'ingen text';
      if (!text) return null;
      // Radernas läge gäller hela fotot; med egna hörn skickades bara ett
      // uträtat utsnitt, och då stämmer lägena inte mot fotot i kvittovyn.
      const laterPages = await laterPdfPagesText(input);
      // Raderna efter var de står på bilden, så att även en cachad läsning har dem.
      const firstPage = (Array.isArray(payload.lines) && rowsFromLayout(payload.lines)) || text;
      return { text: laterPages ? `${firstPage}\n${laterPages}` : firstPage, lines: !quad && Array.isArray(payload.lines) ? payload.lines : null };
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    const err = e as { name?: string; message?: string } | null;
    console.warn('[OCR] Reservläsningen misslyckades, behåller den egna:', err?.name || err);
    const timedOut = err?.name === 'AbortError';
    lastCloudStatus = timedOut ? 'tog för lång tid' : 'anropet misslyckades';
    reportOcrError(timedOut ? 'Vision tog för lång tid' : `Vision-anropet misslyckades: ${err?.message || err}`, { fileType: docType(doc) });
    return null;
  }
}
