// ── Landningssidor per funktion ────────────────────────────────────────
// Samma upplägg som bolagsformssidorna (orgTypes.js) och samma komponent
// (OrgTypePage.jsx), men för sökningar på en funktion: "faktureringsprogram",
// "bokföringsprogram med lager", "anläggningsregister". Sökningar där Bokix
// har funktionen men sajten saknade en sida.
//
// Bara sådant Bokix faktiskt gör:
//  - Fakturor: offert till faktura, egen logga, ROT/RUT, Stripe-betalning,
//    utländsk valuta, delbetalning, kreditfaktura, skicka från egen Gmail
//    eller SMTP. Påminnelsen öppnas förifylld i användarens eget mejlprogram.
//    Ingen e-faktura via Peppol och ingen återkommande faktura.
//  - Lager (utils/inventory.js): FIFO eller vägt genomsnitt, lägsta värdets
//    princip, bokslutsverifikation mot 1460/4960 m.fl., fakturerade varor
//    dras från lagret. Prissättningsfliken räknar påslag och marginal.
//  - Anläggningsregister (utils/fixedAssets.js): linjär avskrivning per
//    månad, en verifikation per månad, försäljning/utrangering bokförs.

const PRICE = '129 kr/mån utan anställda och 179 kr/mån med anställda. Ingen moms tillkommer.';

// Jämförelsesidorna (2026-11-30): priserna hos andra som de står på deras
// prissidor den dagen. Ändras deras priser ska tabellerna uppdateras, och
// datumet står på sidan. Moms anges inte på deras prissidor.
const PRICES_CHECKED = '30 november 2026';
const ALT_FEATURES = [
  { kicker: 'Bokföring', title: 'Kvittot blir en verifikation', shot: 'mk:bok', body: 'Kvitton läses av från ett foto eller ett mejl. Konto och moms fylls i, och det som är osäkert markeras.', points: ['Kvittoavläsning ingår', 'Debet och kredit när du vill', 'SIE4-export när du vill'] },
  { kicker: 'Fakturor', title: 'Fakturor utan avgift', shot: 'mk:fakNy', body: 'Så många fakturor du vill, med din logga och från din egen e-post. Betalningen bokförs mot fakturan.', points: ['Offerter som blir fakturor', 'ROT och RUT', 'Påminnelser och kreditfakturor'] },
  { kicker: 'Lön', title: 'Lön till ett fast pris', shot: 'mk:lonKorning', body: 'Team kostar 179 kr/mån oavsett hur många anställda du har. Lönebesked, AGI-fil och betalfil ingår.', points: ['Ingen avgift per lönebesked', 'Semester per anställd', 'Lönen bokförs direkt'] },
  { kicker: 'Bokslut', title: 'Bokslut och årsredovisning ingår', shot: 'mk:arsred', body: 'NE-bilaga eller INK2 och årsredovisning enligt K2 tas fram ur bokföringen, utan något extra att köpa.', points: ['Ingår i alla planer', 'Det som behöver kontrolleras markeras', 'Räkenskapsåret låses'] },
];
const altReasons = (name, better) => [
  { title: 'Bokix passar dig som', body: 'Har ett litet företag och vill ha bokföring, fakturor, moms, lön och bokslut till ett fast pris, utan tillägg.' },
  { title: `${name} passar bättre om`, body: better },
  { title: 'Byt vid årsskiftet', body: 'Enklast när ett räkenskapsår börjar. Exportera en SIE4-fil och läs in den i Bokix. Prova 30 dagar gratis först.' },
];

