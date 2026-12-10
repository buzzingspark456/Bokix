import { round2 } from './fixedAssets';
import { isReverseChargePurchaseAccount, withReverseChargeRows } from './reverseCharge';
import { partnerAccounts, MAX_PARTNERS } from './partners';

export type SimpleKindId = 'expense' | 'income' | 'transfer' | 'owner_in' | 'owner_out';
export interface SimpleKind { id: SimpleKindId; title: string; hint: string; owner?: boolean }
export interface PlainAccount { code: string; name?: string; active?: boolean; system?: boolean; [key: string]: unknown }
export interface SimpleFields {
  kind?: string;
  amount?: unknown;
  vatRate?: number | string | null;
  vatAmount?: unknown;
  account?: string;
  payAccount?: string;
  payPrivate?: boolean;
  partnerIndex?: unknown;
  fromAccount?: string;
  toAccount?: string;
}
export interface SimpleRow { account: string; debet: number; kredit: number }
export interface SimpleBooking { rows: SimpleRow[]; errors: string[] }
export type AccountKind = 'tillgang' | 'eget_kapital' | 'skuld' | 'intakt' | 'kostnad';
export interface RowDescription { text: string; amount: number; increases: boolean }

/**
 * Enkel bokföring: verifikationsrader byggda ur en vanlig händelse ("jag har
 * köpt något") i stället för att användaren själv ska välja debet och kredit.
 * Raderna lagras som vanligt med debet/kredit, så resten av bokföringen är
 * oförändrad. Här finns också beskrivningar av rader på vanlig svenska
 * ("Pengar ut från 1930 Företagskonto") som visas i stället för D/K.
 */

export const VAT_RATES: number[] = [25, 12, 6, 0];

const OUTPUT_VAT: Record<number, string | undefined> = { 25: '2611', 12: '2621', 6: '2631' };
const INPUT_VAT = '2641';
const REVENUE: Record<number, string | undefined> = { 25: '3001', 12: '3002', 6: '3003', 0: '3004' };
const OWNER_DEPOSIT = '2018'; // Övriga egna insättningar (enskild firma)
const OWNER_WITHDRAWAL = '2013'; // Övriga egna uttag (enskild firma)
const DEFAULT_BANK = '1930';

export const SIMPLE_KINDS: SimpleKind[] = [
  { id: 'expense', title: 'Jag har köpt något', hint: 'Material, hyra, programvara, resor och andra kostnader' },
  { id: 'income', title: 'Jag har fått betalt', hint: 'Försäljning som redan är betald, till exempel Swish eller kontant' },
  { id: 'transfer', title: 'Jag har flyttat pengar', hint: 'Mellan bank, kassa och skattekonto' },
  { id: 'owner_in', title: 'Jag har satt in egna pengar', hint: 'Pengar från dig privat till firman', owner: true },
  { id: 'owner_out', title: 'Jag har tagit ut pengar', hint: 'Uttag till dig själv från firman', owner: true },
];

// Handels- och kommanditbolag: samma händelser, men pengarna är en delägares.
const PARTNERSHIP_TEXTS: Record<string, { title: string; hint: string }> = {
  owner_in: { title: 'En delägare har satt in pengar', hint: 'Pengar från en delägare privat till bolaget' },
  owner_out: { title: 'En delägare har tagit ut pengar', hint: 'Uttag till en delägare från bolaget' },
};

export const isPartnershipType = (orgType: string | null | undefined): boolean => orgType === 'Handelsbolag / Kommanditbolag';

/** Har ägarna egna insättningar och uttag (enskild firma, HB och KB)? I ett
 * aktiebolag eller en förening är bolagets pengar inte ägarens. */
export function hasOwnerAccounts(orgType: string | null | undefined): boolean {
  return orgType === 'Enskild firma' || isPartnershipType(orgType);
}

