// Betalfil för leverantörsfakturor (2026-11-28): samma bankformat som lönerna
// (ISO 20022 pain.001.001.03, salaryPaymentFile.js). Filen laddas upp i
// internetbanken, som visar betalningarna och låter dig godkänna med BankID.
//
// - Bankgiro: CdtrAcct/Othr med SchmeNm/Prtry "BGNR" (Bankgirots och de
//   svenska bankernas sätt att ange ett bankgironummer i pain.001).
// - IBAN: CdtrAcct/IBAN, med BIC om leverantören har en.
// - Plusgiro tas inte med: bankerna kräver olika uppgifter för plusgiro i
//   filen, så de betalas hellre i banken än att filen gissar.
// - OCR blir en strukturerad referens (SCOR), annars fakturanumret som text.
// - Varje faktura betalas på förfallodagen, eller i dag om den passerat.
import { isValidIban } from './salaryPaymentFile';

export interface PaymentSupplier { name?: string; bankgiro?: string | null; iban?: string | null; swift?: string | null; plusgiro?: string | null }
export type PaymentTarget =
  | { kind: 'bankgiro'; bankgiro: string }
  | { kind: 'iban'; iban: string; bic: string }
  | { kind: null; reason: 'plusgiro' | 'missing' };
export interface PayableInvoice { id?: string; supplier?: PaymentSupplier | null; amount?: unknown; dueDate?: string; ocrNumber?: string | null; invoiceNumber?: string | null; [key: string]: unknown }
export type IncludedPayment<I> = Omit<I, 'amount'> & { amount: number; target: Exclude<PaymentTarget, { kind: null }>; date: string };
export type ExcludedPayment<I> = I & { reason: string };
export interface PaymentCompany { name?: string; iban?: string | null; bic?: string | null }
export interface SupplierPaymentFile<I> { xml: string; included: Array<IncludedPayment<I>>; excluded: Array<ExcludedPayment<I>>; ctrlSum: number }

const escapeXml = (s: unknown): string => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const digits = (s: unknown): string => String(s || '').replace(/\D/g, '');
const todayIso = () => new Date().toISOString().slice(0, 10);

/** Hur fakturan kan betalas med filen: { kind: 'bankgiro'|'iban', ... } eller { kind: null, reason }. */
export function supplierPaymentTarget(supplier: PaymentSupplier | null | undefined): PaymentTarget {
  const bg = digits(supplier?.bankgiro);
  if (bg.length >= 7 && bg.length <= 8) return { kind: 'bankgiro', bankgiro: bg };
  const iban = String(supplier?.iban || '').replace(/\s+/g, '').toUpperCase();
  if (iban && isValidIban(iban)) return { kind: 'iban', iban, bic: String(supplier?.swift || '').replace(/\s+/g, '').toUpperCase() };
  if (supplier?.plusgiro) return { kind: null, reason: 'plusgiro' };
  return { kind: null, reason: 'missing' };
}

/**
 * invoices: [{ id, invoiceNumber, ocrNumber, amount, dueDate, supplier: { name, bankgiro, iban, swift, plusgiro } }]
 * Returnerar { xml, included, excluded, ctrlSum }.
 */
