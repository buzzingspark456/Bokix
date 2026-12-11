import { getDebet, getKredit } from './verificationAmounts';
import { round2 } from './fixedAssets';
import { t } from '../i18n';
import type { Verification, NewRow } from './ledgerTypes';

/** En lagerrörelse: in, ut eller inventering. Antal och pris kan vara strängar. */
export interface StockMovement {
  id?: unknown;
  articleId?: unknown;
  type?: string;
  date?: string;
  qty?: unknown;
  unitCost?: unknown;
  source?: string;
  sourceId?: unknown;
  channel?: string;
  revenue?: unknown;
  purchaseKey?: unknown;
  [key: string]: unknown;
}
export interface Article {
  id?: unknown;
  type?: string;
  description?: string;
  name?: string;
  articleNumber?: string;
  purchasePrice?: unknown;
  unitPrice?: unknown;
  shopifyVariantId?: unknown;
  [key: string]: unknown;
}
export interface StockLayer { qty: number; cost: number; date: string | undefined }
export interface ArticleValuation { qty: number; costValue: number; unitCost: number; shortfall: number; layers: StockLayer[]; movementCosts: Record<string, number> }
interface InvoiceRow { id?: unknown; qty?: unknown; articleNumber?: string; description?: string; unitPrice?: unknown; discount?: unknown; [key: string]: unknown }
interface StockInvoice { id?: unknown; type?: string; status?: string; date?: string; orderId?: unknown; creditFor?: unknown; invoiceNumber?: string; currency?: string; fxRate?: unknown; rows?: InvoiceRow[]; [key: string]: unknown }
interface ChannelItem { variant?: unknown; sku?: unknown; qty?: unknown; net?: unknown; [key: string]: unknown }
interface ChannelDay { id?: unknown; report_date?: string; source?: string; summary?: { items?: ChannelItem[] } | null; [key: string]: unknown }
interface StockExpense { id?: unknown; date?: string; status?: string; rows?: Array<{ account?: unknown; netAmount?: unknown; description?: string }>; costAccount?: unknown; netAmount?: unknown; amount?: unknown; vatAmount?: unknown; notes?: string; description?: string; supplier?: string; invoiceNumber?: string; receiptNumber?: string; [key: string]: unknown }
export interface PurchaseLine { key: string; expenseId: unknown; date: string; supplier: string; reference: string; text: string; account: string; net: number; suggestedArticleId: unknown }
type MarginSums = { qty: number; revenue: number; cost: number; unpriced: number; profit?: number; [key: string]: unknown };

/**
 * Varulager och lagervärdering.
 *
 * Lagret följs som en lagerhändelse-logg (company.stockMovements) per
 * artikel: inleverans (`in`, med inköpspris), uttag/försäljning (`out`) och
 * inventering (`count`, det faktiskt räknade antalet). Värdet räknas fram
 * ur loggen med vald metod:
 *
 *   fifo  äldsta inleveransen förbrukas först ("först in, först ut")
 *   avg   vägt genomsnittligt anskaffningsvärde, omräknat vid varje inleverans
 *
 * Lägsta värdets princip (ÅRL 4 kap. 9 §): varje artikel tas upp till det
 * lägsta av anskaffningsvärdet och nettoförsäljningsvärdet. Artikelns
 * försäljningspris (exkl. moms) används som nettoförsäljningsvärde.
 *
 * Bokslutsverifikationen justerar lagerkontot (t.ex. 1460) till det
 * beräknade värdet och för motposten på lagerförändringskontot (t.ex. 4960).
 */

export const STOCK_METHODS = [
  { id: 'avg', label: t('ui.vagt_genomsnitt') },
  { id: 'fifo', label: t('ui.fifo_forst_in_forst_ut') },
];

export const STOCK_ACCOUNT_KINDS = [
  { id: 'handelsvaror', label: t('ui.handelsvaror'), stockAccount: '1460', changeAccount: '4960' },
  { id: 'ravaror', label: t('ui.ravaror_och_material'), stockAccount: '1410', changeAccount: '4910' },
  { id: 'fardiga', label: t('ui.fardiga_varor'), stockAccount: '1450', changeAccount: '4950' },
];

