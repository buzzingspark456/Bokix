import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useFitTable } from '../../utils/fitTable';
import { ChevronDown, ChevronUp } from '../icons';
import { useTranslation } from '../../i18n';
import { haptic } from '../../utils/haptics';
import SwipeRow from './SwipeRow';
import ListFooter, { usePaged } from './ListFooter';
import type { SwipeAction } from './SwipeRow';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = any;

export interface ListColumn<Row = AnyRow> {
  key: string;
  label?: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  render?: (row: Row, i: number) => React.ReactNode;
  width?: number | string;
  wrap?: boolean;
  fontWeight?: React.CSSProperties['fontWeight'];
  fontSize?: React.CSSProperties['fontSize'];
  color?: string;
  help?: string;
  sortKeyName?: string;
  [key: string]: unknown;
}

export interface MobileListItem {
  dot?: string;
  primary: React.ReactNode;
  amount?: React.ReactNode;
  meta?: React.ReactNode;
  pill?: React.ReactNode;
  swipeActions?: SwipeAction[];
  meta2?: React.ReactNode;
  [key: string]: unknown;
}

export interface ListTableProps<Row = AnyRow> {
  columns: ListColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => React.Key;
  onRowClick?: ((row: Row) => void) | null;
  emptyMessage?: React.ReactNode;
  selectable?: { checked: (row: Row) => boolean; onToggle: (row: Row) => void; allChecked?: boolean; onToggleAll?: () => void } | null;
  isExpanded?: (row: Row) => boolean;
  renderExpanded?: (row: Row) => React.ReactNode;
  rowStyle?: (row: Row) => React.CSSProperties | undefined;
  sort?: { key: string; dir: 'asc' | 'desc'; onSort: (sortKeyName: string) => void } | null;
  bordered?: boolean;
  roundedBottom?: boolean;
  mobileList?: (row: Row, i: number) => MobileListItem;
  groupBy?: (row: Row) => string | null | undefined;
  renderGroupHeader?: (groupKey: string, rows: Row[]) => React.ReactNode;
  pageSize?: number | null;
  onPageSizeChange?: (size: number) => void;
}

// Sida 43 (uppföljning): en enda delad tabell-komponent för listsidornas
// rader — riktig <table>/<thead>/<tbody>, aldrig fritt staplade <div>:er
// där ett fält kan hamna på en egen rad av misstag. Det var den troliga
// grundorsaken till att en trasig datapunkt (se felsökningen i Sida 43)
// hade kunnat visas som flera staplade rader istället för en ren cell —
// en riktig tabellcell kan bara innehålla EN sak per kolumn, aldrig ett
// oavsiktligt radbrytande extra värde.
//
// Låst radhöjd/padding/vertikal centrering på alla sidor genom att bara
// byta DEN HÄR komponentens konstanter, ingen enskild sidas tabell-JSX rörd.
// Radcellernas padding sätts numera via CSS-klassen .lt-cell (index.css),
// inte här — se kommentaren vid .lt-cell för varför (inline style vinner
// alltid över mobilens @media-override annars).
const HEAD_CELL_PADDING = '12px 16px';

// Hur många rader som ritas åt gången. Ett stort företag har tusentals
// fakturor, och "Visa alla" på 5 400 rader gav 160 000 element och låste
// webbläsaren. Resten ritas när man närmar sig slutet av listan.
const ROWS_AT_ONCE = 200;

function MoreRows({ left, onMore }: { left: number; onMore: () => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) onMore();
    }, { rootMargin: '600px' });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [left, onMore]);
  return (
    <div ref={ref} className="lt-more">
      <button type="button" onClick={onMore}>{t('ui.visa_fler_rader', { count: left })}</button>
    </div>
  );
}

