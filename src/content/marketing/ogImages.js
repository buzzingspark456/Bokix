// ── Delningsbild per sida (og:image) ────────────────────────────────────
// Varje marknadssida får en egen bild som visas när länken delas och kan
// visas i sökresultat. Bilderna ritas av scripts/render-og-images.mjs till
// public/og/<namn>.jpg och används av PageMeta (utils/seo.jsx) när sidan
// inte skickar en egen bild. Blogg, nyheter och videoguider har redan
// egna bilder och står inte här.
//
// Kör om skriptet när en rubrik eller punkt ändras här.

export const OG_PAGES = {
  '/': { file: 'startsida', eyebrow: 'Bokföringsprogram för småföretag', title: 'Bokföring, fakturor, lön och moms i ett verktyg', items: ['Kvitton läses av från ett foto', 'Moms och bokslut ur bokföringen', 'Komplett och prisvärt, från 129 kr/mån'] },
  '/funktioner': { file: 'funktioner', eyebrow: 'Funktioner', title: 'Allt från kvitto till bokslut', items: ['Kvitton läses av automatiskt', 'Fakturor med egen logga', 'Lön med AGI-fil', 'Bokslut'] },
  '/priser': { file: 'priser', eyebrow: 'Priser', title: 'Mycket bokföring för pengarna', items: ['129 kr/mån utan anställda', '179 kr/mån med anställda', 'Ingen moms tillkommer', '30 dagar gratis'] },
  '/om-oss': { file: 'om-oss', eyebrow: 'Om Bokix', title: 'Svenskt bokföringsprogram för småföretag', items: ['Byggt i Sverige', 'Data lagras inom EU', 'Support som ingår i priset'] },
  '/kontakt': { file: 'kontakt', eyebrow: 'Kontakt', title: 'Frågor om Bokix? Hör av dig', items: ['support@bokix.se', 'Boka en genomgång på 25 minuter', 'Svar från dem som bygger Bokix'] },
  '/boka-genomgang': { file: 'boka-genomgang', eyebrow: 'Boka en genomgång', title: 'Boka en genomgång av Bokix', items: ['25 minuter', 'Kostnadsfritt', 'Inget att förbereda'] },
  '/byt-bokforingsprogram': { file: 'byt-bokforingsprogram', eyebrow: 'Byt bokföringsprogram', title: 'Ta med dig hela bokföringen', items: ['Exportera en SIE4-fil', 'Läs in den i Bokix', 'Konton och verifikationer följer med'] },
  '/koppla-bank': { file: 'koppla-bank', eyebrow: 'Bank', title: 'Banken in i bokföringen', items: ['Läs in kontoutdraget som fil', 'Betalningar matchas mot fakturor', 'Det osäkra väntar på dig i Bank'] },
  '/uf': { file: 'uf', eyebrow: 'UF-företag', title: 'Bokföring för UF-företag', items: ['Gratis under UF-året', 'Kvitton läses av från ett foto', 'Fakturor med egen logga'] },
  '/integrationer': { file: 'integrationer', eyebrow: 'Integrationer', title: 'Kopplat till tjänsterna du redan använder', items: ['Stripe för kortbetalning', 'Zettle för kassan', 'Gmail för fakturor', 'SIE4 in och ut'] },
  '/sakerhet': { file: 'sakerhet', eyebrow: 'Säkerhet', title: 'Så skyddar vi din bokföring', items: ['Data lagras inom EU', 'Tvåfaktorsinloggning', 'Sparas i sju år', 'Kopia varje natt'] },
  '/lon': { file: 'lon', eyebrow: 'Löneprogram', title: 'Lönekörning steg för steg', items: ['Skattetabeller och arbetsgivaravgift', 'Lönebesked till de anställda', 'AGI-fil till Skatteverket', 'Betalfil till banken'] },
  '/ordlista': { file: 'ordlista', eyebrow: 'Bokföringsordlista', title: 'Bokföringens ord, förklarade enkelt', items: ['Debet och kredit', 'Moms och periodisering', 'K2, K3 och bokslut'] },
  '/bokix-i-korthet': { file: 'bokix-i-korthet', eyebrow: 'Bokix i korthet', title: 'Fakta, pris och funktioner', items: ['För svenska småföretag', 'Komplett, från 129 kr/mån', 'Ingen bindningstid'] },
  '/lagg-till-pa-hemskarmen': { file: 'hemskarmen', eyebrow: 'Bokix på mobilen', title: 'Lägg Bokix på hemskärmen', items: ['iPhone och Android', 'Öppnas som en app', 'Inget att ladda ned'] },
  '/vanliga-fragor': { file: 'vanliga-fragor', eyebrow: 'Vanliga frågor', title: 'Svar på det mesta om Bokix', items: ['Pris och provperiod', 'Bolagsformer', 'Flytta bokföringen hit'] },
  '/verktyg': { file: 'verktyg', eyebrow: 'Gratis verktyg', title: 'Räkna på moms, lön och skatt', items: ['Momskalkylator', 'Lönekalkylator', 'ROT och RUT', 'Utdelning enligt 3:12'] },
  '/verktyg/skanna-kvitto': { file: 'skanna-kvitto', eyebrow: 'Gratis verktyg', title: 'Skanna kvitto', items: ['Datum, belopp och moms', 'Läses av i webbläsaren', 'Gratis, utan konto'] },
  '/verktyg/momskalkylator': { file: 'momskalkylator', eyebrow: 'Gratis verktyg', title: 'Momskalkylator', items: ['Räkna moms framlänges', 'Och baklänges', '25, 12 och 6 procent'] },
  '/verktyg/lonekalkylator': { file: 'lonekalkylator', eyebrow: 'Gratis verktyg', title: 'Vad kostar en anställd?', items: ['Lön efter skatt', 'Arbetsgivaravgift', 'Total kostnad för företaget'] },
  '/verktyg/egenavgifter': { file: 'egenavgifter', eyebrow: 'Gratis verktyg', title: 'Egenavgifter i enskild firma', items: ['Räkna ut egenavgifterna', 'Se vad som blir kvar', 'Efter skatt'] },
  '/verktyg/rot-rut': { file: 'rot-rut', eyebrow: 'Gratis verktyg', title: 'ROT- och RUT-kalkylator', items: ['Räkna ut avdraget', 'Vad kunden betalar', 'Vad som begärs från Skatteverket'] },
  '/verktyg/drojsmalsranta': { file: 'drojsmalsranta', eyebrow: 'Gratis verktyg', title: 'Dröjsmålsränta på en sen faktura', items: ['Referensränta plus 8 procentenheter', 'Räknat per dag', 'Gratis, utan konto'] },
  '/verktyg/utdelning': { file: 'utdelning', eyebrow: 'Gratis verktyg', title: 'Utdelningskalkylator 2026', items: ['Gränsbelopp enligt 3:12', 'Förenklingsregeln', 'Skatt på utdelningen'] },
  '/verktyg/momsdatum': { file: 'momsdatum', eyebrow: 'Gratis verktyg', title: 'När ska jag deklarera moms?', items: ['Momsdatum för 2026', 'Månad, kvartal eller år', 'Påminnelse i kalendern'] },
  '/verktyg/arsredovisning': { file: 'arsredovisning', eyebrow: 'Gratis verktyg', title: 'Sista dag för årsredovisningen', items: ['Räkna ut din deadline', 'Utifrån räkenskapsåret', 'Sju månader efter årets slut'] },
  '/bokforingsprogram-enskild-firma': { file: 'bokforingsprogram-enskild-firma', eyebrow: 'Bokföringsprogram för enskild firma', title: 'Bokföring för enskild firma, utan krångel', items: ['Kvitton läses av från ett foto', 'Momsdeklaration som fil', 'Förslag till NE-bilagan'] },
  '/bokforingsprogram-aktiebolag': { file: 'bokforingsprogram-aktiebolag', eyebrow: 'Bokföringsprogram för aktiebolag', title: 'Från kvitto till bokslut', items: ['Lön med AGI-fil', 'INK2 med SRU-fil', 'Bokslut och utdelning'] },
  '/bokforingsprogram-handelsbolag': { file: 'bokforingsprogram-handelsbolag', eyebrow: 'Bokföringsprogram för handelsbolag', title: 'Bokföring för handelsbolag och KB', items: ['Delägaren och revisorn ingår', 'INK4 som SRU-fil', 'Bokslut per delägare'] },
  '/faktureringsprogram': { file: 'faktureringsprogram', motif: 'faktura', accent: '#38bdf8', eyebrow: 'Faktureringsprogram', title: 'Fakturera och få betalt', items: ['Egen logga på fakturan', 'Kortbetalning via Stripe', 'Bokförs av sig själv'] },
  '/bokforingsprogram-med-lager': { file: 'bokforingsprogram-med-lager', motif: 'lager', accent: '#f0b55a', eyebrow: 'Bokföringsprogram med lager', title: 'Lager och artiklar i bokföringen', items: ['FIFO eller genomsnitt', 'Lägsta värdets princip', 'Påslag och marginal'] },
  '/anlaggningsregister': { file: 'anlaggningsregister', motif: 'anlaggning', accent: '#2dd4bf', eyebrow: 'Anläggningsregister', title: 'Avskrivningar som sköter sig', items: ['Avskrivning varje månad', 'Bokfört värde när som helst', 'Försäljning bokförs rätt'] },
  '/billigt-bokforingsprogram': { file: 'billigt-bokforingsprogram', motif: 'billigt', accent: '#a3e635', eyebrow: 'Billigt bokföringsprogram', title: 'Ett komplett program till lågt pris', items: ['129 kr/mån utan anställda', 'Ingen moms tillkommer', 'Bokslut ingår'] },
  '/bokforingsprogram-nystartat-foretag': { file: 'bokforingsprogram-nystartat-foretag', motif: 'nystartat', accent: '#fb8a6e', eyebrow: 'Bokföringsprogram för nystartade företag', title: 'Bokför rätt från dag ett', items: ['Uppgifterna hämtas åt dig', 'Ingen förkunskap behövs', '30 dagar gratis'] },
  '/alternativ-till-fortnox': { file: 'alternativ-till-fortnox', motif: 'flytt', accent: '#a78bfa', eyebrow: 'Alternativ till Fortnox', title: 'Ett enklare alternativ till Fortnox', items: ['Lön och bokslut', 'Flytta med en SIE4-fil', '30 dagar gratis'] },
  '/alternativ-till-bokio': { file: 'alternativ-till-bokio', motif: 'flytt', accent: '#a78bfa', eyebrow: 'Alternativ till Bokio', title: 'Bokix och Bokio är två olika program', items: ['Lön och bokslut', 'Flytta med en SIE4-fil', '30 dagar gratis'] },
  '/alternativ-till-spiris': { file: 'alternativ-till-spiris', motif: 'flytt', accent: '#a78bfa', eyebrow: 'Alternativ till Spiris', title: 'Ett enklare alternativ till Spiris', items: ['Lön och bokslut', 'Flytta med en SIE4-fil', '30 dagar gratis'] },
  '/bokforingsprogram-ekonomisk-forening': { file: 'bokforingsprogram-ekonomisk-forening', eyebrow: 'Bokföringsprogram för ekonomisk förening', title: 'Bokföring för ekonomisk förening', items: ['Revisorn ingår gratis', 'INK2 med SRU-fil', 'Återbäring till medlemmarna'] },
};

// Filnamnen börjar med bokix- (2026-12-03): Google bildsök väger in filnamnet.
export const ogImageFor = (path) => (OG_PAGES[path] ? `/og/bokix-${OG_PAGES[path].file}.jpg` : null);