const num = (v: unknown): number => Number(v) || 0;

/** Kör lagerloggen för EN artikel och returnerar kvarvarande antal och värde. */
export function valuateArticle(article: Article, movements: StockMovement[] | null | undefined, method = 'avg', asOf: string | null = null): ArticleValuation {
  const list = (movements || [])
    .filter(m => m.articleId === article.id && (!asOf || String(m.date) <= asOf))
    .slice()
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)));

  let layers: StockLayer[] = []; // FIFO-lager (partier): [{ qty, cost, date }]
  let qty = 0;
  let avgCost = num(article.purchasePrice);
  let shortfall = 0;
  let lastCost = num(article.purchasePrice);
  // Varukostnad per händelse (marginalen): uttag till sitt lagervärde,
  // returer till det värde de läggs tillbaka med.
  const movementCosts: Record<string, number> = {};

  const receive = (q: number, cost: number, date: string | undefined) => {
    if (q <= 0) return 0;
    if (method === 'avg') avgCost = qty + q > 0 ? (qty * avgCost + q * cost) / (qty + q) : cost;
    layers.push({ qty: q, cost, date });
    qty += q;
    lastCost = cost;
    return q * cost;
  };
  const issue = (q: number) => {
    if (q <= 0) return 0;
    const taken = Math.min(q, qty);
    shortfall += q - taken;
    // Det som saknas i lagret kostar senast kända inköpspris.
    let cost = method === 'avg' ? taken * avgCost : 0;
    cost += (q - taken) * (method === 'avg' ? avgCost : lastCost);
    qty -= taken;
    let left = taken;
    while (left > 1e-9 && layers.length) {
      const first = layers[0];
      const use = Math.min(first.qty, left);
      if (method !== 'avg') cost += use * first.cost;
      first.qty -= use;
      left -= use;
      if (first.qty <= 1e-9) layers.shift();
    }
    return cost;
  };

  list.forEach(m => {
    const q = num(m.qty);
    if (m.type === 'in') movementCosts[m.id as string] = receive(q, m.unitCost != null && m.unitCost !== '' ? num(m.unitCost) : lastCost, m.date);
    else if (m.type === 'out') movementCosts[m.id as string] = issue(q);
    else if (m.type === 'count') {
      // Inventering: differensen mot bokfört saldo blir svinn (utgående) eller
      // överskott (inleverans till senast kända kostnad).
      const delta = q - qty;
      if (delta < 0) issue(-delta);
      else if (delta > 0) receive(delta, method === 'avg' ? avgCost : lastCost, m.date);
    }
  });

  let value: number;
  if (method === 'avg') value = qty * avgCost;
  else value = layers.reduce((s, l) => s + l.qty * l.cost, 0);
  value = round2(value);
  return {
    qty: round2(qty),
    costValue: value,
    unitCost: qty > 0 ? round2(value / qty) : (method === 'avg' ? round2(avgCost) : round2(lastCost)),
    shortfall: round2(shortfall),
    // Kvarvarande partier, äldst först (det som säljs först med FIFO).
    layers: layers.filter(l => l.qty > 1e-9).map(l => ({ qty: round2(l.qty), cost: round2(l.cost), date: l.date })),
    movementCosts,
  };
}

/**
 * Verklig marginal på det som sålts (2026-12-08): intäkt utan moms minus
 * varukostnad, per artikel och kanal, för händelser från fakturor och
 * försäljningskanaler mellan from och to. Returer drar av både intäkt och
 * kostnad. Händelser utan känd intäkt räknas bara i antal.
 */
