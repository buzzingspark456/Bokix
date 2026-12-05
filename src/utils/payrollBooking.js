import { PAYROLL_ACCOUNTS } from './payrollConfig';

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
  const block1 = [
    { account: acc.grossSalary, description: `Lön ${period}: Bruttolön`, debet: totals.gross, kredit: 0 },
    ...[...taxFreeByAccount.entries()].map(([account, amount]) => (
      { account, description: `Lön ${period}: Skattefri ersättning`, debet: Math.round(amount * 100) / 100, kredit: 0 }
    )),
    { account: acc.tax, description: `Lön ${period}: Personalskatt`, debet: 0, kredit: totals.tax },
    { account: acc.netSalaryBank, description: `Lön ${period}: Nettolön`, debet: 0, kredit: totals.net },
  ];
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
