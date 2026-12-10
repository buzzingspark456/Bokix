import { defaultVacationRule, WORKDAYS_PER_MONTH, SAMMALON_SUPPLEMENT_RATE } from './payrollConfig.js';
import { lookupSkatteavdrag } from './skattetabell.js';
import { oneTimeTaxRate } from './oneTimeTax.js';
import { EMPLOYER_FEE_CATEGORIES, VACATION_RULES, SECONDARY_INCOME_TAX_RATE, employerFeeFor, employerFeeAmount } from './payrollConfig.js';

// Lönekörningar som skapats med åldersanpassad arbetsgivaravgift har
// row.feeRules = FEE_RULES_VERSION. Äldre körningar räknas som förut (fast
// 31,42 %), så att de fortsätter stämma mot det som redan bokförts.
export const FEE_RULES_VERSION = 2;
import { summarizePayLines } from './payTypes.js';

const round = (v) => Math.round(v || 0);

/** True only when a payroll row has a real result for the period.
 * Zero-salary rows must not receive payslips or be included in mailed
 * collections, even if they exist in the employee register. */
export function hasProcessedPayroll(computed) {
  if (!computed) return false;
  return ['gross', 'net', 'tax', 'employerFee']
    .some(k => Math.round(Number(computed[k]) || 0) !== 0);
}

/**
 * Beräknar en anställds lönerad för en period, steg för steg. Returnerar
 * dels de färdiga beloppen (för summeringar), dels en `steps`-lista i
 * samma ordning som referensen, byggd för den generiska CalculationRow-
 * komponenten (label, formula, result) — så samma mönster återanvänds för
 * varje anställd istället för unik hårdkodad HTML per rad.
 *
 * `employee.taxTable` (tabellnr + kolumn) måste redan vara FRYST på
 * anställdens profil vid tidpunkten för lönekörningen — den skickas in
 * här, beräkningsmotorn slår aldrig upp anställdens NUVARANDE
 * skattetabellinställning, bara den som frystes när körningen skapades.
 */
/** Ett jämkningsbeslut som gäller någon dag i löneperioden (ÅÅÅÅ-MM). */
export function activeTaxAdjustment(adj, period) {
  if (!adj || !Number.isFinite(Number(adj.percent)) || !adj.from || !adj.to || !/^\d{4}-\d{2}$/.test(String(period || ''))) return false;
  const start = `${period}-01`;
  const end = `${period}-31`;
  return adj.from <= end && adj.to >= start;
}

