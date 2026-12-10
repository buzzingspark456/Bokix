// Kundorder (2026-11-24, admin, senare bara Handel-planen): en beställning från
// en kund mellan offert och faktura. Varorna reserveras när ordern läggs,
// dras från lagret när de levereras (helt eller delvis, resten ligger kvar
// som restorder på samma order) och faktureras när de är levererade.
//
// Form: { id, number, customerId, customerName, customerEmail, customerAddress,
//   customerOrgNr, date, deliveryDate, ourRef, theirRef, note, quoteId, quoteNumber,
//   rows: [{ key, articleId, articleNumber, description, qty, unit, unitPrice,
//            vatRate, discount, account, delivered, invoiced }],
//   deliveries: [{ id, date, lines: [{ key, qty }] }], invoiceIds: [], cancelled }
//
// Lagret: leveransen blir uttag (type 'out', reason 'sale', orderId) i
// stockMovements. Fakturan som skapas från ordern har orderId och drar därför
// inte lagret en gång till (se deriveInvoiceMovements i inventory.js).

export interface OrderRow {
  key: string;
  articleId?: string;
  articleNumber?: string;
  description?: string;
  qty?: unknown;
  unit?: string;
  unitPrice?: unknown;
  vatRate?: unknown;
  discount?: unknown;
  account?: string;
  delivered?: unknown;
  invoiced?: unknown;
  [key: string]: unknown;
}
export interface Delivery { id: string; date: string; lines: Array<{ key: string; qty: number }> }
export interface SalesOrder {
  id?: string;
  number?: string;
  cancelled?: boolean;
  deliveryDate?: string;
  customerName?: string;
  rows?: OrderRow[];
  deliveries?: Delivery[];
  invoiceIds?: string[];
  invoiceLines?: Record<string, Array<{ key: string; qty: unknown }>>;
  [key: string]: unknown;
}
export type OrderStatus = 'open' | 'cancelled' | 'invoiced' | 'delivered' | 'partial';
export type OrderTone = 'cancelled' | 'invoiced' | 'late' | 'toInvoice' | 'open';
export interface OrderStockMovement { id: string; articleId: string; type: 'out'; reason: 'sale'; date: string; qty: number; orderId?: string; note: string }
export interface OrderInvoiceRow { description: string; qty: number; unit: string; unitPrice: number; vatRate: number; discount: number; account: string; articleNumber: string }
export interface QuoteArticle { id?: string; articleNumber?: string; description?: string; unit?: string; account?: string }
export interface QuoteLike {
  id?: string; customerId?: string; customerName?: string; customerEmail?: string; customerAddress?: string; customerOrgNr?: string;
  ourRef?: string; customerContactPerson?: string; invoiceNumber?: string;
  rows?: Array<{ description?: string; qty?: unknown; articleId?: string; articleNumber?: string; unit?: string; unitPrice?: unknown; vatRate?: unknown; discount?: unknown; account?: string }>;
}

const round2 = (v: unknown): number => Math.round((Number(v) || 0) * 100) / 100;
export const num = (v: unknown): number => Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')) || 0;

export function nextOrderNumber(list: Array<{ number?: unknown }> = []): string {
  const max = list.reduce((m, o) => {
    const n = Number(String(o.number || '').replace(/^\D+/, ''));
    return Number.isFinite(n) && n > m ? n : m;
  }, 1000);
  return String(max + 1);
}

export const rowLeftToDeliver = (r: { qty?: unknown; delivered?: unknown }): number => Math.max(0, round2(num(r.qty) - num(r.delivered)));
export const rowLeftToInvoice = (r: { delivered?: unknown; invoiced?: unknown }): number => Math.max(0, round2(num(r.delivered) - num(r.invoiced)));
const realRows = (o: SalesOrder | null | undefined): OrderRow[] => (o?.rows || []).filter(r => num(r.qty) > 0);

/** 'open' | 'partial' | 'delivered' | 'invoiced' | 'cancelled' */
export function orderStatus(o: SalesOrder | null | undefined): OrderStatus {
  if (!o) return 'open';
  if (o.cancelled) return 'cancelled';
  const rows = realRows(o);
  if (rows.length === 0) return 'open';
  if (rows.every(r => num(r.invoiced) >= num(r.qty))) return 'invoiced';
  if (rows.every(r => rowLeftToDeliver(r) === 0)) return 'delivered';
  if (rows.some(r => num(r.delivered) > 0)) return 'partial';
  return 'open';
}