/**
 * Delad listtabell.
 *
 * @param {Array<{key, label, align?: 'left'|'right'|'center', render?: (row, i) => ReactNode, width?, wrap?: boolean, fontWeight?, color?}>} columns
 *   - `render` får hela raden + index; annars visas `row[col.key]` rakt av.
 *   - `wrap: true` tillåter radbrytning i cellen (annars nowrap, standard för tabellrader).
 * @param {Array<object>} rows
 * @param {(row) => string} rowKey
 * @param {(row) => void} [onRowClick] - gör hela raden klickbar (hover-bakgrund + pekarcursor).
 * @param {string} [emptyMessage] - visas som en centrerad rad när `rows` är tom.
 * @param {{checked: (row) => boolean, onToggle: (row) => void, allChecked?: boolean, onToggleAll?: () => void}} [selectable]
 *   - lägger till en kryssrutekolumn längst till vänster, inkl. en "markera alla" i headern.
 * @param {(row) => boolean} [isExpanded] - tillsammans med `renderExpanded`: en rad som kan fällas
 *   ut till en extra detaljrad under sig (t.ex. Bokförings verifikationsrader) istället för att
 *   navigera bort — vanlig radklick-navigering (`onRowClick`) och utfällning är ömsesidigt uteslutande.
 * @param {(row) => ReactNode} [renderExpanded]
 * @param {(row) => object} [rowStyle] - extra style-overrides för en enskild rad (t.ex.
 *   färgkodning per status/markerad) — slås samman ovanpå tabellens egna standardstilar.
 * @param {{key: string, dir: 'asc'|'desc', onSort: (sortKeyName: string) => void}} [sort]
 *   - tillsammans med `col.sortKeyName`: klickbar kolumnrubrik med sorteringspil.
 * @param {(row) => string|null} [groupBy] - Kundönskemål (Bokföring, efter Utgifters
 *   månadsgruppering: "samma sak här, jag älskar det"): delar upp `rows` i sektioner med en
 *   lättviktig rubrikrad mellan dem — EN delad `<thead>` (aldrig upprepad, till skillnad från att
 *   stapla flera hela ListTable-instanser), bara en extra rad som skjuts in framför varje ny
 *   grupps första post. Kräver att `rows` REDAN är sorterat så att samma nyckel ligger i följd —
 *   ListTable sorterar aldrig om själv, den bara upptäcker när nyckeln BYTER värde mellan två
 *   rader på varandra. `null`/`undefined` från en rad utelämnar den ur gruppering (ingen rubrik
 *   skjuts in för den övergången).
 * @param {(groupKey: string, rows: Array<object>) => ReactNode} [renderGroupHeader] - Innehållet
 *   i rubrikraden för en grupp — sidan äger helt vad som visas (t.ex. "September 2026 · 4 st ·
 *   12 300 kr"), ListTable vet bara VAR den ska sitta. `rows` är alla rader i just den gruppen
 *   (för summor/antal) — samma content-är-sidans-jobb-princip som `mobileList`.
 * @param {(row, i) => {dot?: string, primary: ReactNode, amount?: ReactNode, meta?: ReactNode, pill?: ReactNode}} [mobileList]
 *   - Kundönskemål (skärmdumpar, jämfört tre riktiga alternativ i en artefakt, "C. Listrad" valdes):
 *     under 900px ersätts den staplade etikett/värde-kortvyn HELT av en tätare listrad utan
 *     upprepade etiketter — en rad 1 (fet identitet vänster + belopp höger) och en tunn rad 2
 *     (muted metatext vänster + valfri statuspill höger), ungefär hälften så hög per post som
 *     kortvyn. Sidan äger själv exakt VAD som visas (samma "content är sidans jobb, struktur är
 *     ListTable:s jobb"-princip som `render` redan följer) — ListTable vet inget om vad en
 *     "primär identitet" eller "belopp" betyder för en given lista, bara hur den ska se ut.
 *     `dot` är en rå CSS-färg (t.ex. `BRAND.redText`), inte ett fast enum — olika listor har
 *     helt olika statusvokabulär (Obetald/Betald/Förfallen för fakturor, Bokförd/Utkast för
 *     verifikationer). Utelämna `mobileList` helt för att behålla den äldre, generiska
 *     kort-vyn (fortfarande vad sidor som ännu inte migrerats använder).
 */
/**
 * @param {boolean} [bordered=true] - sätt `false` för att rendera EN av
 *   flera ListTable-instanser som staplas direkt på varandra utan mellanrum
 *   (t.ex. Fakturors statusindelade sektioner) — den egna
 *   bakgrunden/kanten/skuggan/rundningen slås av så en gemensam yttre kant
 *   runt HELA stapeln kan sitta istället, utan dubbla kantlinjer eller
 *   isolerade skuggor per sektion.
 */
