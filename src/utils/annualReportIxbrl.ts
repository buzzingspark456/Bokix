/**
 * Årsredovisningen (K2, aktiebolag) som iXBRL – det format Bolagsverket tar
 * emot vid digital inlämning. Filen är en XHTML-sida där varje belopp och
 * uppgift är märkt med ett begrepp ur Bolagsverkets taxonomi, så att den går
 * att läsa både av människor och av maskiner.
 *
 * KÄLLA: taxonomipaketet från taxonomier.se (taxonomi-paket-2026-08-31):
 * "Årsredovisning för aktiebolag enligt K2 med kostnadsslagsindelad
 * resultaträkning och balansräkning, 2024-09-12" (risbs) och
 * "Fastställelseintyg för aktiebolag utan koncern, 2020-12-01" (rplc).
 * Elementnamnen, deras debet/kredit och BAS-kontona per element
 * (se-gen-base-rbas2026) är hämtade ur de filerna. Kontexter (period0,
 * balans0 …), enheter och teckenregler följer Bolagsverkets exempelfiler
 * (faststalld-arsredovisning-exempel-1): värdet i filen har elementets
 * naturliga tecken, ett minustecken som bara är presentation står utanför
 * märkningen och ett negativt värde märks med sign="-".
 *
 * Bokix kan inte skicka in filen än – det kräver ett avtal med Bolagsverket.
 * Den byggs i förväg så att flödet är klart när avtalet finns.
 *
 * Siffrorna kommer ur computeAnnualReport (annualReport.js), samma som PDF:en.
 * Balansräkningen delas här finare än INK2R-raderna, konto för konto, så att
 * varje rad får sitt eget element (t.ex. maskiner och inventarier var för sig).
 */
import { assetMovements } from './annualReport';
import type { AnnualReport, ArDetails } from './annualReport';
import type { Verification } from './ledgerTypes';

type Vals = Record<string, number>;
type Line = [string, string];
type RrSec =
  | { result: [string, string]; title?: undefined; total?: undefined; items?: undefined }
  | { result?: undefined; title: string; total?: [string, string]; items: Array<[string[], string, string]> };
type BrAssetSec =
  | { lines: Line[]; title?: undefined; total?: undefined; groups?: undefined }
  | { lines?: undefined; title: string; total: [string, string]; groups: Array<{ title: string; total: string; lines: Line[] }> };
export interface IxbrlIssue { text: string; blocking: boolean }
export interface IxbrlArgs {
  company?: { orgNr?: string | null; name?: string | null; [key: string]: unknown };
  report: AnnualReport;
  details?: ArDetails;
  verifications?: Verification[];
  today?: string;
  software?: string;
}

export const IXBRL_ENTRY_POINT = 'http://xbrl.taxonomier.se/se/fr/gaap/k2-all/ab/risbs/2024-09-12/se-k2-ab-risbs-2024-09-12.xsd';
export const IXBRL_CERTIFICATE_ENTRY_POINT = 'http://xbrl.taxonomier.se/se/fr/gaap/coa/rplc/2020-12-01/se-coa-rplc-2020-12-01.xsd';

const NS = {
  'xmlns': 'http://www.w3.org/1999/xhtml',
  'xmlns:iso4217': 'http://www.xbrl.org/2003/iso4217',
  'xmlns:ixt': 'http://www.xbrl.org/inlineXBRL/transformation/2010-04-20',
  'xmlns:xlink': 'http://www.w3.org/1999/xlink',
  'xmlns:link': 'http://www.xbrl.org/2003/linkbase',
  'xmlns:xbrli': 'http://www.xbrl.org/2003/instance',
  'xmlns:ix': 'http://www.xbrl.org/2013/inlineXBRL',
  'xmlns:se-gen-base': 'http://www.taxonomier.se/se/fr/gen-base/2021-10-31',
  'xmlns:se-cd-base': 'http://www.taxonomier.se/se/fr/cd-base/2021-10-31',
  'xmlns:se-mem-base': 'http://www.taxonomier.se/se/fr/mem-base/2021-10-31',
  'xmlns:se-gaap-ext': 'http://www.taxonomier.se/se/fr/gaap/gaap-ext/2024-09-12',
  'xmlns:se-k2-type': 'http://www.taxonomier.se/se/fr/k2/datatype',
  'xmlns:se-bol-base': 'http://www.bolagsverket.se/se/fr/comp-base/2020-12-01',
};

// ── Element med debet- eller kreditnatur ─────────────────────────────────
// Ur se-gen-base-2021-10-31.xsd (xbrli:balance). Bestämmer tecknet på värdet
// i filen: ett debetelement (kostnad, tillgång) har positivt värde när det
// minskar resultatet eller är en tillgång.
const DEBIT = new Set(`AgarintressenOvrigaForetag AndelarIntresseforetagGemensamtStyrdaForetag AndelarKoncernforetag AndelarKoncernforetagKortfristiga
AndraLangfristigaFordringar AndraLangfristigaVardepappersinnehav Anlaggningstillgangar AvskrivningarNedskrivningarMateriellaImmateriellaAnlaggningstillgangar
ByggnaderMark FinansiellaAnlaggningstillgangar ForbattringsutgifterAnnansFastighet FordringarIntresseforetagGemensamtStyrdaForetagKortfristiga
FordringarIntresseforetagGemensamtStyrdaForetagLangfristiga FordringarKoncernforetagKortfristiga FordringarKoncernforetagLangfristiga
FordringarOvrigaForetagAgarintresseLangfristiga FordringarOvrigaforetagAgarintresseKortfristiga ForskottImmateriellaAnlaggningstillgangar
ForskottTillLeverantorer ForutbetaldaKostnaderUpplupnaIntakter Goodwill HandelsvarorKostnader HyresratterLiknandeRattigheter
ImmateriellaAnlaggningstillgangar InventarierVerktygInstallationer KassaBank KassaBankExklRedovisningsmedel
KoncessionerPatentLicenserVarumarkenLiknandeRattigheter KortfristigaFordringar KortfristigaPlaceringar Kundfordringar LagerFardigaVarorHandelsvaror
LagerRavarorFornodenheter LagerVarorUnderTillverkning LamnadeKoncernbidrag LanDelagareNarstaende MaskinerAndraTekniskaAnlaggningar
MateriellaAnlaggningstillgangar NedskrivningarFinansiellaAnlaggningstillgangarKortfristigaPlaceringar NedskrivningarOmsattningstillgangarUtoverNormalaNedskrivningar
Omsattningstillgangar OvrigaExternaKostnader OvrigaFordringarKortfristiga OvrigaImmateriellaAnlaggningstillgangar OvrigaKortfristigaPlaceringar
OvrigaLagertillgangar OvrigaMateriellaAnlaggningstillgangar OvrigaRorelsekostnader PagaendeArbetenAnnansRakningOmsattningstillgangar
PagaendeNyanlaggningarForskottMateriellaAnlaggningstillgangar Personalkostnader RantekostnaderLiknandeResultatposter RavarorFornodenheterKostnader
Redovisningsmedel Rorelsekostnader SkattAretsResultat TecknatEjInbetaltKapital Tillgangar UpparbetadEjFaktureradIntakt VarulagerMm`.split(/\s+/));

