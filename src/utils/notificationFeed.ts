import { numberFormat } from './intlCache';
// Notisklockan i toppen: saker som HÄNT, inte saker att göra (det är
// Startsidans Att göra, utils/todoItems.js). Byggs ur det Bokix redan har
// i webbläsaren, så klockan fylls när appen är öppen.
//
// Varje notis har en eller flera nycklar. En notis är ny tills alla dess
// nycklar setts, och de sedda nycklarna sparas per företag i webbläsaren.
// Siffran på klockan är antalet nya notiser; den nollas när klockan öppnas.

const DAY = 86400000;
const KEEP_DAYS = 30;
const MAX_ITEMS = 25;
const MAX_SEEN = 400;

export type Translate = (key: string, vars?: Record<string, unknown>) => string;

export type NotificationTarget =
  | { tab: string; action?: { type: string; payload: Record<string, unknown> } }
  | { payments: string };

export interface NotificationItem {
  keys: string[];
  at: string;
  kind: 'inbox' | 'paid' | 'integration' | 'deadline' | 'payment';
  source?: string;
  tone: 'blue' | 'green' | 'amber' | 'red';
  title: string;
  detail: string;
  target: NotificationTarget;
  text?: string;
}

interface FeedInvoice { id: string; status?: string; paidVia?: string; paidDate?: string; paidAmount?: number; invoiceNumber?: string | number }
interface FeedExpense { id: string; inbox?: { receivedAt?: string; from?: string } }
interface IntegrationEvent { id: string; source: string; at: string; amount?: number }

export interface NotificationFeedInput {
  t: Translate;
  invoices?: FeedInvoice[];
  expenses?: FeedExpense[];
  integrationEvents?: IntegrationEvent[];
  vat?: { key: string; label?: string; quarter?: unknown; dueDate: string; daysLeft: number } | null;
  agi?: { periodKey: string; dueDate: string; daysLeft: number } | null;
  payment?: { readOnly?: boolean } | null;
  now?: Date;
}

export function seenStorageKey(companyId: string | null | undefined): string { return `bokix_notif_seen_${companyId || 'default'}`; }

export function readSeenKeys(companyId: string | null | undefined): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(seenStorageKey(companyId)) || '[]');
    return new Set(Array.isArray(v) ? v : []);
  } catch { return new Set(); }
}

/** Lägger till nycklarna som sedda. De äldsta faller bort efter MAX_SEEN. */
export function writeSeenKeys(companyId: string | null | undefined, seen: Set<string>, keys: string[]): Set<string> {
  const all = [...seen, ...keys.filter(k => !seen.has(k))].slice(-MAX_SEEN);
  try { localStorage.setItem(seenStorageKey(companyId), JSON.stringify(all)); } catch { /* privat läge */ }
  return new Set(all);
}

/** Notiser som tagits bort med krysset, per företag. */
const dismissedStorageKey = (companyId: string | null | undefined): string => `bokix_notif_dismissed_${companyId || 'none'}`;
export function readDismissedKeys(companyId: string | null | undefined): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(dismissedStorageKey(companyId)) || '[]');
    return new Set(Array.isArray(v) ? v : []);
  } catch { return new Set(); }
}
export function writeDismissedKeys(companyId: string | null | undefined, dismissed: Set<string>, keys: string[]): Set<string> {
  const all = [...dismissed, ...keys.filter(k => !dismissed.has(k))].slice(-MAX_SEEN);
  try { localStorage.setItem(dismissedStorageKey(companyId), JSON.stringify(all)); } catch { /* privat läge */ }
  return new Set(all);
}

const isoDay = (at: unknown): string => String(at || '').slice(0, 10);
const sek = (n: number | undefined): string => `${numberFormat('sv-SE', { maximumFractionDigits: 0 }).format(Math.round(n || 0))} kr`;

/**
 * @param invoices        kundfakturor; en betalning via Betala nu har paidVia 'stripe'
 * @param integrationEvents ogranskade Stripe/Zettle-rader: { id, source, at, amount }
 * @param vat             { key, label, quarter, dueDate, daysLeft } när momsen snart ska in, annars null
 * @param agi             { periodKey, dueDate, daysLeft } när AGI snart ska in, annars null
 */