export function salesMargin({ articles, movements, method = 'avg', from = null, to = null }: { articles?: Article[] | null; movements?: StockMovement[] | null; method?: string; from?: string | null; to?: string | null }) {
  const inRange = (d: unknown) => (!from || String(d) >= from) && (!to || String(d) <= to);
  const isSale = (m: StockMovement) => (m.source === 'invoice' || m.source === 'channel') && inRange(m.date);
  const byArticle = new Map<unknown, boolean>();
  for (const m of movements || []) if (isSale(m)) byArticle.set(m.articleId, true);
  const rows: Array<MarginSums & { articleId: unknown; name: string; articleNumber: string; profit: number; pct: number | null }> = [];
  const channels = new Map<string, MarginSums & { channel: string }>();
  const total: MarginSums = { qty: 0, revenue: 0, cost: 0, profit: 0, unpriced: 0 };
  for (const article of articles || []) {
    if (!byArticle.has(article.id)) continue;
    const own = (movements || []).filter(m => m.articleId === article.id);
    const { movementCosts } = valuateArticle(article, own, method);
    const row = { articleId: article.id, name: article.description || article.name || '', articleNumber: article.articleNumber || '', qty: 0, revenue: 0, cost: 0, unpriced: 0 };
    for (const m of own) {
      if (!isSale(m)) continue;
      const sign = m.type === 'out' ? 1 : m.type === 'in' ? -1 : 0;
      if (!sign) continue;
      const channel = m.source === 'invoice' ? 'invoice' : (m.channel || 'shopify');
      const c = channels.get(channel) || { channel, qty: 0, revenue: 0, cost: 0, unpriced: 0 };
      const q = sign * num(m.qty);
      row.qty += q; c.qty += q;
      if (m.revenue == null) { row.unpriced += q; c.unpriced += q; channels.set(channel, c); continue; }
      const cost = sign * num(movementCosts[m.id as string]);
      const rev = sign * num(m.revenue);
      row.revenue += rev; row.cost += cost; c.revenue += rev; c.cost += cost;
      channels.set(channel, c);
    }
    const profit = row.revenue - row.cost;
    rows.push({ ...row, qty: round2(row.qty), revenue: round2(row.revenue), cost: round2(row.cost), profit: round2(profit), pct: row.revenue > 0 ? Math.round((profit / row.revenue) * 1000) / 10 : null, unpriced: round2(row.unpriced) });
    total.qty += row.qty; total.revenue += row.revenue; total.cost += row.cost; total.unpriced += row.unpriced;
  }
  total.profit = total.revenue - total.cost;
  const fin = <T extends MarginSums>(o: T) => ({ ...o, qty: round2(o.qty), revenue: round2(o.revenue), cost: round2(o.cost), profit: round2(o.revenue - o.cost), pct: o.revenue > 0 ? Math.round(((o.revenue - o.cost) / o.revenue) * 1000) / 10 : null, unpriced: round2(o.unpriced) });
  return {
    rows: rows.sort((a, b) => b.profit - a.profit),
    channels: [...channels.values()].map(fin).sort((a, b) => b.revenue - a.revenue),
    total: fin(total),
  };
}

/** Lägsta värdets princip för en artikel. */
export function lowestValue({ qty, unitCost, netSalePrice }: { qty: number; unitCost: number; netSalePrice?: unknown }): number {
  const sale = netSalePrice != null && netSalePrice !== '' ? num(netSalePrice) : null;
  const perUnit = sale != null && sale > 0 ? Math.min(unitCost, sale) : unitCost;
  return round2(qty * perUnit);
}

/**
 * Värderar hela lagret. Bara artiklar av typen 'vara' som har en lagerlogg
 * (eller ett räknat antal) tas med.
 */