// ── Resultaträkning ──────────────────────────────────────────────────────
// INK2R-raderna (ink2rResultat.js) per element. Där två rader blir ett
// element (periodiseringsfond: avsättning och återföring) summeras de.
const RR: RrSec[] = [
  { title: 'Rörelseintäkter, lagerförändringar m.m.', total: ['RorelseintakterLagerforandringarMm', 'Summa rörelseintäkter, lagerförändringar m.m.'], items: [
    [['3.1'], 'Nettoomsattning', 'Nettoomsättning'],
    [['3.2'], 'ForandringLagerProdukterIArbeteFardigaVarorPagaendeArbetenAnnansRakning', 'Förändring av lager av produkter i arbete, färdiga varor och pågående arbete för annans räkning'],
    [['3.3'], 'AktiveratArbeteEgenRakning', 'Aktiverat arbete för egen räkning'],
    [['3.4'], 'OvrigaRorelseintakter', 'Övriga rörelseintäkter'],
  ] },
  { title: 'Rörelsekostnader', total: ['Rorelsekostnader', 'Summa rörelsekostnader'], items: [
    [['3.5'], 'RavarorFornodenheterKostnader', 'Råvaror och förnödenheter'],
    [['3.6'], 'HandelsvarorKostnader', 'Handelsvaror'],
    [['3.7'], 'OvrigaExternaKostnader', 'Övriga externa kostnader'],
    [['3.8'], 'Personalkostnader', 'Personalkostnader'],
    [['3.9'], 'AvskrivningarNedskrivningarMateriellaImmateriellaAnlaggningstillgangar', 'Av- och nedskrivningar av materiella och immateriella anläggningstillgångar'],
    [['3.10'], 'NedskrivningarOmsattningstillgangarUtoverNormalaNedskrivningar', 'Nedskrivningar av omsättningstillgångar utöver normala nedskrivningar'],
    [['3.11'], 'OvrigaRorelsekostnader', 'Övriga rörelsekostnader'],
  ] },
  { result: ['Rorelseresultat', 'Rörelseresultat'] },
  { title: 'Finansiella poster', total: ['FinansiellaPoster', 'Summa finansiella poster'], items: [
    [['3.12'], 'ResultatAndelarKoncernforetag', 'Resultat från andelar i koncernföretag'],
    [['3.13'], 'ResultatAndelarIntresseforetagGemensamtStyrda', 'Resultat från andelar i intresseföretag och gemensamt styrda företag'],
    [['3.14'], 'ResultatOvrigaforetagAgarintresse', 'Resultat från övriga företag som det finns ett ägarintresse i'],
    [['3.15'], 'ResultatOvrigaFinansiellaAnlaggningstillgangar', 'Resultat från övriga finansiella anläggningstillgångar'],
    [['3.16'], 'OvrigaRanteintakterLiknandeResultatposter', 'Övriga ränteintäkter och liknande resultatposter'],
    [['3.17'], 'NedskrivningarFinansiellaAnlaggningstillgangarKortfristigaPlaceringar', 'Nedskrivningar av finansiella anläggningstillgångar och kortfristiga placeringar'],
    [['3.18'], 'RantekostnaderLiknandeResultatposter', 'Räntekostnader och liknande resultatposter'],
  ] },
  { result: ['ResultatEfterFinansiellaPoster', 'Resultat efter finansiella poster'] },
  { title: 'Bokslutsdispositioner', total: ['Bokslutsdispositioner', 'Summa bokslutsdispositioner'], items: [
    [['3.20'], 'ErhallnaKoncernbidrag', 'Erhållna koncernbidrag'],
    [['3.19'], 'LamnadeKoncernbidrag', 'Lämnade koncernbidrag'],
    [['3.21', '3.22'], 'ForandringPeriodiseringsfond', 'Förändring av periodiseringsfonder'],
    [['3.23'], 'ForandringOveravskrivningar', 'Förändring av överavskrivningar'],
    [['3.24', 'gottg'], 'OvrigaBokslutsdispositioner', 'Övriga bokslutsdispositioner'],
  ] },
  { result: ['ResultatForeSkatt', 'Resultat före skatt'] },
  { title: 'Skatter', items: [
    [['3.25'], 'SkattAretsResultat', 'Skatt på årets resultat'],
  ] },
  { result: ['AretsResultat', 'Årets resultat'] },
];

// ── Balansräkning: BAS-konto → element ──────────────────────────────────
// Ur se-gen-base-rbas2026 (BAS-konton per element). Intervall som rbas inte
// nämner läggs på närmaste rimliga element inom samma INK2R-grupp, så att
// summorna alltid stämmer med INK2R och PDF:en. Eget kapital (2000–2099)
// räknas för sig, se equityLeaves.
const ACCOUNT_RANGES: Array<[number, number, string]> = [
  [1000, 1019, 'OvrigaImmateriellaAnlaggningstillgangar'],
  [1020, 1059, 'KoncessionerPatentLicenserVarumarkenLiknandeRattigheter'],
  [1060, 1069, 'HyresratterLiknandeRattigheter'],
  [1070, 1079, 'Goodwill'],
  [1080, 1089, 'ForskottImmateriellaAnlaggningstillgangar'],
  [1090, 1099, 'OvrigaImmateriellaAnlaggningstillgangar'],
  [1100, 1119, 'ByggnaderMark'],
  [1120, 1129, 'ForbattringsutgifterAnnansFastighet'],
  [1130, 1179, 'ByggnaderMark'],
  [1180, 1189, 'PagaendeNyanlaggningarForskottMateriellaAnlaggningstillgangar'],
  [1190, 1199, 'ByggnaderMark'],
  [1200, 1219, 'MaskinerAndraTekniskaAnlaggningar'],
  [1220, 1229, 'InventarierVerktygInstallationer'],
  [1230, 1249, 'MaskinerAndraTekniskaAnlaggningar'],
  [1250, 1269, 'InventarierVerktygInstallationer'],
  [1270, 1279, 'OvrigaMateriellaAnlaggningstillgangar'],
  [1280, 1289, 'PagaendeNyanlaggningarForskottMateriellaAnlaggningstillgangar'],
  [1290, 1299, 'OvrigaMateriellaAnlaggningstillgangar'],
  [1300, 1309, 'AndraLangfristigaFordringar'],
  [1310, 1319, 'AndelarKoncernforetag'],
  [1320, 1329, 'FordringarKoncernforetagLangfristiga'],
  [1330, 1335, 'AndelarIntresseforetagGemensamtStyrdaForetag'],
  [1336, 1337, 'AgarintressenOvrigaForetag'],
  [1338, 1339, 'AndelarIntresseforetagGemensamtStyrdaForetag'],
  [1340, 1345, 'FordringarIntresseforetagGemensamtStyrdaForetagLangfristiga'],
  [1346, 1347, 'FordringarOvrigaForetagAgarintresseLangfristiga'],
  [1348, 1349, 'FordringarIntresseforetagGemensamtStyrdaForetagLangfristiga'],
  [1350, 1359, 'AndraLangfristigaVardepappersinnehav'],
  [1360, 1369, 'LanDelagareNarstaende'],
  [1370, 1399, 'AndraLangfristigaFordringar'],
  [1400, 1439, 'LagerRavarorFornodenheter'],
  [1440, 1449, 'LagerVarorUnderTillverkning'],
  [1450, 1469, 'LagerFardigaVarorHandelsvaror'],
  [1470, 1479, 'PagaendeArbetenAnnansRakningOmsattningstillgangar'],
  [1480, 1489, 'ForskottTillLeverantorer'],
  [1490, 1499, 'OvrigaLagertillgangar'],
  [1500, 1559, 'Kundfordringar'],
  [1560, 1569, 'FordringarKoncernforetagKortfristiga'],
  [1570, 1572, 'FordringarIntresseforetagGemensamtStyrdaForetagKortfristiga'],
  [1573, 1573, 'FordringarOvrigaforetagAgarintresseKortfristiga'],
  [1574, 1579, 'FordringarIntresseforetagGemensamtStyrdaForetagKortfristiga'],
  [1580, 1589, 'Kundfordringar'],
  [1590, 1619, 'OvrigaFordringarKortfristiga'],
  [1620, 1629, 'UpparbetadEjFaktureradIntakt'],
  [1630, 1659, 'OvrigaFordringarKortfristiga'],
  [1660, 1669, 'FordringarKoncernforetagKortfristiga'],
  [1670, 1672, 'FordringarIntresseforetagGemensamtStyrdaForetagKortfristiga'],
  [1673, 1673, 'FordringarOvrigaforetagAgarintresseKortfristiga'],
  [1674, 1679, 'FordringarIntresseforetagGemensamtStyrdaForetagKortfristiga'],
  [1680, 1689, 'OvrigaFordringarKortfristiga'],
  [1690, 1699, 'TecknatEjInbetaltKapital'],
  [1700, 1799, 'ForutbetaldaKostnaderUpplupnaIntakter'],
  [1800, 1859, 'OvrigaKortfristigaPlaceringar'],
  [1860, 1869, 'AndelarKoncernforetagKortfristiga'],
  [1870, 1899, 'OvrigaKortfristigaPlaceringar'],
  [1900, 1989, 'KassaBankExklRedovisningsmedel'],
  [1990, 1999, 'Redovisningsmedel'],
  [2100, 2109, 'OvrigaObeskattadeReserver'],
  [2110, 2139, 'Periodiseringsfonder'],
  [2140, 2149, 'OvrigaObeskattadeReserver'],
  [2150, 2159, 'AckumuleradeOveravskrivningar'],
  [2160, 2199, 'OvrigaObeskattadeReserver'],
  [2200, 2209, 'OvrigaAvsattningar'],
  [2210, 2219, 'AvsattningarPensionerLiknandeForpliktelserEnligtLag'],
  [2220, 2229, 'OvrigaAvsattningar'],
  [2230, 2239, 'OvrigaAvsattningarPensionerLiknandeForpliktelser'],
  [2240, 2299, 'OvrigaAvsattningar'],
  [2300, 2309, 'OvrigaLangfristigaSkulder'],
  [2310, 2329, 'Obligationslan'],
  [2330, 2339, 'CheckrakningskreditLangfristig'],
  [2340, 2359, 'OvrigaLangfristigaSkulderKreditinstitut'],
  [2360, 2369, 'SkulderKoncernforetagLangfristiga'],
  [2370, 2372, 'SkulderIntresseforetagGemensamtStyrdaForetagLangfristiga'],
  [2373, 2373, 'SkulderOvrigaForetagAgarintresseLangfristiga'],
  [2374, 2379, 'SkulderIntresseforetagGemensamtStyrdaForetagLangfristiga'],
  [2380, 2399, 'OvrigaLangfristigaSkulder'],
  [2400, 2409, 'OvrigaKortfristigaSkulder'],
  [2410, 2419, 'OvrigaKortfristigaSkulderKreditinstitut'],
  [2420, 2429, 'ForskottFranKunder'],
  [2430, 2439, 'PagaendeArbetenAnnansRakningKortfristigaSkulder'],
  [2440, 2449, 'Leverantorsskulder'],
  [2450, 2459, 'FaktureradEjUpparbetadIntakt'],
  [2460, 2469, 'SkulderKoncernforetagKortfristiga'],
  [2470, 2472, 'SkulderIntresseforetagGemensamtStyrdaForetagKortfristiga'],
  [2473, 2473, 'SkulderOvrigaForetagAgarintresseKortfristiga'],
  [2474, 2479, 'SkulderIntresseforetagGemensamtStyrdaForetagKortfristiga'],
  [2480, 2489, 'CheckrakningskreditKortfristig'],
  [2490, 2491, 'OvrigaKortfristigaSkulder'],
  [2492, 2492, 'Vaxelskulder'],
  [2493, 2499, 'OvrigaKortfristigaSkulder'],
  [2500, 2599, 'Skatteskulder'],
  [2600, 2859, 'OvrigaKortfristigaSkulder'],
  [2860, 2869, 'SkulderKoncernforetagKortfristiga'],
  [2870, 2872, 'SkulderIntresseforetagGemensamtStyrdaForetagKortfristiga'],
  [2873, 2873, 'SkulderOvrigaForetagAgarintresseKortfristiga'],
  [2874, 2879, 'SkulderIntresseforetagGemensamtStyrdaForetagKortfristiga'],
  [2880, 2899, 'OvrigaKortfristigaSkulder'],
  [2900, 2999, 'UpplupnaKostnaderForutbetaldaIntakter'],
];