export const FEATURE_PAGES = [
  {
    slug: 'fakturering',
    video: { title: 'Så fungerar faktureringen i Bokix', description: 'En faktura skickas från din egen Gmail, kunden betalar med kort och fakturan bokförs som betald.' },
    linkLabel: 'Fakturering',
    ctaTitle: 'Skicka din första faktura i dag',
    path: '/faktureringsprogram',
    short: 'Fakturering',
    seoTitle: 'Faktureringsprogram för småföretag, från 129 kr/mån | Bokix',
    seoDescription: 'Bokix är ett faktureringsprogram med bokföringen inbyggd. Fakturor med egen logga, ROT och RUT och påminnelser. Bokförs av sig själv. 30 dagar gratis.',
    eyebrow: 'Faktureringsprogram',
    title: 'Faktureringsprogram som bokför åt dig',
    lead: 'Skicka fakturan från din egen mejl. När den betalas bokförs den av sig själv.',
    highlights: ['Egen logga på fakturan', 'Påminnelser och kreditfakturor', 'Skickas från din Gmail', 'Bokförs av sig själv'],
    factsTitle: 'Bra att veta om fakturor',
    factsLead: 'Det som gäller för alla fakturor, oavsett program.',
    includedTitle: 'Det här ingår i faktureringen',
    included: [
      'Fakturor och offerter med din logga, där en godkänd offert blir en faktura med ett klick.',
      'Skicka från din egen Gmail eller annan e-post, så kunden ser ditt företags adress som avsändare.',
      'Betalning till ditt bankgiro med OCR-nummer, och kortbetalning via Stripe om du vill.',
      'ROT- och RUT-avdrag på fakturan, med underlag för begäran till Skatteverket.',
      'Fakturor i utländsk valuta och med omvänd moms vid försäljning till andra länder.',
      'Delbetalningar, kreditfakturor och påminnelser när en faktura inte betalats i tid.',
      'Leverantörsfakturor på samma ställe, så att du ser både det du ska få in och det du ska betala.',
    ],
    steps: [
      { title: 'Lägg upp kunden', body: 'Namn, adress och e-post, en gång. Har du kunderna i ett annat program kan du importera dem som en lista.' },
      { title: 'Skapa och skicka fakturan', body: 'Välj artiklar eller skriv fritt. Fakturan skickas som PDF från din egen mejladress.' },
      { title: 'Registrera betalningen', body: 'När pengarna kommer bokförs betalningen mot fakturan. Med Stripe sker det av sig själv.' },
    ],
    facts: [
      { title: 'Det här ska stå på en faktura', body: 'Datum, ett löpnummer, ditt momsregistreringsnummer, båda parternas namn och adress, vad som sålts, när, och momsen per momssats. Bokix lägger in uppgifterna åt dig.' },
      { title: 'Dröjsmålsränta när kunden betalar sent', body: 'Har ni inte avtalat något annat får du ta ut dröjsmålsränta: referensräntan plus åtta procentenheter. Räkna på det i dröjsmålsräntekalkylatorn.' },
      { title: 'Fakturan är en verifikation', body: 'Kundfakturan är underlaget för försäljningen i bokföringen och ska sparas i sju år. I Bokix sparas den med verifikationen.' },
    ],
    faq: [
      { q: 'Är Bokix ett faktureringsprogram eller ett bokföringsprogram?', a: 'Båda. Faktureringen är en del av bokföringsprogrammet, så varje faktura och betalning bokförs utan att du behöver föra över något.' },
      { q: 'Kan kunden betala fakturan med kort?', a: 'Ja, om du kopplar Stripe. Då får fakturan en betalknapp, och betalningen bokförs när den kommer in. Stripes avgift och utbetalningen till banken hämtas in och bokförs med ett klick.' },
      { q: 'Kan jag skicka fakturor från min egen e-postadress?', a: 'Ja. Koppla din Gmail eller en annan e-post via SMTP under Inställningar, så skickas fakturan från din adress.' },
      { q: 'Kan Bokix skicka e-faktura via Peppol?', a: 'Inte än. Fakturorna skickas som PDF via e-post. Ska du fakturera en myndighet som kräver e-faktura behövs en annan lösning för just de fakturorna.' },
      { q: 'Vad kostar faktureringen?', a: PRICE + ' Inga avgifter per faktura. De första 30 dagarna är gratis.' },
    ],
    related: [
      { label: 'Så bokför du Stripe', to: '/blogg/bokfora-stripe' },
      { label: 'Skicka fakturor från din egen Gmail', to: '/nyheter/skicka-fakturor-fran-din-egen-gmail' },
      { label: 'Videoguide: skapa en faktura', to: '/guider/skapa-faktura' },
      { label: 'Dröjsmålsräntekalkylator', to: '/verktyg/drojsmalsranta' },
    ],
    // Produktsidan (2026-11-07): riktiga bilder ur appen, se productKit.jsx.
    product: {
      h1Tail: 'Bokix fakturering',
      invoiceDemo: { title: 'Så gör du en faktura', lead: 'Fyll i kund och rader. PDF:en byggs medan du skriver och skickas från din e-post.', points: ['ROT- och RUT-avdrag', 'Utländsk valuta och omvänd moms', 'Sex mallar med din logga', 'Skickas från din Gmail eller egen adress', 'Kontantfaktura'] },
      lead: 'Med din logga, från din egen e-post. När kunden betalar bokförs betalningen mot fakturan.',
      jump: true,
      featuresLayout: 'banner',
      reasonsTitle: 'Därför fakturerar du i Bokix',
      reasons: [
        { title: 'Från din egen e-post', body: 'Koppla Gmail eller en annan e-post, så kommer fakturan från ditt företags adress.' },
        { title: 'Koll på vad som är obetalt', body: 'Du ser direkt vilka fakturor som är obetalda och förfallna, och skickar en påminnelse när det behövs.' },
        { title: 'Inget att föra över', body: 'Fakturering och bokföring är samma program. Varje faktura och betalning bokförs direkt.' },
      ],
      featuresTitle: 'Från offert till betald faktura',
      features: [
        { id: 'uppfoljning', kicker: 'Uppföljning', title: 'Koll på vad som är betalt', shot: 'mk:fak', body: 'Se på en gång vad som är obetalt, förfallet och betalt. När pengarna syns på kontoutdraget bokförs betalningen mot fakturan.', points: ['Påminnelse när fakturan har förfallit', 'Delbetalningar och kreditfakturor', 'Tillägg: kortbetalning via Stripe'] },
        { id: 'offerter', kicker: 'Offerter', title: 'Offerten blir en faktura', shot: 'mk:off', body: 'Skicka en offert med samma utseende som fakturan. När kunden säger ja skapar du fakturan från offerten.', points: ['Samma rader och priser följer med', 'Status: skickad, accepterad eller utgången', 'Samma mall och logga som fakturan'] },
        { id: 'kunder', kicker: 'Kunder', title: 'Kunderna på ett ställe', shot: 'mk:kunder', body: 'Kontaktuppgifter, adress och betalvillkor per kund, så att fakturan fylls i av sig själv.', points: ['Importera kunderna som en lista', 'Kontaktperson och referens', 'Alla fakturor per kund'] },
        { id: 'leverantorer', kicker: 'Leverantörer', title: 'Leverantörsfakturor att betala', shot: 'mk:lev', body: 'Se vad som ska betalas och när. Gör en betalfil till banken för flera fakturor på en gång.', points: ['Förfallopåminnelse', 'Betalfil till banken', 'Betalningen bokförs när den syns på kontoutdraget'] },
      ],
      compare: {
        title: 'Word, en faktureringstjänst eller Bokix',
        lead: 'Det som skiljer är vad som händer efter att fakturan är skickad.',
        cols: ['I Word eller Excel', 'Separat faktureringstjänst', 'Med Bokix'],
        rows: [
          ['Bokföringen', 'Förs över för hand', 'Exporteras till bokföringen', 'Bokförs direkt'],
          ['Betalningar', 'Stäms av mot banken för hand', 'Beror på tjänsten', 'Bokförs mot fakturan'],
          ['Offerter', 'Skrivs för sig', 'Beror på tjänsten', 'Blir en faktura när kunden säger ja'],
          ['Påminnelser', 'Skrivs för hand', 'Ja', 'Ja'],
          ['Moms och bokslut', 'I ett annat program', 'I ett annat program', 'I samma program'],
        ],
      },
      price: { amount: '129 kr', unit: '/mån', text: 'Fakturering och bokföring i samma pris, utan avgift per faktura. 179 kr/mån med anställda. Ingen moms tillkommer. 30 dagar gratis.' },
    },
  },
  {
    slug: 'lager',
    video: { title: 'Så fungerar lagret i Bokix', description: 'Varor läggs i lager, lagervärdet räknas fram med FIFO och en såld vara dras från lagret.' },
    linkLabel: 'Lager och artiklar',
    ctaTitle: 'Håll koll på lagret i samma program som bokföringen',
    path: '/bokforingsprogram-med-lager',
    short: 'Lager och artiklar',
    seoTitle: 'Bokföringsprogram med lager och artiklar | Bokix',
    seoDescription: 'Bokix har artikelregister, lagersaldo och lagervärdering med FIFO eller genomsnitt inbyggt i bokföringen. Bokslutet för lagret görs åt dig. 30 dagar gratis.',
    eyebrow: 'Bokföringsprogram med lager',
    title: 'Bokföringsprogram med lager',
    lead: 'Se vad du har i lager och vad det är värt. Bokslutet för lagret görs åt dig.',
    highlights: ['Artikelregister', 'FIFO eller genomsnitt', 'Lägsta värdets princip', 'Påslag och marginal'],
    factsTitle: 'Bra att veta om lager i bokföringen',
    factsLead: 'Det som gäller för varulager i ett litet företag.',
    includedTitle: 'Det här ingår för lager och artiklar',
    included: [
      'Artikelregister med försäljningspris, inköpspris, enhet, moms och streckkod.',
      'Lagersaldo per artikel med inleveranser, uttag och inventering.',
      'Fakturerade varor dras från lagret av sig själva, och en ändrad eller borttagen faktura ger rätt saldo direkt.',
      'Lagervärdering med först in, först ut (FIFO) eller vägt genomsnitt, och lägsta värdets princip.',
      'Verifikationen vid bokslutet justerar lagerkontot och lagerförändringen åt dig.',
      'Prissättning: påslag och marginal per artikel, prisförslag mot din målmarginal och vad en rabatt gör med marginalen.',
    ],
    steps: [
      { title: 'Slå på artiklar och lager', body: 'Lager är avstängt tills du behöver det. Slå på det under Inställningar så dyker Artiklar upp i menyn.' },
      { title: 'Lägg in artiklarna och ingående saldo', body: 'Lägg in dem en och en eller importera en lista. Ange vad du har i lager och vad varorna kostade.' },
      { title: 'Inventera vid bokslutet', body: 'Räkna lagret, för in antalet och låt Bokix räkna fram värdet och bokföra lagerförändringen.' },
    ],
    facts: [
      { title: 'Lägsta värdets princip', body: 'Lagret får inte tas upp till mer än det lägsta av vad varorna kostade och vad de kan säljas för. Varor som tappat i värde skrivs ned.' },
      { title: 'Lagret påverkar resultatet', body: 'Det du köpt in men inte sålt är en tillgång, inte en kostnad. Ändringen av lagrets värde under året bokförs som en lagerförändring vid bokslutet.' },
      { title: 'Inventera vid årets slut', body: 'Lagret ska räknas vid räkenskapsårets slut, och inventeringen sparas med bokföringen som underlag för lagervärdet.' },
    ],
    faq: [
      { q: 'Vilka lagervärderingsmetoder har Bokix?', a: 'Först in, först ut (FIFO) och vägt genomsnittligt anskaffningsvärde. Lägsta värdets princip tillämpas per artikel.' },
      { q: 'Dras sålda varor från lagret automatiskt?', a: 'Ja, varor på dina fakturor dras från lagret. Ändrar eller tar du bort en faktura räknas saldot om direkt.' },
      { q: 'Kan jag se marginalen på mina varor?', a: 'Ja. Fliken Prissättning visar påslag och marginal per artikel, markerar artiklar som säljs under din målmarginal och föreslår ett nytt pris.' },
      { q: 'Ingår lagret i alla planer?', a: 'Nej. Lager ingår i Handel, 349 kr/mån, som också har order och inköp. Anmäl intresse på prissidan så hör vi av oss när du kan välja den. Artikelregistret för fakturor och offerter finns i alla planer. Började du använda Bokix före den 28 november 2026 behåller du lagret i din plan.' },
    ],
    related: [
      { label: 'Videoguide: lägg upp en artikel', to: '/guider/ny-artikel' },
      { label: 'Bokslut för småföretag: checklista', to: '/blogg/bokslut-checklista' },
      { label: 'Kassaförsäljning och dagsavslut med Zettle', to: '/nyheter/kassaforsaljning-och-dagsavslut-med-zettle' },
    ],
    // Produktsidan (2026-11-07): riktiga bilder ur appen, se productKit.jsx.
    product: {
      h1Tail: 'Bokix lager',
      lead: 'Från offert till levererad vara. Saldot och lagervärdet stämmer hela vägen, och vid bokslutet bokförs lagret åt dig.',
      jump: true,
      featuresLayout: 'numbered',
      featuresTitle: 'Från artikel till såld vara',
      features: [
        { id: 'artiklar', kicker: 'Artiklar', title: 'Lägg in artiklarna', shot: 'mk:artiklar', body: 'Varor och tjänster med pris, inköpspris, enhet och moms. Importera en lista om du har många.', points: ['Streckkod (EAN) per artikel', 'Importera och exportera som lista', 'Välj artiklar på offert och faktura'] },
        { id: 'order', kicker: 'Order', title: 'Offerten blir en order', shot: 'mk:order', body: 'När kunden säger ja blir offerten en order. Du ser vad som ska levereras, vad som är levererat och vad som är fakturerat.', points: ['Delleverans och restorder', 'Orderbekräftelse och följesedel som PDF', 'Faktura från ordern med ett klick'] },
        { id: 'lager', kicker: 'Lager', title: 'Lagret dras när du säljer', shot: 'mk:lager', body: 'Fakturerade varor dras från lagret. Ändras en faktura räknas saldot om direkt, och varor under beställningspunkten markeras.', points: ['FIFO eller vägt genomsnitt', 'Inventeringslista att skriva ut', 'Lagret bokförs vid bokslutet'] },
        { id: 'prissattning', kicker: 'Prissättning', title: 'Sätt rätt pris', shot: 'mk:prissattning', body: 'Sätt en målmarginal, så ser du vilka varor som når den och vilka som borde kosta mer.', points: ['Marginal och påslag per artikel', 'Förslag på pris mot ditt mål', 'Vad en rabatt gör med marginalen'] },
      ],
      reasonsTitle: 'Därför sköter du lagret i Bokix',
      reasons: [
        { title: 'Lagervärdet räknas åt dig', body: 'Först in, först ut (FIFO) eller vägt genomsnitt, med lägsta värdets princip per artikel.' },
        { title: 'Sålda varor dras av sig själva', body: 'Varor på fakturorna dras från lagret. Ändras en faktura räknas saldot om direkt.' },
        { title: 'Bokslutet för lagret', body: 'Bokix räknar fram lagerförändringen och bokför den mot lagerkontot när året är slut.' },
      ],
      compare: {
        title: 'Excel, ett lagersystem eller Bokix',
        lead: 'För ett litet företag med varor räcker ofta ett lager i bokföringsprogrammet.',
        cols: ['I Excel', 'Separat lagersystem', 'Med Bokix'],
        rows: [
          ['Lagervärde', 'Räknas för hand', 'Ja', 'FIFO eller genomsnitt'],
          ['Sålda varor', 'Dras för hand', 'Ja, om det är kopplat', 'Dras från fakturorna'],
          ['Bokslutet för lagret', 'Räknas och bokförs för hand', 'Förs över till bokföringen', 'Bokförs åt dig'],
          ['Marginal per vara', 'Egna formler', 'Ibland', 'Ja, mot ditt mål'],
          ['Kostnad', 'Inget program, men mycket tid', 'Eget abonnemang', 'Ingår i Handel, 349 kr/mån'],
        ],
      },
      // Lager ingår bara i Handel sedan 2026-11-28.
      heroNote: 'Order och lager ingår i Handel, 349 kr/mån. Artikelregistret finns i alla planer.',
      price: { only: ['trade'], amount: '349 kr', unit: '/mån', text: 'Lager, order och inköp ingår i Handel, som kommer snart. Artikelregistret för fakturor och offerter finns i alla planer från 129 kr/mån. Ingen moms tillkommer.' },
    },
  },
  {
    slug: 'anlaggningsregister',
    video: { title: 'Så fungerar anläggningsregistret i Bokix', description: 'En dator för 24 000 kr skrivs av varje månad, och avskrivningen bokförs av sig själv.' },
    linkLabel: 'Anläggningsregister',
    ctaTitle: 'Låt avskrivningarna sköta sig själva',
    path: '/anlaggningsregister',
    short: 'Anläggningsregister',
    seoTitle: 'Anläggningsregister och avskrivningar | Bokix',
    seoDescription: 'Bokix har ett anläggningsregister inbyggt i bokföringen. Avskrivningarna räknas och bokförs varje månad, och försäljning bokförs rätt. 30 dagar gratis.',
    eyebrow: 'Anläggningsregister',
    title: 'Anläggningsregister med avskrivningar',
    lead: 'Lägg in tillgången en gång. Avskrivningen räknas och bokförs varje månad.',
    highlights: ['Avskrivning varje månad', 'Färdiga kategorier och konton', 'Bokfört värde när som helst', 'Försäljning bokförs rätt'],
    factsTitle: 'Bra att veta om inventarier',
    factsLead: 'Det som avgör om ett inköp ska skrivas av eller dras direkt.',
    includedTitle: 'Det här ingår i anläggningsregistret',
    included: [
      'Färdiga kategorier, som datorer, inventarier, bilar, maskiner och byggnader, med rätt konton och en föreslagen avskrivningstid.',
      'Linjär avskrivning per månad från den månad tillgången togs i bruk, ned till ett restvärde om du har ett.',
      'Alla månadens avskrivningar bokförs i en verifikation, och låsta år lämnas orörda.',
      'Bokfört värde och avskrivningsplan för varje tillgång.',
      'Försäljning eller utrangering bokförs med vinst eller förlust mot rätt konton.',
      'Bokix hittar inköp som bokförts på tillgångskonton men saknas i registret, så att inget glöms.',
    ],
    steps: [
      { title: 'Lägg in tillgången', body: 'Slå på Anläggningstillgångar under Inställningar. Välj kategori, ange vad tillgången kostade och när den togs i bruk. Avskrivningstiden föreslås.' },
      { title: 'Bokför avskrivningarna', body: 'Varje månad visar Bokix vad som ska skrivas av, och du bokför alla med ett klick.' },
      { title: 'Sälj eller utrangera', body: 'När tillgången säljs eller slängs bokförs det rätt, med vinst eller förlust.' },
    ],
    facts: [
      { title: 'Billiga inköp dras direkt', body: 'Inventarier av mindre värde, under ett halvt prisbasbelopp, och sådant som håller kortare än tre år får dras av direkt som en kostnad.' },
      { title: 'Dyrare inventarier skrivs av', body: 'En dator, bil eller maskin som håller i flera år kostnadsförs med en del per år genom avskrivningar.' },
      { title: 'Avskrivningen påverkar resultatet', body: 'Avskrivningen är en kostnad i resultaträkningen, och tillgången står kvar i balansräkningen till sitt bokförda värde.' },
    ],
    faq: [
      { q: 'Vilken avskrivningsmetod använder Bokix?', a: 'Linjär avskrivning per månad: lika mycket varje månad under avskrivningstiden. Du väljer själv tiden och om tillgången har ett restvärde.' },
      { q: 'Kan jag lägga in tillgångar jag redan bokfört?', a: 'Ja. Bokix visar inköp på tillgångskontona som saknas i registret, och du lägger in dem därifrån.' },
      { q: 'Vad händer när jag säljer en inventarie?', a: 'Du anger datum och vad du fick betalt. Bokix bokför försäljningen, tar bort tillgången och de samlade avskrivningarna och bokför vinsten eller förlusten.' },
      { q: 'Kostar anläggningsregistret extra?', a: PRICE + ' Anläggningsregistret ingår.' },
    ],
    related: [
      { label: 'Bokslut för småföretag: checklista', to: '/blogg/bokslut-checklista' },
      { label: 'Bokföringsordlista', to: '/ordlista' },
    ],
    // Produktsidan (2026-11-30), samma upplägg som områdessidorna.
    product: {
      h1Tail: 'Bokix anläggningsregister',
      lead: 'Lägg in tillgången en gång. Avskrivningen räknas och bokförs varje månad.',
      heroTabs: [
        { label: 'Registret', shot: 'mk:anl', caption: 'Tillgångarna med avskrivning per månad och bokfört värde.' },
      ],
      reasonsTitle: 'Bra att veta om inventarier',
      reasons: [
        { title: 'Billiga inköp dras direkt', body: 'Inventarier under ett halvt prisbasbelopp, och sådant som håller kortare än tre år, får dras av direkt som en kostnad.' },
        { title: 'Dyrare inventarier skrivs av', body: 'En dator, bil eller maskin som håller i flera år kostnadsförs med en del i taget genom avskrivningar.' },
        { title: 'Inget glöms', body: 'Bokix hittar inköp på tillgångskonton som saknas i registret, så att du kan lägga in dem.' },
      ],
      featuresTitle: 'Så fungerar det',
      features: [
        { kicker: 'Avskrivningar', title: 'Bokförs i en verifikation', shot: 'mk:anlVer', body: 'Varje månad visar Bokix vad som ska skrivas av, och alla avskrivningar bokförs med ett klick i en verifikation.', points: ['Linjär avskrivning från första månaden', 'Rätt konton per kategori', 'Låsta år lämnas orörda'] },
      ],
      price: { plan: 'solo', noBadge: true },
    },
  },

  // ── Sökningar på "bokföringsprogram" + pris, dator och läge ──────────
  {
    slug: 'billigt',
    video: { title: 'Det här ingår i Bokix för 179 kr i månaden', description: 'Med anställda kostar Bokix 179 kr i månaden, och fakturor, lön, moms, bokslut och support ingår.' },
    path: '/billigt-bokforingsprogram',
    short: 'Billigt bokföringsprogram',
    linkLabel: 'Pris och vad som ingår',
    ctaTitle: 'Prova Bokix gratis i 30 dagar',
    seoTitle: 'Billigt bokföringsprogram: komplett från 129 kr/mån | Bokix',
    seoDescription: 'Bokix är ett prisvärt och komplett bokföringsprogram: fakturor, kvitton, moms, bokslut och årsredovisning från 129 kr/mån, lön från 179 kr/mån. 30 dagar gratis.',
    eyebrow: 'Billigt bokföringsprogram',
    title: 'Billigt bokföringsprogram som är komplett',
    lead: '129 kr i månaden, 179 kr med anställda. Bokslut och årsredovisning ingår.',
    highlights: ['129 kr/mån utan anställda', 'Ingen moms tillkommer', 'Bokslut och årsredovisning ingår', 'Ingen bindningstid'],
    factsTitle: 'Så jämför du priset på bokföringsprogram',
    factsLead: 'Månadspriset säger inte allt. Räkna på det du faktiskt kommer att använda under ett år.',
    includedTitle: 'Det här ingår i priset',
    included: [
      'Löpande bokföring med BAS-kontoplanen, huvudbok och rapporter.',
      'Kvitton som läses av från ett foto och fakturor med egen logga, utan avgift per faktura.',
      'Lön med skattetabeller, AGI-fil och lönebesked (179 kr/mån med anställda).',
      'Momsdeklaration som fil, bokslut, NE-bilaga eller INK2 och årsredovisning enligt K2.',
      'Anläggningsregister och projekt när du behöver dem. Order och lager ingår i Handel.',
      'Support via e-post, och bokföringen sparas i sju år.',
    ],
    steps: [
      { title: 'Prova gratis i 30 dagar', body: 'Allt i Bokix är öppet under provperioden, så du hinner prova det du behöver.' },
      { title: 'Välj månad eller år', body: '129 eller 179 kr/mån på månadsplanen. Med årsplan 109 respektive 149 kr/mån.' },
      { title: 'Säg upp när du vill', body: 'Månadsplanen har ingen bindningstid. Bokföringen kan alltid laddas ned som SIE4-fil.' },
    ],
    facts: [
      { title: 'Räkna med tilläggen', body: 'Många program har ett lågt grundpris och tar extra för lön, bokslut, fler användare eller per faktura. Lägg ihop det du behöver under ett helt år.' },
      { title: 'Kolla om moms tillkommer', body: 'Bokix är inte momsregistrerat, så 129 kr är slutpriset. Hos andra kan priset stå utan moms.' },
      { title: 'Bokslutet är dyrast att missa', body: 'Ett program utan bokslut och deklaration kan bli dyrt den dag du behöver köpa hjälp med det. I Bokix ingår det.' },
    ],
    faq: [
      { q: 'Är Bokix gratis?', a: 'De första 30 dagarna är gratis. Därefter kostar Bokix 129 kr/mån utan anställda och 179 kr/mån med anställda.' },
      { q: 'Tillkommer moms på priset?', a: 'Nej. Bokix är inte momsregistrerat, så priset är slutbeloppet.' },
      { q: 'Finns det någon bindningstid?', a: 'Inte på månadsplanen. Årsplanen, som är billigare per månad, gäller i minst tre månader.' },
      { q: 'Kostar lön eller bokslut extra?', a: 'Nej. Med anställda kostar Bokix 179 kr/mån, och då ingår lönen. Bokslut, deklarationsunderlag och årsredovisning ingår alltid.' },
      { q: 'Kostar varje faktura något?', a: 'Nej. Du skickar så många kund- och leverantörsfakturor du vill utan avgift per faktura.' },
      { q: 'Vad är Handel?', a: 'En plan för dig som säljer varor, med order, lager och inköp, för 349 kr/mån. Anmäl intresse på prissidan så hör vi av oss när du kan välja den.' },
    ],
    related: [
      { label: 'Alla priser', to: '/priser' },
      { label: 'Så väljer du bokföringsprogram', to: '/blogg/valja-bokforingsprogram' },
      { label: 'Byt bokföringsprogram och ta med bokföringen', to: '/byt-bokforingsprogram' },
    ],
    // Omgjord 2026-11-30: priserna först, vad som ingår och vad det blir på ett år.
    product: {
      h1Tail: 'Komplett bokföring för 129 kr.',
      lead: 'Fakturor, kvitton, moms, bokslut och årsredovisning ingår. Ingen moms tillkommer och ingen avgift per faktura.',
      plansFirst: true,
      featuresLayout: 'cards',
      featuresTitle: 'Det här får du för pengarna',
      features: [
        { kicker: 'Bokföring', title: 'Bokföringen', shot: 'mk:bok', body: 'Kvitton läses av från ett foto och blir verifikationer med konto och moms.', points: ['100 kvittoavläsningar i månaden i Solo', 'BAS-kontoplanen, huvudbok och rapporter', 'Bokföringen sparas i sju år'] },
        { kicker: 'Fakturor', title: 'Fakturor utan avgift', shot: 'mk:fakNy', body: 'Så många kund- och leverantörsfakturor du vill, med din logga och från din e-post.', points: ['Offerter som blir fakturor', 'ROT och RUT på fakturan', 'Påminnelser och kreditfakturor'] },
        { kicker: 'Moms', title: 'Momsdeklarationen', shot: 'mk:moms', body: 'Rutorna fylls i ur bokföringen, och du laddar upp filen hos Skatteverket.', points: ['Per år, kvartal eller månad', 'Kontroll innan du lämnar in', 'Momsen bokförs mot skattekontot'] },
        { kicker: 'Bokslut', title: 'Bokslut och årsredovisning', shot: 'mk:arsred', body: 'Vid årets slut tar Bokix fram bokslut, deklaration och årsredovisning ur bokföringen.', points: ['NE-bilaga eller INK2', 'Årsredovisning enligt K2', 'Inget extra att köpa'] },
      ],
      reasonsTitle: 'Vad det blir på ett år',
      reasons: [
        { title: 'Solo: 1 308 kr om året', body: '109 kr/mån med årsplan, eller 129 kr/mån utan bindningstid. Allt utom lön.' },
        { title: 'Team: 1 788 kr om året', body: '149 kr/mån med årsplan, eller 179 kr/mån. Lön ingår, oavsett hur många anställda.' },
        { title: 'Inget som tillkommer', body: 'Ingen moms, ingen avgift per faktura och ingen startavgift. Bokslutet ingår.' },
      ],
      compare: {
        title: 'Vad ingår i priset?',
        lead: 'Månadspriset säger inte allt. Så här brukar det se ut, och så här är det i Bokix.',
        cols: ['Gratisprogram', 'Program med tillägg', 'Bokix'],
        rows: [
          ['Pris', 'Gratis, ofta med gränser', 'Lågt grundpris, sedan tillägg', '129 kr/mån, 179 kr med lön'],
          ['Fakturor', 'Ofta ett tak per månad', 'Ibland avgift per faktura', 'Obegränsat, ingen avgift'],
          ['Kvittoavläsning', 'Sällan med', 'Ofta ett tillägg', 'Ingår'],
          ['Bokslut och årsredovisning', 'Sällan med', 'Ofta ett tillägg', 'Ingår, K2'],
          ['Lön', 'Sällan med', 'Ofta avgift per anställd', '179 kr/mån, oavsett antal'],
          ['Moms på priset', 'Ingen', 'Ofta 25 % ovanpå', 'Ingen moms tillkommer'],
        ],
      },
      price: { plan: 'solo' },
    },
  },
  {
    slug: 'nystartat',
    video: { title: 'Så kommer ett nytt företag igång i Bokix', description: 'Organisationsnumret skrivs in, företagets uppgifter hämtas och bokföringen kan börja samma dag.' },
    path: '/bokforingsprogram-nystartat-foretag',
    short: 'Nystartat företag',
    linkLabel: 'För nystartade företag',
    ctaTitle: 'Starta bokföringen samma dag som företaget',
    seoTitle: 'Bokföringsprogram för nystartade företag | Bokix',
    seoDescription: 'Bokix är ett enkelt bokföringsprogram för dig som just startat företag. Uppgifterna hämtas från organisationsnumret och inget kräver förkunskaper.',
    eyebrow: 'Bokföringsprogram för nystartade företag',
    title: 'Bokföringsprogram för nya företag',
    lead: 'Skriv in organisationsnumret, så är du igång på några minuter.',
    highlights: ['Uppgifterna hämtas åt dig', 'Ingen förkunskap behövs', 'Det osäkra hamnar i Att granska', '30 dagar gratis'],
    factsTitle: 'Bra att veta när du startar företag',
    factsLead: 'Det första året är det mesta nytt. Det här är bra att ha koll på från början.',
    includedTitle: 'Det här hjälper dig i början',
    included: [
      'Företagets namn, adress och bolagsform hämtas från organisationsnumret.',
      'Räkenskapsår och momsperiod föreslås, och kan ändras om du valt något annat hos Skatteverket.',
      'Ett enkelt läge där du väljer vad som hänt, till exempel ett köp eller en försäljning, i stället för konton.',
      'Kvitton läses av från ett foto, och det Bokix inte är säker på hamnar i Att granska i stället för att gissas.',
      'En Att göra-lista som visar när moms och deklarationer ska lämnas in.',
      'Videoguider för det vanligaste: kund, faktura, kvitto, moms och lön.',
    ],
    steps: [
      { title: 'Skapa kontot med organisationsnumret', body: 'Bokix hämtar uppgifterna och föreslår räkenskapsår och momsperiod.' },
      { title: 'Bokför det du redan gjort', body: 'Lägg in startkapitalet och de första kvittona. Bokix visar vad som ska bokföras och hur.' },
      { title: 'Skicka din första faktura', body: 'Med din logga och från din egen mejladress. Betalningen bokförs när den kommer in.' },
    ],
    facts: [
      { title: 'Bokföringen börjar direkt', body: 'Alla företag är bokföringsskyldiga från start. Spara kvitton och fakturor redan från de första inköpen.' },
      { title: 'Första räkenskapsåret kan vara längre', body: 'Det första räkenskapsåret får vara kortare eller längre än tolv månader, som längst 18 månader.' },
      { title: 'F-skatt och moms', body: 'F-skatt och momsregistrering ansöker du om hos Skatteverket, enklast via verksamt.se. Vilken momsperiod du får styr hur ofta du deklarerar.' },
    ],
    faq: [
      { q: 'Behöver jag kunna bokföring för att använda Bokix?', a: 'Nej. I det enkla läget väljer du vad som hänt, och Bokix väljer konton och moms. Det som är osäkert hamnar i Att granska.' },
      { q: 'När ska jag börja bokföra?', a: 'Från första affärshändelsen, till exempel när du sätter in startkapitalet eller gör det första inköpet.' },
      { q: 'Vilka bolagsformer fungerar?', a: 'Enskild firma, aktiebolag, handelsbolag, kommanditbolag, ekonomisk förening och ideell förening.' },
      { q: 'Vad kostar Bokix?', a: PRICE + ' De första 30 dagarna är gratis.' },
    ],
    related: [
      { label: 'Bokföringsprogram för enskild firma', to: '/bokforingsprogram-enskild-firma' },
      { label: 'Bokföringsprogram för aktiebolag', to: '/bokforingsprogram-aktiebolag' },
      { label: 'Videoguider', to: '/guider' },
    ],
    // Produktsidan (2026-11-07): riktiga bilder ur appen, se productKit.jsx.
    product: {
      h1Tail: 'Bokix för nya företag',
      lead: 'Organisationsnumret fyller i företaget. Du väljer vad som hänt, Bokix väljer konton och moms.',
      heroTabs: [
        { label: 'Översikt', shot: 'mk:start', caption: 'Startsidan: resultat, pengar på banken och det som ska göras härnäst.' },
      ],
      jump: true,
      reasonsTitle: 'Därför passar Bokix när du är ny',
      reasons: [
        { title: 'Företaget hämtas åt dig', body: 'Namn, adress och bolagsform hämtas från organisationsnumret. Räkenskapsår och momsperiod föreslås.' },
        { title: 'Du väljer vad som hänt', body: 'Ett köp, en försäljning eller pengar du satt in. Bokix väljer konton och moms.' },
        { title: 'Det osäkra gissas inte', body: 'Det Bokix inte är säker på hamnar i Att granska, så att du kan titta på det i stället för att det blir fel.' },
      ],
      featuresTitle: 'Det här gör du i Bokix',
      features: [
        { kicker: 'Kvitton', title: 'Fota kvittot, resten fylls i', shot: 'mk:underlag', body: 'Datum, belopp och moms läses av från fotot. Spara kvittona från första inköpet, så är allt på plats.', points: ['Flera momssatser på samma kvitto', 'Foto, PDF eller en hel mapp på en gång', 'Kvittot sparas med verifikationen i sju år'] },
        { kicker: 'Fakturering', title: 'Din första faktura', shot: 'mk:fakNy', body: 'Välj kund och skriv vad du sålt. Moms och förfallodag räknas ut, och fakturan skickas från din egen e-post.', points: ['Din logga på fakturan', 'Bankgiro och OCR-nummer', 'Betalningen bokförs när den kommer in'] },
        { kicker: 'Att göra', title: 'Datumen du inte får missa', shot: 'mk:attgora', body: 'Under Skatt och bokslut ser du vad som ska lämnas in härnäst och hur många dagar du har kvar.', points: ['Moms, arbetsgivardeklaration och bokslut', 'Dagar kvar till varje datum', 'Ett klick till rätt steg'] },
        { kicker: 'Moms', title: 'Momsdeklarationen räknas fram', shot: 'mk:moms', body: 'Rutorna fylls i ur bokföringen. Du kontrollerar, granskar och bokför, och laddar ner filen till Skatteverket.', points: ['Per månad, kvartal eller år', 'Kontroll av perioden innan du lämnar in', 'Momsen bokförs mot skattekontot'] },
      ],
      compare: {
        title: 'Själv, med byrå eller med Bokix',
        lead: 'Många nya företag börjar i Excel och byter när det blir för mycket. Det är enklare att börja rätt.',
        cols: ['I Excel', 'Med redovisningsbyrå', 'Med Bokix'],
        rows: [
          ['Kostnad', 'Inget program, men mycket tid', 'Arvode per timme eller månad', '129 kr/mån, 30 dagar gratis'],
          ['Förkunskaper', 'Du behöver kunna konton', 'Inga', 'Inga, du väljer vad som hänt'],
          ['Moms och deklaration', 'Du räknar själv', 'Byrån gör det', 'Räknas fram, du lämnar in'],
          ['Koll på siffrorna', 'När du själv har uppdaterat', 'När byrån har skickat rapporten', 'Hela tiden, på startsidan'],
        ],
      },
      price: { amount: '129 kr', unit: '/mån', text: 'De första 30 dagarna är gratis. Sedan 129 kr/mån, 179 kr/mån med anställda. Ingen moms tillkommer och ingen bindningstid på månadsplanen.' },
    },
  },
  // ── Alternativ till Fortnox ──────────────────────────────────────────
  // Ärlig jämförelse: om Fortnox står bara allmänt kända saker (direkt
  // bankkoppling, e-faktura, stor marknadsplats, många byråer), inga priser
  // som kan bli fel och inga påståenden om att Fortnox är sämre. Sidan säger
  // när Fortnox passar bättre. Länkas från /byt-bokforingsprogram, inte från
  // sidfoten (användarens önskan 2026-10-15).
  {
    slug: 'fortnox',
    path: '/alternativ-till-fortnox',
    short: 'Alternativ till Fortnox',
    linkLabel: 'Alternativ till Fortnox',
    ctaTitle: 'Prova Bokix bredvid det du har i dag',
    video: { title: 'Så flyttar du bokföringen till Bokix', description: 'En SIE4-fil från ditt nuvarande program läses in i Bokix, och konton, verifikationer och kunder följer med.' },
    seoTitle: 'Alternativ till Fortnox: komplett och prisvärt | Bokix',
    seoDescription: 'Letar du efter ett alternativ till Fortnox? Bokix är ett komplett bokföringsprogram med lön, bokslut och årsredovisning från 129 kr/mån. Flytta med en SIE4-fil. 30 dagar gratis.',
    eyebrow: 'Alternativ till Fortnox',
    title: 'Ett enklare alternativ till Fortnox',
    lead: 'Ett komplett bokföringsprogram med lön, bokslut och årsredovisning från 129 kr/mån. Flytta med en SIE4-fil.',
    factsTitle: 'När passar vilket?',
    factsLead: 'Båda är bra program. Det avgör vad ditt företag behöver.',
    includedTitle: 'Det här får du i Bokix',
    included: [
      'Ett pris: 129 kr/mån utan anställda och 179 kr/mån med. Ingen moms tillkommer.',
      'Ett enkelt läge där du väljer vad som hänt i stället för konton, och Debet och kredit när du vill.',
      'Kvitton som läses av från ett foto och fakturor som skickas från din egen Gmail.',
      'Moms, lön med AGI-fil, bokslut, INK2 eller NE och årsredovisning enligt K2 i samma program.',
      'Anläggningsregister och projekt när du behöver dem. Order och lager ingår i Handel.',
      'Bjud in din redovisningskonsult eller revisor i samma bokföring.',
    ],
    compare: {
      title: 'Bokix och Fortnox i korthet',
      lead: 'Uppgifterna om Fortnox är allmänna. Kolla alltid det aktuella på fortnox.se.',
      cols: ['Bokix', 'Fortnox'],
      rows: [
        ['Pris', '129 kr/mån, 179 kr med anställda.', 'Beror på vilket paket och vilka tillägg du väljer.'],
        ['Banken', 'Kontoutdrag läses in som fil.', 'Direktkoppling till banken.'],
        ['E-faktura via Peppol', 'Inte än.', 'Ja.'],
        ['Integrationer', 'Stripe, Zettle, Gmail och SIE4.', 'En stor marknadsplats med integrationer.'],
        ['Redovisningsbyrå', 'Bjud in din konsult i samma bokföring.', 'Många byråer arbetar redan i Fortnox.'],
      ],
    },
    steps: [
      { title: 'Exportera en SIE4-fil ur Fortnox', body: 'SIE-exporten finns bland bokföringens inställningar i Fortnox. Välj SIE4 och hela räkenskapsåret.' },
      { title: 'Läs in den i Bokix', body: 'Konton, verifikationer och ingående balanser följer med. Inget sparas förrän du godkänt förhandsgranskningen.' },
      { title: 'Prova sida vid sida', body: 'Kör Bokix i 30 dagar gratis innan du säger upp något.' },
    ],
    facts: [
      { title: 'Bokix passar dig som', body: 'Har ett litet företag, vill ha ett komplett program till ett lågt pris.' },
      { title: 'Fortnox passar bättre om', body: 'Du behöver direkt bankkoppling, e-faktura via Peppol eller en särskild integration från deras marknadsplats.' },
      { title: 'Byt vid årsskiftet', body: 'Enklast är att byta när ett räkenskapsår börjar. Då tar du bara med de ingående balanserna, eller hela historiken om du vill.' },
    ],
    faq: [
      { q: 'Är Bokix ett bra alternativ till Fortnox?', a: 'För de flesta småföretag, ja. Bokix har bokföring, fakturor, moms, lön och bokslut till ett fast pris. Behöver du direkt bankkoppling eller e-faktura via Peppol passar Fortnox bättre i dag.' },
      { q: 'Hur flyttar jag från Fortnox till Bokix?', a: 'Exportera en SIE4-fil i Fortnox och läs in den under Inställningar och Import och export i Bokix. Konton, verifikationer och ingående balanser följer med.' },
      { q: 'Följer kunderna och fakturorna med?', a: 'Bokföringen följer med i SIE4-filen. Kundregistret kan du importera som en lista. Gamla fakturor finns kvar som verifikationer.' },
      { q: 'Vad kostar Bokix jämfört med Fortnox?', a: PRICE + ' Fortnox pris beror på vilket paket du väljer, så jämför med det du betalar i dag.' },
    ],
    // Produktsidan (2026-11-30). Ärlig: Fortnox nämns bara med allmänt kända saker, Bokix sist i jämförelsen.
    product: {
      h1Tail: 'Alternativ till Fortnox',
      lead: 'Bokföring, fakturor, moms, lön och bokslut till ett fast pris. Flytta med en SIE4-fil och prova i 30 dagar.',
      heroTabs: [
        { label: 'Översikt', shot: 'mk:start', caption: 'Startsidan: resultat, pengar på banken och det som ska göras härnäst.' },
      ],
      reasonsTitle: 'När passar vilket?',
      reasons: altReasons('Fortnox', 'Du behöver direkt bankkoppling, e-faktura via Peppol eller en särskild integration från deras marknadsplats.'),
      featuresTitle: 'Det här får du i Bokix',
      features: [
        { kicker: 'Bokföring', title: 'Kvittot blir en verifikation', shot: 'mk:bok', body: 'Kvitton läses av från ett foto. Du väljer vad som hänt, eller ser debet och kredit när du vill.', points: ['Konto och moms ifyllt', 'Det som är osäkert markeras', 'SIE4-export när du vill'] },
        { kicker: 'Fakturor', title: 'Fakturor från din e-post', shot: 'mk:fakNy', body: 'Med din logga och utan avgift per faktura. Betalningen bokförs mot fakturan.', points: ['Offerter som blir fakturor', 'ROT och RUT', 'Påminnelser och kreditfakturor'] },
        { kicker: 'Lön', title: 'Lön med AGI-fil', shot: 'mk:lonKorning', body: 'Skatt och arbetsgivaravgift räknas, lönebesked mejlas och AGI-filen och betalfilen tas fram.', points: ['179 kr/mån, oavsett antal anställda', 'Semester per anställd', 'Lönen bokförs direkt'] },
        { kicker: 'Bokslut', title: 'Bokslut och årsredovisning', shot: 'mk:arsred', body: 'NE-bilaga eller INK2 och årsredovisning enligt K2, ur samma bokföring.', points: ['Ingår i priset', 'Det som behöver kontrolleras markeras', 'Räkenskapsåret låses'] },
      ],
      compare: {
        title: 'Vad du får för priset',
        lead: `Fortnox priser enligt fortnox.se/produkt/prislista den ${PRICES_CHECKED}, med 12 månaders avtal. Kolla alltid det aktuella priset där.`,
        cols: ['Fortnox', 'Bokix'],
        rows: [
          ['Grundpris', 'Paket från 209 kr/mån (Mini), Liten 349 kr/mån, plus Fortnox Access 9–199 kr/mån', '129 kr/mån, 179 kr med anställda'],
          ['Fakturor', 'Från 4,90 kr per faktura, eller fakturering 99 kr/mån', 'Obegränsat, ingen avgift'],
          ['Kvittoavläsning', '10 per månad ingår, sedan 4,90 kr styck', 'Ingår, 100–1 000 per månad'],
          ['Lön', '199 kr/mån plus 25 kr per anställd', 'Ingår i Team, oavsett antal'],
          ['Bokslut och skatt', 'Bokslut & Skatt 349 kr/mån', 'Ingår'],
          ['Årsredovisning', 'Årsredovisning Enkel 1 799 kr', 'Ingår, K2'],
          ['Avtal', '12 månader, 3 månader kostar 15 % mer', 'Ingen bindningstid på månadsplanen'],
          ['Banken', 'Direktkoppling', 'Kontoutdrag som fil, direktkoppling under utveckling'],
          ['E-faktura via Peppol', 'Ja', 'Inte än'],
        ],
      },
      price: { plan: 'solo', noBadge: true },
    },
    related: [
      { label: 'Byt bokföringsprogram och ta med bokföringen', to: '/byt-bokforingsprogram' },
      { label: 'SIE4 förklarat: så flyttar du bokföringen', to: '/blogg/sie4-flytta-bokforing' },
      { label: 'Så väljer du bokföringsprogram', to: '/blogg/valja-bokforingsprogram' },
    ],
  },
  // ── Alternativ till Spiris (2026-11-30) ─────────────────────────────
  {
    slug: 'spiris',
    path: '/alternativ-till-spiris',
    short: 'Alternativ till Spiris',
    linkLabel: 'Alternativ till Spiris',
    ctaTitle: 'Prova Bokix bredvid det du har i dag',
    seoTitle: 'Alternativ till Spiris: vad du får för priset | Bokix',
    seoDescription: 'Jämför Bokix och Spiris: fakturor, kvittotolkning, lön, bokslut och årsredovisning. Bokix från 129 kr/mån med bokslut och årsredovisning, utan avgift per faktura. 30 dagar gratis.',
    title: 'Alternativ till Spiris',
    lead: 'Bokföring, fakturor, lön och bokslut till ett fast pris. Flytta med en SIE4-fil.',
    faq: [
      { q: 'Är Bokix ett alternativ till Spiris?', a: 'För de flesta småföretag, ja. Bokix har bokföring, fakturor, kvittoavläsning, moms, lön och bokslut till ett fast pris. Behöver du direkt bankkoppling passar Spiris bättre i dag.' },
      { q: 'Hur flyttar jag från Spiris till Bokix?', a: 'Exportera en SIE4-fil från Spiris och läs in den under Inställningar och Import och export i Bokix. Konton, verifikationer och ingående balanser följer med.' },
      { q: 'Vad kostar Bokix jämfört med Spiris?', a: PRICE + ` Spiris priser står i tabellen ovan, enligt spiris.se/priser den ${PRICES_CHECKED}.` },
    ],
    related: [
      { label: 'Byt bokföringsprogram och ta med bokföringen', to: '/byt-bokforingsprogram' },
      { label: 'Alternativ till Fortnox', to: '/alternativ-till-fortnox' },
      { label: 'Alternativ till Bokio', to: '/alternativ-till-bokio' },
    ],
    product: {
      h1Tail: 'Alternativ till Spiris',
      lead: 'Bokföring, fakturor, lön och bokslut till ett fast pris, utan avgift per faktura eller kvitto.',
      heroTabs: [
        { label: 'Översikt', shot: 'mk:start', caption: 'Startsidan: resultat, pengar på banken och det som ska göras härnäst.' },
      ],
      reasonsTitle: 'När passar vilket?',
      reasons: altReasons('Spiris', 'Du behöver direkt bankkoppling, resor och utlägg i en app eller budget och prognos.'),
      featuresTitle: 'Det här får du i Bokix',
      features: ALT_FEATURES,
      compare: {
        title: 'Vad du får för priset',
        lead: `Spiris priser enligt spiris.se/priser den ${PRICES_CHECKED}. Kolla alltid det aktuella priset där.`,
        cols: ['Spiris', 'Bokix'],
        rows: [
          ['Grundpris', 'Starta 199 kr/mån, Driva 349 kr/mån', '129 kr/mån, 179 kr med anställda'],
          ['Fakturor', 'Starta 19 kr styck, obegränsat från Driva', 'Obegränsat, ingen avgift'],
          ['Verifikationer', 'Starta 100 per år, sedan 35 kr styck', 'Obegränsat'],
          ['Kvittotolkning', 'Starta 3,90 kr styck, Driva 10 per månad, obegränsat från Skala 549 kr/mån', 'Ingår, 100–1 000 per månad'],
          ['Lön', '49 kr per lönebesked i Starta och Driva, obegränsat i Växa 749 kr/mån', 'Ingår i Team, oavsett antal'],
          ['Bokslut och deklaration', 'Enskild firma 1 596 kr/år, aktiebolag 1 896 kr/år', 'Ingår'],
          ['Revisorn', 'Åtkomst 149 kr för 60 dagar', 'Bjud in utan kostnad'],
          ['Banken', 'Direktkoppling ingår', 'Kontoutdrag som fil, direktkoppling under utveckling'],
          ['Nystartat', '0 kr i 6 månader', '30 dagar gratis'],
        ],
      },
      price: { plan: 'solo', noBadge: true },
    },
  },
  // ── Alternativ till Bokio (2026-11-30) ──────────────────────────────
  // Namnen liknar varandra: sidan säger först att det är två olika företag.
  {
    slug: 'bokio',
    path: '/alternativ-till-bokio',
    short: 'Alternativ till Bokio',
    linkLabel: 'Alternativ till Bokio',
    ctaTitle: 'Prova Bokix bredvid det du har i dag',
    seoTitle: 'Alternativ till Bokio: Bokix är ett eget program | Bokix',
    seoDescription: 'Bokix och Bokio är två olika företag. Jämför vad du får för priset: fakturering, lön, bankkoppling och årsredovisning. Bokix från 129 kr/mån med årsredovisning. 30 dagar gratis.',
    title: 'Alternativ till Bokio',
    lead: 'Bokix och Bokio är två olika företag med liknande namn. Här jämför vi dem.',
    faq: [
      { q: 'Är Bokix samma sak som Bokio?', a: 'Nej. Bokix (bokix.se) och Bokio (bokio.se) är två helt olika företag och program utan koppling till varandra, trots att namnen liknar varandra.' },
      { q: 'Hur flyttar jag från Bokio till Bokix?', a: 'Exportera en SIE4-fil från Bokio och läs in den under Inställningar och Import och export i Bokix. Konton, verifikationer och ingående balanser följer med.' },
      { q: 'Vad kostar Bokix jämfört med Bokio?', a: PRICE + ` Bokios priser står i tabellen ovan, enligt bokio.se/priser den ${PRICES_CHECKED}.` },
    ],
    related: [
      { label: 'Byt bokföringsprogram och ta med bokföringen', to: '/byt-bokforingsprogram' },
      { label: 'Alternativ till Fortnox', to: '/alternativ-till-fortnox' },
      { label: 'Alternativ till Spiris', to: '/alternativ-till-spiris' },
    ],
    product: {
      h1Tail: 'Alternativ till Bokio',
      lead: 'Bokix och Bokio är två olika företag med liknande namn. Så här skiljer sig det du får för priset.',
      heroTabs: [
        { label: 'Översikt', shot: 'mk:start', caption: 'Startsidan i Bokix: resultat, pengar på banken och det som ska göras härnäst.' },
      ],
      reasonsTitle: 'När passar vilket?',
      reasons: altReasons('Bokio', 'Du behöver direkt bankkoppling eller e-faktura, eller vill köpa bokföringssupport per verifikation.'),
      featuresTitle: 'Det här får du i Bokix',
      features: ALT_FEATURES,
      compare: {
        title: 'Vad du får för priset',
        lead: `Bokios priser enligt bokio.se/priser den ${PRICES_CHECKED}, med årsbetalning. Kolla alltid det aktuella priset där.`,
        cols: ['Bokio', 'Bokix'],
        rows: [
          ['Grundpris', 'Basic från 269 kr/mån, Premium från 359 kr/mån', '129 kr/mån, 179 kr med anställda'],
          ['Fakturering', 'Basic plus 89 kr/mån, ingår från Premium', 'Ingår, ingen avgift per faktura'],
          ['Kvittoavläsning', 'Ingår', 'Ingår, 100–1 000 per månad'],
          ['Lön', 'En anställd i Premium, fler i Business från 459 kr/mån plus 29 kr per extra anställd', 'Ingår i Team, oavsett antal'],
          ['Årsredovisning aktiebolag', 'Separat tjänst, 1 795 kr', 'Ingår, K2'],
          ['Bokslut', 'Ingår', 'Ingår'],
          ['Banken', 'Basic plus 49 kr/mån, ingår från Premium', 'Kontoutdrag som fil, direktkoppling under utveckling'],
          ['Provperiod', '14 dagar', '30 dagar'],
        ],
      },
      price: { plan: 'solo', noBadge: true },
    },
  },
];

