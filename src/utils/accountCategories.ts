// ─────────────────────────────────────────────────────────────────────────
// Delad kontogissning — EN sanning för "vilket konto passar den här texten?",
// använd av kvitto-OCR:n (ocrReceipt.js), bankimporten (Bank.jsx) och
// kvittolistans kategorisortering (Expenses.jsx). Låg tidigare som en egen
// kopia inne i ocrReceipt.js; flyttad hit så bankimporten kan föreslå
// samma sorts konto som kvittona redan gör, utan en andra, garanterat
// framtida-omatchad kopia av samma regler.
//
// Kundönskemål, ordagrant i sak: "gissa inte om det inte är rimligt, men
// om det ÄR rimligt, ge ett riktigt bra förslag" — reglerna här är därför
// hellre FÅ och rätt än många och lösa. Varje kod är verifierad mot den
// faktiska kontoplanen i AccountsData.js, inte gissad ur minnet:
// felaktiga tidigare kopplingar (parkering → "Försäkring och skatt för
// personbilar", frakt/DHL/PostNord → "Datakommunikation", hotell →
// "Förbrukningsinventarier", reklam → "Kontorsmateriel", facklitteratur
// → "Föreningsavgifter") rättades i samma omgång som den här filen
// skapades. Rör du en kod här, slå upp den i AccountsData.js FÖRST.

// Butiker där kontot beror på VAD som köptes och varför. Där finns inget
// enskilt rätt konto att gissa (kundfeedback 2026-10-04: förslagen var
// "nästan alla fel", Coop blev alltid Representation). I stället får
// användaren välja bland de vanliga fallen, med en förklaring (i18n-nyckel).
// Första valet är det vanligaste. Koderna finns i AccountsData.js.
export interface AccountChoice { code: string; why: string }
export interface KnownSupplier { re: RegExp; name: string; account: string; vat: number; choices?: AccountChoice[] }
export interface AccountRule { re: RegExp; code: string | null }
export interface AccountGuess { supplier: string | null; supplierMatched: boolean; accountCode: string | null; vatRate: number | null }
export interface ReceiptCategory { id: string; label: string; accounts: string[] }

export const FOOD_CHOICES: AccountChoice[] = [
  { code: '7690', why: 'ui.val_mat_personal' },
  { code: '6071', why: 'ui.val_kund' },
  { code: '5460', why: 'ui.val_forbrukning' },
];
export const MEAL_CHOICES: AccountChoice[] = [
  { code: '6071', why: 'ui.val_kund' },
  { code: '7690', why: 'ui.val_mat_personal_kort' },
];
export const EQUIPMENT_CHOICES: AccountChoice[] = [
  { code: '5410', why: 'ui.val_utrustning' },
  { code: '5460', why: 'ui.val_material' },
  { code: '6110', why: 'ui.val_kontorsmaterial' },
];

/** Momsen på livsmedel (även mat för avhämtning) är tillfälligt sänkt från
 * 12 till 6 % från 1 april 2026 till och med 31 december 2027
 * (Skatteverket, kontrollerat 2026-11-16). Mat och dryck som äts på plats
 * på restaurang eller kafé har kvar 12 %. Används bara som förslag när
 * kvittots moms inte gick att läsa; den avlästa momsen går alltid före.
 * Utan datum räknas dagens datum. */
export const FOOD_VAT_CUT = { rate: 6, normal: 12, from: '2026-04-01', to: '2027-12-31' };
export function foodVatRate(date: unknown = new Date().toISOString().slice(0, 10)): number {
  const d = String(date).slice(0, 10);
  return d >= FOOD_VAT_CUT.from && d <= FOOD_VAT_CUT.to ? FOOD_VAT_CUT.rate : FOOD_VAT_CUT.normal;
}
// Livsmedelsbutiker och kiosker: momssatsen följer datumet, därför en getter.
const grocer = (re: RegExp, name: string): KnownSupplier => ({ re, name, account: '7690', choices: FOOD_CHOICES, get vat() { return foodVatRate(); } });