/** Vilket balansräkningselement ett BAS-konto hör till (inte eget kapital). */
export function ixbrlElementForAccount(code: unknown): string | null {
  const n = Number(code);
  const hit = ACCOUNT_RANGES.find(([from, to]) => n >= from && n <= to);
  return hit ? hit[2] : null;
}

// Uppställningen enligt taxonomins presentation (se-k2-ab-fbs): avsnitt,
// grupper med summaelement och elementen i ordning.
const BR_ASSETS: BrAssetSec[] = [
  { lines: [['TecknatEjInbetaltKapital', 'Tecknat men ej inbetalt kapital']] },
  { title: 'Anläggningstillgångar', total: ['Anlaggningstillgangar', 'Summa anläggningstillgångar'], groups: [
    { title: 'Immateriella anläggningstillgångar', total: 'ImmateriellaAnlaggningstillgangar', lines: [
      ['KoncessionerPatentLicenserVarumarkenLiknandeRattigheter', 'Koncessioner, patent, licenser, varumärken samt liknande rättigheter'],
      ['HyresratterLiknandeRattigheter', 'Hyresrätter och liknande rättigheter'],
      ['Goodwill', 'Goodwill'],
      ['OvrigaImmateriellaAnlaggningstillgangar', 'Övriga immateriella anläggningstillgångar'],
      ['ForskottImmateriellaAnlaggningstillgangar', 'Förskott avseende immateriella anläggningstillgångar'],
    ] },
    { title: 'Materiella anläggningstillgångar', total: 'MateriellaAnlaggningstillgangar', lines: [
      ['ByggnaderMark', 'Byggnader och mark'],
      ['MaskinerAndraTekniskaAnlaggningar', 'Maskiner och andra tekniska anläggningar'],
      ['InventarierVerktygInstallationer', 'Inventarier, verktyg och installationer'],
      ['ForbattringsutgifterAnnansFastighet', 'Förbättringsutgifter på annans fastighet'],
      ['OvrigaMateriellaAnlaggningstillgangar', 'Övriga materiella anläggningstillgångar'],
      ['PagaendeNyanlaggningarForskottMateriellaAnlaggningstillgangar', 'Pågående nyanläggningar och förskott avseende materiella anläggningstillgångar'],
    ] },
    { title: 'Finansiella anläggningstillgångar', total: 'FinansiellaAnlaggningstillgangar', lines: [
      ['AndelarKoncernforetag', 'Andelar i koncernföretag'],
      ['FordringarKoncernforetagLangfristiga', 'Fordringar hos koncernföretag'],
      ['AndelarIntresseforetagGemensamtStyrdaForetag', 'Andelar i intresseföretag och gemensamt styrda företag'],
      ['FordringarIntresseforetagGemensamtStyrdaForetagLangfristiga', 'Fordringar hos intresseföretag och gemensamt styrda företag'],
      ['AgarintressenOvrigaForetag', 'Ägarintressen i övriga företag'],
      ['FordringarOvrigaForetagAgarintresseLangfristiga', 'Fordringar hos övriga företag som det finns ett ägarintresse i'],
      ['AndraLangfristigaVardepappersinnehav', 'Andra långfristiga värdepappersinnehav'],
      ['LanDelagareNarstaende', 'Lån till delägare eller närstående'],
      ['AndraLangfristigaFordringar', 'Andra långfristiga fordringar'],
    ] },
  ] },
  { title: 'Omsättningstillgångar', total: ['Omsattningstillgangar', 'Summa omsättningstillgångar'], groups: [
    { title: 'Varulager m.m.', total: 'VarulagerMm', lines: [
      ['LagerRavarorFornodenheter', 'Råvaror och förnödenheter'],
      ['LagerVarorUnderTillverkning', 'Varor under tillverkning'],
      ['LagerFardigaVarorHandelsvaror', 'Färdiga varor och handelsvaror'],
      ['OvrigaLagertillgangar', 'Övriga lagertillgångar'],
      ['PagaendeArbetenAnnansRakningOmsattningstillgangar', 'Pågående arbete för annans räkning'],
      ['ForskottTillLeverantorer', 'Förskott till leverantörer'],
    ] },
    { title: 'Kortfristiga fordringar', total: 'KortfristigaFordringar', lines: [
      ['Kundfordringar', 'Kundfordringar'],
      ['FordringarKoncernforetagKortfristiga', 'Fordringar hos koncernföretag'],
      ['FordringarIntresseforetagGemensamtStyrdaForetagKortfristiga', 'Fordringar hos intresseföretag och gemensamt styrda företag'],
      ['FordringarOvrigaforetagAgarintresseKortfristiga', 'Fordringar hos övriga företag som det finns ett ägarintresse i'],
      ['OvrigaFordringarKortfristiga', 'Övriga fordringar'],
      ['UpparbetadEjFaktureradIntakt', 'Upparbetad men ej fakturerad intäkt'],
      ['ForutbetaldaKostnaderUpplupnaIntakter', 'Förutbetalda kostnader och upplupna intäkter'],
    ] },
    { title: 'Kortfristiga placeringar', total: 'KortfristigaPlaceringar', lines: [
      ['AndelarKoncernforetagKortfristiga', 'Andelar i koncernföretag'],
      ['OvrigaKortfristigaPlaceringar', 'Övriga kortfristiga placeringar'],
    ] },
    { title: 'Kassa och bank', total: 'KassaBank', lines: [
      ['KassaBankExklRedovisningsmedel', 'Kassa och bank'],
      ['Redovisningsmedel', 'Redovisningsmedel'],
    ] },
  ] },
];
const BR_LIABILITIES: Array<{ title: string; total: [string, string]; lines: Line[] }> = [
  { title: 'Obeskattade reserver', total: ['ObeskattadeReserver', 'Summa obeskattade reserver'], lines: [
    ['Periodiseringsfonder', 'Periodiseringsfonder'],
    ['AckumuleradeOveravskrivningar', 'Ackumulerade överavskrivningar'],
    ['OvrigaObeskattadeReserver', 'Övriga obeskattade reserver'],
  ] },
  { title: 'Avsättningar', total: ['Avsattningar', 'Summa avsättningar'], lines: [
    ['AvsattningarPensionerLiknandeForpliktelserEnligtLag', 'Avsättningar för pensioner och liknande förpliktelser enligt lagen (1967:531) om tryggande av pensionsutfästelse m.m.'],
    ['OvrigaAvsattningarPensionerLiknandeForpliktelser', 'Övriga avsättningar för pensioner och liknande förpliktelser'],
    ['OvrigaAvsattningar', 'Övriga avsättningar'],
  ] },
  { title: 'Långfristiga skulder', total: ['LangfristigaSkulder', 'Summa långfristiga skulder'], lines: [
    ['Obligationslan', 'Obligationslån'],
    ['CheckrakningskreditLangfristig', 'Checkräkningskredit'],
    ['OvrigaLangfristigaSkulderKreditinstitut', 'Övriga skulder till kreditinstitut'],
    ['SkulderKoncernforetagLangfristiga', 'Skulder till koncernföretag'],
    ['SkulderIntresseforetagGemensamtStyrdaForetagLangfristiga', 'Skulder till intresseföretag och gemensamt styrda företag'],
    ['SkulderOvrigaForetagAgarintresseLangfristiga', 'Skulder till övriga företag som det finns ett ägarintresse i'],
    ['OvrigaLangfristigaSkulder', 'Övriga skulder'],
  ] },
  { title: 'Kortfristiga skulder', total: ['KortfristigaSkulder', 'Summa kortfristiga skulder'], lines: [
    ['CheckrakningskreditKortfristig', 'Checkräkningskredit'],
    ['OvrigaKortfristigaSkulderKreditinstitut', 'Övriga skulder till kreditinstitut'],
    ['ForskottFranKunder', 'Förskott från kunder'],
    ['PagaendeArbetenAnnansRakningKortfristigaSkulder', 'Pågående arbete för annans räkning'],
    ['FaktureradEjUpparbetadIntakt', 'Fakturerad men ej upparbetad intäkt'],
    ['Leverantorsskulder', 'Leverantörsskulder'],
    ['Vaxelskulder', 'Växelskulder'],
    ['SkulderKoncernforetagKortfristiga', 'Skulder till koncernföretag'],
    ['SkulderIntresseforetagGemensamtStyrdaForetagKortfristiga', 'Skulder till intresseföretag och gemensamt styrda företag'],
    ['SkulderOvrigaForetagAgarintresseKortfristiga', 'Skulder till övriga företag som det finns ett ägarintresse i'],
    ['Skatteskulder', 'Skatteskulder'],
    ['OvrigaKortfristigaSkulder', 'Övriga skulder'],
    ['UpplupnaKostnaderForutbetaldaIntakter', 'Upplupna kostnader och förutbetalda intäkter'],
  ] },
];

