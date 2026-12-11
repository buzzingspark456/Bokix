// Aktiebok för aktiebolag (2026-11-28), aktiebolagslagen 5 kap.: varje
// aktieägares namn, person- eller organisationsnummer och postadress, antal
// aktier, aktienummer och aktieslag, och när uppgiften fördes in. En ägare
// som säljer tas inte bort utan får ett slutdatum, så att boken visar hur
// ägandet sett ut över tiden.

/** Antal aktier i ett nummerintervall (från–till, båda inräknade). */
export interface ShareHolding {
  id?: unknown;
  name?: string | null;
  idNumber?: string | null;
  from?: unknown;
  to?: unknown;
  date?: string | null;
  endedAt?: string | null;
  [key: string]: unknown;
}

export interface ShareRegisterProblem { kind: 'range' | 'overlap' | 'total'; id?: unknown; text: string }

export const sharesIn = (h: ShareHolding): number => Math.max(0, (Number(h.to) || 0) - (Number(h.from) || 0) + 1);

/** Ägare som gäller ett visst datum (standard: i dag). */
export function currentHoldings<H extends ShareHolding>(holdings: H[] = [], onDate: string = new Date().toISOString().slice(0, 10)): H[] {
  return holdings.filter(h => (!h.date || h.date <= onDate) && (!h.endedAt || h.endedAt > onDate));
}

/** Kontroller: nummer som överlappar, glapp och summa mot antal aktier i bolaget. */
export function checkShareRegister(
  holdings: ShareHolding[] = [],
  totalShares: number | string | null = null,
): { problems: ShareRegisterProblem[]; sum: number; owners: number } {
  const now = currentHoldings(holdings);
  const problems: ShareRegisterProblem[] = [];
  const bad = now.filter(h => !(Number(h.from) >= 1) || !(Number(h.to) >= Number(h.from)));
  bad.forEach(h => problems.push({ kind: 'range', id: h.id, text: `${h.name || 'Ägare'}: aktienumren stämmer inte (från ${h.from || '?'} till ${h.to || '?'}).` }));
  const sorted = now.filter(h => !bad.includes(h)).sort((a, b) => Number(a.from) - Number(b.from));
  for (let i = 1; i < sorted.length; i++) {
    if (Number(sorted[i].from) <= Number(sorted[i - 1].to)) problems.push({ kind: 'overlap', id: sorted[i].id, text: `Aktienummer ${sorted[i].from}–${Math.min(Number(sorted[i].to), Number(sorted[i - 1].to))} finns hos både ${sorted[i - 1].name} och ${sorted[i].name}.` });
  }
  const sum = sorted.reduce((s, h) => s + sharesIn(h), 0);
  if (totalShares && sum !== Number(totalShares)) problems.push({ kind: 'total', text: `Aktieboken har ${sum} aktier, men bolaget har ${totalShares}.` });
  return { problems, sum, owners: sorted.length };
}

/** Andel i procent per ägare (av de aktier som finns i boken nu). */
export function ownershipShares(holdings: ShareHolding[] = []): Array<{ name: string | null | undefined; idNumber: string | null | undefined; shares: number; percent: number }> {
  const now = currentHoldings(holdings);
  const total = now.reduce((s, h) => s + sharesIn(h), 0) || 1;
  const byOwner = new Map<unknown, { name: string | null | undefined; idNumber: string | null | undefined; shares: number }>();
  now.forEach(h => { const k = h.idNumber || h.name; const cur = byOwner.get(k) || { name: h.name, idNumber: h.idNumber, shares: 0 }; cur.shares += sharesIn(h); byOwner.set(k, cur); });
  return [...byOwner.values()].map(o => ({ ...o, percent: Math.round((o.shares / total) * 10000) / 100 })).sort((a, b) => b.shares - a.shares);
}