export function simpleKindsFor(orgType: string | null | undefined): SimpleKind[] {
  return SIMPLE_KINDS
    .filter(k => !k.owner || hasOwnerAccounts(orgType))
    .map(k => (k.owner && isPartnershipType(orgType) ? { ...k, ...PARTNERSHIP_TEXTS[k.id] } : k));
}

/** Kontona för egen insättning och eget uttag. Enskild firma: 2018/2013.
 * HB/KB: delägarens egen serie (2018/2013, 2028/2023 ...), se partners.js. */
export function ownerAccountsFor(orgType: string | null | undefined, partnerIndex: unknown = 0): { deposit: string; withdrawal: string } {
  if (isPartnershipType(orgType)) {
    const i = Math.min(Math.max(Math.trunc(Number(partnerIndex)) || 0, 0), MAX_PARTNERS - 1);
    const a = partnerAccounts(i);
    return { deposit: a.insattning, withdrawal: a.uttag };
  }
  return { deposit: OWNER_DEPOSIT, withdrawal: OWNER_WITHDRAWAL };
}

/** Delar ett belopp inklusive moms i netto och moms, till hela ören. */
export function splitVat(gross: unknown, rate: number): { net: number; vat: number } {
  const g = round2(Number(gross) || 0);
  const net = rate > 0 ? round2(g / (1 + rate / 100)) : g;
  return { net, vat: round2(g - net) };
}

/** Bank- och kassakonton (1900–1999) i kontoplanen. Bara de som är aktiva
 * (eller systemkonton) visas, med 1930 som reserv om inget är markerat. */
export function paymentAccounts<A extends { code: string }>(accounts: A[] | null | undefined): Array<A | PlainAccount> {
  const cash = (accounts || []).filter(a => /^19\d\d$/.test(String(a.code)));
  const active = cash.filter(a => (a as PlainAccount).active || (a as PlainAccount).system);
  const list = active.length > 0 ? active : cash.filter(a => a.code === DEFAULT_BANK);
  return list.length > 0 ? list : [{ code: DEFAULT_BANK, name: 'Företagskonto' }];
}

/** Konton man kan flytta pengar mellan: bank/kassa plus skattekontot. */
export function transferAccounts<A extends { code: string }>(accounts: A[] | null | undefined): Array<A | PlainAccount> {
  const tax = (accounts || []).find(a => a.code === '1630');
  return [...paymentAccounts(accounts), ...(tax ? [tax] : [])];
}

const num = (v: unknown): number => round2(Number(String(v ?? '').replace(',', '.')) || 0);

/**
 * Bygger verifikationsrader ur en enkel händelse. Returnerar
 * `{ rows, errors }` där varje rad är `{ account, debet, kredit }` (tal).
 * `rows` är tom så länge något saknas; `errors` säger vad.
 *
 * fields: kind, amount (inklusive moms), vatRate, account, payAccount,
 * fromAccount, toAccount, payPrivate (ägaren betalade med egna pengar),
 * partnerIndex (vilken delägare i ett HB/KB, 0 = den första).
 */