export function valuateInventory({ articles, movements, method = 'avg', asOf = null, applyLowestValue = true }: { articles?: Article[] | null; movements?: StockMovement[] | null; method?: string; asOf?: string | null; applyLowestValue?: boolean }) {
  // Händelserna grupperas per vara en gång, så att varje vara bara går
  // igenom sina egna (10 000 varor, 2026-11-26). Samma resultat som förut.
  const byArticle = new Map<unknown, StockMovement[]>();
  for (const m of movements || []) { const l = byArticle.get(m.articleId); if (l) l.push(m); else byArticle.set(m.articleId, [m]); }
  const withStock = byArticle;
  const lines = (articles || [])
    .filter(a => a.id && withStock.has(a.id))
    .map(article => {
      const v = valuateArticle(article, byArticle.get(article.id), method, asOf);
      const bookValue = applyLowestValue
        ? lowestValue({ qty: v.qty, unitCost: v.unitCost, netSalePrice: article.unitPrice })
        : v.costValue;
      return {
        articleId: article.id,
        articleNumber: article.articleNumber || '',
        // Saknad beskrivning kastar i sorteringen nedan, som förut.
        description: article.description as string,
        qty: v.qty,
        unitCost: v.unitCost,
        netSalePrice: num(article.unitPrice),
        costValue: v.costValue,
        bookValue,
        writeDown: round2(v.costValue - bookValue),
        shortfall: v.shortfall,
        layers: v.layers,
      };
    })
    .sort((a, b) => a.description.localeCompare(b.description, 'sv'));
  return {
    lines,
    costValue: round2(lines.reduce((s, l) => s + l.costValue, 0)),
    bookValue: round2(lines.reduce((s, l) => s + l.bookValue, 0)),
    writeDown: round2(lines.reduce((s, l) => s + l.writeDown, 0)),
  };
}

/** Saldot på ett lagerkonto i huvudboken till och med ett datum. */
export function ledgerBalanceAt(verifications: Verification[] | null | undefined, account: unknown, date: string): number {
  return round2((verifications || []).reduce((sum, v) => {
    if ((v.status || 'booked') === 'draft' || !v.date || v.date > date) return sum;
    return sum + (v.rows || []).reduce((s, r) => (r.account === account ? s + getDebet(r) - getKredit(r) : s), 0);
  }, 0));
}

/** Bokslutsverifikationen: justerar lagerkontot till det värderade beloppet.
 * Returnerar null om inget behöver justeras. */
export function buildInventoryVerification({ date, closingValue, ledgerBalance, stockAccount, changeAccount }: { date: string; closingValue: unknown; ledgerBalance: unknown; stockAccount: string; changeAccount: string }): { date: string; description: string; source: string; sourceId: string; rows: NewRow[] } | null {
  const diff = round2(round2(closingValue) - round2(ledgerBalance));
  if (diff === 0) return null;
  const abs = Math.abs(diff);
  return {
    date,
    description: `Lagerjustering per ${date}`,
    source: 'inventory',
    sourceId: `inventory_${date}`,
    rows: diff > 0
      ? [{ account: stockAccount, debet: abs, kredit: 0 }, { account: changeAccount, debet: 0, kredit: abs }]
      : [{ account: changeAccount, debet: abs, kredit: 0 }, { account: stockAccount, debet: 0, kredit: abs }],
  };
}

const norm = (s: unknown): string => String(s ?? '').trim().toLowerCase();

/**
 * Lagerutgångar som räknas fram ur fakturor, utan att något sparas eller
 * bokförs. Lagervärderingen tar med dem tillsammans med de manuella
 * lagerhändelserna, så en ändrad, raderad eller krediterad faktura ger rätt
 * lagersaldo direkt och ingen faktura-bokföring behöver röras.
 *
 * Bara varor som redan har en manuell lagerlogg (en inleverans eller
 * inventering) berörs, så artiklar utan lager påverkas aldrig. En fakturarad
 * kopplas till artikeln via artikelnummer, och om raden saknar artikelnummer
 * via exakt samma benämning. Är kopplingen inte entydig hoppas raden över.
 *
 * En vanlig faktura ger en utgång. En kreditfaktura (`creditFor`) är en retur
 * och ger en inleverans till senast kända kostnad. Fakturor före `since`,
 * utkast och offerter räknas inte.
 */