// Lön och Integrationer har egna sidor men visas bland korten under "Mer i Bokix".
export const PAYROLL_CARD = { path: '/lon', linkLabel: 'Lön och arbetsgivare' };
export const INTEGRATIONS_CARD = { path: '/integrationer', linkLabel: 'Integrationer' };

// Filmen överst på varje funktionssida: public/videos/hero/<fil>.mp4 och .jpg,
// inspelade av scripts/render-hero-videos.mjs. Filnamnet är sidans sökväg.
export const HERO_VIDEO_DATE = '2026-10-15';
export const HERO_VIDEO_DURATION = 'PT10S';
export const heroVideoFile = (page) => page.path.slice(1);

export const FEATURE_BY_PATH = Object.fromEntries(FEATURE_PAGES.map(p => [p.path, p]));

// Lön och arbetsgivare (/lon), 2026-11-07: samma produktsida som de andra
// (ProductOrgPage), men en egen sida och inte med bland FEATURE_PAGES.
export const PAYROLL_PRODUCT_PAGE = {
  slug: 'lon',
  path: '/lon',
  short: 'Lön',
  seoTitle: 'Löneprogram: lönekörning, AGI-fil och lönebesked | Bokix',
  seoDescription: 'Lönekörning med skattetabeller och arbetsgivaravgift efter ålder, AGI-fil till Skatteverket, lönebesked som PDF och betalfil till banken. Bokförs direkt.',
  eyebrow: 'Lön och arbetsgivare',
  title: 'Löneprogram',
  ctaTitle: 'Kör din första lön i Bokix',
  faq: [
    { q: 'Ingår lönen i abonnemanget?', a: 'Ja. Med anställda kostar Bokix 179 kr/mån, oavsett hur många anställda du har. Det finns ingen avgift per lönebesked eller per anställd.' },
    { q: 'Hur lämnar jag arbetsgivardeklarationen?', a: 'Bokix skapar AGI-filen när lönekörningen är klar. Du loggar in hos Skatteverket med BankID och laddar upp filen i e-tjänsten Arbetsgivardeklaration.' },
    { q: 'Fungerar betalfilen med min bank?', a: 'Betalfilen följer standarden ISO 20022 (pain.001), som de stora svenska bankerna tar emot. Kontrollera med din bank att filöverföring är påslaget.' },
    { q: 'Hur får de anställda sina lönebesked?', a: 'Som PDF med e-post. Filen är skyddad med de fyra sista siffrorna i den anställdas personnummer.' },
    { q: 'Kan jag räkna på en lön innan jag anställer?', a: 'Ja, i den fria lönekalkylatorn ser du nettolön, arbetsgivaravgift och vad lönen kostar företaget.' },
  ],
  related: [
    { label: 'Lönekalkylator', to: '/verktyg/lonekalkylator' },
    { label: 'Videoguide: lägg till en anställd', to: '/guider/ny-anstalld' },
  ],
  product: {
    // Lönebeskedet byggs upp under rubriken (PayslipDemo.jsx, 2026-11-30).
    heroDemo: 'payslip',
    h1Tail: 'Bokix lön',
    lead: 'Bokix räknar skatt och arbetsgivaravgift, gör lönebesked, AGI-fil och betalfil och bokför lönen.',
    jump: true,
    featuresLayout: 'cards',
    featuresTitle: 'En lönemånad i Bokix',
    features: [
      { id: 'anstallda', kicker: 'Anställda', title: 'Lägg in den anställda', shot: 'mk:anstalld', body: 'Personuppgifter, anställning, lön, skattetabell och bankkonto för utbetalningen, en gång.', points: ['Månadslön och timlön', 'Skattetabell och kolumn per anställd', 'Export av alla anställda'] },
      { id: 'lonekorning', kicker: 'Lönekörning', title: 'Kör lönen', shot: 'mk:lonKorning', body: 'Välj månad och utbetalningsdag. Skatt och arbetsgivaravgift räknas med Skatteverkets tabeller, och lönen bokförs.', points: ['Tillägg och avdrag per person', 'Traktamente, milersättning och förmåner', 'Arbetsgivaravgift efter ålder'] },
      { id: 'agi', kicker: 'AGI och betalfil', title: 'Lönedagen och den 12:e', shot: 'mk:lon', body: 'Betalfilen läses in i banken och lönebeskeden går ut med e-post. Den 12:e laddar du upp AGI-filen hos Skatteverket.', points: ['Lönebesked som PDF', 'Betalfil enligt ISO 20022', 'AGI-fil till Skatteverket'] },
      { id: 'semester', kicker: 'Semester', title: 'Semestern följer med', shot: 'mk:semester', body: 'Se hur många dagar varje anställd har kvar och vad de kostar. Saldot syns på lönebeskedet.', points: ['Semesterlagens regler', 'Sparade dagar till nästa år', 'Semester tas ut i lönekörningen'] },
    ],
    compare: {
      title: 'För hand, lönebyrå eller Bokix',
      lead: 'En lönebyrå passar om du vill lämna bort allt. Bokix passar om du har några anställda och vill köra lönen själv.',
      cols: ['För hand', 'Med lönebyrå', 'Med Bokix'],
      rows: [
        ['Kostnad', 'Inget program, men mycket tid', 'Avgift per lönebesked eller månad', '179 kr/mån, oavsett antal anställda'],
        ['Skatt och avgifter', 'Slås upp i tabeller', 'Byrån räknar', 'Räknas åt dig'],
        ['AGI och betalfil', 'Fylls i för hand', 'Byrån gör det', 'Filerna skapas varje månad'],
        ['Bokföringen', 'Förs in för hand', 'Byrån skickar underlag', 'Bokförs direkt'],
      ],
    },
    price: { plan: 'employer', only: ['employer', 'trade'], amount: '179 kr', unit: '/mån', text: 'Med anställda, oavsett hur många. Bokföring, fakturor och moms ingår också. 149 kr/mån med årsplan. Ingen moms tillkommer. 30 dagar gratis.' },
  },
};