export function buildNotificationFeed({ t, invoices = [], expenses = [], integrationEvents = [], vat = null, agi = null, payment = null, now = new Date() }: NotificationFeedInput): NotificationItem[] {
  const since = new Date(now.getTime() - KEEP_DAYS * DAY).toISOString();
  const items: NotificationItem[] = [];

  // Underlag som mejlats till företagets adress, en notis per dag (2026-11-18).
  const inboxByDay = new Map<string, FeedExpense[]>();
  for (const e of expenses) {
    const at = e.inbox?.receivedAt;
    if (!at || at < since) continue;
    const day = isoDay(at);
    if (!inboxByDay.has(day)) inboxByDay.set(day, []);
    inboxByDay.get(day)!.push(e);
  }
  for (const [, list] of inboxByDay) {
    const senders = [...new Set(list.map(e => String(e.inbox!.from || '').split('@').pop()!.replace(/>$/, '').trim()).filter(Boolean))];
    items.push({
      keys: list.map(e => `inbox:${e.id}`), at: list.map(e => e.inbox!.receivedAt as string).sort().at(-1) as string, kind: 'inbox', tone: 'blue',
      title: list.length === 1
        ? t('notifFeed.inboxOne', { from: senders[0] || t('notifFeed.unknownSender') })
        : t(senders.length > 1 ? 'notifFeed.inboxManySenders' : 'notifFeed.inboxMany', { count: list.length, from: senders[0] || t('notifFeed.unknownSender') }),
      detail: t('notifFeed.inboxDetail'),
      target: { tab: 'expenses' },
    });
  }

  // Kunden betalade via Betala nu.
  for (const inv of invoices) {
    if (inv.status !== 'paid' || inv.paidVia !== 'stripe' || !inv.paidDate || inv.paidDate < isoDay(since)) continue;
    items.push({
      keys: [`paid:${inv.id}`], at: `${inv.paidDate}T12:00:00`, kind: 'paid', tone: 'green',
      title: t('notifFeed.paidTitle', { number: inv.invoiceNumber || '' }),
      detail: t('notifFeed.paidDetail', { amount: sek(inv.paidAmount) }),
      target: { tab: 'invoices', action: { type: 'open_invoice', payload: { id: inv.id } } },
    });
  }

  // Nya Stripe- och Zettle-händelser att bokföra, en notis per källa och dag.
  const integrationGroups = new Map<string, IntegrationEvent[]>();
  for (const ev of integrationEvents) {
    if (!ev.at || ev.at < since) continue;
    const key = `${ev.source}|${isoDay(ev.at)}`;
    if (!integrationGroups.has(key)) integrationGroups.set(key, []);
    integrationGroups.get(key)!.push(ev);
  }
  for (const [key, list] of integrationGroups) {
    const source = key.split('|')[0];
    const name = source === 'zettle' ? 'Zettle' : 'Stripe';
    items.push({
      keys: list.map(ev => `${source}:${ev.id}`), at: list.map(ev => ev.at).sort().at(-1) as string, kind: 'integration', source, tone: 'green',
      title: list.length === 1 ? t('notifFeed.integrationOneTitle', { name }) : t('notifFeed.integrationManyTitle', { name, count: list.length }),
      detail: t('notifFeed.integrationDetail'),
      target: { payments: source },
    });
  }

  // Deklarationer som snart ska in: en gång per period, från sju dagar innan.
  const deadlineAt = (dueDate: string): string => new Date(new Date(dueDate).getTime() - 7 * DAY).toISOString();
  // "i dag", "i morgon" eller "om 5 dagar", aldrig "om 0 dagar".
  const when = (days: number): string => (days <= 0 ? t('notifFeed.dueToday') : days === 1 ? t('notifFeed.dueTomorrow') : t('notifFeed.dueInDays', { days }));
  if (vat && vat.daysLeft <= 7) {
    items.push({
      keys: [`vat:${vat.key}`], at: vat.daysLeft < 0 ? new Date(vat.dueDate).toISOString() : deadlineAt(vat.dueDate), kind: 'deadline', tone: vat.daysLeft < 0 ? 'red' : 'amber',
      title: vat.daysLeft < 0 ? t('notifFeed.vatLateTitle') : t('notifFeed.vatSoonTitle', { when: when(vat.daysLeft) }),
      detail: t('notifFeed.vatDetail', { label: String(vat.label || '').replace(/^./, c => c.toUpperCase()) }),
      target: { tab: 'taxes_vat' },
    });
  }
  if (agi && agi.daysLeft <= 7) {
    items.push({
      keys: [`agi:${agi.periodKey}`], at: deadlineAt(agi.dueDate), kind: 'deadline', tone: 'amber',
      title: t('notifFeed.agiSoonTitle', { when: when(agi.daysLeft) }),
      detail: t('notifFeed.agiDetail', { period: agi.periodKey }),
      target: { tab: 'taxes' },
    });
  }

  // Misslyckad betalning (2026-11-27): en påminnelse per dag tills den är
  // ordnad, så att klockan plingar igen nästa dag. Överst i listan.
  if (payment) {
    items.push({
      keys: [`pay:${now.toISOString().slice(0, 10)}`], at: now.toISOString(), kind: 'payment', tone: 'red',
      title: payment.readOnly ? t('notifFeed.payReadTitle') : t('notifFeed.payTitle'),
      detail: payment.readOnly ? t('notifFeed.payReadDetail') : t('notifFeed.payDetail'),
      target: { tab: 'settings_subscription' },
    });
  }

  for (const it of items) it.text = `${it.title}, ${it.detail}`;
  return items.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, MAX_ITEMS);
}

/** Ny = någon av notisens nycklar är inte sedd. */
export function isUnread(item: Pick<NotificationItem, 'keys'>, seen: Set<string>): boolean {
  return item.keys.some(k => !seen.has(k));
}

/** "I dag", "I går" eller datumet, för raden i listan. */
export function notificationWhen(t: Translate, at: string | number | Date, now: Date = new Date()): string {
  const day = isoDay(new Date(at).toISOString());
  const today = isoDay(now.toISOString());
  const yesterday = isoDay(new Date(now.getTime() - DAY).toISOString());
  if (day === today) return t('notifFeed.today');
  if (day === yesterday) return t('notifFeed.yesterday');
  return new Date(at).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' });
}
