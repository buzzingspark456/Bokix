import { describe, it, expect } from 'vitest';
import { hawkHeader, realmFromKeyId, validateOnslipCredentials, zReportRow, stockholmDate } from './_onslip.js';

describe('hawkHeader', () => {
  it('ger samma mac som Hawk-specifikationens eget exempel', () => {
    // Exemplet i Hawks README (hueniverse/hawk): nyckeln i klartext, här
    // base64-kodad eftersom Onslip lämnar ut nyckeln base64-kodad.
    const header = hawkHeader({
      url: 'http://example.com:8000/resource/1?b=1&a=2',
      method: 'GET',
      id: 'dh37fgj492je',
      key: Buffer.from('werxhqb98rpaxn39848xrunpaw3489ruxnpa98w4rxn').toString('base64'),
      ts: 1353832234,
      nonce: 'j4h3g2',
      ext: 'some-app-ext-data',
    });
    expect(header).toBe('Hawk id="dh37fgj492je", ts="1353832234", nonce="j4h3g2", ext="some-app-ext-data", mac="6R4rV5iE+NPoym+WwjeHzjAGXUtLNIxmo1vpMofpLAE="');
  });

  it('använder port 443 för https när porten saknas', () => {
    const a = hawkHeader({ url: 'https://api.onslip360.com/v1/~x/', id: 'i', key: 'a2V5', ts: 1, nonce: 'n' });
    const b = hawkHeader({ url: 'https://api.onslip360.com:443/v1/~x/', id: 'i', key: 'a2V5', ts: 1, nonce: 'n' });
    expect(a).toBe(b);
  });
});

describe('nyckeln', () => {
  it('läser realm ur nyckel-id:t', () => {
    expect(realmFromKeyId('key:anna+kassa@cafe.example')).toBe('cafe.example');
    expect(realmFromKeyId('utan-snabel-a')).toBeNull();
  });
  it('säger ifrån om inmatningen ser fel ut', () => {
    expect(validateOnslipCredentials('key:anna+kassa@cafe', 'c2VjcmV0LWtleS1mb3ItdGVzdA==')).toBeNull();
    expect(validateOnslipCredentials('anna', 'c2VjcmV0LWtleS1mb3ItdGVzdA==')).toMatch(/Nyckel-id/);
    expect(validateOnslipCredentials('key:anna+kassa@cafe', 'kort')).toMatch(/Nyckeln/);
  });
});

describe('zReportRow', () => {
  const record = {
    id: 77, type: 'report', training: false, date: '2026-12-02T21:05:00Z', 'batch-id': 12, client: 3,
    report: {
      id: 'Z-12', type: 'z-report', 'start-date': '2026-12-02T07:00:00Z', 'end-date': '2026-12-02T23:30:00Z',
      'total-sales-amount': 1810, 'total-change-amount': 20,
      'vat-summaries': [{ 'vat-rate': 25, 'gross-amount': 1250, 'net-amount': 1000, 'vat-amount': 250 }, { 'vat-rate': 12, 'gross-amount': 560, 'net-amount': 500, 'vat-amount': 60 }],
      payments: [{ method: 'card', amount: 1000, name: 'Kort' }, { method: 'cash', amount: 830 }],
      'sales-receipts': { count: 14, amount: 1810 }, 'return-receipts': { count: 0, amount: 0 },
    },
  };

  it('gör om en Z-rapport till en rad, med datumet i svensk tid', () => {
    const row = zReportRow(record, { userId: 'u', companyId: 'c', realm: 'cafe', till: { id: 3, name: 'Kassa 1' } });
    expect(row).toMatchObject({
      onslip_key: 'cafe:3:77', till_id: 3, till_name: 'Kassa 1', batch_id: 12, report_id: 'Z-12',
      report_date: '2026-12-03', total: 1810,
    });
    expect(row.summary.vat).toHaveLength(2);
    expect(row.summary.payments).toEqual([{ method: 'card', name: 'Kort', amount: 1000 }, { method: 'cash', name: null, amount: 830 }]);
    expect(row.summary.change).toBe(20);
    expect(row.summary.receipts).toBe(14);
  });

  it('hoppar över X-rapporter och övningsläge', () => {
    expect(zReportRow({ ...record, report: { ...record.report, type: 'x-report' } }, { realm: 'r' })).toBeNull();
    expect(zReportRow({ ...record, training: true }, { realm: 'r' })).toBeNull();
  });

  it('räknar datumet i Stockholmstid', () => {
    expect(stockholmDate('2026-07-01T22:30:00Z')).toBe('2026-07-02');
    expect(stockholmDate('2026-01-01T22:30:00Z')).toBe('2026-01-01');
  });
});