// ── Bokföring (/bokforing), produktsidan för området Bokföring (2026-11-30) ──
// Användaren: Bokföring i Funktioner ska gå till en riktig produktsida, inte
// till en artikel. Samma upplägg som lönesidan (ProductOrgPage). Bara sådant
// som finns i appen i dag: kontoutdrag läses in som fil, direkt bankkoppling
// är under utveckling.
export const BOOKKEEPING_PRODUCT_PAGE = {
  slug: 'bokforing',
  path: '/bokforing',
  short: 'Bokföring',
  seoTitle: 'Bokix bokföring: kvitton, bank, moms och bokslut i ett program',
  seoDescription: 'Bokix bokföring: fota kvittot eller mejla in det, läs in kontoutdraget och låt Bokix föreslå bokföringen. Moms, bokslut och rapporter tas fram ur samma bokföring. 30 dagar gratis.',
  eyebrow: 'Bokföring',
  title: 'Bokföringsprogram',
  ctaTitle: 'Bokför ditt första kvitto i dag',
  faq: [
    { q: 'Behöver jag kunna bokföring?', a: 'Nej. Du fotar kvittot eller mejlar in det, och Bokix föreslår konto och moms. Det Bokix inte är säkert på markeras så att du kan kontrollera det. Vill du se debet och kredit finns de alltid i verifikationen.' },
    { q: 'Hur kommer kvittona in?', a: 'Fota med telefonen, ladda upp en PDF eller mejla till företagets egen Bokix-adress. Datum, belopp och moms läses av och kvittot sparas med verifikationen.' },
    { q: 'Är banken kopplad?', a: 'Du läser in kontoutdraget som en fil från din internetbank. Bokix matchar inbetalningar mot fakturor och utbetalningar mot kvitton och leverantörsfakturor. Direkt bankkoppling är under utveckling.' },
    { q: 'Hur länge sparas bokföringen?', a: 'I sju år, som bokföringslagen kräver. Underlagen sparas med verifikationerna, och du kan när som helst ladda ner allt som en SIE4-fil.' },
    { q: 'Kan jag flytta in min bokföring från ett annat program?', a: 'Ja. Exportera en SIE4-fil från ditt nuvarande program och läs in den i Bokix. Konton, verifikationer och ingående balanser följer med.' },
  ],
  related: [
    { label: 'Byt till Bokix med en SIE4-fil', to: '/byt-bokforingsprogram' },
    { label: 'Läs in kontoutdraget', to: '/koppla-bank' },
    { label: 'Videoguider', to: '/guider' },
    { label: 'Momskalkylator', to: '/verktyg/momskalkylator' },
  ],
  product: {
    h1Tail: 'Bokix bokföring',
    lead: 'Kvitton, mejl och kontoutdrag blir verifikationer. Moms, bokslut och rapporter tas fram ur samma bokföring.',
    jump: true,
    featuresTitle: 'Från kvittot till bokslutet',
    features: [
      { id: 'verifikation', kicker: 'Verifikation', title: 'Varje kvitto blir en verifikation', shot: 'mk:bok', body: 'Datum, belopp och moms läses av, och Bokix föreslår konton. Samma butik får samma konto som förra gången.', points: ['Debet och kredit syns alltid i verifikationen', 'Numreras i rätt serie när den bokförs', 'En bokförd verifikation rättas med en ny, som lagen kräver'] },
      { id: 'underlag', kicker: 'Underlag', title: 'Alla kvitton och fakturor på ett ställe', shot: 'mk:underlag', body: 'Fota, ladda upp en PDF eller dra in en hel mapp. Underlaget väntar tills det är bokfört eller sparat som dokument.', points: ['Flera momssatser och returer känns igen', 'Inget bokförs utan att du har sett det', 'Saknas visar verifikationer utan underlag'] },
      { id: 'mejl', kicker: 'Mejl', title: 'Mejla in kvitton och fakturor', shot: 'mk:mejl', body: 'Företaget får en egen adress. Det som skickas dit hamnar bland underlagen, redo att bokföras.', points: ['Bilagan blir ett underlag', 'Mejl utan bilaga sparas som PDF', 'Läs och sortera som i ett mejlprogram'] },
      { id: 'bank', kicker: 'Bank', title: 'Kontoutdraget stäms av', shot: 'mk:bank', body: 'Läs in kontoutdraget från din internetbank. Inbetalningar matchas mot fakturor och utbetalningar mot kvitton och leverantörsfakturor.', points: ['Du lämnar aldrig ut någon bankinloggning', 'Det som inte matchar visas för sig', 'Direkt bankkoppling är under utveckling'], link: { to: '/koppla-bank', label: 'Så läser du in kontoutdraget' } },
      { id: 'moms', kicker: 'Moms', title: 'Momsen räknas fram', shot: 'mk:moms', body: 'Rutorna fylls i ur det du har bokfört. Bokix kontrollerar perioden, och du laddar upp filen hos Skatteverket.', points: ['Per år, kvartal eller månad', 'Omvänd moms och försäljning till andra länder', 'Momsen bokförs mot skattekontot'] },
      { id: 'bokslut', kicker: 'Bokslut', title: 'Året räknas fram', shot: 'mk:ink2', body: 'Vid årets slut tar Bokix fram bokslut, deklaration och årsredovisning ur bokföringen.', points: ['NE-bilaga, INK2 och K2-årsredovisning', 'Bolagsskatt och periodiseringsfond', 'Räkenskapsåret låses när det är klart'] },
      { id: 'rapporter', kicker: 'Rapporter', title: 'Se hur det går', shot: 'mk:rap', body: 'Resultat- och balansräkning, huvudbok och nyckeltal, för den period du väljer.', points: ['Valfri period', 'Som PDF när du vill', 'SIE4-export till din revisor'] },
    ],
    compare: {
      title: 'Excel, en byrå eller Bokix',
      lead: 'En byrå passar om du vill lämna bort allt. Bokix passar om du vill ha koll själv.',
      cols: ['I Excel', 'Med redovisningsbyrå', 'Med Bokix'],
      rows: [
        ['Kvitton', 'Skrivs in för hand', 'Skickas till byrån', 'Läses av från ett foto'],
        ['Banken', 'Stäms av för hand', 'Byrån stämmer av', 'Matchas mot fakturor och kvitton'],
        ['Moms', 'Räknas för hand', 'Byrån räknar', 'Fylls i ur bokföringen'],
        ['Kostnad', 'Inget program, men mycket tid', 'Timpris eller fast avgift', 'Från 129 kr/mån'],
      ],
    },
    price: { plan: 'solo', noBadge: true },
  },
};