// Bundet eget kapital per konto (rbas): 2081 aktiekapital, 2082 ej
// registrerat, 2085 uppskrivningsfond, 2086 reservfond, 2087 bunden
// överkursfond. Fritt: 2097 fri överkursfond, resten balanserat resultat.
const RESTRICTED_EQUITY: Array<[string, string, (c: number) => boolean]> = [
  ['Aktiekapital', 'Aktiekapital', c => c === 2081 || c === 2083 || c === 2084],
  ['EjRegistreratAktiekapital', 'Ej registrerat aktiekapital', c => c === 2082],
  ['OverkursfondBunden', 'Bunden överkursfond', c => c === 2087],
  ['Uppskrivningsfond', 'Uppskrivningsfond', c => c === 2085],
  ['Reservfond', 'Reservfond', c => c === 2086 || c === 2088 || c === 2089 || c === 2080],
];

// Noter för materiella anläggningstillgångar: samma konton som elementet i
// balansräkningen, så att redovisat värde i noten och balansräkningen stämmer.
const ASSET_NOTES: Line[] = [
  ['ByggnaderMark', 'Byggnader och mark'],
  ['MaskinerAndraTekniskaAnlaggningar', 'Maskiner och andra tekniska anläggningar'],
  ['InventarierVerktygInstallationer', 'Inventarier, verktyg och installationer'],
];

// ── Hjälpfunktioner ──────────────────────────────────────────────────────
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r0 = (v: unknown) => Math.round(Number(v) || 0) + 0; // + 0 gör -0 till 0
const group3 = (n: number) => String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const isZero = (v: number | null | undefined) => Math.abs(v || 0) < 0.5;

/** Organisationsnummer som NNNNNN-NNNN (Bolagsverkets form). */
export function formatOrgNr(orgNr: unknown): string {
  const d = String(orgNr || '').replace(/\D/g, '');
  const ten = d.length === 12 ? d.slice(2) : d;
  return ten.length === 10 ? `${ten.slice(0, 6)}-${ten.slice(6)}` : String(orgNr || '').trim();
}

/** "Anna Andersson, Verkställande direktör" → förnamn, efternamn och roll. */
export function parseSignatory(line: unknown): { first: string; last: string; role: string; full: string } {
  const [namePart, ...roleParts] = String(line || '').split(',');
  const words = namePart.trim().split(/\s+/).filter(Boolean);
  const role = roleParts.join(',').trim() || 'Styrelseledamot';
  return { first: words[0] || '', last: words.slice(1).join(' '), role, full: words.join(' ') };
}

// Text till XHTML-stycken: tomma rader skiljer stycken, enkla radbrytningar blir <br/>.
const paragraphs = (text: unknown) => String(text || '').trim().split(/\n\s*\n/).map(p => `<p>${esc(p.trim()).replace(/\n/g, '<br/>')}</p>`).join('');

/**
 * Bygger iXBRL-filen. Returnerar { xhtml, issues, filename }. `issues` är det
 * som saknas eller bör kontrolleras innan filen kan lämnas in; `blocking`
 * betyder att filen inte bör skickas förrän det är rättat.
 */