export function deriveInvoiceMovements({ invoices, articles, movements, since = null }: { invoices?: StockInvoice[] | null; articles?: Article[] | null; movements?: StockMovement[] | null; since?: string | null }): StockMovement[] {
  const stocked = new Set((movements || []).filter(m => m.source !== 'invoice').map(m => m.articleId));
  const all = (articles || []).filter(a => a.id);
  const goods = all.filter(a => a.type === 'vara' && stocked.has(a.id));
  const group = (list: Article[], key: string) => list.reduce((map, a) => {
    const k = norm(a[key]);
    if (k) map.set(k, [...(map.get(k) || []), a]);
    return map;
  }, new Map<string, Article[]>());
  const numberOf = group(all, 'articleNumber');
  const descriptionOf = group(goods, 'description');

  const articleFor = (row: InvoiceRow) => {
    const number = norm(row.articleNumber);
    const hits = number ? numberOf.get(number) : descriptionOf.get(norm(row.description));
    const article = hits && hits.length === 1 ? hits[0] : null;
    return article && article.type === 'vara' && stocked.has(article.id) ? article : null;
  };

  // Fakturor från en kundorder drar inte lagret: ordern drog det redan vid
  // leveransen (salesOrders.js). Samma för en kreditering av en sådan faktura.
  const fromOrder = new Set((invoices || []).filter(inv => inv.orderId).map(inv => inv.id));
  const out: StockMovement[] = [];
  (invoices || []).forEach(inv => {
    if ((inv.type || 'invoice') === 'quote' || inv.status === 'draft' || !inv.date) return;
    if (inv.orderId || (inv.creditFor && fromOrder.has(inv.creditFor))) return;
    if (since && String(inv.date) < since) return;
    (inv.rows || []).forEach((row, i) => {
      const qty = num(row.qty);
      const article = qty ? articleFor(row) : null;
      if (!article) return;
      const isReturn = (qty < 0) !== Boolean(inv.creditFor);
      out.push({
        id: `invoice:${inv.id}:${row.id ?? i}`,
        articleId: article.id,
        type: isReturn ? 'in' : 'out',
        date: inv.date,
        qty: Math.abs(qty),
        source: 'invoice',
        sourceId: inv.id,
        invoiceNumber: inv.invoiceNumber || '',
        // Intäkt utan moms i kronor (unitPrice är alltid nettot).
        revenue: round2(Math.abs(qty * num(row.unitPrice) * (1 - num(row.discount) / 100)) * (inv.currency && inv.currency !== 'SEK' ? num(inv.fxRate) || 1 : 1)),
      });
    });
  });
  return out;
}

/**
 * Lagerhändelser ur försäljningskanalernas dagsavslut (2026-12-08): Shopify
 * sparar sålda artiklar per dag i summary.items ({ sku, variant, qty }, qty
 * negativt för returer som läggs tillbaka i lager). En rad kopplas till
 * artikeln via Shopify-variantens id (shopifyVariantId), annars via
 * artikelnumret (SKU). Samma regel som för fakturor: bara varor som redan
 * följs i lagret (har en egen lagerhändelse) berörs. Dagar före `since`
 * räknas inte.
 */
export function deriveChannelMovements({ days, articles, movements, since = null }: { days?: ChannelDay[] | null; articles?: Article[] | null; movements?: StockMovement[] | null; since?: string | null }): StockMovement[] {
  const stocked = new Set((movements || []).filter(m => m.source !== 'invoice' && m.source !== 'channel').map(m => m.articleId));
  const goods = (articles || []).filter(a => a.id && a.type === 'vara' && stocked.has(a.id));
  const byVariant = new Map<string, Article[]>();
  const byNumber = new Map<string, Article[]>();
  for (const a of goods) {
    if (a.shopifyVariantId) byVariant.set(String(a.shopifyVariantId), [...(byVariant.get(String(a.shopifyVariantId)) || []), a]);
    const n = norm(a.articleNumber);
    if (n) byNumber.set(n, [...(byNumber.get(n) || []), a]);
  }
  const articleFor = (item: ChannelItem) => {
    const v = item.variant ? byVariant.get(String(item.variant)) : null;
    if (v && v.length === 1) return v[0];
    const n = norm(item.sku);
    const hits = n ? byNumber.get(n) : null;
    return hits && hits.length === 1 ? hits[0] : null;
  };
  const out: StockMovement[] = [];
  for (const day of days || []) {
    const date = day?.report_date;
    if (!date || (since && String(date) < since)) continue;
    (day.summary?.items || []).forEach((item, i) => {
      const qty = num(item.qty);
      const article = qty ? articleFor(item) : null;
      if (!article) return;
      out.push({
        id: `channel:${day.id}:${(item.variant || item.sku || i) as string}`,
        articleId: article.id,
        type: qty > 0 ? 'out' : 'in',
        date,
        qty: Math.abs(qty),
        source: 'channel',
        channel: day.source || 'shopify',
        sourceId: day.id,
        ...(item.net != null ? { revenue: round2(Math.abs(num(item.net))) } : {}),
      });
    });
  }
  return out;
}