/**
 * @param {boolean} [roundedBottom=true] - sätt `false` när något ANNAT ligger
 *   direkt under tabellen inuti samma kort (t.ex. fakturalistornas
 *   summarad "1 faktura · Summa SEK …"). Tabellens rundade nederkant
 *   skar annars in i raden under, så hörnen såg bågformade och avhuggna
 *   ut i stället för raka — kundfeedback med skärmdump: "ser du hur den är
 *   cirklig och inte rak". Det som ligger sist i kortet ska bära
 *   rundningen, inte tabellen mitt i.
 */
// pageSize (2026-11-24, listans inställningar): rader per sida, 0 = alla.
// Med pageSize delas listan i sidor med sidfoten (ListFooter, 2026-12-05);
// onPageSizeChange visar Rader 25/50/100/Alla i den. Utan pageSize gäller
// standard som förut (Visa fler).
export default function ListTable<Row = AnyRow>({ columns, rows, rowKey, onRowClick, emptyMessage, selectable, isExpanded, renderExpanded, rowStyle, sort, bordered = true, roundedBottom = true, mobileList, groupBy, renderGroupHeader, pageSize, onPageSizeChange }: ListTableProps<Row>) {
  const { t } = useTranslation();
  const resolvedEmptyMessage = emptyMessage ?? t('shared.listTable.emptyMessage');
  const colSpan = columns.length + (selectable ? 1 : 0);
  const paged = pageSize !== undefined && pageSize !== null;
  const pager = usePaged(rows, paged ? pageSize as number : undefined);
  const step = ROWS_AT_ONCE;
  const [shownCount, setShownCount] = useState(step);
  const showMore = useCallback(() => setShownCount(n => n + step), [step]);
  const shownRows = paged ? pager.pageRows : (rows.length > shownCount ? rows.slice(0, shownCount) : rows);

  // Markering på telefon, som i iPhones Mail och Filer: inga kryssrutor
  // förrän man håller fingret på en rad. Då markeras raden, kryssrutorna
  // visas och ett tryck markerar i stället för att öppna. När inget längre
  // är markerat (åtgärdsradens kryss, eller sista raden avmarkerad) är
  // listan vanlig igen — läget följer markeringen, inget eget state.
  const mobileSelecting = Boolean(selectable && rows.some(r => selectable.checked(r)));
  const longPress = useRef<{ timer: ReturnType<typeof setTimeout> | null; x: number; y: number; fired: boolean }>({ timer: null, x: 0, y: 0, fired: false });
  // Tabellen ryms i bredden i stället för att rulla i sidled (utils/fitTable.js).
  const fitWrapRef = useRef<HTMLDivElement>(null);
  const fitTableRef = useRef<HTMLTableElement>(null);
  useFitTable(fitTableRef, fitWrapRef, [shownRows, columns.map(c => c.key).join('|'), Boolean(selectable)]);
  const cancelLongPress = () => { clearTimeout(longPress.current.timer!); longPress.current.timer = null; };
  const longPressHandlers = (row: AnyRow) => ({
    onTouchStart: (e: React.TouchEvent) => {
      const t0 = e.touches[0];
      longPress.current = { timer: null, x: t0.clientX, y: t0.clientY, fired: false };
      longPress.current.timer = setTimeout(() => {
        longPress.current.fired = true;
        haptic();
        if (!selectable!.checked(row)) selectable!.onToggle(row);
      }, 480);
    },
    onTouchMove: (e: React.TouchEvent) => {
      const t0 = e.touches[0];
      if (Math.abs(t0.clientX - longPress.current.x) > 10 || Math.abs(t0.clientY - longPress.current.y) > 10) cancelLongPress();
    },
    onTouchEnd: cancelLongPress,
    onTouchCancel: cancelLongPress,
    // Androids egen långtrycksmeny (kopiera m.m.) ska inte dyka upp.
    onContextMenu: (e: React.SyntheticEvent) => e.preventDefault(),
  });
  const handleMobileRowClick = (row: AnyRow) => {
    if (longPress.current.fired) { longPress.current.fired = false; return; }
    if (mobileSelecting) { selectable!.onToggle(row); return; }
    onRowClick?.(row);
  };

  // Gruppering (valfri, se groupBy/renderGroupHeader JSDoc ovan): en
  // engångsgenomgång av (det redan sorterade) `rows` som dels bygger
  // groupKey → rader-i-den-gruppen (för renderGroupHeader:s summor/antal),
  // dels markerar vilka radindex som är en grupps FÖRSTA rad (där
  // rubrikraden ska skjutas in). Delas mellan desktop-tabellen och
  // mobil-listan nedan — samma indelning, två olika DOM-strukturer.
  const groupRows = new Map<string, AnyRow[]>();
  const groupStartIndices = new Set<number>();
  if (groupBy) {
    let prevKey: string | null | undefined;
    rows.forEach((row, i) => {
      const key = groupBy(row);
      if (key != null) {
        if (!groupRows.has(key)) groupRows.set(key, []);
        groupRows.get(key)!.push(row);
        if (key !== prevKey) groupStartIndices.add(i);
      }
      prevKey = key;
    });
  }
  const groupHeaderCell = (row: AnyRow) => {
    const key = groupBy!(row) as string;
    return renderGroupHeader!(key, groupRows.get(key) || []);
  };

  return (
    // overflowX:'auto' (bugkritiskt, kundfeedback: "Status rutan är
    // sammanslagen med sidans header" — i själva verket klipptes
    // Status-kolumnen tyst bort utanför synfältet på smalare bredder,
    // eftersom .main-wrapper har overflow-x:hidden och den här boxen
    // tidigare bara klippte (overflow:'hidden') istället för att scrolla.
    // Nu får en tabell som är bredare än sin yta en egen vågrät scrollbar
    // istället för att sista kolumnen bara försvinner utanför kanten.
    // Kundfeedback: "toppen på rutorna ska vara rektangelar och inte en
    // rund format" — tabellen sitter numera flush direkt under filterraden
    // (ingen padding-gap ovanför den längre, se överflödesfixet ovan), så
    // en rundad TOPP lämnade två små böjda glipor där sidbakgrunden lyste
    // igenom i de övre hörnen istället för att kortet kändes hopfogat med
    // filterraden ovanför. Bara nederkanten rundad nu (samma "fäst mot det
    // ovanför, avrundad mot sidbakgrunden under"-princip som ListFilterBar/
    // ListPageHeader redan följer på sina egna nederkanter).
    <div ref={fitWrapRef} style={bordered
      ? { background: 'var(--bg-card)', borderRadius: roundedBottom ? '0 0 12px 12px' : 0, border: '1px solid var(--border)', borderBottom: roundedBottom ? '1px solid var(--border)' : 'none', boxShadow: roundedBottom ? 'var(--shadow-sm)' : 'none', overflowX: 'auto', overflowY: 'hidden' }
      : { overflowX: 'auto', overflowY: 'hidden' }}>
      {/* .responsive-table (Sida 38, punkt 1): staplar kolumnerna med
          data-label-etiketter under en brytpunkt istället för att tvinga
          sidledesskroll — samma klass alla listsidors tabeller redan delar. */}
      <table ref={fitTableRef} className={`responsive-table${mobileList ? ' has-mobile-list' : ''}`} style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: 'var(--bg-muted)' }}>
            {selectable && (
              <th style={{ width: 36, padding: HEAD_CELL_PADDING, borderBottom: '1px solid var(--border)' }}>
                <input type="checkbox" checked={Boolean(selectable.allChecked)} onChange={() => selectable.onToggleAll?.()} style={{ cursor: 'pointer' }} />
              </th>
            )}
            {columns.map(col => {
              const sortable = sort && col.sortKeyName;
              const sortActive = sortable && sort.key === col.sortKeyName;
              return (
                <th
                  key={col.key}
                  onClick={sortable ? () => sort!.onSort(col.sortKeyName!) : undefined}
                  // `col.help`: en förklaring av vad kolumnen faktiskt betyder,
                  // som webbläsarens egen tooltip. Kundfeedback gällde
                  // semesteröversikten ("jag förstår inte vad det här är") men
                  // problemet är generellt — en kolumnrubrik i versaler får
                  // plats med ett ord, och ett ord räcker inte för "Intjänat"
                  // eller "Skuld inkl. avgifter". Native title= i stället för
                  // en egen tooltip-komponent: fungerar med tangentbord och
                  // skärmläsare utan att lägga till någon interaktion som kan
                  // krocka med sorteringsklicket i samma rubrik.
                  title={col.help}
                  style={{
                    padding: HEAD_CELL_PADDING, textAlign: col.align || 'left', fontSize: '12px', fontWeight: 700,
                    color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em',
                    borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap', width: col.width,
                    cursor: sortable ? 'pointer' : (col.help ? 'help' : undefined), userSelect: sortable ? 'none' : undefined,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    {col.label}
                    {sortActive && (sort.dir === 'asc' ? <ChevronUp size={11} /> : <ChevronDown size={11} />)}
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={colSpan} style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '14px' }}>
                {resolvedEmptyMessage}
              </td>
            </tr>
          ) : shownRows.map((row, i) => {
            const key = rowKey(row);
            const expanded = Boolean(isExpanded?.(row));
            return (
              <React.Fragment key={key}>
                {groupBy && renderGroupHeader && groupStartIndices.has(i) && (
                  <tr>
                    <td colSpan={colSpan} className="lt-group-header" style={{ padding: i === 0 ? '10px 16px 8px' : '18px 16px 8px', background: 'var(--bg-card)', borderBottom: '1px solid var(--border-light)' }}>
                      {groupHeaderCell(row)}
                    </td>
                  </tr>
                )}
                <tr
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  style={{
                    borderBottom: expanded ? 'none' : (i < shownRows.length - 1 ? '1px solid var(--border-light)' : 'none'),
                    background: expanded ? 'var(--status-green-bg)' : undefined,
                    cursor: onRowClick ? 'pointer' : 'default', transition: 'background 0.1s',
                    ...rowStyle?.(row),
                  }}
                  onMouseEnter={onRowClick && !expanded ? e => { e.currentTarget.style.filter = 'brightness(0.97)'; } : undefined}
                  onMouseLeave={onRowClick && !expanded ? e => { e.currentTarget.style.filter = ''; } : undefined}
                >
                  {/* className="td-select"/"td-actions" (inte bara inline style):
                      på mobil (index.css @media 768px, .responsive-table)
                      lyfts de här två ut ur det staplade etikett/värde-flödet
                      och läggs som hörn-overlays ovanpå kortet istället —
                      annars fick en ensam kryssruta/kebab-knapp en HEL egen
                      44px-rad för sig själv. Paddingen sätts numera av
                      .lt-cell (index.css) i stället för inline här, av samma
                      skäl: en inline style vinner ALLTID över en extern
                      @media-regel, så mobilens tätare padding (se .lt-cell)
                      kunde annars aldrig slå igenom. */}
                  {selectable && (
                    <td className="lt-cell td-select" style={{ textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                      <input type="checkbox" checked={selectable.checked(row)} onChange={() => selectable.onToggle(row)} style={{ cursor: 'pointer' }} />
                    </td>
                  )}
                  {columns.map(col => (
                    <td
                      key={col.key}
                      data-label={col.label}
                      data-col={col.key}
                      className={`lt-cell${col.key === 'actions' ? ' td-actions' : ''}${col.wrap ? ' lt-cell-wrap' : ''}`}
                      style={{
                        textAlign: col.align || 'left', verticalAlign: 'middle',
                        fontSize: col.fontSize || '13px', color: col.color || 'var(--text-secondary)',
                        fontWeight: col.fontWeight, whiteSpace: col.wrap ? 'normal' : 'nowrap',
                      }}
                    >
                      {col.render ? col.render(row, i) : (row as AnyRow)[col.key]}
                    </td>
                  ))}
                </tr>
                {expanded && renderExpanded && (
                  <tr style={{ borderBottom: i < shownRows.length - 1 ? '1px solid var(--border-light)' : 'none' }}>
                    <td colSpan={colSpan} className="td-detail" style={{ padding: 0, background: 'var(--status-green-bg)' }}>
                      {renderExpanded(row)}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>

      {/* Listrad-läget (under 900px, se mobileList-JSDoc:en ovan) — en helt
          separat DOM-struktur, inte samma <table> omformad med CSS. En
          tvådelad reflow (rad 1: identitet+belopp, rad 2: metatext+pill)
          går inte att uttrycka pålitligt genom att bara flytta om samma
          <td>-celler med grid/flex-`order` när antalet metafält varierar
          fritt per lista — en egen, syftesbyggd struktur är robustare än
          CSS-akrobatik på en delad markup. Renderas alltid (även på
          desktop-bredd), döljs bara med CSS — .responsive-table.has-mobile-
          list är den som i sin tur döms bort under 900px, se index.css. */}
      {mobileList && (
        <div className="lt-mobile-list" data-selecting={mobileSelecting ? 'true' : undefined}>
          {rows.length === 0 ? (
            <div className="lt-mobile-empty">{resolvedEmptyMessage}</div>
          ) : shownRows.map((row, i) => {
            const key = rowKey(row);
            const expanded = Boolean(isExpanded?.(row));
            const m = mobileList(row, i);
            // swipeActions: åtgärder man får fram genom att svepa raden åt
            // vänster (SwipeRow), i stället för knappar på varje rad. Inte
            // medan man markerar rader.
            const swipe = m.swipeActions?.length && !mobileSelecting;
            const RowEl: React.ElementType = swipe ? SwipeRow : 'div';
            return (
              <React.Fragment key={key}>
                {groupBy && renderGroupHeader && groupStartIndices.has(i) && (
                  <div style={{ padding: i === 0 ? '8px 14px 6px' : '16px 14px 6px' }}>
                    {groupHeaderCell(row)}
                  </div>
                )}
                <RowEl
                  {...(swipe ? { actions: m.swipeActions } : {})}
                  className="lt-mobile-row"
                  data-selected={selectable?.checked(row) ? 'true' : undefined}
                  onClick={() => handleMobileRowClick(row)}
                  {...(selectable ? longPressHandlers(row) : {})}
                  style={{ cursor: onRowClick || selectable ? 'pointer' : 'default', ...rowStyle?.(row) }}
                >
                  {selectable && (
                    <span className="lt-mobile-check" onClick={e => e.stopPropagation()}>
                      <input type="checkbox" checked={selectable.checked(row)} onChange={() => selectable.onToggle(row)} style={{ cursor: 'pointer' }} />
                    </span>
                  )}
                  {m.dot && <span className="lt-mobile-dot" style={{ background: m.dot }} />}
                  <div className="lt-mobile-body">
                    <div className="lt-mobile-line1">
                      <span className="lt-mobile-primary">{m.primary}</span>
                      {m.amount != null && <span className="lt-mobile-amount">{m.amount}</span>}
                    </div>
                    {(m.meta != null || m.pill) && (
                      <div className="lt-mobile-line2">
                        {m.meta != null && <span className="lt-mobile-meta">{m.meta}</span>}
                        {m.pill}
                      </div>
                    )}
                    {/* `meta2`: en TREDJE rad, för det fält som är hela
                        anledningen att man öppnar listan på telefonen —
                        kundens telefonnummer, fakturans referens, kvittots
                        konto. Kundfeedback: "man ser knappt infon på
                        mobilen" gällde inte att raderna var för höga (de
                        var redan täta) utan att de bar för lite. Frivillig:
                        listor som klarar sig på två rader ser exakt likadana
                        ut som förut. */}
                    {m.meta2 != null && (
                      <div className="lt-mobile-line3">
                        <span className="lt-mobile-meta">{m.meta2}</span>
                      </div>
                    )}
                  </div>
                </RowEl>
                {expanded && renderExpanded && (
                  <div className="lt-mobile-expanded">{renderExpanded(row)}</div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}
      {!paged && rows.length > shownCount && <MoreRows left={rows.length - shownCount} onMore={showMore} />}
      {paged && (
        <ListFooter total={rows.length} page={pager.page} pages={pager.pages} pageSize={pageSize} onPage={pager.setPage} onPageSize={onPageSizeChange} />
      )}
    </div>
  );
}