export function generateAnnualReportIxbrl({ company = {}, report, details = {}, verifications = [], today = new Date().toISOString().slice(0, 10), software = 'Bokix' }: IxbrlArgs): { xhtml: string; filename: string; issues: IxbrlIssue[] } {
  const issues: IxbrlIssue[] = [];
  const issue = (text: string, blocking = true) => issues.push({ text, blocking });
  const { fy, prevFy, hasPrevious } = report;
  const orgNr = formatOrgNr(company.orgNr);
  const name = String(company.name || '').trim();

  if (report.terms?.kind && report.terms.kind !== 'ab') issue('Digital inlämning är förberedd för aktiebolag. Ekonomiska föreningar har en egen taxonomi som inte är byggd än.');
  if (!/^\d{6}-\d{4}$/.test(orgNr)) issue('Organisationsnumret saknas eller har fel form (NNNNNN-NNNN).');
  if (!name) issue('Företagets namn saknas.');
  if (!String(details.business || '').trim()) issue('Beskriv verksamheten i förvaltningsberättelsen.');
  if (!String(details.seat || '').trim()) issue('Ange företagets säte.');
  if (fy.end >= today) issue('Räkenskapsåret är inte slut än.');

  // ── Kontexter ──
  // period0/balans0 är räkenskapsåret, period1/balans1 året före osv., som i
  // Bolagsverkets exempel. Bara kontexter som används skrivs ut.
  const years = [{ start: fy.start, end: fy.end }];
  if (hasPrevious) years.push({ start: prevFy.start, end: prevFy.end });
  for (const o of report.overview.slice(years.length)) years.push({ start: o.start, end: o.end });
  const dayBefore = (isoDate: string) => { const d = new Date(`${isoDate}T12:00:00`); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); };
  const used = new Set<string>();
  const P = (i: number) => { used.add(`period${i}`); return `period${i}`; };
  const B = (i: number) => { used.add(`balans${i}`); return `balans${i}`; };
  // Ingående balans för räkenskapsåret (= förra årets utgång), även när förra
  // året saknar bokföring (första året).
  const openingInstant = dayBefore(fy.start);

  // ── Faktamärkning ──
  const num = (el: string, ctx: string, instanceValue: unknown, { display, scale = 0, unit = 'SEK', decimals = 'INF', format = 'ixt:numspacecomma', prefix = 'se-gen-base' }: { display?: number; scale?: number; unit?: string; decimals?: string; format?: string; prefix?: string } = {}) => {
    const v = r0(instanceValue);
    const shown = display === undefined ? v : r0(display);
    const minus = shown < 0 ? '-' : '';
    const sign = v < 0 ? ' sign="-"' : '';
    return `${minus}<ix:nonFraction name="${prefix}:${el}" contextRef="${ctx}" unitRef="${unit}" decimals="${decimals}" scale="${scale}" format="${format}"${sign}>${group3(v)}</ix:nonFraction>`;
  };
  // Belopp med elementets naturliga tecken: `display` är talet så som det står
  // i årsredovisningen (kostnader negativa i resultaträkningen).
  const money = (el: string, ctx: string, display: number) => {
    const instance = display; // tillgångar, skulder och intäkter: samma tecken
    return num(el, ctx, instance, { display });
  };
  const rrMoney = (el: string, ctx: string, contribution: number) => num(el, ctx, DEBIT.has(el) ? -contribution : contribution, { display: contribution });
  const text = (el: string, ctx: string, content: string, prefix = 'se-gen-base', extra = '') => `<ix:nonNumeric name="${prefix}:${el}" contextRef="${ctx}"${extra}>${content}</ix:nonNumeric>`;

  // ── Resultaträkningen ──
  const rowMap = (pick: (l: AnnualReport['income']['lines'][number]) => number | undefined) => {
    const m = new Map<string | undefined, number | undefined>();
    for (const l of report.income.lines) if (l.kind === 'row') m.set(l.row, pick(l));
    return m;
  };
  const rrCur = rowMap(l => l.current);
  const rrPrev = rowMap(l => l.previous);
  const rrValues = (rows: Map<string | undefined, number | undefined>): Vals => {
    const vals: Vals = {};
    let running = 0;
    for (const sec of RR) {
      if (sec.result) { vals[sec.result[0]] = running; continue; }
      let sum = 0;
      for (const [ids, el] of sec.items) {
        const v = r0(ids.reduce((s, id) => s + (rows.get(id) || 0), 0));
        vals[el] = v;
        sum += v;
      }
      if (sec.total) vals[sec.total[0]] = sum;
      running += sum;
    }
    return vals;
  };
  const rr0 = rrValues(rrCur);
  const rr1 = hasPrevious ? rrValues(rrPrev) : null;

  // ── Balansräkningen ──
  const brLeaves = (ink2r: { rows?: Array<{ row: string; accounts?: Array<{ code: string; amount: number }> }>; unmatched?: Array<{ code: string }> } | null | undefined, equity: { retained?: number } | null | undefined): Vals => {
    const vals: Vals = {};
    const add = (el: string, v: number) => { vals[el] = (vals[el] || 0) + v; };
    for (const row of ink2r?.rows || []) {
      if (row.row === '2.27' || row.row === '2.28') continue;
      for (const a of row.accounts || []) {
        const el = ixbrlElementForAccount(a.code);
        if (el) add(el, a.amount);
        else issue(`Konto ${a.code} har ingen plats i balansräkningens uppställning.`);
      }
    }
    for (const a of ink2r?.unmatched || []) issue(`Konto ${a.code} har ingen plats i balansräkningens uppställning.`);
    // Bundet eget kapital per konto ur rad 2.27, fritt ur equity (som räknar in
    // årets resultat även före bokslutet).
    const restricted = (ink2r?.rows || []).find(r => r.row === '2.27')?.accounts || [];
    for (const [el, , pick] of RESTRICTED_EQUITY) add(el, restricted.filter(a => pick(Number(a.code))).reduce((s, a) => s + a.amount, 0));
    const free = (ink2r?.rows || []).find(r => r.row === '2.28')?.accounts || [];
    const sharePremium = free.filter(a => Number(a.code) === 2097).reduce((s, a) => s + a.amount, 0);
    add('Overkursfond', sharePremium);
    add('BalanseratResultat', (equity?.retained || 0) - sharePremium);
    for (const k of Object.keys(vals)) vals[k] = r0(vals[k]);
    return vals;
  };
  const br0 = brLeaves(report.ink2r?.current, report.balance.equity);
  const br1 = hasPrevious ? brLeaves(report.ink2r?.previous, report.balance.prevEquity) : null;
  // Årets resultat i eget kapital är resultaträkningens (avrundade) belopp.
  br0.AretsResultatEgetKapital = rr0.AretsResultat;
  // br1 finns bara när hasPrevious, och då finns rr1 också.
  if (br1) br1.AretsResultatEgetKapital = rr1!.AretsResultat;

  const sumLines = (vals: Vals, lines: Array<[string, ...unknown[]]>) => lines.reduce((s, [el]) => s + (vals[el] || 0), 0);
  const brTotals = (vals: Vals | null): Vals | null => {
    if (!vals) return null;
    const t = { ...vals };
    for (const sec of BR_ASSETS) {
      if (!sec.groups) continue;
      let s = 0;
      for (const g of sec.groups) { t[g.total] = sumLines(vals, g.lines); s += t[g.total]; }
      t[sec.total[0]] = s;
    }
    t.Tillgangar = (vals.TecknatEjInbetaltKapital || 0) + t.Anlaggningstillgangar + t.Omsattningstillgangar;
    t.BundetEgetKapital = sumLines(vals, RESTRICTED_EQUITY);
    t.FrittEgetKapital = (vals.Overkursfond || 0) + (vals.BalanseratResultat || 0) + (vals.AretsResultatEgetKapital || 0);
    t.EgetKapital = t.BundetEgetKapital + t.FrittEgetKapital;
    let liab = 0;
    for (const sec of BR_LIABILITIES) { t[sec.total[0]] = sumLines(vals, sec.lines); liab += t[sec.total[0]]; }
    t.EgetKapitalSkulder = t.EgetKapital + liab;
    return t;
  };
  const bt0 = brTotals(br0);
  const bt1 = brTotals(br1);
  for (const [t, label] of [[bt0, fy.label], [bt1, prevFy.label]] as Array<[Vals | null, string]>) {
    if (t && t.Tillgangar !== t.EgetKapitalSkulder) issue(`Balansräkningen för ${label} går inte ihop: tillgångar ${group3(t.Tillgangar)} kr, eget kapital och skulder ${group3(t.EgetKapitalSkulder)} kr.`);
  }

  // ── Sidor ──
  const pages: string[] = [];
  const header = `<div class="ar-page-hdr"><span>${esc(name)}<br/>${esc(orgNr)}</span></div>`;
  const yearCols = (withNote: boolean) => `<thead><tr><th scope="col"></th>${withNote ? '<th scope="col" class="note">Not</th>' : ''}<th scope="col" class="kr">${esc(fy.start)}<br/>–${esc(fy.end)}</th>${hasPrevious ? `<th scope="col" class="kr">${esc(prevFy.start)}<br/>–${esc(prevFy.end)}</th>` : ''}</tr></thead>`;
  const instantCols = (withNote: boolean) => `<thead><tr><th scope="col"></th>${withNote ? '<th scope="col" class="note">Not</th>' : ''}<th scope="col" class="kr">${esc(fy.end)}</th>${hasPrevious ? `<th scope="col" class="kr">${esc(prevFy.end)}</th>` : ''}</tr></thead>`;
  const row = (label: string, cells: string[], { cls = '', note = '' as string | number, withNote = true }: { cls?: string; note?: string | number; withNote?: boolean } = {}) => `<tr${cls ? ` class="${cls}"` : ''}><td>${label}</td>${withNote ? `<td class="note">${note}</td>` : ''}${cells.map(c => `<td class="kr">${c}</td>`).join('')}</tr>`;
  const heading = (label: string, cols: number, cls = 'sub') => `<tr class="${cls}"><th colspan="${cols}">${esc(label)}</th></tr>`;

  // Notnummer: 1 redovisningsprinciper, 2 anställda, sedan anläggningstillgångar.
  let noteNo = 2;
  const assetNotes = ASSET_NOTES.map(([el, title]) => {
    const n = assetMovements(verifications, fy, (code: string) => ixbrlElementForAccount(code) === el);
    if (!n) return null;
    return { el, title, no: ++noteNo, n };
  }).filter((a): a is NonNullable<typeof a> => Boolean(a));
  const noteFor = (el: string) => assetNotes.find(a => a.el === el)?.no || '';

  // Försättsblad med fastställelseintyget (Bolagsverkets exempel har det på första sidan).
  const signatories = String(details.boardMembers || '').split('\n').map(s => s.trim()).filter(Boolean).map(parseSignatory);
  if (signatories.length === 0) issue('Fyll i styrelsens ledamöter – de skriver under årsredovisningen.');
  if (signatories.some(s => !s.first || !s.last)) issue('Skriv för- och efternamn på varje rad under styrelsens ledamöter.');
  const hasCeo = signatories.some(s => /verkställande direktör|vd\b/i.test(s.role));
  const certifier = signatories[0];
  const agmDate = details.agmDate || '';
  const certDate = details.certificateDate || today;
  if (!agmDate) issue('Ange årsstämmans datum – fastställelseintyget kräver det.');
  if (!details.signDate) issue('Ange datum då årsredovisningen skrevs under.');
  if (!String(details.signPlace || '').trim()) issue('Ange ort för underskriften.');
  const dividend = r0(report.disposition.dividend);

  pages.push(`<div class="ar-page" id="sida-1">${header}
<div class="ar-title">
<p class="ar-company">${text('ForetagetsNamn', P(0), esc(name), 'se-cd-base')}</p>
<p>Org.nr ${text('Organisationsnummer', P(0), esc(orgNr), 'se-cd-base')}</p>
</div>
<h1>Årsredovisning för räkenskapsåret ${esc(fy.start)} – ${esc(fy.end)}</h1>
<p>Styrelsen${hasCeo ? ' och verkställande direktören' : ''} avger följande årsredovisning.</p>
<p>Årsredovisningen omfattar förvaltningsberättelse, resultaträkning, balansräkning och noter.</p>
<p>Om inte annat särskilt anges, redovisas alla belopp i hela kronor. Uppgifter inom parentes avser föregående år.</p>
<div class="ar-certification">
<h2>Fastställelseintyg</h2>
<p>${text('ArsstammaIntygande', B(0), `${text('FaststallelseResultatBalansrakning', B(0), 'Jag intygar att resultaträkningen och balansräkningen har fastställts på årsstämma', 'se-bol-base')} ${text('Arsstamma', B(0), esc(agmDate), 'se-bol-base')}. <br/>${text('ArsstammaResultatDispositionGodkannaStyrelsensForslag', B(0), 'Årsstämman beslöt att godkänna styrelsens förslag till resultatdisposition.', 'se-bol-base')}`, 'se-bol-base', ' continuedAt="intygande-forts"')}</p>
<p><ix:continuation id="intygande-forts"> ${text('IntygandeOriginalInnehall', B(0), 'Jag intygar att innehållet i dessa elektroniska handlingar överensstämmer med originalen och att originalen undertecknats av samtliga personer som enligt lag ska underteckna dessa.', 'se-bol-base')}</ix:continuation></p>
<p><strong>${text('UnderskriftFaststallelseintygElektroniskt', B(0), 'Elektroniskt underskriven av', 'se-bol-base')}:</strong><br/>
${certifier ? `${text('UnderskriftFaststallelseintygForetradareTilltalsnamn', P(0), esc(certifier.first), 'se-bol-base')} ${text('UnderskriftFaststallelseintygForetradareEfternamn', P(0), esc(certifier.last), 'se-bol-base')}, ${text('UnderskriftFaststallelseintygForetradareForetradarroll', P(0), esc(certifier.role), 'se-bol-base')}` : ''}<br/>
${text('UnderskriftFastallelseintygDatum', B(0), esc(certDate), 'se-bol-base')}</p>
</div>
</div>`);

  // ── Förvaltningsberättelse ──
  const ov = report.overview;
  const ovSolidity = (o: AnnualReport['overview'][number], i: number) => (o.solidity == null ? '–' : num('Soliditet', B(i), Math.round(o.solidity), { scale: -2, unit: 'procent', format: 'ixt:numcomma' }));
  const eqOpen = br1 ? { ...br1 } : null;
  // Eget kapital vid årets ingång: förra årets utgående balans. Finns ingen
  // bokföring förra året används saldona dagen före räkenskapsårets början.
  const open: Vals = eqOpen || (() => {
    const cols = Object.fromEntries(report.balance.equity.columns.map(c => [c.key, r0(c.open)]));
    return { Aktiekapital: cols.shareCapital || 0, BalanseratResultat: cols.retained || 0, AretsResultatEgetKapital: cols.result || 0, Reservfond: cols.restricted || 0 };
  })();
  const eqCols: Line[] = ([
    ...RESTRICTED_EQUITY.map(([el, label]): Line => [el, label]),
    ['Overkursfond', 'Fri överkursfond'],
    ['BalanseratResultat', 'Balanserat resultat'],
    ['AretsResultatEgetKapital', 'Årets resultat'],
  ] as Line[]).filter(([el]) => el === 'Aktiekapital' || el === 'BalanseratResultat' || el === 'AretsResultatEgetKapital' || !isZero(open[el]) || !isZero(br0[el]));
  const openTotal = eqCols.reduce((s, [el]) => s + (open[el] || 0), 0);
  const closeTotal = eqCols.reduce((s, [el]) => s + (br0[el] || 0), 0);
  // Förändringarna under året: förra årets resultat balanseras i ny räkning,
  // nyemission ökar aktiekapitalet, resten av förändringen i balanserat
  // resultat är utdelning (minskning) eller aktieägartillskott (ökning).
  const prevResult = open.AretsResultatEgetKapital || 0;
  const retainedRest = (br0.BalanseratResultat || 0) - (open.BalanseratResultat || 0) - prevResult;
  const newIssue = (br0.Aktiekapital || 0) - (open.Aktiekapital || 0);
  const otherChanges = eqCols.filter(([el]) => !['Aktiekapital', 'BalanseratResultat', 'AretsResultatEgetKapital'].includes(el) && !isZero((br0[el] || 0) - (open[el] || 0)));
  if (newIssue < 0) issue('Aktiekapitalet har minskat under året. Kontrollera förändringarna i eget kapital innan filen lämnas in.');
  if (otherChanges.length) issue(`Förändringen i ${otherChanges.map(([, l]) => l.toLowerCase()).join(', ')} är inte märkt i filen. Kontrollera förändringarna i eget kapital.`);
  if (retainedRest > 0) issue(`Balanserat resultat har ökat med ${group3(retainedRest)} kr utöver förra årets resultat. Det redovisas som erhållet aktieägartillskott – kontrollera att det stämmer.`, false);
  const eqHead = `<thead><tr><th scope="col"></th>${eqCols.map(([, l]) => `<th scope="col" class="kr">${esc(l)}</th>`).join('')}<th scope="col" class="kr">Totalt</th></tr></thead>`;
  const eqRow = (label: string, cells: string[], total: string, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><td>${label}</td>${cells.map(c => `<td class="kr">${c}</td>`).join('')}<td class="kr">${total}</td></tr>`;
  const changeRow = (label: string, byEl: Record<string, string>, totalEl: string, totalValue: { instance: number; display: number }) => eqRow(label, eqCols.map(([el]) => byEl[el] || ''), totalEl ? num(totalEl, P(0), totalValue.instance, { display: totalValue.display }) : '');
  const eqRows = [
    eqRow('Belopp vid årets ingång', eqCols.map(([el]) => num(el, B(1), open[el] || 0)), num('ForandringEgetKapitalTotalt', B(1), openTotal)),
  ];
  if (!isZero(prevResult)) {
    eqRows.push(changeRow('Balanseras i ny räkning', {
      BalanseratResultat: num('ForandringEgetKapitalBalanseratResultatBalanserasNyRakning', P(0), prevResult),
      AretsResultatEgetKapital: num('ForandringEgetKapitalAretsResultatBalanserasNyRakning', P(0), -prevResult),
    }, 'ForandringEgetKapitalTotaltBalanserasNyRakning', { instance: 0, display: 0 }));
  }
  if (retainedRest < 0) {
    eqRows.push(changeRow('Utdelning', { BalanseratResultat: num('ForandringEgetKapitalBalanseratResultatUtdelning', P(0), -retainedRest, { display: retainedRest }) }, 'ForandringEgetKapitalTotaltUtdelning', { instance: -retainedRest, display: retainedRest }));
  } else if (retainedRest > 0) {
    eqRows.push(changeRow('Erhållna aktieägartillskott', { BalanseratResultat: num('ForandringEgetKapitalBalanseratResultatErhallnaAktieagartillskott', P(0), retainedRest) }, 'ForandringEgetKapitalTotaltErhallnaAktieagartillskott', { instance: retainedRest, display: retainedRest }));
  }
  if (newIssue > 0) {
    eqRows.push(changeRow('Nyemission', { Aktiekapital: num('ForandringEgetKapitalAktiekapitalNyemission', P(0), newIssue) }, 'ForandringEgetKapitalTotaltNyemission', { instance: newIssue, display: newIssue }));
  }
  const otherSum = otherChanges.reduce((s, [el]) => s + (br0[el] || 0) - (open[el] || 0), 0) + (newIssue < 0 ? newIssue : 0);
  if (!isZero(otherSum)) {
    const cells: Record<string, string> = {};
    for (const [el] of otherChanges) cells[el] = `${(br0[el] || 0) - (open[el] || 0) < 0 ? '-' : ''}${group3(r0((br0[el] || 0) - (open[el] || 0)))}`;
    if (newIssue < 0) cells.Aktiekapital = `-${group3(-newIssue)}`;
    eqRows.push(eqRow('Övriga förändringar', eqCols.map(([el]) => cells[el] || ''), `${otherSum < 0 ? '-' : ''}${group3(r0(otherSum))}`));
  }
  eqRows.push(changeRow('Årets resultat', { AretsResultatEgetKapital: num('ForandringEgetKapitalAretsResultatAretsResultat', P(0), rr0.AretsResultat) }, 'ForandringEgetKapitalTotaltAretsResultat', { instance: rr0.AretsResultat, display: rr0.AretsResultat }));
  eqRows.push(eqRow('Belopp vid årets utgång', eqCols.map(([el]) => num(el, B(0), br0[el] || 0)), num('ForandringEgetKapitalTotalt', B(0), closeTotal), 'total'));

  // bt0 finns alltid (br0 är aldrig null).
  const free = bt0!.FrittEgetKapital;
  const carried = free - dividend;
  if (dividend > Math.max(0, free)) issue('Den föreslagna utdelningen är större än det fria egna kapitalet.');

  pages.push(`<div class="ar-page" id="sida-2">${header}
<h2>Förvaltningsberättelse</h2>
<h3>Verksamheten</h3>
<h4>Allmänt om verksamheten</h4>
${text('AllmantVerksamheten', P(0), paragraphs(details.business))}
${details.seat ? `<p>Företaget har sitt säte i ${text('ForetagetsSate', P(0), esc(String(details.seat).trim()), 'se-cd-base')}.</p>` : ''}
${String(details.events || '').trim() ? `<h4>Väsentliga händelser under räkenskapsåret</h4>${text('VasentligaHandelserRakenskapsaret', P(0), paragraphs(details.events))}` : ''}
<h3>Flerårsöversikt</h3>
<table class="ar-financial">
<thead><tr><th scope="col"></th>${ov.map(o => `<th scope="col" class="kr">${esc(o.label)}</th>`).join('')}</tr></thead>
<tbody>
<tr><td>Nettoomsättning</td>${ov.map((o, i) => `<td class="kr">${num('Nettoomsattning', P(i), i === 0 ? rr0.Nettoomsattning : i === 1 && rr1 ? rr1.Nettoomsattning : o.netSales)}</td>`).join('')}</tr>
<tr><td>Resultat efter finansiella poster</td>${ov.map((o, i) => `<td class="kr">${num('ResultatEfterFinansiellaPoster', P(i), i === 0 ? rr0.ResultatEfterFinansiellaPoster : i === 1 && rr1 ? rr1.ResultatEfterFinansiellaPoster : o.resultAfterFinancial)}</td>`).join('')}</tr>
<tr><td>Soliditet (%)</td>${ov.map((o, i) => `<td class="kr">${ovSolidity(o, i)}</td>`).join('')}</tr>
</tbody>
</table>
<p class="ar-small">Soliditet: justerat eget kapital (eget kapital och obeskattade reserver med avdrag för uppskjuten skatt) i procent av balansomslutningen.</p>
<h3>Förändringar i eget kapital</h3>
<table class="ar-financial ar-equity">${eqHead}<tbody>${eqRows.join('\n')}</tbody></table>
<h3>Resultatdisposition</h3>
<p>Till årsstämmans förfogande står följande medel:</p>
<table class="ar-financial ar-disp"><tbody>
${!isZero(br0.Overkursfond) ? row('Fri överkursfond', [money('Overkursfond', B(0), br0.Overkursfond)], { withNote: false }) : ''}
${row('Balanserat resultat', [money('BalanseratResultat', B(0), br0.BalanseratResultat || 0)], { withNote: false })}
${row('Årets resultat', [money('AretsResultatEgetKapital', B(0), br0.AretsResultatEgetKapital)], { withNote: false })}
${row('Summa', [money('FrittEgetKapital', B(0), free)], { withNote: false, cls: 'total' })}
</tbody></table>
<p>Styrelsen föreslår att medlen disponeras enligt följande:</p>
<table class="ar-financial ar-disp"><tbody>
${dividend > 0 ? row('Utdelas till aktieägarna', [num('ForslagDispositionUtdelning', B(0), dividend)], { withNote: false }) : ''}
${row('Balanseras i ny räkning', [num('ForslagDispositionBalanserasINyRakning', B(0), carried)], { withNote: false })}
${row('Summa', [money('ForslagDisposition', B(0), free)], { withNote: false, cls: 'total' })}
</tbody></table>
${dividend > 0 ? `<h3>Styrelsens yttrande över den föreslagna vinstutdelningen</h3>${text('StyrelsensYttrandeVinstutdelning', P(0), '<p>Styrelsen anser att den föreslagna utdelningen är försvarlig med hänsyn till de krav som verksamhetens art, omfattning och risker ställer på storleken av det egna kapitalet, bolagets konsolideringsbehov, likviditet och ställning i övrigt.</p>')}` : ''}
<p>Bolagets resultat och ställning i övrigt framgår av efterföljande resultat- och balansräkning med noter.</p>
</div>`);

  // ── Resultaträkning ──
  const ncols = hasPrevious ? 4 : 3;
  const rrRows: string[] = [];
  for (const sec of RR) {
    if (sec.result) {
      const [el, label] = sec.result;
      rrRows.push(row(esc(label), [rrMoney(el, P(0), rr0[el]), ...(rr1 ? [rrMoney(el, P(1), rr1[el])] : [])], { cls: 'result' }));
      continue;
    }
    const items = sec.items.filter(([, el]) => !isZero(rr0[el]) || (rr1 && !isZero(rr1[el])));
    if (items.length === 0) continue;
    rrRows.push(heading(sec.title, ncols));
    for (const [, el, label] of items) {
      rrRows.push(row(esc(label), [rrMoney(el, P(0), rr0[el]), ...(rr1 ? [rrMoney(el, P(1), rr1[el])] : [])], { note: el === 'Personalkostnader' ? '2' : '' }));
    }
    if (sec.total) {
      const [el, label] = sec.total;
      rrRows.push(row(esc(label), [rrMoney(el, P(0), rr0[el]), ...(rr1 ? [rrMoney(el, P(1), rr1[el])] : [])], { cls: 'sum' }));
    }
  }
  pages.push(`<div class="ar-page" id="sida-3">${header}
<h2>Resultaträkning</h2>
<table class="ar-financial">${yearCols(true)}<tbody>${rrRows.join('\n')}</tbody></table>
</div>`);

  // ── Balansräkning ──
  const cellsFor = (el: string) => [money(el, B(0), bt0![el] || 0), ...(bt1 ? [money(el, B(1), bt1[el] || 0)] : [])];
  const nonZero = (el: string) => !isZero(bt0![el]) || (bt1 && !isZero(bt1[el]));
  const assetRows = [heading('Tillgångar', ncols, 'section')];
  for (const sec of BR_ASSETS) {
    if (!sec.groups) {
      for (const [el, label] of sec.lines) if (nonZero(el)) assetRows.push(row(esc(label), cellsFor(el)));
      continue;
    }
    const groups = sec.groups.filter(g => g.lines.some(([el]) => nonZero(el)));
    if (groups.length === 0) continue;
    assetRows.push(heading(sec.title, ncols));
    for (const g of groups) {
      assetRows.push(heading(g.title, ncols, 'sub2'));
      for (const [el, label] of g.lines) if (nonZero(el)) assetRows.push(row(esc(label), cellsFor(el), { note: noteFor(el) }));
      assetRows.push(row(`Summa ${esc(g.title.toLowerCase())}`, cellsFor(g.total), { cls: 'sum' }));
    }
    assetRows.push(row(esc(sec.total[1]), cellsFor(sec.total[0]), { cls: 'sum' }));
  }
  assetRows.push(row('Summa tillgångar', cellsFor('Tillgangar'), { cls: 'total' }));

  const liabRows = [heading('Eget kapital och skulder', ncols, 'section'), heading('Eget kapital', ncols)];
  liabRows.push(heading('Bundet eget kapital', ncols, 'sub2'));
  for (const [el, label] of RESTRICTED_EQUITY) if (el === 'Aktiekapital' || nonZero(el)) liabRows.push(row(esc(label), cellsFor(el)));
  liabRows.push(row('Summa bundet eget kapital', cellsFor('BundetEgetKapital'), { cls: 'sum' }));
  liabRows.push(heading('Fritt eget kapital', ncols, 'sub2'));
  if (nonZero('Overkursfond')) liabRows.push(row('Fri överkursfond', cellsFor('Overkursfond')));
  liabRows.push(row('Balanserat resultat', cellsFor('BalanseratResultat')));
  liabRows.push(row('Årets resultat', cellsFor('AretsResultatEgetKapital')));
  liabRows.push(row('Summa fritt eget kapital', cellsFor('FrittEgetKapital'), { cls: 'sum' }));
  liabRows.push(row('Summa eget kapital', cellsFor('EgetKapital'), { cls: 'sum' }));
  for (const sec of BR_LIABILITIES) {
    const lines = sec.lines.filter(([el]) => nonZero(el));
    if (lines.length === 0) continue;
    liabRows.push(heading(sec.title, ncols));
    for (const [el, label] of lines) liabRows.push(row(esc(label), cellsFor(el)));
    liabRows.push(row(esc(sec.total[1]), cellsFor(sec.total[0]), { cls: 'sum' }));
  }
  liabRows.push(row('Summa eget kapital och skulder', cellsFor('EgetKapitalSkulder'), { cls: 'total' }));
  pages.push(`<div class="ar-page" id="sida-4">${header}
<h2>Balansräkning</h2>
<table class="ar-financial">${instantCols(true)}<tbody>${assetRows.join('\n')}</tbody></table>
</div>
<div class="ar-page" id="sida-5">${header}
<h2>Balansräkning</h2>
<table class="ar-financial">${instantCols(true)}<tbody>${liabRows.join('\n')}</tbody></table>
</div>`);

  // ── Noter ──
  const principles = [
    'Årsredovisningen har upprättats i enlighet med årsredovisningslagen och Bokföringsnämndens allmänna råd BFNAR 2016:10 Årsredovisning i mindre företag (K2).',
    assetNotes.length ? 'Materiella anläggningstillgångar redovisas till anskaffningsvärde minskat med ackumulerade avskrivningar. Avskrivning sker linjärt över den bedömda nyttjandeperioden.' : '',
    'Fordringar har tagits upp till de belopp varmed de beräknas inflyta. Övriga tillgångar och skulder har värderats till anskaffningsvärde om inget annat anges.',
  ].filter(Boolean);
  const employees = Number(report.employeesAverage) || 0;
  const employeesPrev = details.employeesAveragePrevious;
  const empNum = (ctx: string, v: number) => num('MedelantaletAnstallda', ctx, v, { unit: 'antal-anstallda', format: undefined });
  const noteRows = (rows: Array<[string, string, string?]>) => rows.map(([label, cell, cls]) => row(label, [cell], { withNote: false, cls })).join('');
  const assetNoteHtml = assetNotes.map(({ el, title, no, n }) => {
    const pos = (v: number) => r0(v);
    const lines: Array<[string, string, string?]> = [
      ['Ingående anskaffningsvärden', num(`${el}Anskaffningsvarden`, B(1), pos(n.costOpen))],
      ['Inköp', num(`${el}ForandringAnskaffningsvardenInkop`, P(0), pos(n.costIn))],
      ...(isZero(n.costOut) ? [] : [['Försäljningar och utrangeringar' as string, num(`${el}ForandringAnskaffningsvardenForsaljningarUtrangeringar`, P(0), -pos(n.costOut), { display: pos(n.costOut) })] as [string, string]]),
      ['Utgående anskaffningsvärden', num(`${el}Anskaffningsvarden`, B(0), pos(n.costClose)), 'sum'],
      ['Ingående avskrivningar', num(`${el}Avskrivningar`, B(1), -pos(n.depOpen), { display: pos(n.depOpen) })],
      ...(isZero(n.depOut) ? [] : [['Återförda avskrivningar på sålda och utrangerade tillgångar' as string, num(`${el}ForandringAvskrivningarAterfordaAvskrivningarForsaljningarRespUtrangeringar`, P(0), pos(n.depOut))] as [string, string]]),
      ['Årets avskrivningar', num(`${el}ForandringAvskrivningarAretsAvskrivningar`, P(0), -pos(n.depYear), { display: pos(n.depYear) })],
      ['Utgående avskrivningar', num(`${el}Avskrivningar`, B(0), -pos(n.depClose), { display: pos(n.depClose) }), 'sum'],
      ['Redovisat värde', money(el, B(0), pos(n.costClose) + pos(n.depClose)), 'total'],
    ];
    if (pos(n.costClose) + pos(n.depClose) !== (bt0![el] || 0)) issue(`Noten för ${title.toLowerCase()} stämmer inte med balansräkningen.`);
    if (pos(n.costOpen) + pos(n.depOpen) !== (bt1 ? bt1[el] || 0 : pos(n.costOpen) + pos(n.depOpen))) issue(`Ingående värden i noten för ${title.toLowerCase()} stämmer inte med förra årets balansräkning.`);
    return `<h3 id="not-${no}">Not ${no} ${esc(title)}</h3>
<table class="ar-financial ar-note"><thead><tr><th scope="col"></th><th scope="col" class="kr">${esc(fy.end)}</th></tr></thead><tbody>${noteRows(lines)}</tbody></table>`;
  }).join('\n');

  // Underskrifter: ort och datum, en tuple per företrädare (som i exemplet).
  const tuples = signatories.map((_, i) => `<ix:tuple name="se-gaap-ext:UnderskriftArsredovisningForetradareTuple" tupleID="foretradare-${i + 1}"/>`).join('');
  const signHtml = signatories.map((s, i) => `<div class="ar-sign">
<p><i>${esc(s.full)}</i><br/>
${text('UnderskriftHandlingTilltalsnamn', P(0), esc(s.first), 'se-gen-base', ` order="1.0" tupleRef="foretradare-${i + 1}"`)} ${text('UnderskriftHandlingEfternamn', P(0), esc(s.last), 'se-gen-base', ` order="2.0" tupleRef="foretradare-${i + 1}"`)}<br/>
${text('UnderskriftHandlingRoll', P(0), esc(s.role), 'se-gen-base', ` order="3.0" tupleRef="foretradare-${i + 1}"`)}</p>
</div>`).join('\n');

  pages.push(`<div class="ar-page" id="sida-6">${header}
<h2>Noter</h2>
<h3 id="not-1">Not 1 Redovisningsprinciper</h3>
${text('RedovisningsVarderingsprinciper', P(0), principles.map(p => `<p>${esc(p)}</p>`).join(''))}
<h3 id="not-2">Not 2 Medelantalet anställda</h3>
<table class="ar-financial ar-note"><thead><tr><th scope="col"></th><th scope="col" class="kr">${esc(fy.label)}</th>${hasPrevious && employeesPrev != null && employeesPrev !== '' ? `<th scope="col" class="kr">${esc(prevFy.label)}</th>` : ''}</tr></thead>
<tbody><tr><td>Medelantalet anställda</td><td class="kr">${empNum(P(0), employees)}</td>${hasPrevious && employeesPrev != null && employeesPrev !== '' ? `<td class="kr">${empNum(P(1), Number(employeesPrev) || 0)}</td>` : ''}</tr></tbody></table>
${assetNoteHtml}
<h3 id="not-ssef">Not ${noteNo + 1} Ställda säkerheter och eventualförpliktelser</h3>
<p>Ställda säkerheter: ${esc(String(details.pledges || '').trim() || 'Inga')}</p>
<p>Eventualförpliktelser: ${esc(String(details.contingent || '').trim() || 'Inga')}</p>
${String(details.eventsAfter || '').trim() ? `<h3>Not ${noteNo + 2} Väsentliga händelser efter räkenskapsårets slut</h3>${paragraphs(details.eventsAfter)}` : ''}
<h2>Underskrifter</h2>
<p>${text('UndertecknandeArsredovisningOrt', P(0), esc(String(details.signPlace || '').trim()))} ${details.signDate ? text('UndertecknandeArsredovisningDatum', P(0), esc(details.signDate)) : ''}</p>
${tuples}
${signHtml}
</div>`);

  // ── Dolda uppgifter och kontexter ──
  const memberReport = hasCeo ? 'se-mem-base:FinansiellRapportStyrelsenVerkstallandeDirektorenAvgerArsredovisningMember' : 'se-mem-base:FinansiellRapportStyrelsenAvgerArsredovisningMember';
  const hidden = [
    text('SprakHandlingUpprattadList', P(0), 'se-mem-base:SprakSvenskaMember', 'se-cd-base'),
    text('LandForetagetsSateList', P(0), 'se-mem-base:LandSverigeMember', 'se-cd-base'),
    text('RedovisningsvalutaHandlingList', P(0), 'se-mem-base:ValutaSvenskaKronorMember', 'se-cd-base'),
    text('BeloppsformatList', P(0), 'se-mem-base:BeloppsformatNormalformMember', 'se-cd-base'),
    text('FinansiellRapportList', P(0), memberReport),
    text('RakenskapsarForstaDag', P(0), esc(fy.start), 'se-cd-base'),
    text('RakenskapsarSistaDag', P(0), esc(fy.end), 'se-cd-base'),
  ].join('\n');
  const contextXml = (id: string, period: string) => `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier scheme="http://www.bolagsverket.se">${esc(orgNr)}</xbrli:identifier></xbrli:entity><xbrli:period>${period}</xbrli:period></xbrli:context>`;
  const contexts: string[] = [];
  years.forEach((y, i) => {
    if (used.has(`period${i}`)) contexts.push(contextXml(`period${i}`, `<xbrli:startDate>${y.start}</xbrli:startDate><xbrli:endDate>${y.end}</xbrli:endDate>`));
    if (used.has(`balans${i}`)) contexts.push(contextXml(`balans${i}`, `<xbrli:instant>${y.end}</xbrli:instant>`));
  });
  // balans1 används för ingående eget kapital även första året.
  if (used.has('balans1') && !years[1]) contexts.push(contextXml('balans1', `<xbrli:instant>${openingInstant}</xbrli:instant>`));

  const attrs = Object.entries(NS).map(([k, v]) => `${k}="${v}"`).join(' ');
  const title = `${orgNr} ${name} - Årsredovisning`;
  const xhtml = `<?xml version="1.0" encoding="UTF-8"?>
<html ${attrs}>
<head>
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8"/>
<title>${esc(title)}</title>
<meta name="programvara" content="${esc(software)}"/>
<meta name="programversion" content="1.0"/>
<style type="text/css">${CSS}</style>
</head>
<body>
<div style="display:none">
<ix:header>
<ix:hidden>
${hidden}
</ix:hidden>
<ix:references>
<link:schemaRef xlink:type="simple" xlink:href="${IXBRL_ENTRY_POINT}"/>
<link:schemaRef xlink:type="simple" xlink:href="${IXBRL_CERTIFICATE_ENTRY_POINT}"/>
</ix:references>
<ix:resources>
${contexts.join('\n')}
<xbrli:unit id="SEK"><xbrli:measure>iso4217:SEK</xbrli:measure></xbrli:unit>
<xbrli:unit id="procent"><xbrli:measure>xbrli:pure</xbrli:measure></xbrli:unit>
<xbrli:unit id="antal-anstallda"><xbrli:measure>se-k2-type:AntalAnstallda</xbrli:measure></xbrli:unit>
</ix:resources>
</ix:header>
</div>
<div id="wrapper">
${pages.join('\n')}
</div>
</body>
</html>
`;
  const filename = `Arsredovisning-${orgNr || 'foretaget'}-${String(fy.key || fy.label).replace(/[^\w-]+/g, '-')}.xhtml`;
  // Samma fel kan komma från flera rader (t.ex. ett konto i båda åren).
  const seen = new Set<string>();
  return { xhtml, filename, issues: issues.filter(i => (seen.has(i.text) ? false : seen.add(i.text))) };
}

const CSS = `
html{font:100%/1.4 Helvetica,Arial,sans-serif}
body{margin:0 auto;max-width:52em;padding:1em;color:#111}
.ar-page{margin:1em 0;padding:1.5em 2em 2em;border:1px solid #eee;min-height:40em}
.ar-page-hdr{display:flex;justify-content:space-between;font-size:80%;color:#666;margin-bottom:2em}
.ar-company{font-size:160%;font-weight:bold;margin:0}
h1{font-size:140%;margin:1.5em 0 .8em}
h2{font-size:125%;margin:1.5em 0 .6em}
h3{font-size:105%;margin:1.4em 0 .4em}
h4{font-size:100%;font-style:italic;font-weight:normal;margin:1em 0 .3em}
p{margin:0 0 .9em}
.ar-small{font-size:85%;color:#444}
table{width:100%;border-collapse:collapse;margin:0 0 1.2em}
th,td{padding:.15em .4em;text-align:left;vertical-align:bottom;font-weight:normal}
thead th{font-weight:bold;border-bottom:1px solid #000}
.kr{text-align:right;white-space:nowrap}
.note{width:3em;text-align:center}
tr.section th{font-size:110%;font-weight:bold;padding-top:1em}
tr.sub th{font-weight:bold;padding-top:.8em}
tr.sub2 th{font-style:italic;padding-top:.5em}
tr.sum td{font-weight:bold;border-top:1px solid #999}
tr.result td{font-weight:bold;padding-top:.5em}
tr.total td{font-weight:bold;border-top:1px solid #000;border-bottom:3px double #000}
.ar-certification{margin-top:3em;padding-top:1em;border-top:1px solid #ccc}
.ar-sign{display:inline-block;width:45%;margin:2em 4% 0 0;border-top:1px solid #000;padding-top:.3em}
`;

/** Laddar ner filen i webbläsaren. */
export function downloadAnnualReportIxbrl(args: IxbrlArgs): ReturnType<typeof generateAnnualReportIxbrl> {
  const out = generateAnnualReportIxbrl(args);
  const blob = new Blob([out.xhtml], { type: 'application/xhtml+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = out.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return out;
}
