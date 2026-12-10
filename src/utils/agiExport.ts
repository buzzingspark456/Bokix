import jsPDF from 'jspdf';
import type { ComputedPayroll, ComputedRow, PayrollCompany, PayrollTotals } from './payrollTypes';

// Ingen automatisk inlämning mot Skatteverkets AGI-API byggs här: den
// verkliga inlämningen kräver arbetsgivarens egen BankID-signering. Den här
// filen är PDF-sammanställningen — huvuduppgift (totaler) + individuppgift
// (per anställd, med personnummer) — som täcker exakt de fält
// arbetsgivardeklarationens e-tjänst frågar efter, för den som fyller i för
// hand. Filen som laddas upp i e-tjänsten ("Deklarera via fil") byggs i
// agiXml.js, efter Skatteverkets tekniska beskrivning och XSD-schema.

const fmtKr = (v: number | null | undefined): string => `${Math.round(v || 0).toLocaleString('sv-SE')} kr`;

/**
 * `computedRows`: [{ row, computed }] från PayrollRunDetail — samma data
 * som redan används för att räkna ut lönekörningens totaler, så PDF:en
 * aldrig kan visa andra siffror än vad som redan syns på skärmen.
 */
/**
 * Har den anställda något att deklarera den här perioden? Samma regel som
 * AGI-filen (agiXml.js): lön, förmån eller avdragen skatt. Den som står på
 * 0 kr visas inte i arbetsgivardeklarationen (kundrapport Hembiet 2026-11-27).
 */
export function hasAgiData(computed: ComputedPayroll | null | undefined): boolean {
  if (!computed) return false;
  const benefits = (computed.payLines || []).some(l => l.kind === 'benefit' && (Number(l.amount) || 0) !== 0);
  return ['gross', 'tax'].some(k => Math.round(Number(computed[k]) || 0) !== 0) || benefits || Math.round(Number(computed.benefits) || 0) !== 0;
}

export interface AgiPdfArgs {
  company: PayrollCompany | null | undefined;
  period: string;
  computedRows: ComputedRow[];
  totals: Pick<PayrollTotals, 'employerFee' | 'tax'>;
}

export function generateAgiPdf({ company, period, computedRows, totals }: AgiPdfArgs): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const marginX = 48;
  let y = 56;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Arbetsgivardeklaration (AGI) — sammanställning', marginX, y);
  y += 22;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(company?.name || 'Företag', marginX, y);
  y += 16;
  if (company?.orgNr) { doc.text(`Org.nr: ${company.orgNr}`, marginX, y); y += 16; }
  doc.text(`Redovisningsperiod: ${period}`, marginX, y);
  y += 28;

  // ── Huvuduppgift ──
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Huvuduppgift', marginX, y);
  y += 20;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  const huvuduppgift: Array<[string, number]> = [
    ['Summa arbetsgivaravgifter', totals.employerFee],
    ['Summa avdragen skatt', totals.tax],
  ];
  huvuduppgift.forEach(([label, value]) => {
    doc.text(label, marginX, y);
    doc.text(fmtKr(value), 548, y, { align: 'right' });
    y += 20;
  });

  y += 16;

  // ── Individuppgift ──
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Individuppgift', marginX, y);
  y += 20;

  doc.setFontSize(10.5);
  doc.text('Namn', marginX, y);
  doc.text('Personnummer', marginX + 170, y);
  doc.text('Bruttolön', 420, y, { align: 'right' });
  doc.text('Avdragen skatt', 548, y, { align: 'right' });
  y += 6;
  doc.setLineWidth(0.5);
  doc.line(marginX, y, 548, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  // F-skatt redovisas inte i arbetsgivardeklarationen.
  computedRows.filter(({ computed }) => !computed.fTax && hasAgiData(computed)).forEach(({ row, computed }) => {
    if (y > 760) { doc.addPage(); y = 56; }
    // Raden har alltid en ögonblicksbild av den anställda (samma som tidigare: ingen kontroll här).
    const emp = row.employeeSnapshot as NonNullable<ComputedRow['row']['employeeSnapshot']>;
    doc.text(`${emp.firstName || ''} ${emp.lastName || ''}`.trim() || '—', marginX, y);
    doc.text(emp.ssn || '—', marginX + 170, y);
    doc.text(fmtKr(computed.gross), 420, y, { align: 'right' });
    doc.text(fmtKr(computed.tax), 548, y, { align: 'right' });
    y += 18;
  });

  y += 20;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(120);
  doc.text('Detta är en sammanställning från Bokix, inte Skatteverkets officiella blankett.', marginX, y);
  y += 14;
  doc.text('Deklarationen lämnas in på skatteverket.se med BankID — Bokix skickar inte in den åt dig.', marginX, y);

  return doc;
}

export function downloadAgiPdf(args: AgiPdfArgs, filename: string): void {
  const doc = generateAgiPdf(args);
  doc.save(filename);
}
