import { describe, it, expect } from 'vitest';
import { parseSieFile, parseSieStream } from './sieImport';
import { encodeCp437 } from './sieCharset';

// Stora SIE-filer läses i bitar (2026-12-05). Små bitar här, så att
// bitgränser hamnar mitt i rader och mitt i å/ä/ö.
const sie = (years) => [
  '#FLAGGA 0', '#FORMAT PC8', '#SIETYP 4', '#FNAMN "Åkerö Bygg AB"',
  ...years.map((y, i) => `#RAR ${-i} ${y}0101 ${y}1231`),
  '#KONTO 1930 "Företagskonto"', '#KONTO 3001 "Försäljning"', '#KONTO 2611 "Utgående moms"',
  '#IB 0 1930 1000.00',
  ...years.flatMap((y, i) => [
    `#VER A ${i + 1} ${y}0315 "Försäljning åt Öberg ${y}"`, '{',
    '#TRANS 1930 {} 1250.00', '#TRANS 3001 {} -1000.00', '#TRANS 2611 {} -250.00', '}',
  ]),
].join('\r\n') + '\r\n';

const strip = (r) => { const { verificationsPerMonth, skippedVerifications, ...rest } = r; return rest; };

describe('parseSieStream', () => {
  it('ger samma resultat som parseSieFile, CP437 i små bitar', async () => {
    const bytes = encodeCp437(sie(['2026', '2025']));
    const whole = parseSieFile(bytes.buffer);
    const streamed = await parseSieStream(new Blob([bytes]), { chunkBytes: 7 });
    expect(strip(streamed)).toEqual(strip(whole));
    expect(streamed.meta.companyName).toBe('Åkerö Bygg AB');
    expect(streamed.verifications[0].description).toBe('Försäljning åt Öberg 2026');
  });

  it('UTF-8 där å delas av en bitgräns', async () => {
    const bytes = new TextEncoder().encode(sie(['2026']));
    for (const chunkBytes of [3, 5, 11]) {
      const r = await parseSieStream(new Blob([bytes]), { chunkBytes });
      expect(r.accounts.find(a => a.code === '1930').name).toBe('Företagskonto');
      expect(r.verifications).toHaveLength(1);
    }
  });

  it('stor fil: bara de senaste åren som ryms, äldre hoppas över med varning', async () => {
    const bytes = encodeCp437(sie(['2026', '2025', '2024']));
    const phases = new Set();
    const r = await parseSieStream(new Blob([bytes]), { chunkBytes: 64, largeFileBytes: 0, maxVerifications: 2, onProgress: (p) => phases.add(p.phase) });
    expect(r.verifications.map(v => v.date)).toEqual(['2026-03-15', '2025-03-15']);
    expect(r.skippedVerifications).toBe(1);
    expect(r.warnings[0]).toMatch(/2024 hoppades över/);
    expect([...phases]).toEqual(['count', 'read']);
    // Ingående balans och kontoplan följer med ändå.
    expect(r.openingBalances).toHaveLength(1);
    expect(r.accounts).toHaveLength(3);
  });

  it('stor fil som ryms läses hel', async () => {
    const bytes = encodeCp437(sie(['2026', '2025']));
    const r = await parseSieStream(new Blob([bytes]), { chunkBytes: 64, largeFileBytes: 0, maxVerifications: 10 });
    expect(r.verifications).toHaveLength(2);
    expect(r.skippedVerifications).toBe(0);
  });

  it('varningslistan har ett tak', async () => {
    const lines = ['#SIETYP 4'];
    for (let i = 0; i < 1500; i++) lines.push(`#VER A ${i} 20260101 "x"`, '{', '#TRANS 1930 {} 1.00', '}');
    const r = parseSieFile(new TextEncoder().encode(lines.join('\n')).buffer);
    expect(r.warnings.length).toBe(1001);
    expect(r.warnings.at(-1)).toMatch(/varningar till/);
  });
});