export function buildSimpleBooking(fields: SimpleFields | null | undefined, { orgType, vatExempt = false }: { orgType?: string | null; vatExempt?: boolean } = {}): SimpleBooking {
  // Inte momsregistrerat: ingen moms, varken på köp (momsen blir en del av
  // kostnaden) eller försäljning (bokförs på 3004, momsfri).
  const f: SimpleFields = vatExempt ? { ...(fields || {}), vatRate: 0 } : (fields || {});
  const amount = num(f.amount);
  const errors: string[] = [];
  const fail = (msg: string): SimpleBooking => { errors.push(msg); return { rows: [], errors }; };
  if (!(amount > 0)) return fail('Fyll i ett belopp.');

  const ownerAccounts = hasOwnerAccounts(orgType) ? ownerAccountsFor(orgType, f.partnerIndex) : null;

  if (f.kind === 'expense') {
    // Momsen tas från kvittot; gick den inte att läsa väljer användaren (2026-11-16).
    if (f.vatRate === '' || f.vatRate === null || f.vatRate === undefined) return fail('Välj momssatsen som står på kvittot.');
    const rate = Number(f.vatRate) || 0;
    const pay = f.payPrivate && ownerAccounts ? ownerAccounts.deposit : (f.payAccount || DEFAULT_BANK);
    if (!f.account) return fail('Välj vad du har köpt.');
    if (!/^[14-8]/.test(f.account) || /^19/.test(f.account)) return fail('Välj ett konto för kostnaden eller tillgången du köpt.');
    if (f.account === pay) return fail('Kostnaden och betalkontot kan inte vara samma konto.');
    // Tjänst från utlandet (omvänd skattskyldighet): ingen svensk moms på
    // kvittot, och momsen bokförs av oss med 2645/2614.
    if (isReverseChargePurchaseAccount(f.account)) {
      return { rows: withReverseChargeRows([{ account: f.account, debet: amount, kredit: 0 }, { account: pay, debet: 0, kredit: amount }]) as SimpleRow[], errors };
    }
    // Flera momssatser på samma kvitto: momsen i kronor, som den står på kvittot.
    // All ingående moms går till 2641, så satsen behövs inte.
    let split: { net: number; vat: number };
    if (f.vatRate === 'mixed') {
      const vatAmount = num(f.vatAmount);
      if (!(vatAmount > 0) || vatAmount > round2(amount * 0.2)) return fail('Fyll i momsen från kvittot, högst en femtedel av beloppet.');
      split = { net: round2(amount - vatAmount), vat: vatAmount };
    } else {
      split = splitVat(amount, rate);
    }
    const { net, vat } = split;
    const rows: SimpleRow[] = [{ account: f.account, debet: net, kredit: 0 }];
    if (vat > 0) rows.push({ account: INPUT_VAT, debet: vat, kredit: 0 });
    rows.push({ account: pay, debet: 0, kredit: amount });
    return { rows, errors };
  }

  if (f.kind === 'income') {
    if (f.vatRate === '' || f.vatRate === null || f.vatRate === undefined) return fail('Välj en momssats.');
    const rate = Number(f.vatRate) || 0;
    const pay = f.payAccount || DEFAULT_BANK;
    const account = f.account || REVENUE[rate];
    if (!account || !/^[38]/.test(account)) return fail('Välj ett intäktskonto.');
    if (rate > 0 && !OUTPUT_VAT[rate]) return fail('Välj en momssats.');
    const { net, vat } = splitVat(amount, rate);
    const rows: SimpleRow[] = [{ account: pay, debet: amount, kredit: 0 }, { account, debet: 0, kredit: net }];
    if (vat > 0) rows.push({ account: OUTPUT_VAT[rate] as string, debet: 0, kredit: vat });
    return { rows, errors };
  }

  if (f.kind === 'transfer') {
    const from = f.fromAccount || DEFAULT_BANK;
    if (!f.toAccount) return fail('Välj vart pengarna ska.');
    if (from === f.toAccount) return fail('Pengarna kan inte flyttas till samma konto.');
    if (!/^1/.test(from) || !/^1/.test(f.toAccount)) return fail('Bara bank, kassa och skattekonto kan väljas här.');
    return { rows: [{ account: f.toAccount, debet: amount, kredit: 0 }, { account: from, debet: 0, kredit: amount }], errors };
  }

  if (f.kind === 'owner_in' || f.kind === 'owner_out') {
    if (!ownerAccounts) return fail('Egna insättningar och uttag gäller enskild firma, handelsbolag och kommanditbolag.');
    const bank = f.payAccount || DEFAULT_BANK;
    return f.kind === 'owner_in'
      ? { rows: [{ account: bank, debet: amount, kredit: 0 }, { account: ownerAccounts.deposit, debet: 0, kredit: amount }], errors }
      : { rows: [{ account: ownerAccounts.withdrawal, debet: amount, kredit: 0 }, { account: bank, debet: 0, kredit: amount }], errors };
  }

  return fail('Välj vad som har hänt.');
}