/** Orderns färg i listan (2026-11-26): försenad (leveransdagen passerad och
 * inte levererad), att fakturera (levererad, inte fakturerad), fakturerad,
 * makulerad eller öppen (ofärgad). */
export function orderTone(o: SalesOrder, today: string = new Date().toISOString().slice(0, 10)): OrderTone {
  const st = orderStatus(o);
  if (st === 'cancelled') return 'cancelled';
  if (st === 'invoiced') return 'invoiced';
  if ((st === 'open' || st === 'partial') && o.deliveryDate && o.deliveryDate < today) return 'late';
  if (st === 'delivered') return 'toInvoice';
  return 'open';
}

/** Ordern kan ändras fritt tills något levererats eller fakturerats. */
export const orderEditable = (o: SalesOrder | null | undefined): boolean => !o?.cancelled && realRows(o).every(r => num(r.delivered) === 0 && num(r.invoiced) === 0);

export const rowNet = (r: { qty?: unknown; unitPrice?: unknown; discount?: unknown }): number => round2(num(r.qty) * num(r.unitPrice) * (1 - num(r.discount) / 100));
export function orderTotals(o: SalesOrder | null | undefined): { net: number; vat: number; total: number } {
  const rows = realRows(o);
  const net = round2(rows.reduce((s, r) => s + rowNet(r), 0));
  const vat = round2(rows.reduce((s, r) => s + rowNet(r) * (num(r.vatRate) / 100), 0));
  return { net, vat, total: round2(net + vat) };
}

/** Reserverat per vara i öppna order: Map(articleId → antal). `exceptId` räknas inte. */
export function reservedByArticle(orders: SalesOrder[] = [], exceptId: string | null = null): Map<string, number> {
  const out = new Map<string, number>();
  for (const o of orders) {
    if (o.id === exceptId) continue;
    const st = orderStatus(o);
    if (st !== 'open' && st !== 'partial') continue;
    for (const r of o.rows || []) {
      const left = rowLeftToDeliver(r);
      if (!r.articleId || left <= 0) continue;
      out.set(r.articleId, round2((out.get(r.articleId) || 0) + left));
    }
  }
  return out;
}

/**
 * Levererar på en order. `amounts` = { rowKey: antal } (saknas en rad
 * levereras resten). `isStocked(articleId)` säger vilka rader som är
 * lagervaror och ska bli uttag. Returnerar { order, movements, delivered }.
 */
export function deliverOrder<O extends SalesOrder>(order: O, { date, amounts = null, newId, isStocked = () => true }: { date: string; amounts?: Record<string, unknown> | null; newId: () => string; isStocked?: (articleId: string) => boolean }): { order: O & { rows: OrderRow[]; deliveries: Delivery[] }; movements: OrderStockMovement[]; delivered: number } {
  const movements: OrderStockMovement[] = [];
  const lines: Array<{ key: string; qty: number }> = [];
  const rows = (order.rows || []).map(r => {
    const left = rowLeftToDeliver(r);
    const take = amounts ? Math.min(left, Math.max(0, num(amounts[r.key]))) : left;
    if (!(take > 0)) return r;
    lines.push({ key: r.key, qty: take });
    if (r.articleId && isStocked(r.articleId)) {
      movements.push({ id: newId(), articleId: r.articleId, type: 'out' as const, reason: 'sale' as const, date, qty: take, orderId: order.id, note: `Order ${order.number}${order.customerName ? ` ${order.customerName}` : ''}` });
    }
    return { ...r, delivered: round2(num(r.delivered) + take) };
  });
  const deliveries = lines.length ? [...(order.deliveries || []), { id: newId(), date, lines }] : (order.deliveries || []);
  return { order: { ...order, rows, deliveries }, movements, delivered: lines.length };
}

/**
 * Det som är levererat men inte fakturerat, som fakturarader, och ordern
 * med raderna märkta som fakturerade. Returnerar { rows, order } (rows tom
 * om inget finns att fakturera).
 */
export function invoiceFromOrder<O extends SalesOrder>(order: O, invoiceId: string): { rows: OrderInvoiceRow[]; order: O } {
  const rows: OrderInvoiceRow[] = [];
  const lines: Array<{ key: string; qty: number }> = [];
  const next = (order.rows || []).map(r => {
    const left = rowLeftToInvoice(r);
    if (!(left > 0)) return r;
    lines.push({ key: r.key, qty: left });
    rows.push({
      description: r.description || '', qty: left, unit: r.unit || 'st', unitPrice: num(r.unitPrice),
      vatRate: num(r.vatRate), discount: num(r.discount), account: r.account || '3001', articleNumber: r.articleNumber || '',
    });
    return { ...r, invoiced: round2(num(r.invoiced) + left) };
  });
  if (rows.length === 0) return { rows, order };
  return { rows, order: { ...order, rows: next, invoiceIds: [...(order.invoiceIds || []), invoiceId], invoiceLines: { ...(order.invoiceLines || {}), [invoiceId]: lines } } };
}