export function buildSupplierPaymentFile<I extends PayableInvoice>({ company, invoices, today = todayIso() }: { company?: PaymentCompany | null; invoices: I[]; today?: string }): SupplierPaymentFile<I> {
  const included: Array<IncludedPayment<I>> = [];
  const excluded: Array<ExcludedPayment<I>> = [];
  for (const inv of invoices) {
    const target = supplierPaymentTarget(inv.supplier);
    const amount = Math.round(Number(inv.amount || 0) * 100) / 100;
    if (!target.kind || !(amount > 0)) { excluded.push({ ...inv, reason: !(amount > 0) ? 'amount' : (target as { reason: string }).reason }); continue; }
    included.push({ ...inv, amount, target: target as IncludedPayment<I>['target'], date: inv.dueDate && inv.dueDate > today ? inv.dueDate : today });
  }
  const debtorIban = String(company?.iban || '').replace(/\s+/g, '').toUpperCase();
  const debtorBic = String(company?.bic || '').replace(/\s+/g, '').toUpperCase();
  const name = escapeXml(company?.name || 'Företag');
  const msgId = `LEV-${today}-${Date.now()}`;
  const ctrlSum = included.reduce((s, i) => s + i.amount, 0);

  const tx = (inv: IncludedPayment<I>, i: number) => {
    const ocr = digits(inv.ocrNumber);
    const acct = inv.target.kind === 'bankgiro'
      ? `<CdtrAcct><Id><Othr><Id>${(inv.target as { bankgiro: string }).bankgiro}</Id><SchmeNm><Prtry>BGNR</Prtry></SchmeNm></Othr></Id></CdtrAcct>`
      : `${(inv.target as { bic: string }).bic ? `<CdtrAgt><FinInstnId><BICFI>${escapeXml((inv.target as { bic: string }).bic)}</BICFI></FinInstnId></CdtrAgt>` : ''}<CdtrAcct><Id><IBAN>${escapeXml((inv.target as { iban: string }).iban)}</IBAN></Id></CdtrAcct>`;
    const agentFirst = inv.target.kind === 'iban' && inv.target.bic;
    const rmt = ocr
      ? `<RmtInf><Strd><CdtrRefInf><Tp><CdOrPrtry><Cd>SCOR</Cd></CdOrPrtry></Tp><Ref>${ocr}</Ref></CdtrRefInf></Strd></RmtInf>`
      : `<RmtInf><Ustrd>${escapeXml(`Faktura ${inv.invoiceNumber || ''}`.trim())}</Ustrd></RmtInf>`;
    // pain.001-ordning i CdtTrfTxInf: PmtId, Amt, CdtrAgt, Cdtr, CdtrAcct, RmtInf.
    const agent = agentFirst ? acct.slice(0, acct.indexOf('<CdtrAcct>')) : '';
    const account = agentFirst ? acct.slice(acct.indexOf('<CdtrAcct>')) : acct;
    return `
      <CdtTrfTxInf>
        <PmtId><EndToEndId>LEV-${i + 1}-${escapeXml(digits(inv.invoiceNumber).slice(-20) || inv.id).slice(0, 25)}</EndToEndId></PmtId>
        <Amt><InstdAmt Ccy="SEK">${inv.amount.toFixed(2)}</InstdAmt></Amt>
        ${agent}<Cdtr><Nm>${escapeXml((inv.supplier as PaymentSupplier | null | undefined)?.name || 'Leverantör')}</Nm></Cdtr>
        ${account}
        ${rmt}
      </CdtTrfTxInf>`;
  };

  // En betalningsomgång per datum.
  const byDate = new Map<string, string[]>();
  included.forEach((inv, i) => { const list = byDate.get(inv.date) || []; list.push(tx(inv, i)); byDate.set(inv.date, list); });
  const groups = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b));
  const pmtInf = groups.map(([date, txs], g) => {
    const sum = included.filter(i => i.date === date).reduce((s, i) => s + i.amount, 0);
    return `
    <PmtInf>
      <PmtInfId>${escapeXml(`${msgId}-${g + 1}`)}</PmtInfId>
      <PmtMtd>TRF</PmtMtd>
      <NbOfTxs>${txs.length}</NbOfTxs>
      <CtrlSum>${sum.toFixed(2)}</CtrlSum>
      <ReqdExctnDt>${date}</ReqdExctnDt>
      <Dbtr><Nm>${name}</Nm></Dbtr>
      <DbtrAcct><Id><IBAN>${escapeXml(debtorIban)}</IBAN></Id></DbtrAcct>
      <DbtrAgt><FinInstnId><BICFI>${escapeXml(debtorBic)}</BICFI></FinInstnId></DbtrAgt>${txs.join('')}
    </PmtInf>`;
  }).join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <CstmrCdtTrfInitn>
    <GrpHdr>
      <MsgId>${escapeXml(msgId)}</MsgId>
      <CreDtTm>${new Date().toISOString().slice(0, 19)}</CreDtTm>
      <NbOfTxs>${included.length}</NbOfTxs>
      <CtrlSum>${ctrlSum.toFixed(2)}</CtrlSum>
      <InitgPty><Nm>${name}</Nm></InitgPty>
    </GrpHdr>${pmtInf}
  </CstmrCdtTrfInitn>
</Document>`;
  return { xml, included, excluded, ctrlSum };
}

export function downloadSupplierPaymentFile<I extends PayableInvoice>(args: Parameters<typeof buildSupplierPaymentFile<I>>[0]): SupplierPaymentFile<I> {
  const result = buildSupplierPaymentFile(args);
  if (!result.included.length) throw new Error('Ingen av fakturorna kan betalas med filen (bankgiro eller IBAN saknas).');
  const blob = new Blob([result.xml], { type: 'application/xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `leverantorsbetalningar-${todayIso()}.xml`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return result;
}