/** Kända leverantörer → namn, konto och (om känt) momssats. Matchas mot
 *  HELA den avlästa/importerade texten (kvittots OCR-text, eller en
 *  bankrads beskrivning), i listad ordning — första träff vinner. `choices`:
 *  kontot beror på syftet, se FOOD_CHOICES ovan. */
export const KNOWN_SUPPLIERS: KnownSupplier[] = [
  // Molntjänster & SaaS (utländska = 0% svensk moms, omvänd skattskyldighet)
  // Shopify-abonnemang och appar faktureras från Shopify International (Irland): omvänd moms, tjänst från EU.
  { re: /shopify/i, name: 'Shopify', account: '6540', vat: 0 },
  { re: /supabase/i, name: 'Supabase', account: '6540', vat: 0 },
  { re: /vercel/i, name: 'Vercel', account: '6540', vat: 0 },
  { re: /github/i, name: 'GitHub', account: '6540', vat: 0 },
  { re: /openai/i, name: 'OpenAI', account: '6540', vat: 0 },
  { re: /aws|amazon web services/i, name: 'AWS', account: '6540', vat: 0 },
  { re: /google(?:\s*cloud|\s*workspace)?/i, name: 'Google', account: '6540', vat: 0 },
  { re: /adobe/i, name: 'Adobe', account: '5420', vat: 0 },
  { re: /microsoft/i, name: 'Microsoft', account: '5420', vat: 0 },
  { re: /apple\b/i, name: 'Apple', account: '5420', vat: 25 },
  { re: /slack/i, name: 'Slack', account: '6540', vat: 0 },
  { re: /zoom\b/i, name: 'Zoom', account: '6540', vat: 0 },
  { re: /figma/i, name: 'Figma', account: '6540', vat: 0 },
  { re: /notion/i, name: 'Notion', account: '6540', vat: 0 },
  { re: /spotify/i, name: 'Spotify', account: '6990', vat: 25 },

  // Matvaror och kiosker (livsmedelsmoms, se foodVatRate), fika och restauranger på plats (12% moms). Kontot beror på syftet, så
  // användaren väljer bland FOOD_CHOICES/MEAL_CHOICES ovan.
  grocer(/coop/i, 'Coop'),
  grocer(/ica\b/i, 'ICA'),
  grocer(/willys/i, 'Willys'),
  grocer(/lidl/i, 'Lidl'),
  grocer(/hemk[öo]p/i, 'Hemköp'),
  { re: /espresso house/i, name: 'Espresso House', account: '7690', vat: 12, choices: FOOD_CHOICES },
  grocer(/pressbyr[åa]n/i, 'Pressbyrån'),
  grocer(/7-eleven|seven eleven/i, '7-Eleven'),
  { re: /mcdonald'?s/i, name: "McDonald's", account: '6071', vat: 12, choices: MEAL_CHOICES },
  { re: /burger king/i, name: 'Burger King', account: '6071', vat: 12, choices: MEAL_CHOICES },
  { re: /max burger|max restauranger/i, name: 'MAX', account: '6071', vat: 12, choices: MEAL_CHOICES },

  // Drivmedel & fordon (25% moms)
  { re: /circle k/i, name: 'Circle K', account: '5611', vat: 25 },
  { re: /okq8|ok q8/i, name: 'OKQ8', account: '5611', vat: 25 },
  { re: /preem/i, name: 'Preem', account: '5611', vat: 25 },
  { re: /st1\b/i, name: 'St1', account: '5611', vat: 25 },
  { re: /shell/i, name: 'Shell', account: '5611', vat: 25 },
  { re: /qstar/i, name: 'Qstar', account: '5611', vat: 25 },
  { re: /ingo\b/i, name: 'INGO', account: '5611', vat: 25 },

  // Kontor, elektronik & verktyg (25% moms)
  // 5400 är ett gruppkonto som inte ska bokas på; 5410 Förbrukningsinventarier
  // är det vanliga, och användaren kan välja material eller kontorsmaterial.
  { re: /biltema/i, name: 'Biltema', account: '5410', vat: 25, choices: EQUIPMENT_CHOICES },
  { re: /clas ohlson/i, name: 'Clas Ohlson', account: '5410', vat: 25, choices: EQUIPMENT_CHOICES },
  { re: /bauhaus/i, name: 'Bauhaus', account: '5410', vat: 25, choices: EQUIPMENT_CHOICES },
  { re: /hornbach/i, name: 'Hornbach', account: '5410', vat: 25, choices: EQUIPMENT_CHOICES },
  { re: /jula\b/i, name: 'Jula', account: '5410', vat: 25, choices: EQUIPMENT_CHOICES },
  { re: /webhallen/i, name: 'Webhallen', account: '5410', vat: 25, choices: EQUIPMENT_CHOICES },
  { re: /dustin/i, name: 'Dustin', account: '5410', vat: 25, choices: EQUIPMENT_CHOICES },
  { re: /elgiganten/i, name: 'Elgiganten', account: '5410', vat: 25, choices: EQUIPMENT_CHOICES },
  { re: /net\s?on\s?net/i, name: 'NetOnNet', account: '5410', vat: 25, choices: EQUIPMENT_CHOICES },
  { re: /kjell\s*(?:&|och)\s*company/i, name: 'Kjell & Company', account: '5410', vat: 25, choices: EQUIPMENT_CHOICES },
  { re: /ikea/i, name: 'IKEA', account: '5410', vat: 25 },

  // Frakt & logistik (25% moms). RÄTTAT: låg tidigare på 6230
  // ("Datakommunikation") — fel konto, en frakträkning har inget med
  // bredband/mobildata att göra. 5711 "Fraktkostnader" är den faktiska
  // kontoplansraden.
  { re: /postnord/i, name: 'PostNord', account: '5711', vat: 25 },
  { re: /dhl/i, name: 'DHL', account: '5711', vat: 25 },
  { re: /ups\b/i, name: 'UPS', account: '5711', vat: 25 },
  { re: /fedex/i, name: 'FedEx', account: '5711', vat: 25 },

  // Resor & taxi (6% moms)
  { re: /sj\b/i, name: 'SJ', account: '5810', vat: 6 },
  { re: /sl\b|storstockholms lokaltrafik/i, name: 'SL', account: '5810', vat: 6 },
  { re: /v[äa]sttrafik/i, name: 'Västtrafik', account: '5810', vat: 6 },
  { re: /sk[åa]netrafiken/i, name: 'Skånetrafiken', account: '5810', vat: 6 },
  { re: /uber/i, name: 'Uber', account: '5810', vat: 6 },
  { re: /bolt/i, name: 'Bolt', account: '5810', vat: 6 },
  { re: /taxi kurir|taxi stockholm|taxi g[öo]teborg/i, name: 'Taxi', account: '5810', vat: 6 },
];

/** Nyckelordsregler för konto, när ingen känd leverantör matchade. Samma
 *  "första träff vinner"-princip. Varje `code` verifierad mot
 *  AccountsData.js (se filkommentaren ovan för vilka som rättades). */
/**
 * Vad som köptes, för butiker som säljer allt möjligt (Elgiganten, Clas Ohlson,
 * ICA). Butiken säger inte vilket konto det är: en dator, ett batteri och ett
 * tv-spel är tre olika saker. `code: null` betyder att varan oftast är privat
 * (spel och spelkonsoler), och då föreslås inget konto alls.
 */
export const ITEM_ACCOUNT_RULES: AccountRule[] = [
  { re: /playstation|\bps[45]\b|xbox|nintendo|spelkonsol|spelkontroll|dualsense|tv-spel|gamingstol/, code: null },
  { re: /bärbar dator|laptop|macbook|stationär dator|\bdator\b|bildskärm|datorskärm|monitor|tangentbord|datormus|\bmus\b|router|headset|hörlurar|webbkamera|surfplatta|ipad|skrivare|mobiltelefon(?!i)|smartphone|iphone|dockningsstation|projektor/, code: '5410' },
  { re: /kabel|sladd|batteri|batterier|laddare|adapter|\busb\b|minneskort|förlängningssladd|glödlampa|eluttag|grenuttag|tejp|skruv|spik/, code: '5460' },
  { re: /toner|bläckpatron|kopieringspapper|skrivarpapper|pärm|kontorsmaterial|kuvert|häftapparat|post-it|whiteboard/, code: '6110' },
  { re: /programvara|antivirus|office 365|microsoft 365/, code: '5420' },
];

export const ACCOUNT_KEYWORD_RULES: AccountRule[] = [
  // ── Specifika regler först ────────────────────────────────────────────
  // Kravet här är att texten själv säger vad det gäller. Ett ord som kan
  // betyda flera saker ("reparation", "medlemsavgift", "kaffe") har därför
  // ingen regel: då blir förslaget "Kontrollera" i stället för ett tyst fel,
  // eftersom det är användaren som svarar för bokföringen. Varje kod är
  // slagen upp i AccountsData.js.
  //
  // 5061-5065 Städning, sophämtning, snöröjning, trädgård. "Städmaterial" är
  // förbrukningsmaterial (5460, nedan), inte städning, därför de exakta orden.
  { re: /städning|städtjänst|städservice|städfirma|storstädning|flyttstädning|lokalvård/, code: '5061' },
  { re: /sophämtning|renhållningsavgift|avfallshämtning|avfallsavgift/, code: '5062' },
  // 5480 Arbetskläder. Kläder ska vara arbetskläder för att vara avdragsgilla,
  // så det är ett förslag att kontrollera, aldrig ett ifyllt konto.
  { re: /arbetskläder|arbetsbyxor|arbetsjacka|arbetsskor|skyddsskor|skyddskläder|skyddshandskar|varselkläder|varseljacka|byxor|jeans|jacka|tröja|t-shirt/, code: '5480' },
  { re: /snöröjning|snöskottning|halkbekämpning/, code: '5064' },
  { re: /trädgårdsskötsel|gräsklippning/, code: '5065' },
  // 5030 Värme, 5040 Vatten och avlopp.
  { re: /fjärrvärme|värmeräkning|uppvärmning/, code: '5030' },
  { re: /vatten och avlopp|vattenavgift|va-avgift/, code: '5040' },
  // 5460 Förbrukningsmaterial: bara sådant som uttryckligen är material som
  // förbrukas. Kaffe och fika utelämnas medvetet (personalvård eller
  // representation, det avgör användaren).
  { re: /förbrukningsmaterial|städmaterial|städartiklar|rengöringsmedel|diskmedel|hushållspapper|toalettpapper|engångshandskar|skyddshandskar|emballage|förpackningsmaterial|packmaterial/, code: '5460' },
  // 5613 Reparation och underhåll av personbilar, 5520 av datorer m.m.
  { re: /bilverkstad|bilservice|bilreparation|däckbyte|däckverkstad|däckhotell|däck/, code: '5613' },
  { re: /datorreparation|reparation av dator|datorservice|mobilreparation|reparation av mobil/, code: '5520' },
  // 6250 Porto. Frakt och paket ligger kvar på 5711 längre ned.
  { re: /porto|frimärke|frimärken|postbefordran/, code: '6250' },
  // 6211 Fast telefoni. Måste ligga före mobilregeln, som annars tar ordet telefon.
  { re: /fast telefoni|fasta telefoni|telefonväxel|ip-telefoni|växeltelefoni/, code: '6211' },
  // 6981 Föreningsavgifter, avdragsgilla: bara uttalade branschorganisationer.
  // Vanliga "medlemsavgifter" (gym, klubb) är inte avdragsgilla och lämnas åt användaren.
  { re: /föreningsavgift|branschorganisation|branschförbund|branschförening|handelskammar|företagarna|svenskt näringsliv|almega/, code: '6981' },
  // 4610 Inköp av tjänster och underentreprenader, 4670 Legoarbeten.
  { re: /underentreprenör|underentreprenad/, code: '4610' },
  { re: /legoarbete/, code: '4670' },

  // Tjänster som fakturor oftare än kvitton gäller. Koderna är verifierade mot
  // AccountsData.js: 6550 Konsultarvoden, 6530 Redovisningstjänster, 6420
  // Ersättningar till revisor, 6310 Företagsförsäkringar, 5010 Lokalhyra,
  // 6570 Bankkostnader.
  { re: /konsult|consulting/, code: '6550' },
  { re: /redovisning|bokslut|bokf[öo]ringstj[äa]nst|accounting services/, code: '6530' },
  { re: /revisor|revisionsarvode|revisionsbyr[åa]/, code: '6420' },
  { re: /f[öo]rs[äa]kring|f[öo]rs[äa]kringsbrev|insurance/, code: '6310' },
  { re: /lokalhyra|kontorshyra|hyra f[öo]r lokal/, code: '5010' },
  { re: /bankavgift|kortavgift|transaktionsavgift|kontoavgift/, code: '6570' },
  { re: /bensin|diesel|drivmedel|tankst|fuel/, code: '5611' },
  // RÄTTAT: låg på 5612 ("Försäkring och skatt för personbilar") — en
  // parkeringsavgift är varken en försäkring eller en skatt. 5619
  // ("Övriga kostnader för personbilar och mc, m.m.") är rätt hylla.
  { re: /parkering|parking|p-hus|p-avgift/, code: '5619' },
  { re: /tåg|flyg|resa|biljett|sas\b|norwegian/, code: '5810' },
  // RÄTTAT: låg på 5410 ("Förbrukningsinventarier") — samma kod som IKEA
  // ovan, alltså en ren krock. 5830 "Kost och logi" är hotellkontot.
  { re: /hotell|hotel|logi|airbnb|booking\.com/, code: '5830' },
  { re: /restaurang|lunch|middag|fika|café|cafe|mat|livsmedel|grocery/, code: '6071' },
  { re: /kontors|papper|penna|bläck|toner|staples/, code: '6110' },
  // RÄTTAT: låg på 6230 ("Datakommunikation") — se KNOWN_SUPPLIERS ovan.
  { re: /porto|frakt|paket|post|fedex|ups/, code: '5711' },
  // Operatören "3" (Hi3G) kräver sammanhang: "3 Sverige", "tre.se", "Hi3G".
  // Enbart en fristående trea ("\b3\b") räckte förut, och då blev varje kvitto
  // med en ensam trea någonstans — "MOMS 1 3,00" på ett butikskvitto — en
  // telefonkostnad. Innan dess var det ännu lösare ("3\b", sista siffran i
  // vilket belopp som helst), så regeln har dragits åt två gånger av samma skäl.
  { re: /telefon|mobil|abonnemang|tele2|telia|hi3g|\b3 sverige\b|\btre\.se\b|comviq|telenor/, code: '6212' },
  // RÄTTAT: låg på 6212 (Mobiltelefon). Bredband och internet är 6230
  // Datakommunikation.
  { re: /internet|bredband|fiber|itux|bahnhof/, code: '6230' },
  { re: /server|hosting|cloud|saas|domän|domain|software|licens/, code: '6540' },
  // RÄTTAT: låg på 6980 ("Föreningsavgifter", dvs. medlemsavgifter) —
  // 6970 "Tidningar, facklitteratur, m.m." är den faktiska raden.
  { re: /facklitteratur|böcker|tidskrift|bok\b/, code: '6970' },
  { re: /representation|gåva|present/, code: '6072' },
  // RÄTTAT: låg på 6100 ("Kontorsmateriel och trycksaker") — 5910
  // "Annonsering" är rätt hylla för reklam/annonser.
  { re: /reklam(?!at)|annons|marknadsföring|facebook ads|google ads/, code: '5910' },
  // UPPGRADERAT: 5000 är gruppkontot "Lokalkostnader", 5020 "El" är
  // exakt raden för en elräkning.
  { re: /elräkning|elnät|vattenfall|e\.on|fortum/, code: '5020' },
  { re: /verktyg|maskin|utrustning/, code: '5410' },
];

/**
 * Gissar leverantör, konto och (om känt) momssats ur en text — kvittots
 * OCR-text eller en bankrads beskrivning. Returnerar ALDRIG en gissning
 * som inte träffade någon regel: `accountCode` är då `null`, inte en
 * ihopfantiserad standard. `supplierMatched` skiljer en IGENKÄND
 * leverantör från ingen träff alls (ingen "bästa gissning" här, till
 * skillnad från ocrReceipt.js:s egen textrads-fallback för kvitton —
 * en bankrads beskrivning är sällan en läsbar första textrad att falla
 * tillbaka på).
 */
export function guessAccountFromText(text: unknown): AccountGuess {
  const fullText = String(text || '').toLowerCase();
  if (!fullText) return { supplier: null, supplierMatched: false, accountCode: null, vatRate: null };

  for (const s of KNOWN_SUPPLIERS) {
    if (s.re.test(fullText)) {
      return { supplier: s.name, supplierMatched: true, accountCode: s.account, vatRate: s.vat ?? null };
    }
  }
  for (const { re, code } of ACCOUNT_KEYWORD_RULES) {
    if (re.test(fullText)) {
      return { supplier: null, supplierMatched: false, accountCode: code, vatRate: null };
    }
  }
  return { supplier: null, supplierMatched: false, accountCode: null, vatRate: null };
}

/** Kategorietiketter för kvittolistans "sortera sig själv"-gruppering
 *  (Expenses.jsx) — en handfull vardagliga hinkar, inte en 1:1-karta mot
 *  varje enskild BAS-kod. Koderna som INTE finns med här hamnar i
 *  "Övrigt", aldrig i en påhittad kategori. */
export const RECEIPT_CATEGORIES: ReceiptCategory[] = [
  { id: 'resor', label: 'Resor', accounts: ['5611', '5619', '5612', '5613', '5615', '5616', '5810', '5820', '5830', '5831', '5832', '5890'] },
  { id: 'mat', label: 'Mat & representation', accounts: ['6071', '6072'] },
  { id: 'kontor', label: 'Kontor & material', accounts: ['5400', '5410', '5460', '6100', '6110'] },
  { id: 'it', label: 'IT & molntjänster', accounts: ['5420', '5520', '6540', '6211', '6212', '6230'] },
  { id: 'frakt', label: 'Frakt & post', accounts: ['5700', '5710', '5711', '5712', '6250'] },
  { id: 'marknad', label: 'Reklam & marknadsföring', accounts: ['5900', '5910', '5920', '5930', '5950', '5960', '5970', '5990'] },
  { id: 'lokal', label: 'Lokal & el', accounts: ['5000', '5010', '5020', '5030', '5040', '5060', '5061', '5062', '5064', '5065'] },
];

const CATEGORY_BY_ACCOUNT = new Map<string, ReceiptCategory>(
  RECEIPT_CATEGORIES.flatMap(cat => cat.accounts.map(code => [code, cat] as [string, ReceiptCategory]))
);

/** Kategorin ett kontokod hör till, eller `null` om koden inte finns i
 *  någon av hinkarna ovan (kvittot syns då under "Övrigt" i listan, inte
 *  under en kategori som låtsas veta bättre). */
export function categoryForAccountCode(code: string | null | undefined): ReceiptCategory | null {
  return CATEGORY_BY_ACCOUNT.get(code as string) || null;
}
