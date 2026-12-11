import React, { useEffect, useState } from 'react';
import { Check, AlertCircle, Minus, ScanLine } from '../icons';
import { t as tr } from '../../i18n';
import type { InvoiceDetails } from '../../utils/invoiceDetails';

// Avläsningsupplevelsen som kvitton och verifikationer delar: skannerlinjen
// över dokumentet och checklistan över vad som hittades. Här ligger också
// tiderna, så att båda ställena känns likadana.

// Läsningen tar minst så här lång tid, även när texten hinner bli klar
// fortare (en digital PDF läses på några hundra millisekunder). Ett svar på
// en tiondels sekund ser ut som en gissning; en tydlig genomläsning där
// skannerlinjen hinner svepa några varv över kvittot känns som det den är,
// en kontrollerad avläsning, och ger användaren tid att se att något händer.
export const MIN_SCAN_MS = 5000;
// Fälten fylls i ett i taget med den här fördröjningen, i stället för alla
// på en gång, så att man ser vad som hittades och i vilken ordning.
export const REVEAL_STEP_MS = 280;
// Ett dokument som redan lästs tidigare (text i cachen) behöver ingen lång
// genomläsning, bara en kort uppvisning.
export const CACHED_SCAN_MS = 900;

// Vad skannern säger medan den läser. De beskriver vad avläsningen faktiskt
// gör i tur och ordning, och byts var 1,1 sekund.
export const SCAN_MESSAGES = [
  tr('ui.scan_texten'),
  tr('ui.scan_leverantor'),
  tr('ui.scan_datum'),
  tr('ui.scan_belopp'),
  tr('ui.scan_moms'),
  tr('ui.scan_konto'),
];

// Rådet om fotot, när bilden är det som sätter gränsen för avläsningen
// (photoAdvice i utils/ocrReceipt.js mäter skärpa, ljus och hur stor del av
// bilden kvittot är). Ett konkret råd — vad som är fel och vad man gör åt det —
// i stället för "kunde inte läsas": det är enda sättet användaren kan få en
// bättre avläsning på nästa försök.
export const PHOTO_HINTS: Record<string, string> = {
  blurry: tr('ui.foto_suddig'),
  dark: tr('ui.foto_mork'),
  far: tr('ui.foto_langt'),
  multiple: tr('ui.foto_flera_kvitton'),
};

export function photoHintText(code: string | null | undefined) {
  return PHOTO_HINTS[code as string] || null;
}

// Fälten som avläsningen försöker fylla i, i den ordning de visas upp.
export const OCR_ITEMS = [
  { key: 'supplier', label: tr('ui.leverantor') },
  { key: 'date', label: tr('ui.datum') },
  { key: 'receiptNumber', label: tr('ui.nummer') },
  { key: 'amount', label: tr('ui.belopp') },
  { key: 'vatRate', label: tr('ui.moms') },
  { key: 'costAccount', label: tr('ui.konto_2') },
];

/** Texten dokumentet lästes som, hopfälld. Så ser man varför ett fält blev som det blev. */
export function ReadText({ text }: { text?: string | null }) {
  if (!text) return null;
  return (
    <details className="rc-read-text">
      <summary>{tr('ui.visa_texten_som_lastes')}</summary>
      <pre>{text}</pre>
    </details>
  );
}

/** Uppgifterna från fakturan som inte bokförs: vart pengarna ska och när. */
export function ReadDetails({ details }: { details?: Partial<InvoiceDetails> | null }) {
  if (!details) return null;
  const rows = [
    { label: tr('ui.org_nr_kort'), value: details.orgNr, guess: details.orgNrGuessed },
    { label: tr('ui.forfallodatum'), value: details.dueDate },
    { label: tr('ui.ocr_nummer'), value: details.ocrNumber, guess: details.ocrNumberGuessed },
    { label: tr('ui.bankgiro'), value: details.bankgiro, guess: details.bankgiroGuessed },
    { label: tr('ui.plusgiro_kort'), value: details.plusgiro, guess: details.plusgiroGuessed },
  ].filter(row => row.value);
  return (
    <dl className="rc-read-details">
      {rows.map(row => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd><b>{row.value}</b>{row.guess && <span>{tr('ui.kontrollera')}</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Skannerlinjen som sveper uppifrån och ned över dokumentet medan det läses. */
export function ScanOverlay({ detail, flush = false }: { detail?: React.ReactNode; flush?: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI(n => (n + 1) % SCAN_MESSAGES.length), 1100);
    return () => clearInterval(t);
  }, []);
  return (
    <div className={`rc-scan${flush ? ' rc-scan-flush' : ''}`} role="status" aria-live="polite">
      <span className="rc-scan-corner rc-scan-tl" />
      <span className="rc-scan-corner rc-scan-tr" />
      <span className="rc-scan-corner rc-scan-bl" />
      <span className="rc-scan-corner rc-scan-br" />
      <div className="rc-scan-line" />
      <div className="rc-scan-pill">
        <ScanLine size={16} />
        <div className="rc-scan-text">
          <div className="rc-scan-msg" key={i}>{SCAN_MESSAGES[i]}</div>
          {detail && <div className="rc-scan-detail">{detail}</div>}
          <div className="rc-scan-bar"><span /></div>
        </div>
      </div>
    </div>
  );
}

/** Checklistan över vad som hittades, som fylls i medan fälten visas upp. */
/** Fältets läge: 'found', 'history', 'guess', 'suggest' eller 'missing'. */
export type OcrFieldState = string | null | undefined;

export function OcrChecklist({ scanning, revealed, items = OCR_ITEMS }: { scanning?: boolean; revealed: Record<string, OcrFieldState>; items?: { key: string; label: string }[] }) {
  return (
    <div className="rc-ocr-list" aria-live="polite">
      {items.map(item => {
        const st = revealed[item.key];
        return (
          <div key={item.key} className={`rc-ocr-item${st ? ` rc-ocr-${st === 'history' ? 'found' : st === 'suggest' ? 'guess' : st}` : ''}`}>
            <span className="rc-ocr-icon">
              {st === 'found' || st === 'history' ? <Check size={12} strokeWidth={3} />
                : st === 'guess' || st === 'suggest' ? <AlertCircle size={12} strokeWidth={2.5} />
                  : st === 'missing' ? <Minus size={12} strokeWidth={3} />
                    : <span className={scanning ? 'rc-ocr-spin' : 'rc-ocr-wait'} />}
            </span>
            <span className="rc-ocr-label">{item.label}</span>
            <span className="rc-ocr-state">{st === 'found' ? tr('ui.avlast') : st === 'history' ? tr('ui.som_tidigare') : st === 'guess' ? tr('ui.kontrollera') : st === 'suggest' ? tr('ui.forslag') : st === 'missing' ? tr('ui.hittades_inte') : ''}</span>
          </div>
        );
      })}
    </div>
  );
}
