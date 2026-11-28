// Aktiebok för aktiebolag (2026-11-28), aktiebolagslagen 5 kap.: varje
// aktieägares namn, person- eller organisationsnummer och postadress, antal
// aktier, aktienummer och aktieslag, och när uppgiften fördes in. En ägare
// som säljer tas inte bort utan får ett slutdatum, så att boken visar hur
// ägandet sett ut över tiden.

/** Antal aktier i ett nummerintervall (från–till, båda inräknade). */
export const sharesIn = (h) => Math.max(0, (Number(h.to) || 0) - (Number(h.from) || 0) + 1);

/** Ägare som gäller ett visst datum (standard: i dag). */
export function currentHoldings(holdings = [], onDate = new Date().toISOString().slice(0, 10)) {
  return holdings.filter(h => (!h.date || h.date <= onDate) && (!h.endedAt || h.endedAt > onDate));
}

/** Kontroller: nummer som överlappar, glapp och summa mot antal aktier i bolaget. */
export function checkShareRegister(holdings = [], totalShares = null) {
  const now = currentHoldings(holdings);
  const problems = [];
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
export function ownershipShares(holdings = []) {
  const now = currentHoldings(holdings);
  const total = now.reduce((s, h) => s + sharesIn(h), 0) || 1;
  const byOwner = new Map();
  now.forEach(h => { const k = h.idNumber || h.name; const cur = byOwner.get(k) || { name: h.name, idNumber: h.idNumber, shares: 0 }; cur.shares += sharesIn(h); byOwner.set(k, cur); });
  return [...byOwner.values()].map(o => ({ ...o, percent: Math.round((o.shares / total) * 10000) / 100 })).sort((a, b) => b.shares - a.shares);
}