/** Alla lagerhändelser: egna, ur fakturor och ur försäljningskanalerna. */
export function channelStockMovements({ company, articles, manual, channelDays = [] }: { company?: { inventorySettings?: { stockFromChannels?: boolean; stockFromChannelsSince?: string | null } | null; [key: string]: unknown } | null; articles?: Article[] | null; manual?: StockMovement[] | null; channelDays?: ChannelDay[] }): StockMovement[] {
  const s = company?.inventorySettings || {};
  if (!s.stockFromChannels || !channelDays.length) return [];
  return deriveChannelMovements({ days: channelDays, articles, movements: manual, since: s.stockFromChannelsSince || null });
}

// Konton där inköp av varor bokförs: 40xx (varuinköp), 4515/4516 (varor från
// EU) och lagerkontona 1400–1469.
const PURCHASE_ACCOUNT = /^(40\d\d|451[56]|14[0-6]\d)$/;

/**
 * Inköp av varor som inte finns i lagret än, ur leverantörsfakturor och
 * kvitton (company.expenses). Raderna saknar antal, så de läggs inte in
 * automatiskt: Lager visar dem som "Inköp att lägga in", man väljer vara och
 * antal och styckpriset blir nettobeloppet delat med antalet.
 *
 * En rad är redan inlagd när en lagerhändelse har dess `purchaseKey`, och
 * hoppas över när nyckeln finns i `ignored`. Bara inköp från och med `since`.
 * `suggestedArticleId` är varan vars benämning eller artikelnummer står i
 * radens text, om det är entydigt.
 */
export function findPurchaseLines({ expenses, articles, movements, ignored = [], since = null }: { expenses?: StockExpense[] | null; articles?: Article[] | null; movements?: StockMovement[] | null; ignored?: string[] | null; since?: string | null }): PurchaseLine[] {
  const done = new Set((movements || []).map(m => m.purchaseKey).filter(Boolean));
  const skip = new Set(ignored || []);
  const goods = (articles || []).filter(a => a.id && a.type === 'vara');
  const suggest = (text: string) => {
    const t = norm(text);
    if (!t) return null;
    const hits = goods.filter(a => (norm(a.description) && t.includes(norm(a.description))) || (norm(a.articleNumber) && t.includes(norm(a.articleNumber))));
    return hits.length === 1 ? hits[0].id : null;
  };
  const out: PurchaseLine[] = [];
  (expenses || []).forEach(e => {
    if (!e || !e.id || !e.date || e.status === 'draft') return;
    if (since && String(e.date) < since) return;
    const rows = Array.isArray(e.rows) && e.rows.length
      ? e.rows.map((r, i) => ({ i, account: String(r.account || ''), net: num(r.netAmount), text: r.description || '' }))
      : [{ i: 0, account: String(e.costAccount || ''), net: num(e.netAmount) || (num(e.amount) - num(e.vatAmount)), text: e.notes || '' }];
    rows.forEach(r => {
      if (!PURCHASE_ACCOUNT.test(r.account) || !(r.net > 0)) return;
      const key = `${e.id}:${r.i}`;
      if (done.has(key) || skip.has(key)) return;
      const label = [r.text, e.description, e.supplier].filter(Boolean).join(' ');
      out.push({
        key, expenseId: e.id, date: e.date as string, supplier: e.supplier || '', reference: e.invoiceNumber || e.receiptNumber || '',
        text: r.text, account: r.account, net: round2(r.net), suggestedArticleId: suggest(label),
      });
    });
  });
  return out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