/**
 * Fakturerat räknas från fakturorna som finns kvar (2026-11-24): tas ett
 * fakturautkast bort blir raderna ofakturerade igen, och ångras borttagningen
 * räknas de som fakturerade igen. Äldre order utan invoiceLines lämnas orörda.
 */
// `existing` är en Set med faktura-id:n eller en Map id → faktura. Med Map
// räknas fakturans faktiska antal (rad i ↔ fakturarad `${id}_r${i}`), så att
// ett ändrat antal i fakturautkastet syns på ordern (2026-11-25). Saknas raden
// (borttagen i utkastet) räknas den som ofakturerad.
export function applyInvoiceExistence<O extends SalesOrder>(order: O, existing: Map<string, { rows?: Array<{ id?: string; qty?: unknown }> } | null | undefined> | Set<string>): O {
  if (!order?.invoiceLines) return order;
  const has = (id: string) => (existing instanceof Map ? existing.has(id) : existing.has(id));
  const sum = new Map<string, number>();
  const kept: string[] = [];
  for (const [invId, lines] of Object.entries(order.invoiceLines)) {
    if (!has(invId)) continue;
    kept.push(invId);
    const inv = existing instanceof Map ? existing.get(invId) : null;
    (lines || []).forEach((l, i) => {
      let q = num(l.qty);
      if (inv && Array.isArray(inv.rows)) {
        const row = inv.rows.find(x => x.id === `${invId}_r${i}`);
        q = row ? Math.max(0, num(row.qty)) : 0;
      }
      sum.set(l.key, round2((sum.get(l.key) || 0) + q));
    });
  }
  const rows = (order.rows || []).map(r => ({ ...r, invoiced: sum.get(r.key) || 0 }));
  const invoiceIds = (order.invoiceIds || []).filter(id => kept.includes(id));
  const same = rows.every((r, i) => num(r.invoiced) === num(order.rows![i].invoiced)) && invoiceIds.length === (order.invoiceIds || []).length;
  return same ? order : { ...order, rows, invoiceIds };
}

/** En ny order från en offert. */
export function orderFromQuote(quote: QuoteLike, { id, number, rowKey, articles = [] }: { id: string; number: string; rowKey: () => string; articles?: QuoteArticle[] }) {
  const byNumber = new Map(articles.filter(a => a.articleNumber).map(a => [String(a.articleNumber).trim().toLowerCase(), a]));
  // På namn bara när namnet är unikt; två artiklar med samma namn gissas inte.
  const nameCount = articles.reduce((m: Map<string, number>, a) => { const k = String(a.description || '').trim().toLowerCase(); m.set(k, (m.get(k) || 0) + 1); return m; }, new Map());
  const byName = new Map(articles.filter(a => nameCount.get(String(a.description || '').trim().toLowerCase()) === 1).map(a => [String(a.description || '').trim().toLowerCase(), a]));
  const today = new Date().toISOString().slice(0, 10);
  return {
    id, number, date: today, deliveryDate: '',
    customerId: quote.customerId || '', customerName: quote.customerName || '', customerEmail: quote.customerEmail || '',
    customerAddress: quote.customerAddress || '', customerOrgNr: quote.customerOrgNr || '',
    ourRef: quote.ourRef || '', theirRef: quote.customerContactPerson || '', note: '',
    quoteId: quote.id, quoteNumber: quote.invoiceNumber || '',
    rows: (quote.rows || []).filter(r => r.description || num(r.qty)).map(r => {
      const byIdHit = r.articleId ? articles.find(x => x.id === r.articleId) : null;
      const a = byIdHit || (r.articleNumber && byNumber.get(String(r.articleNumber).trim().toLowerCase())) || byName.get(String(r.description || '').trim().toLowerCase());
      return {
        key: rowKey(), articleId: a?.id || '', articleNumber: r.articleNumber || a?.articleNumber || '', description: r.description || '',
        qty: num(r.qty), unit: r.unit || a?.unit || 'st', unitPrice: num(r.unitPrice), vatRate: num(r.vatRate ?? 25),
        discount: num(r.discount), account: r.account || a?.account || '3001', delivered: 0, invoiced: 0,
      };
    }),
  };
}