export function computeEmployeePayroll(employee, row) {
  const vatRuleId = employee.vacationRule || defaultVacationRule(employee);
  const vacationRule = VACATION_RULES.find(r => r.id === vatRuleId) || VACATION_RULES[0];
  // F-skatt: mottagaren betalar själv skatt och egenavgifter. Arbetsgivaren
  // gör varken skatteavdrag eller betalar arbetsgivaravgift, och ersättningen
  // redovisas inte i arbetsgivardeklarationen.
  const ageRules = (row?.feeRules || 0) >= FEE_RULES_VERSION;
  const fTax = ageRules && employee.taxForm === 'f_skatt';
  const feeCategory = fTax
    ? { key: 'f_skatt', label: 'F-skatt: ingen arbetsgivaravgift', rate: 0 }
    : ageRules
      ? employerFeeFor({ ssn: employee.ssn, period: row.period })
      : (EMPLOYER_FEE_CATEGORIES[employee.employmentType] || EMPLOYER_FEE_CATEGORIES.anstalld);
  const feePct = (feeCategory.rate * 100).toFixed(2).replace('.', ',');

  const steps = [];

  // 0. Lönearter (row.lines) — övertid, OB, jour, frånvaro, förmåner,
  // skattefria ersättningar och nettoavdrag. Varje rad blir ett eget steg
  // längre ner, men summorna behövs redan här eftersom de går in i
  // brutto-, skatte- och avgiftsunderlagen.
  //
  // De gamla råa fälten (row.additions m.fl.) läses fortfarande och läggs
  // OVANPÅ lönearternas summor: lönekörningar som sparades innan
  // lönearterna fanns ska räknas likadant som förut.
  const payLines = summarizePayLines(row.lines, employee);

  // 1. Grundlön
  let baseSalary;
  if (employee.salaryForm === 'timlon') {
    const hours = Number(row.hoursWorked) || 0;
    baseSalary = (Number(employee.hourlyRate) || 0) * hours;
    steps.push({ label: 'Grundlön', formula: `${employee.hourlyRate || 0} kr/tim × ${hours} tim`, result: round(baseSalary) });
  } else {
    const rate = (Number(employee.employmentRate) || 100) / 100;
    baseSalary = (Number(employee.monthlySalary) || 0) * rate;
    steps.push({ label: 'Grundlön', formula: `${employee.monthlySalary || 0} kr × ${employee.employmentRate ?? 100}%`, result: round(baseSalary) });
  }

  // 2. Lönearternas egna rader — en per stycke, med sin formel, INNAN
  // bruttolönen summeras. Det är skillnaden mot att bara mata in en
  // klumpsumma: den anställda kan läsa VAD tillägget bestod av.
  payLines.lines.forEach((l) => {
    steps.push({
      label: l.name,
      formula: l.formula,
      result: round(l.signedAmount),
    });
  });

  // 3. Bruttolön
  const additions = (Number(row.additions) || 0) + payLines.additions;
  const absence = (Number(row.absenceDeduction) || 0) + payLines.absence;
  const grossDeduction = Number(row.grossDeduction) || 0;
  const gross = baseSalary + additions - absence - grossDeduction;
  steps.push({
    label: 'Bruttolön',
    formula: `${round(baseSalary)} + ${round(additions)} (tillägg) − ${round(absence)} (frånvaro) − ${round(grossDeduction)} (bruttoavdrag)`,
    result: round(gross),
  });

  // 4. Skattegrundande inkomst. Förmåner höjer underlaget för skatt och
  // avgifter men betalas aldrig ut — därför läggs de till HÄR och inte i
  // bruttolönen ovan.
  const benefits = (Number(row.benefits) || 0) + payLines.benefits;
  const taxableIncome = gross + benefits;
  steps.push({ label: 'Skattegrundande inkomst', formula: `${round(gross)} + ${round(benefits)} (förmåner)`, result: round(taxableIncome) });

  // 4. Skatteavdrag
  let tax, taxNote;
  let oneTimeMissing = false;
  let oneTimeNote = '';
  let oneTimeAutoPct = null;
  if (fTax) {
    tax = 0;
    taxNote = 'F-skatt: mottagaren betalar sin skatt själv, inget skatteavdrag';
  } else if (employee.secondaryIncome) {
    tax = round(taxableIncome * SECONDARY_INCOME_TAX_RATE);
    taxNote = `Sidoinkomst: ${(SECONDARY_INCOME_TAX_RATE * 100).toFixed(0)}% fast skatteavdrag (fristående beräkningsväg, inte tabellbaserad)`;
  } else if (activeTaxAdjustment(employee.taxAdjustment, row.period)) {
    // Jämkningsbeslut från Skatteverket (hämtat via Fråga om skatteavdrag,
    // utils/fosRequest.js): procentsatsen gäller på kontant lön och förmåner
    // i stället för tabellen, så länge beslutet gäller.
    const j = employee.taxAdjustment;
    tax = round(taxableIncome * Number(j.percent) / 100);
    taxNote = `Jämkning ${j.percent} % enligt Skatteverkets beslut (${j.from} till ${j.to})`;
  } else if (employee.taxTable?.tabellnr && employee.taxTable?.kolumn) {
    try {
      // Engångsbelopp (bonus, retroaktiv lön) ska enligt Skatteverket ha
      // skatteavdrag efter tabellen för engångsbelopp: en procentsats som
      // beror på kolumnen och den anställdas årslön (utils/oneTimeTax.js).
      // Den vanliga lönen räknas som förut med månadstabellen. En procentsats
      // som angetts på raden (row.oneTimeTaxPercent) går före tabellen.
      const oneTimeAmount = payLines.lines.filter(l => l.oneTime && l.kind === 'addition').reduce((s, l) => s + l.amount, 0);
      const manualPct = row.oneTimeTaxPercent !== '' && row.oneTimeTaxPercent != null && Number.isFinite(Number(row.oneTimeTaxPercent)) ? Number(row.oneTimeTaxPercent) : null;
      const regularMonthly = Math.max(0, taxableIncome - oneTimeAmount);
      const autoPct = oneTimeAmount > 0 ? oneTimeTaxRate({ year: employee.taxTable.year, kolumn: employee.taxTable.kolumn, annualSalary: regularMonthly * 12 }) : null;
      const oneTimePct = manualPct ?? autoPct;
      oneTimeAutoPct = autoPct;
      const splitOneTime = oneTimeAmount > 0 && oneTimePct !== null;
      const tableIncome = splitOneTime ? regularMonthly : taxableIncome;
      const { amount, extrapolated, extrapolatedFrom } = lookupSkatteavdrag({
        year: employee.taxTable.year, tabellnr: employee.taxTable.tabellnr,
        kolumn: employee.taxTable.kolumn, inkomst: tableIncome,
      });
      tax = round(amount + (splitOneTime ? oneTimeAmount * oneTimePct / 100 : 0));
      if (oneTimeAmount > 0 && !splitOneTime) oneTimeMissing = true;
      if (splitOneTime) oneTimeNote = `, engångsbelopp ${round(oneTimeAmount)} kr × ${oneTimePct} %${manualPct === null ? ' (Skatteverkets engångstabell)' : ''}`;
      // Bugfix (kundrapport): påstod tidigare ALLTID "högsta kända bracket",
      // även när inkomsten låg UNDER tabellens lägsta rad (t.ex. 0 kr för en
      // timanställd utan registrerade timmar) — se filkommentaren i
      // skattetabell.js för hela felet (25 944 kr skatt på 0 kr bruttolön).
      // Beskriver nu rätt riktning.
      const extrapolationNote = extrapolated
        ? ` (${extrapolatedFrom === 'lowest' ? 'under tabellens lägsta intervall — uppskattat från lägsta kända rad' : 'över tabellens högsta intervall — uppskattat från högsta kända rad'})`
        : '';
      taxNote = `Skattetabell ${employee.taxTable.tabellnr}, kolumn ${employee.taxTable.kolumn}, inkomst ${round(taxableIncome - (oneTimeNote ? payLines.lines.filter(l => l.oneTime && l.kind === 'addition').reduce((s, l) => s + l.amount, 0) : 0))} kr${extrapolationNote}${oneTimeNote}${oneTimeMissing ? ' (engångsbelopp räknat med månadstabellen: ange procentsatsen för engångsbelopp)' : ''}`;
    } catch (err) {
      tax = 0;
      taxNote = `Skattetabell ej inläst (${err.message})`;
    }
  } else {
    tax = 0;
    taxNote = 'Ingen skattetabell/kolumn angiven på den anställda — skatteavdrag kunde inte beräknas.';
  }
  steps.push({ label: 'Skatteavdrag', formula: taxNote, result: round(tax) });

  // 6. Nettolön. Skattefria ersättningar (milersättning, traktamente)
  // betalas ut men har aldrig passerat skatte- eller avgiftsunderlaget —
  // de läggs därför på först här, efter skatten.
  const netDeduction = (Number(row.netDeduction) || 0) + payLines.netDeductions;
  const taxFree = payLines.taxFree;
  const net = gross - tax - netDeduction + taxFree;
  const netFormula = `${round(gross)} − ${round(tax)} (skatt) − ${round(netDeduction)} (nettoavdrag)`
    + (taxFree ? ` + ${round(taxFree)} (skattefritt)` : '');
  steps.push({ label: 'Nettolön', formula: netFormula, result: round(net) });

  // 6. Avgiftskategori
  steps.push({ label: 'Avgiftskategori', formula: feeCategory.cap != null ? `${feeCategory.label}: ${feePct} %, sedan 31,42 %` : `${feeCategory.label}: ${feePct} %`, result: null });

  // 7. Arbetsgivaravgifter
  const employerFee = employerFeeAmount(taxableIncome, feeCategory);
  const feeFormula = feeCategory.cap != null && taxableIncome > feeCategory.cap
    ? `${feeCategory.cap} × ${feePct} % + ${round(taxableIncome - feeCategory.cap)} × 31,42 %`
    : `${round(taxableIncome)} (avgiftsunderlag) × ${feePct} %`;
  steps.push({ label: 'Arbetsgivaravgifter', formula: feeFormula, result: round(employerFee) });

  // 8. Semesteravsättning
  let vacationProvision = 0;
  let vacationFormula;
  if (vacationRule.id === 'procentregeln') {
    vacationProvision = gross * vacationRule.rate;
    vacationFormula = `Procentregeln ${(vacationRule.rate * 100).toFixed(0)}%: ${round(gross)} (semesterunderlag) × ${(vacationRule.rate * 100).toFixed(0)}%`;
  } else if (vacationRule.id === 'sammaloneregeln') {
    // Sammalöneregeln (semesterlagen 16 a §): månadens intjänade dagar
    // (semesterdagar / 12) gånger dagens värde, dagslön (grundlön / 21)
    // plus semestertillägget 0,43 %. Rörliga lönedelar ger 12 % (16 a §
    // andra stycket).
    const days = (Number(employee.vacationDays) || 25) / 12;
    const perDay = baseSalary / WORKDAYS_PER_MONTH + baseSalary * SAMMALON_SUPPLEMENT_RATE;
    // Rörliga lönedelar: tillägg och avdrag som hör till semesterunderlaget
    // (övertid, OB, bonus), men inte själva semesterlönen.
    const VACATION_PAY_TYPES = ['vacation_taken', 'holiday_pay_out'];
    const variable = Math.max(payLines.lines
      .filter(l => (l.kind === 'addition' || l.kind === 'absence') && !VACATION_PAY_TYPES.includes(l.payTypeId))
      .reduce((s, l) => s + (Number(l.signedAmount) || 0), 0) + (Number(row.additions) || 0), 0);
    vacationProvision = days * perDay + variable * 0.12;
    vacationFormula = `Sammalöneregeln: ${(Math.round(days * 100) / 100).toString().replace('.', ',')} dagar × (${round(baseSalary)} / 21 + 0,43 %)${variable ? ` + 12 % av rörliga delar ${round(variable)}` : ''}`;
  } else {
    vacationFormula = `${vacationRule.label} — beräknas inte automatiskt i denna version, hanteras manuellt.`;
  }
  steps.push({ label: 'Semesteravsättning', formula: vacationFormula, result: round(vacationProvision) });

  // 9. Arbetsgivaravgifter på semesteravsättningen
  // Semesteravsättningen betalas ut senare; avgiften på den är en
  // uppskattning med samma sats som månadens (utan taket för unga).
  const vacationFee = vacationProvision * feeCategory.rate;
  steps.push({ label: 'Arbetsgivaravgifter på semesteravsättning', formula: `${round(vacationProvision)} × ${feePct} %`, result: round(vacationFee) });

  // 10. Uttagen semester minskar skulden. Det som redan är avsatt på 2920
  // (och avgiften på 2940) förbrukas när dagarna tas ut, så skulden alltid
  // motsvarar de dagar som är kvar. Sammalöneregeln: dagens värde
  // (dagslön + tillägg) per uttagen dag. Procentregeln: utbetald semesterlön.
  // Semesterersättning (t.ex. vid slutlön) betalar alltid ut skulden.
  let vacationUsed = 0;
  let usedFormula = '';
  if (vacationRule.id === 'sammaloneregeln' || vacationRule.id === 'procentregeln') {
    const takenLines = payLines.lines.filter(l => l.payTypeId === 'vacation_taken');
    const payoutAmount = payLines.lines.filter(l => l.payTypeId === 'holiday_pay_out').reduce((s, l) => s + (Number(l.amount) || 0), 0);
    if (vacationRule.id === 'sammaloneregeln') {
      const takenDays = takenLines.reduce((s, l) => s + (Number(l.quantity) || 0), 0);
      const perDay = baseSalary / WORKDAYS_PER_MONTH + baseSalary * SAMMALON_SUPPLEMENT_RATE;
      vacationUsed = takenDays * perDay + payoutAmount;
      if (takenDays) usedFormula = `${String(takenDays).replace('.', ',')} dagar × (${round(baseSalary)} / 21 + 0,43 %)`;
    } else {
      const takenAmount = takenLines.reduce((s, l) => s + (Number(l.amount) || 0), 0);
      vacationUsed = takenAmount + payoutAmount;
      if (takenAmount) usedFormula = `Utbetald semesterlön ${round(takenAmount)}`;
    }
    if (payoutAmount) usedFormula = (usedFormula ? usedFormula + ' + ' : '') + `semesterersättning ${round(payoutAmount)}`;
  }
  const vacationUsedFee = vacationUsed * feeCategory.rate;
  if (vacationUsed) {
    steps.push({ label: 'Uttagen semester (minskar skulden)', formula: usedFormula, result: -round(vacationUsed) });
    steps.push({ label: 'Arbetsgivaravgifter på uttagen semester', formula: `${round(vacationUsed)} × ${feePct} %`, result: -round(vacationUsedFee) });
  }

  // 11. Total arbetsgivarkostnad. Skattefria ersättningar är ingen lön
  // men är pengar som lämnar företaget, så de hör hemma i kostnaden —
  // annars underskattas vad lönekörningen faktiskt kostar.
  // Uttagen semester var redan kostnadsförd när den tjänades in, så den
  // dras av här (annars räknas den två gånger).
  const totalCost = gross + employerFee + vacationProvision + vacationFee + taxFree - vacationUsed - vacationUsedFee;
  const costFormula = `${round(gross)} + ${round(employerFee)} + ${round(vacationProvision)} + ${round(vacationFee)}`
    + (taxFree ? ` + ${round(taxFree)} (skattefritt)` : '')
    + (vacationUsed ? ` − ${round(vacationUsed + vacationUsedFee)} (uttagen semester)` : '');
  steps.push({ label: 'Total arbetsgivarkostnad', formula: costFormula, result: round(totalCost) });

  return {
    baseSalary: round(baseSalary), gross: round(gross), taxableIncome: round(taxableIncome),
    tax: round(tax), net: round(net), employerFee: round(employerFee),
    taxFree: round(taxFree), payLines: payLines.lines,
    vacationProvision: round(vacationProvision), vacationFee: round(vacationFee),
    vacationUsed: round(vacationUsed), vacationUsedFee: round(vacationUsedFee),
    totalCost: round(totalCost), feeCategory, fTax, vacationRule, steps,
    hasBankInfo: Boolean(employee.clearingNumber && employee.accountNumber),
    // IBAN/BIC är vad den faktiska betalfilen (ISO 20022 pain.001) kräver —
    // clearing-/kontonummer räcker inte där (se salaryPaymentFile.js).
    iban: employee.iban || '', bic: employee.bic || '',
    hasIbanInfo: Boolean(employee.iban && employee.bic),
    hoursWorked: employee.salaryForm === 'timlon' ? (Number(row.hoursWorked) || 0) : null,
    // Engångsbelopp utan angiven procentsats: räknat med månadstabellen.
    oneTimeMissing,
    oneTimeAutoPct,
  };
}

/** Summerar samtliga anställdas rader — grunden för den levande
 * sammanfattningsraden (aldrig ett sparat, potentiellt inaktuellt värde). */
export function summarizePayrollRun(computedRows) {
  return computedRows.reduce((acc, r) => ({
    gross: acc.gross + r.gross,
    tax: acc.tax + r.tax,
    net: acc.net + r.net,
    employerFee: acc.employerFee + r.employerFee,
    vacationProvision: acc.vacationProvision + r.vacationProvision,
    vacationFee: acc.vacationFee + r.vacationFee,
    vacationUsed: acc.vacationUsed + (r.vacationUsed || 0),
    vacationUsedFee: acc.vacationUsedFee + (r.vacationUsedFee || 0),
    taxFree: acc.taxFree + (r.taxFree || 0),
    totalCost: acc.totalCost + r.totalCost,
  }), { gross: 0, tax: 0, net: 0, employerFee: 0, vacationProvision: 0, vacationFee: 0, vacationUsed: 0, vacationUsedFee: 0, taxFree: 0, totalCost: 0 });
}
