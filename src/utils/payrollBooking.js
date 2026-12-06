import { PAYROLL_ACCOUNTS } from './payrollConfig';

// Nettoavdrag utan eget konto: samma som Övrigt nettoavdrag (payTypes.js).
const NET_DEDUCTION_FALLBACK = '1680';

// Lönen räknas i hela kronor (payrollCalculation.js), raderna per konto med
// ören. Beloppen per konto jämkas så att de summerar till exakt `target`;
// skillnaden läggs på det största kontot, så verifikationen balanserar.
function fitTo(byAccount, target) {
  const entries = [...byAccount.entries()].map(([account, amount]) => [account, Math.round(amount)]);
  if (!entries.length) return entries;
  const diff = Math.round((target - entries.reduce((s, [, a]) => s + a, 0)) * 100) / 100;
  if (diff) {
    const i = entries.reduce((best, e, idx) => (Math.abs(e[1]) > Math.abs(entries[best][1]) ? idx : best), 0);
    entries[i][1] = Math.round((entries[i][1] + diff) * 100) / 100;
  }
  return entries.filter(([, a]) => a !== 0);
}

/**
 * Lönekörningens tre verifikationer (lön, arbetsgivaravgifter, semester),
 * flyttad ur PayrollRunDetail så att samma kod kan provas i testerna.
 * computedRows: [{ row, computed }] från computeEmployeePayroll,
 * totals: summarizePayrollRun, period: "YYYY-MM".
 */
export function payrollVerificationBlocks({ computedRows, totals, period }) {
  const acc = PAYROLL_ACCOUNTS;
  // Skattefria ersättningar (milersättning, traktamente) ingår i
  // nettobeloppet som betalas ut, men är INTE lön: de har eget
  // kostnadskonto per löneart och ska aldrig hamna i 7210. Utan en egen
  // debetrad skulle verifikationen dessutom inte balansera — krediten
  // mot bankkontot innehåller ju pengarna.
  const taxFreeByAccount = new Map();
  computedRows.forEach(({ computed }) => {
    (computed.payLines || [])
      .filter(l => l.kind === 'taxFree')
      .forEach(l => taxFreeByAccount.set(l.account, (taxFreeByAccount.get(l.account) || 0) + l.amount));
  });
  const netDeductionByAccount = new Map();
  computedRows.forEach(({ row, computed }) => {
    (computed.payLines || [])
      .filter(l => l.kind === 'netDeduction')
      .forEach(l => netDeductionByAccount.set(l.account || NET_DEDUCTION_FALLBACK, (netDeductionByAccount.get(l.account || NET_DEDUCTION_FALLBACK) || 0) + l.amount));
    // Äldre körningar har nettoavdraget som en ren siffra på raden.
    const legacy = Number(row?.netDeduction) || 0;
    if (legacy) netDeductionByAccount.set(NET_DEDUCTION_FALLBACK, (netDeductionByAccount.get(NET_DEDUCTION_FALLBACK) || 0) + legacy);
  });
  const block1 = [
    { account: acc.grossSalary, description: `Lön ${period}: Bruttolön`, debet: totals.gross, kredit: 0 },
    ...fitTo(taxFreeByAccount, totals.taxFree || 0).map(([account, amount]) => (
      { account, description: `Lön ${period}: Skattefri ersättning`, debet: amount, kredit: 0 }
    )),
    { account: acc.tax, description: `Lön ${period}: Personalskatt`, debet: 0, kredit: totals.tax },
    // Nettolöneavdrag (utmätning, återbetalt förskott m.m.) dras från det som
    // betalas ut och måste krediteras sitt eget konto, annars balanserar inte
    // verifikationen (2026-12-06).
    ...fitTo(netDeductionByAccount, Math.round(((totals.gross || 0) + (totals.taxFree || 0) - (totals.tax || 0) - (totals.net || 0)) * 100) / 100).map(([account, amount]) => (
      { account, description: `Lön ${period}: Nettoavdrag`, debet: 0, kredit: amount }
    )),
    { account: acc.netSalaryBank, description: `Lön ${period}: Nettolön`, debet: 0, kredit: totals.net },
  ];
  // Skydd: en kvarstående avrundning (hela kronor per anställd) bokas på
  // öres- och kronutjämning i stället för att verifikationen blir obalanserad.
  const diff1 = Math.round(block1.reduce((s, r) => s + (r.debet || 0) - (r.kredit || 0), 0) * 100) / 100;
  if (diff1) block1.push({ account: '3740', description: `Lön ${period}: Öresutjämning`, debet: diff1 < 0 ? -diff1 : 0, kredit: diff1 > 0 ? diff1 : 0 });
  const block2 = [
    { account: acc.employerFeeCost, description: `Lön ${period}: Arbetsgivaravgifter`, debet: totals.employerFee, kredit: 0 },
    { account: acc.employerFeeLiability, description: `Lön ${period}: Arbetsgivaravgifter`, debet: 0, kredit: totals.employerFee },
  ];
  const block3 = [
    { account: acc.vacationProvisionCost, description: `Lön ${period}: Semesteravsättning`, debet: totals.vacationProvision, kredit: 0 },
    { account: acc.vacationProvisionLiability, description: `Lön ${period}: Semesteravsättning`, debet: 0, kredit: totals.vacationProvision },
    { account: acc.vacationSocialFeeCost, description: `Lön ${period}: Sociala avgifter semester`, debet: totals.vacationFee, kredit: 0 },
    { account: acc.vacationSocialFeeLiability, description: `Lön ${period}: Sociala avgifter semester`, debet: 0, kredit: totals.vacationFee },
    // Uttagen semester förbrukar skulden: 2920/2940 minskar och
    // kostnaden som redan bokats vid intjänandet återförs.
    ...(totals.vacationUsed ? [
      { account: acc.vacationProvisionLiability, description: `Lön ${period}: Uttagen semester`, debet: totals.vacationUsed, kredit: 0 },
      { account: acc.vacationProvisionCost, description: `Lön ${period}: Uttagen semester`, debet: 0, kredit: totals.vacationUsed },
    ] : []),
    ...(totals.vacationUsedFee ? [
      { account: acc.vacationSocialFeeLiability, description: `Lön ${period}: Sociala avgifter uttagen semester`, debet: totals.vacationUsedFee, kredit: 0 },
      { account: acc.vacationSocialFeeCost, description: `Lön ${period}: Sociala avgifter uttagen semester`, debet: 0, kredit: totals.vacationUsedFee },
    ] : []),
  ];
  return { block1, block2, block3 };
}