/** Kontots typ efter BAS-nummer: tillgang, skuld, eget_kapital, intakt, kostnad. */
export function accountKindOf(code: unknown): AccountKind | null {
  const n = parseInt(code as string, 10);
  if (Number.isNaN(n)) return null;
  if (n >= 1000 && n < 2000) return 'tillgang';
  if (n >= 2000 && n < 2100) return 'eget_kapital';
  if (n >= 2100 && n < 3000) return 'skuld';
  if (n >= 3000 && n < 4000) return 'intakt';
  if (n >= 8000 && n < 8400) return 'intakt'; // ränte- och andra finansiella intäkter
  if (n >= 4000 && n < 9000) return 'kostnad';
  return null;
}

const isCashCode = (code: unknown): boolean => /^19\d\d$/.test(String(code));
const isOutputVat = (code: unknown): boolean => ['2611', '2621', '2631', '2612', '2622', '2632', '2614', '2624', '2634'].includes(String(code));

/**
 * En kontorad på vanlig svenska, utan debet och kredit.
 * Returnerar `{ text, amount, increases }` där `increases` säger om kontots
 * saldo går upp eller ner.
 */
export function describeRow(row: { account?: unknown; debet?: unknown; kredit?: unknown; accountName?: string } | null | undefined, accounts: Array<{ code: string; name?: string }> | null | undefined): RowDescription {
  const code = String(row?.account || '');
  const debet = Number(row?.debet) || 0;
  const kredit = Number(row?.kredit) || 0;
  const isDebet = debet > 0;
  const amount = isDebet ? debet : kredit;
  const name = (accounts || []).find(a => a.code === code)?.name || row?.accountName || code;
  const kind = accountKindOf(code);

  let text: string;
  if (kind === 'tillgang' && isCashCode(code)) {
    text = isDebet ? `Pengar in på ${name}` : `Pengar ut från ${name}`;
  } else if (kind === 'tillgang') {
    text = isDebet ? `${name} ökar` : `${name} minskar`;
  } else if (kind === 'skuld' && isOutputVat(code)) {
    text = isDebet ? `Utgående moms minskar (${name})` : `Moms du ska betala in (${name})`;
  } else if (kind === 'skuld' && code === INPUT_VAT) {
    text = isDebet ? `Moms du får dra av (${name})` : `Avdragen moms minskar (${name})`;
  } else if (kind === 'skuld') {
    text = isDebet ? `Skuld minskar: ${name}` : `Skuld ökar: ${name}`;
  } else if (kind === 'eget_kapital') {
    text = isDebet ? `Eget kapital minskar: ${name}` : `Eget kapital ökar: ${name}`;
  } else if (kind === 'intakt') {
    text = isDebet ? `Intäkt minskar: ${name}` : `Intäkt: ${name}`;
  } else if (kind === 'kostnad') {
    text = isDebet ? `Kostnad: ${name}` : `Kostnad minskar: ${name}`;
  } else {
    text = isDebet ? `${name} ökar` : `${name} minskar`;
  }

  // Kontots saldo ökar när raden ligger på kontots normala sida: debet för
  // tillgångar och kostnader, kredit för skulder, eget kapital och intäkter.
  const increases = (kind === 'tillgang' || kind === 'kostnad' || kind === null) ? isDebet : !isDebet;
  return { text, amount, increases };
}

/** Alla rader i en verifikation som vanliga meningar. */
export function describeVerification(rows: Array<{ account?: unknown; debet?: unknown; kredit?: unknown; accountName?: string }> | null | undefined, accounts: Array<{ code: string; name?: string }> | null | undefined): Array<RowDescription & { account: string }> {
  return (rows || [])
    .filter(r => (Number(r.debet) || 0) > 0 || (Number(r.kredit) || 0) > 0)
    .map(r => ({ account: String(r.account || ''), ...describeRow(r, accounts) }));
}
