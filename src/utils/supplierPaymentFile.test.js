import { describe, it, expect } from 'vitest';
import { buildSupplierPaymentFile, supplierPaymentTarget } from './supplierPaymentFile.js';

const company = { name: 'Test AB', iban: 'SE4550000000058398257466', bic: 'ESSESESS' };

describe('betalfil för leverantörsfakturor', () => {
  const invoices = [
    { id: 'a', invoiceNumber: '1001', ocrNumber: '12345678903', amount: 1250, dueDate: '2026-12-10', supplier: { name: 'Leverantör A', bankgiro: '5050-1055' } },
    { id: 'b', invoiceNumber: '77', amount: 499.5, dueDate: '2026-11-01', supplier: { name: 'Leverantör B', iban: 'SE1850000000058398257467', swift: 'ESSESESS' } },
    { id: 'c', invoiceNumber: '9', amount: 100, supplier: { name: 'Plusgiro AB', plusgiro: '123456-7' } },
    { id: 'd', invoiceNumber: '10', amount: 100, supplier: { name: 'Utan konto' } },
  ];
  const { xml, included, excluded, ctrlSum } = buildSupplierPaymentFile({ company, invoices, today: '2026-11-28' });

  it('tar med bankgiro och IBAN, men inte plusgiro eller saknat konto', () => {
    expect(included.map(i => i.id)).toEqual(['a', 'b']);
    expect(excluded.map(e => [e.id, e.reason])).toEqual([['c', 'plusgiro'], ['d', 'missing']]);
    expect(ctrlSum).toBeCloseTo(1749.5);
  });

  it('bankgiro märks BGNR och OCR blir strukturerad referens', () => {
    expect(xml).toContain('<Othr><Id>50501055</Id><SchmeNm><Prtry>BGNR</Prtry></SchmeNm></Othr>');
    expect(xml).toContain('<Cd>SCOR</Cd></CdOrPrtry></Tp><Ref>12345678903</Ref>');
    expect(xml).toContain('<Ustrd>Faktura 77</Ustrd>');
  });

  it('förfallen faktura betalas i dag, kommande på förfallodagen, en omgång per datum', () => {
    expect(xml).toContain('<ReqdExctnDt>2026-11-28</ReqdExctnDt>');
    expect(xml).toContain('<ReqdExctnDt>2026-12-10</ReqdExctnDt>');
    expect((xml.match(/<PmtInf>/g) || []).length).toBe(2);
  });

  it('CdtrAgt står före Cdtr och CdtrAcct (pain.001-ordning)', () => {
    const tx = xml.slice(xml.indexOf('Leverantör B') - 400, xml.indexOf('Leverantör B') + 400);
    expect(tx.indexOf('<CdtrAgt>')).toBeLessThan(tx.indexOf('<Cdtr>'));
    expect(tx.indexOf('<Cdtr>')).toBeLessThan(tx.indexOf('<CdtrAcct>'));
  });

  it('ogiltigt bankgiro eller IBAN ger inget mål', () => {
    expect(supplierPaymentTarget({ bankgiro: '12' }).kind).toBe(null);
    expect(supplierPaymentTarget({ iban: 'SE00 1234' }).kind).toBe(null);
  });
});
