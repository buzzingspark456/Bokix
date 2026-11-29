// ── Enda källan för Bokix-bloggens inlägg ───────────────────────────────
// Läses av både BlogPage.jsx (listan på /blogg) och varje enskilt
// inläggs egen sida (t.ex. EnkelBokforingPage.jsx, /enkel-bokforing) — ett
// inlägg skrivs in HÄR en gång, sen syns det på båda ställena, i stället
// för att titel/datum/ingress riskerar att glida isär mellan en lista och
// själva artikeln.
//
// Ett inlägg bor kvar på sin egen, redan existerande sökväg (t.ex.
// /enkel-bokforing) snarare än att flyttas under /blogg/<slug> — den
// sökvägen kan redan vara indexerad, och att flytta den utan en 301 hade
// tappat det. `path` pekar dit; `/blogg` är bara en lista med länkar dit,
// inte en ny mapp inläggen bor i.
export const BLOG_POSTS = [
  {
    slug: 'bolagsskatt-aktiebolag',
    path: '/blogg/bolagsskatt-aktiebolag',
    category: 'Bokslut',
    title: 'Bolagsskatt i aktiebolag',
    seoTitle: 'Bolagsskatt 2026: så räknar och bokför du skatten i aktiebolag',
    seoDescription: 'Bolagsskatten är 20,6 procent av det skattepliktiga överskottet. Så räknar du ut den med skattemässiga justeringar, avrundar och bokför den på 8910 och 2512, med räkneexempel.',
    excerpt: 'Från resultat till skatt, med justeringar, avrundning och bokföring.',
    image: '/blog/bolagsskatt-hero.jpg',
    imageAlt: 'Tecknade guldmynt i två högar bredvid en prislapp med ett procenttecken, på vinröd botten',
    datePublished: '2026-11-29',
    dateModified: '2026-11-29',
    readTime: '~6 min läsning',
    tldr: [
      'Bolagsskatten är 20,6 procent av det skattepliktiga överskottet.',
      'Överskottet är resultatet före skatt plus och minus de skattemässiga justeringarna, till exempel ej avdragsgill representation och skattefria intäkter.',
      'Skatten bokförs i bokslutet på 8910 Skatt som belastar årets resultat mot 2512 Beräknad inkomstskatt.',
    ],
    body: [
      { t: 'p', x: 'Ett aktiebolag betalar skatt på sitt överskott. Skattesatsen är 20,6 procent.' },
      { t: 'p', x: 'Skatten räknas inte på resultatet rakt av. Först lägger du till det som inte får dras av och drar ifrån det som inte ska beskattas.' },

      { t: 'h2', x: 'Resultatet före skatt är startpunkten' },
      { t: 'p', x: 'Börja med årets resultat innan skatten är bokförd. Det är intäkterna minus alla kostnader, inklusive avskrivningar och räntor.' },
      { t: 'p', x: 'Har du redan bokfört en skatt under året räknar du bort den först. Annars räknar du skatt på skatten.' },

      { t: 'h2', x: 'Vissa kostnader läggs tillbaka' },
      { t: 'p', x: 'En del kostnader är riktiga utgifter i bokföringen men får inte dras av i deklarationen. De läggs tillbaka på resultatet.' },
      { t: 'ul', x: [
        'Representation som inte är avdragsgill, till exempel den del av en kundmiddag som går över gränsen. Den brukar bokas på 6072.',
        'Böter, förseningsavgifter och skattetillägg.',
        'Kostnadsränta på skattekontot, på 8423.',
        'Gåvor och bidrag som inte är avdragsgilla.',
      ] },

      { t: 'h2', x: 'Vissa intäkter dras ifrån' },
      { t: 'p', x: 'Åt andra hållet finns intäkter som inte ska beskattas. Den vanligaste för ett litet bolag är ränta på skattekontot, som är skattefri och bokas på 8314.' },
      { t: 'p', x: 'Har bolaget periodiseringsfonder läggs i stället en schablonintäkt till varje år. Läs mer i [periodiseringsfond](/blogg/periodiseringsfond).' },
      { t: 'p', x: 'Ett underskott från förra året dras också av, så länge det inte är spärrat.' },

      { t: 'h2', x: 'Ett räkneexempel' },
      { t: 'table', caption: 'Från resultat till bolagsskatt', head: ['', 'Belopp'], rows: [
        ['Resultat före skatt', '300 000 kr'],
        ['+ ej avdragsgill representation', '4 000 kr'],
        ['− skattefri ränta på skattekontot', '−1 000 kr'],
        ['= skattepliktigt överskott', '303 000 kr'],
        ['Bolagsskatt 20,6 %', '62 418 kr'],
      ] },
      { t: 'p', x: 'Överskottet avrundas nedåt till hela hundratal kronor innan skatten räknas. I exemplet är det redan jämnt.' },

      { t: 'h2', x: 'Skatten bokförs i bokslutet' },
      { t: 'p', x: 'Skatten hör till året och bokförs på räkenskapsårets sista dag, innan året stängs.' },
      { t: 'table', caption: 'Bokföring av bolagsskatten i exemplet', head: ['Konto', 'Debet', 'Kredit'], rows: [
        ['8910 Skatt som belastar årets resultat', '62 418 kr', ''],
        ['2512 Beräknad inkomstskatt', '', '62 418 kr'],
      ] },
      { t: 'p', x: 'Då blir årets resultat efter skatt rätt i årsredovisningen, och skulden till Skatteverket syns i balansräkningen.' },

      { t: 'h2', x: 'Under året betalar bolaget preliminärskatt' },
      { t: 'p', x: 'Ett aktiebolag med F-skatt betalar preliminärskatt varje månad. Beloppet bygger på det resultat du har uppskattat i förväg.' },
      { t: 'p', x: 'Betalningarna bokförs på 2518 Betald F-skatt mot skattekontot. När den slutliga skatten är klar kvittas 2512 mot 2518, och skillnaden blir kvarskatt eller pengar tillbaka.' },

      { t: 'h2', x: 'En periodiseringsfond skjuter upp en del av skatten' },
      { t: 'p', x: 'Ett aktiebolag får sätta av upp till 25 procent av överskottet till en periodiseringsfond. Det sänker årets skatt, och skatten betalas i stället när fonden återförs.' },

      { t: 'h2', x: 'I Bokix räknas skatten ut i bokslutet' },
      { t: 'p', x: 'Årsbokslutet i Bokix har ett steg som heter Beräkna bolagsskatt. Där syns hela uträkningen: resultatet, justeringarna, avrundningen och skatten.' },
      { t: 'p', x: 'Ej avdragsgill representation, skattefri ränta, schablonintäkt och förra årets underskott tas med automatiskt. Du kan sätta av till periodiseringsfond i samma steg och bokföra skatten med ett klick.' },
      { t: 'p', x: 'Samma siffror används sedan i [årsredovisningen](/blogg/arsredovisning-aktiebolag) och i Inkomstdeklaration 2. Se också [bokslut: checklista](/blogg/bokslut-checklista).' },
    ],
  },
  {
    slug: 'periodiseringsfond',
    path: '/blogg/periodiseringsfond',
    category: 'Bokslut',
    title: 'Periodiseringsfond',
    seoTitle: 'Periodiseringsfond 2026: så sätter du av, bokför och återför',
    seoDescription: 'Med en periodiseringsfond skjuter du upp skatt till ett sämre år. Aktiebolag får sätta av 25 procent av överskottet och enskild firma 30 procent. Så bokför du avsättning och återföring.',
    excerpt: 'Skjut upp skatten till ett sämre år. Regler, konton och exempel.',
    image: '/blog/periodiseringsfond-hero.jpg',
    imageAlt: 'Tecknad glasburk fylld med mynt och en etikett med 2026, bredvid ett kalenderblad med siffran 6',
    datePublished: '2026-11-29',
    dateModified: '2026-11-29',
    readTime: '~5 min läsning',
    tldr: [
      'En periodiseringsfond flyttar skatt från ett bra år till ett senare år.',
      'Aktiebolag får sätta av högst 25 procent av överskottet och enskild firma högst 30 procent.',
      'Fonden ska återföras senast det sjätte året efter avsättningen. Ett aktiebolag tar dessutom upp en schablonintäkt varje år som fonden finns kvar.',
    ],
    body: [
      { t: 'p', x: 'Ett bra år ger hög skatt. Med en periodiseringsfond kan du lägga undan en del av vinsten och skatta för den senare, när det går sämre eller när du behöver pengarna.' },
      { t: 'p', x: 'Det är ingen skattebefrielse. Skatten skjuts upp, och fonden måste tas tillbaka inom sex år.' },

      { t: 'h2', x: 'Hur mycket du får sätta av' },
      { t: 'table', caption: 'Högsta avsättning till periodiseringsfond', head: ['Företagsform', 'Högst'], rows: [
        ['Aktiebolag och ekonomisk förening', '25 % av överskottet'],
        ['Enskild firma', '30 % av överskottet'],
      ] },
      { t: 'p', x: 'Överskottet räknas före avsättningen, men efter de andra skattemässiga justeringarna. Ett underskott ger ingen fond.' },

      { t: 'h2', x: 'Ett exempel i aktiebolag' },
      { t: 'p', x: 'Bolaget har ett skattepliktigt överskott på 200 000 kr. Det får sätta av 50 000 kr.' },
      { t: 'table', caption: 'Skatt med och utan periodiseringsfond', head: ['', 'Utan fond', 'Med fond'], rows: [
        ['Överskott', '200 000 kr', '200 000 kr'],
        ['Avsättning', '0 kr', '−50 000 kr'],
        ['Att beskatta', '200 000 kr', '150 000 kr'],
        ['Bolagsskatt 20,6 %', '41 200 kr', '30 900 kr'],
      ] },
      { t: 'p', x: 'Skatten i år blir 10 300 kr lägre. De 50 000 kronorna beskattas det år fonden återförs.' },

      { t: 'h2', x: 'Avsättningen bokförs i bokslutet' },
      { t: 'p', x: 'I ett aktiebolag bokförs avsättningen som en bokslutsdisposition. Varje år har ett eget konto, så att det syns när fonden ska tillbaka.' },
      { t: 'table', caption: 'Avsättning för beskattningsåret 2026', head: ['Konto', 'Debet', 'Kredit'], rows: [
        ['8811 Avsättning till periodiseringsfond', '50 000 kr', ''],
        ['2126 Periodiseringsfond 2026', '', '50 000 kr'],
      ] },
      { t: 'p', x: 'Bokför avsättningen före skatten. Då räknas skatten på det som är kvar.' },
      { t: 'p', x: 'I balansräkningen står fonden under obeskattade reserver. Den är varken eget kapital eller en vanlig skuld.' },

      { t: 'h2', x: 'Fonden ska tillbaka inom sex år' },
      { t: 'p', x: 'En periodiseringsfond ska återföras senast det sjätte beskattningsåret efter det år den sattes av. En fond från 2026 ska alltså tillbaka senast 2032.' },
      { t: 'p', x: 'Du får återföra tidigare om du vill, till exempel ett år med förlust. Den äldsta fonden återförs först.' },
      { t: 'table', caption: 'Återföring av fonden från 2026', head: ['Konto', 'Debet', 'Kredit'], rows: [
        ['2126 Periodiseringsfond 2026', '50 000 kr', ''],
        ['8819 Återföring från periodiseringsfond', '', '50 000 kr'],
      ] },

      { t: 'h2', x: 'Aktiebolag betalar en schablonintäkt varje år' },
      { t: 'p', x: 'Så länge fonden finns kvar tar ett aktiebolag upp en schablonintäkt i deklarationen. Den räknas på fonderna vid årets början gånger statslåneräntan den 30 november året innan.' },
      { t: 'p', x: 'Schablonintäkten bokförs inte. Den läggs bara till i Inkomstdeklaration 2, på rad 4.6 a.' },

      { t: 'h2', x: 'I enskild firma görs avsättningen i NE-bilagan' },
      { t: 'p', x: 'För en enskild firma görs avsättningen i NE-bilagan när du deklarerar. Läs mer i [enskild firma: bokföring och NE-bilagan](/blogg/enskild-firma-bokforing-ne).' },

      { t: 'h2', x: 'I Bokix sätter du av i skattesteget' },
      { t: 'p', x: 'I årsbokslutet för aktiebolag visar steget Beräkna bolagsskatt hur mycket du får sätta av. Välj ett belopp eller högsta belopp, så bokförs avsättningen på rätt års konto och skatten räknas om direkt.' },
      { t: 'p', x: 'Schablonintäkten på gamla fonder föreslås automatiskt i Inkomstdeklaration 2. Läs också [bolagsskatt i aktiebolag](/blogg/bolagsskatt-aktiebolag).' },
    ],
  },
  {
    slug: 'arsredovisning-aktiebolag',
    path: '/blogg/arsredovisning-aktiebolag',
    category: 'Bokslut',
    title: 'Årsredovisning för aktiebolag',
    seoTitle: 'Årsredovisning för aktiebolag (K2): delar, datum och inlämning',
    seoDescription: 'Alla aktiebolag ska göra en årsredovisning. Så ser en K2-årsredovisning ut, vem som skriver under, när årsstämman ska hållas och när den ska vara hos Bolagsverket.',
    excerpt: 'Vad den innehåller, vem som skriver under och när den ska in.',
    image: '/blog/arsredovisning-ab-hero.jpg',
    imageAlt: 'Tecknad inbunden rapport med en underskrift och en gul penna, på petroleumblå botten',
    datePublished: '2026-11-29',
    dateModified: '2026-11-29',
    readTime: '~6 min läsning',
    tldr: [
      'Alla aktiebolag ska upprätta en årsredovisning. Mindre bolag använder oftast K2.',
      'Den består av förvaltningsberättelse, resultaträkning, balansräkning och noter, och skrivs under av hela styrelsen och en eventuell vd.',
      'Årsstämman ska hållas inom sex månader efter årets slut, och årsredovisningen ska vara hos Bolagsverket inom sju månader.',
    ],
    body: [
      { t: 'p', x: 'Varje aktiebolag ska göra en årsredovisning när räkenskapsåret är slut. Den visar hur året gick och hur bolaget står, och den blir offentlig hos Bolagsverket.' },
      { t: 'p', x: 'För de flesta små bolag är det inte så stort som det låter. Siffrorna kommer från bokslutet, och texten är några stycken.' },

      { t: 'h2', x: 'K2 är regelverket för mindre bolag' },
      { t: 'p', x: 'Bokföringsnämndens K2 är förenklade regler för mindre aktiebolag. De flesta små bolag använder K2, eftersom uppställningen är fast och det finns färre val att göra.' },
      { t: 'p', x: 'Större bolag, eller bolag som vill göra egna bedömningar, använder K3.' },

      { t: 'h2', x: 'Fyra delar och en underskrift' },
      { t: 'table', caption: 'Delarna i en K2-årsredovisning', head: ['Del', 'Vad den visar'], rows: [
        ['Förvaltningsberättelse', 'Vad bolaget gör, viktiga händelser, flerårsöversikt, förändringar i eget kapital och förslag till resultatdisposition'],
        ['Resultaträkning', 'Intäkter, kostnader och årets resultat, jämfört med året innan'],
        ['Balansräkning', 'Tillgångar, eget kapital och skulder på årets sista dag'],
        ['Noter', 'Redovisningsprinciper, medelantal anställda, anläggningstillgångar och liknande upplysningar'],
      ] },
      { t: 'p', x: 'Förslaget till resultatdisposition säger vad som ska hända med vinsten: hur mycket som delas ut och hur mycket som balanseras i ny räkning.' },

      { t: 'h2', x: 'Hela styrelsen skriver under' },
      { t: 'p', x: 'Alla styrelseledamöter och en eventuell vd skriver under årsredovisningen. Har bolaget revisor gör revisorn sedan sin granskning och skriver revisionsberättelsen.' },
      { t: 'p', x: 'Ett mindre bolag kan välja bort revisor. Det gäller så länge bolaget inte två år i rad överstiger mer än ett av gränsvärdena: tre anställda i snitt, 1,5 miljoner kronor i balansomslutning och 3 miljoner kronor i nettoomsättning.' },

      { t: 'h2', x: 'Stämman inom sex månader, Bolagsverket inom sju' },
      { t: 'steps', x: [
        { h: 'Bokslutet blir klart', p: 'Skatten är bokförd och året är stängt.' },
        { h: 'Årsredovisningen skrivs under', p: 'Av hela styrelsen och en eventuell vd.' },
        { h: 'Årsstämman hålls', p: 'Senast sex månader efter årets slut. Stämman fastställer resultat- och balansräkningen och beslutar om vinsten.' },
        { h: 'Den skickas till Bolagsverket', p: 'Senast sju månader efter årets slut, med ett fastställelseintyg.' },
      ] },
      { t: 'p', x: 'Fastställelseintyget är en kort text där en styrelseledamot intygar att stämman har fastställt räkningarna. Kommer årsredovisningen in för sent tar Bolagsverket ut en förseningsavgift.' },

      { t: 'h2', x: 'Utdelningen beslutas på stämman' },
      { t: 'p', x: 'Styrelsen föreslår utdelningen i årsredovisningen, men det är stämman som beslutar. Bolaget får bara dela ut fritt eget kapital, och styrelsen ska bedöma att utdelningen är försvarlig.' },
      { t: 'p', x: 'Funderar du på hur mycket? Läs [lön eller utdelning i aktiebolag](/blogg/lon-eller-utdelning-ab) och prova [utdelningskalkylatorn](/verktyg/utdelning).' },

      { t: 'h2', x: 'I Bokix görs årsredovisningen ur bokslutet' },
      { t: 'p', x: 'När årsbokslutet är klart tar Bokix fram en K2-årsredovisning med förvaltningsberättelse, resultaträkning, balansräkning, noter, underskrifter och fastställelseintyg.' },
      { t: 'p', x: 'Du fyller i verksamhetsbeskrivning, säte, styrelse och förslag till utdelning, och laddar ner en PDF att skriva under och skicka in. Bokix varnar om bolagsskatten inte är bokförd, så att resultatet stämmer.' },
      { t: 'p', x: 'Läs också [bokslut: checklista](/blogg/bokslut-checklista) och [bolagsskatt i aktiebolag](/blogg/bolagsskatt-aktiebolag), eller prova [årsredovisningsverktyget](/verktyg/arsredovisning).' },
    ],
  },
  {
    slug: 'bokfora-milersattning',
    path: '/blogg/bokfora-milersattning',
    category: 'Lön',
    title: 'Bokföra milersättning och traktamente',
    seoTitle: 'Bokföra milersättning och traktamente 2026',
    seoDescription: 'Milersättning 2026 är 25 kr per mil för egen bil och traktamente 300 kr per hel dag. Så bokför du dem i aktiebolag och enskild firma, med konton och exempel.',
    excerpt: 'Skattefria belopp för 2026, konton och vad som händer om du betalar mer.',
    image: '/blog/bokfora-milersattning-hero.jpg',
    imageAlt: 'Tecknad blå bil på en väg mot en kartnål, bredvid en uppslagen körjournal',
    datePublished: '2026-11-14',
    dateModified: '2026-11-14',
    readTime: '~5 min läsning',
    tldr: [
      'Skattefri milersättning för egen bil är 25 kr per mil 2026. För förmånsbil är den 12 kr per mil, eller 9,50 kr om bilen går helt på el.',
      'Skattefritt traktamente är 300 kr per hel dag 2026. Det kräver en tjänsteresa med övernattning mer än 50 km från både bostaden och arbetsplatsen.',
      'Betalar du mer än så är det överskjutande lön. Då ska skatt dras och arbetsgivaravgifter betalas på den delen.',
    ],
    body: [
      { t: 'p', x: 'Kör du din egen bil i jobbet får företaget betala tillbaka en schablon per mil utan skatt. Sover du borta på en tjänsteresa får du dessutom traktamente för maten.' },
      { t: 'p', x: 'Båda är skattefria upp till Skatteverkets belopp. Det som bestämmer hur de bokförs är om du driver aktiebolag eller enskild firma.' },

      { t: 'h2', x: 'Beloppen för 2026' },
      { t: 'table', caption: 'Skattefria belopp 2026 enligt Skatteverket', head: ['Ersättning', 'Belopp'], rows: [
        ['Egen bil', '25 kr per mil'],
        ['Förmånsbil, drivmedel du betalar själv', '12 kr per mil'],
        ['Förmånsbil som går helt på el', '9,50 kr per mil'],
        ['Traktamente, hel dag', '300 kr'],
        ['Traktamente, halv dag', '150 kr'],
      ] },
      { t: 'p', x: 'En mil är tio kilometer. Kör du 230 km blir det 23 mil och 575 kr med egen bil.' },

      { t: 'h2', x: 'Milersättning kräver en körjournal' },
      { t: 'p', x: 'Ersättningen gäller bara resor i tjänsten. Resor mellan bostaden och den vanliga arbetsplatsen räknas inte.' },
      { t: 'checklist', x: [
        'Datum för resan.',
        'Vart du åkte och varför, till exempel kundmöte hos Nordvik Bygg.',
        'Mätarställning vid start och slut, eller antal kilometer.',
      ] },
      { t: 'p', x: 'Körjournalen är underlaget för verifikationen. Spara den lika länge som bokföringen, alltså sju år.' },

      { t: 'h2', x: 'Aktiebolag: ersättningen går via lönen' },
      { t: 'p', x: 'I ett aktiebolag är du anställd, även som ägare. Milersättning och traktamente betalas ut till dig som skattefria ersättningar, oftast i samma körning som lönen.' },
      { t: 'table', caption: '23 mil med egen bil och en hel dag traktamente', head: ['Konto', 'Debet', 'Kredit'], rows: [
        ['7331 Skattefria bilersättningar', '575 kr', ''],
        ['7321 Skattefria traktamenten, Sverige', '300 kr', ''],
        ['1930 Företagskonto', '', '875 kr'],
      ] },
      { t: 'p', x: 'Ingen skatt dras och inga arbetsgivaravgifter betalas. I arbetsgivardeklarationen kryssar du bara i att den anställda fått bilersättning eller traktamente.' },

      { t: 'h2', x: 'Om du betalar mer än schablonen' },
      { t: 'p', x: 'Företaget får betala mer, till exempel 30 kr per mil. Då är 25 kr skattefritt och resten lön.' },
      { t: 'p', x: 'På den överskjutande delen drar du skatt och betalar arbetsgivaravgifter, precis som på vanlig lön. Den bokförs på ett lönekonto och tas med som lön i arbetsgivardeklarationen.' },

      { t: 'h2', x: 'Enskild firma: ett avdrag, ingen lön' },
      { t: 'p', x: 'I en enskild firma kan du inte betala lön till dig själv. Kör du din privata bil i firman får du i stället dra av 25 kr per mil som en kostnad.' },
      { t: 'table', caption: '23 mil med privat bil i enskild firma', head: ['Konto', 'Debet', 'Kredit'], rows: [
        ['5800 Resekostnader', '575 kr', ''],
        ['2018 Egna insättningar', '', '575 kr'],
      ] },
      { t: 'p', x: 'Inga pengar flyttas. Egna insättningar visar att du har bidragit med bilen. Läs mer i [bokföring i enskild firma](/blogg/enskild-firma-bokforing-ne).' },

      { t: 'h2', x: 'Traktamente: när gäller det?' },
      { t: 'ul', x: [
        'Resan är en tjänsteresa och du övernattar borta.',
        'Du är mer än 50 km från både din bostad och din vanliga arbetsplats.',
        'Avresedagen räknas som hel dag om du åker före kl. 12, hemresedagen om du kommer hem efter kl. 19. Annars är de halva dagar.',
      ] },
      { t: 'p', x: 'Bjuder någon på maten, till exempel frukost på hotellet, ska traktamentet minskas. Skatteverket har en tabell för hur mycket.' },
      { t: 'callout', kind: 'tips', title: 'Hotellet är inte traktamente', x: 'Logi betalas mot kvitto och bokförs som en vanlig resekostnad. Traktamentet är bara för mat och småutgifter.' },

      { t: 'h2', x: 'Så gör du i Bokix' },
      { t: 'p', x: 'I lönekörningen lägger du till **Milersättning** och skriver antal mil, eller **Traktamente** och antal dagar. Bokix bokför på 7331 och 7321 och kryssar i rätt rutor i arbetsgivardeklarationen.' },
      { t: 'p', x: 'Läs mer om [lön i Bokix](/lon).' },
    ],
    faq: [
      { q: 'Hur mycket är milersättningen 2026?', a: '25 kr per mil för egen bil. För förmånsbil är det 12 kr per mil, eller 9,50 kr per mil om bilen går helt på el. Beloppen gäller när den anställda själv betalar drivmedlet.' },
      { q: 'Vilket konto används för milersättning?', a: '7331 Skattefria bilersättningar i ett aktiebolag. Den del som är över schablonen är lön och bokförs som lön.' },
      { q: 'Hur mycket är traktamentet 2026?', a: '300 kr för en hel dag och 150 kr för en halv dag, vid tjänsteresa med övernattning mer än 50 km från både bostaden och arbetsplatsen.' },
      { q: 'Kan jag få milersättning i enskild firma?', a: 'Du kan inte betala ut ersättning till dig själv, men du får dra av 25 kr per mil som kostnad när du kör din privata bil i firman.' },
    ],
  },
  {
    slug: 'bokfora-friskvard',
    path: '/blogg/bokfora-friskvard',
    category: 'Lön',
    title: 'Bokföra friskvårdsbidrag',
    seoTitle: 'Bokföra friskvårdsbidrag 2026: konto och moms',
    seoDescription: 'Friskvårdsbidraget är skattefritt upp till 5 000 kr per år. Så bokför du det, varför momsen inte dras av och vad som händer om bidraget blir högre.',
    excerpt: 'Upp till 5 000 kr om året, utan skatt. Så bokförs det.',
    image: '/blog/bokfora-friskvard-hero.jpg',
    imageAlt: 'Tecknad yogamatta, två hantlar och en vattenflaska bredvid ett kvitto',
    datePublished: '2026-11-06',
    dateModified: '2026-11-06',
    readTime: '~4 min läsning',
    tldr: [
      'Friskvårdsbidrag är skattefritt upp till 5 000 kr per anställd och år, moms inräknad. Blir det mer beskattas hela beloppet.',
      'Den anställda betalar själv och får tillbaka pengarna mot kvitto. Bokför det på 7699 Övriga personalkostnader.',
      'Företaget drar inte av någon moms, eftersom det är den anställda som har köpt kortet.',
    ],
    body: [
      { t: 'p', x: 'Friskvårdsbidrag är pengar till gym, simhall, yoga eller annan motion. Det är frivilligt för arbetsgivaren, men har du anställda är det en av de få förmånerna som är helt skattefri.' },

      { t: 'h2', x: 'Reglerna i korthet' },
      { t: 'ul', x: [
        'Högst **5 000 kr per år** och anställd, moms inräknad.',
        'Bidraget ska erbjudas **all personal** på samma villkor.',
        'Aktiviteten ska vara motion eller enklare friskvård. Golf och ridning räknas sedan 2024.',
        'Massage är skattefri upp till **1 000 kr per tillfälle**.',
        'Pengarna betalas ut i efterhand mot kvitto.',
      ] },
      { t: 'p', x: 'Arbetsgivaren bestämmer själv beloppet, så länge det håller sig under gränsen.' },

      { t: 'h2', x: 'Bokföringen när pengarna betalas tillbaka' },
      { t: 'p', x: 'Den anställda köper ett gymkort för 3 600 kr och lämnar in kvittot. Företaget betalar tillbaka hela beloppet.' },
      { t: 'table', caption: 'Friskvårdsbidrag på 3 600 kr', head: ['Konto', 'Debet', 'Kredit'], rows: [
        ['7699 Övriga personalkostnader', '3 600 kr', ''],
        ['1930 Företagskonto', '', '3 600 kr'],
      ] },
      { t: 'p', x: 'Kostnaden är avdragsgill för företaget. Bidraget tas inte med i arbetsgivardeklarationen, så länge det är skattefritt.' },

      { t: 'h2', x: 'Varför momsen inte dras av' },
      { t: 'p', x: 'Kvittot står på den anställda, och det är den anställda som har köpt kortet. Företaget har inte köpt något och kan därför inte dra av momsen.' },
      { t: 'p', x: 'Hela beloppet, moms inräknad, bokförs som kostnad. Det är också därför gränsen på 5 000 kr gäller med momsen inräknad.' },

      { t: 'h2', x: 'Om bidraget blir högre än 5 000 kr' },
      { t: 'p', x: 'Då är inte bara överskottet skattepliktigt, utan hela bidraget. Betalar du 6 000 kr blir alla 6 000 kr lön.' },
      { t: 'p', x: 'Du drar skatt och betalar arbetsgivaravgifter på hela beloppet, och tar med det i arbetsgivardeklarationen. Håll därför koll på hur mycket varje anställd har fått under året.' },
      { t: 'callout', kind: 'tips', title: 'Spara kvittona', x: 'Kvittot ska visa vad som köpts, när och av vem. Personnummer behövs inte. Spara det som underlag i sju år, som all bokföring.' },

      { t: 'h2', x: 'Gäller det ägaren?' },
      { t: 'p', x: 'I ett aktiebolag är du anställd och kan få friskvårdsbidrag, om det erbjuds all personal.' },
      { t: 'p', x: 'I en enskild firma eller ett handelsbolag är du inte anställd. Då kan du inte ge dig själv friskvårdsbidrag, men dina anställda kan få det.' },

      { t: 'h2', x: 'Så gör du i Bokix' },
      { t: 'p', x: 'Lägg in kvittot under Underlag och välj att en anställd betalade. Välj konto 7699 och ingen moms. Pengarna betalas tillbaka i nästa lönekörning som ett skattefritt utlägg.' },
      { t: 'p', x: 'Läs mer om [lön i Bokix](/lon).' },
    ],
    faq: [
      { q: 'Hur mycket friskvårdsbidrag är skattefritt?', a: 'Upp till 5 000 kr per anställd och år, moms inräknad. Blir bidraget högre beskattas hela beloppet som lön.' },
      { q: 'Vilket konto ska friskvårdsbidrag bokföras på?', a: '7699 Övriga personalkostnader. Kostnaden är avdragsgill för företaget.' },
      { q: 'Får företaget dra av momsen på friskvårdsbidrag?', a: 'Nej. När den anställda själv har köpt kortet och får pengarna tillbaka är det den anställda som är köpare. Hela beloppet bokförs som kostnad.' },
      { q: 'Kan jag ge mig själv friskvårdsbidrag i enskild firma?', a: 'Nej. Du är inte anställd i din egen enskilda firma. I ett aktiebolag går det, om bidraget erbjuds all personal.' },
    ],
  },
  {
    slug: 'bokfora-representation',
    path: '/blogg/bokfora-representation',
    category: 'Bokföring',
    title: 'Bokföra representation',
    seoTitle: 'Bokföra representation 2026: lunch, fika och moms',
    seoDescription: 'Så bokför du kundlunch, fika och personalfest. Moms dras av på högst 300 kr per person, fika upp till 60 kr är avdragsgill. Med konton och räkneexempel.',
    excerpt: 'Kundlunch, fika och personalfest med rätt konton och moms.',
    image: '/blog/bokfora-representation-hero.jpg',
    imageAlt: 'Tecknat bord med en tallrik mat, två kaffekoppar och ett kvitto',
    datePublished: '2026-10-29',
    dateModified: '2026-10-29',
    readTime: '~6 min läsning',
    tldr: [
      'Lunch och middag med kunder ger inget avdrag i skatten. Bokför dem på 6072 Representation, ej avdragsgill.',
      'Momsen får du dra av på högst 300 kr exklusive moms per person. Med 12 % moms på maten blir det 36 kr per person.',
      'Fika för högst 60 kr exklusive moms per person är avdragsgill och bokförs på 6071 Representation, avdragsgill.',
    ],
    body: [
      { t: 'p', x: 'Bjuder du en kund på lunch eller personalen på julbord är det **representation**. Reglerna är olika för skatten och för momsen, och det är där det oftast blir fel.' },

      { t: 'h2', x: 'Måltider ger inget avdrag i skatten' },
      { t: 'p', x: 'Sedan 2017 får företag inte dra av kostnaden för lunch och middag i skatten. Kostnaden bokförs ändå, men på ett konto som inte minskar vinsten.' },
      { t: 'p', x: 'Momsen är en annan sak. Den får du dra av upp till en gräns, så länge representationen har samband med verksamheten.' },

      { t: 'h2', x: 'Hur mycket moms får du dra av?' },
      { t: 'p', x: 'Du får dra av moms på högst **300 kr exklusive moms per person och tillfälle**. Det gäller både kunder och personal.' },
      { t: 'ul', x: [
        'Mat och alkoholfri dryck på restaurang har 12 % moms. Avdraget blir högst 36 kr per person.',
        'Är det bara alkohol, 25 % moms, blir avdraget högst 75 kr per person.',
        'Står mat och alkohol på samma nota får du använda Skatteverkets schablon: 46 kr per person.',
      ] },
      { t: 'p', x: 'Moms över gränsen bokförs som en del av kostnaden.' },

      { t: 'h2', x: 'Konton för kunder och andra utanför företaget' },
      { t: 'ul', x: [
        '**6071 Representation, avdragsgill**: fika, kaffe och smörgås för högst 60 kr exklusive moms per person.',
        '**6072 Representation, ej avdragsgill**: lunch, middag och fika som kostar mer.',
        '**2641 Debiterad ingående moms**: momsen du får dra av.',
      ] },

      { t: 'h2', x: 'Exempel: kundlunch för två' },
      { t: 'p', x: 'Lunchen kostar 800 kr med 12 % moms. Det är 714,29 kr för maten och 85,71 kr i moms.' },
      { t: 'p', x: 'För två personer får du dra av moms på högst 600 kr, alltså **72 kr**. Resten av momsen, 13,71 kr, läggs på kostnaden.' },
      { t: 'table', caption: 'Kundlunch för två, betald med företagskortet', head: ['Konto', 'Debet', 'Kredit'], rows: [
        ['6072 Representation, ej avdragsgill', '728 kr', ''],
        ['2641 Debiterad ingående moms', '72 kr', ''],
        ['1930 Företagskonto', '', '800 kr'],
      ] },

      { t: 'h2', x: 'Fika är avdragsgill' },
      { t: 'p', x: 'Kaffe, bulle, frukt eller en smörgås på ett möte är enklare förtäring. Kostar det högst 60 kr exklusive moms per person får du dra av både kostnaden och hela momsen. Kontot är 6071.' },

      { t: 'h2', x: 'Personalfest och julbord' },
      { t: 'ul', x: [
        '**Mat och dryck**: inget avdrag i skatten, konto 7632. Moms dras av på högst 300 kr per person.',
        '**Lokal, musik och underhållning**: avdragsgillt upp till 180 kr exklusive moms per person, konto 7631.',
        'För de anställda är personalfesten skattefri högst två gånger per år.',
      ] },

      { t: 'h2', x: 'Skriv på kvittot vem som var där' },
      { t: 'p', x: 'Ett kvitto räcker inte som underlag för representation. Skriv till:' },
      { t: 'checklist', x: [
        'Vilka som deltog, både gäster och egna anställda.',
        'Vilket företag gästerna kommer från.',
        'Varför ni träffades, till exempel en offert eller ett nytt projekt.',
      ] },

      { t: 'h2', x: 'Så gör du i Bokix' },
      { t: 'p', x: 'Fota kvittot och välj representation. Bokix frågar hur många som var med och om det var mat, fika eller kringkostnader. Sedan räknar Bokix ut hur mycket moms som får dras av och väljer konto.' },
      { t: 'p', x: 'Prova med ett eget kvitto i [kvittoskannern](/verktyg/skanna-kvitto).' },
    ],
    faq: [
      { q: 'Är kundlunch avdragsgill?', a: 'Inte i skatten. Lunch och middag bokförs på 6072 Representation, ej avdragsgill. Momsen får du dra av på högst 300 kr exklusive moms per person.' },
      { q: 'Hur mycket moms får man dra av på representation?', a: 'Moms på högst 300 kr exklusive moms per person och tillfälle. Med 12 % moms blir det 36 kr per person. Står mat och alkohol på samma nota kan du använda schablonen 46 kr per person.' },
      { q: 'Är fika avdragsgill?', a: 'Ja, om det är enklare förtäring som kostar högst 60 kr exklusive moms per person. Den bokförs på 6071 Representation, avdragsgill.' },
      { q: 'Vilket konto används för personalfest?', a: '7632 för mat och dryck, som inte är avdragsgill i skatten. 7631 för lokal, musik och underhållning upp till 180 kr exklusive moms per person.' },
    ],
  },
  {
    slug: 'bokfora-stripe',
    path: '/blogg/bokfora-stripe',
    category: 'Bokföring',
    title: 'Så bokför du Stripe',
    seoTitle: 'Så bokför du Stripe: avgifter och utbetalningar',
    seoDescription: 'Så bokför du Stripe: kortbetalning på fakturan, webbshop, Stripes avgift, återbetalningar och utbetalningen till banken. Med konton och exempel.',
    excerpt: 'Kortbetalningar, avgifter och utbetalningen till banken.',
    image: '/blog/bokfora-stripe-hero.jpg',
    imageAlt: 'Tecknad utbetalningsspecifikation från Stripe med en fakturabetalning, webbshopsköp, Stripes avgift och en återbetalning, bredvid en stapel mynt',
    datePublished: '2026-10-17',
    dateModified: '2026-10-17',
    readTime: '~5 min läsning',
    tldr: [
      'Pengarna landar först på ditt Stripe-saldo. Bokför saldot på ett eget konto, till exempel 1686, och flytta det till 1930 när Stripe betalar ut.',
      'Stripes avgift bokförs på 6570 Bankkostnader. Själva kortavgiften är utan moms.',
      'Bokför varje betalning för sig, inte bara utbetalningen. Annars blir momsen och försäljningen fel.',
    ],
    body: [
      { t: 'p', x: 'Stripe används på två sätt i ett litet företag. Kunden betalar **fakturan med kort**, eller så säljer du direkt via Stripe i en webbshop, en betallänk eller en prenumeration.' },
      { t: 'p', x: 'Båda ska bokföras. Och i båda fallen kommer pengarna till banken senare, efter att Stripe dragit sin avgift.' },

      { t: 'h2', x: 'Pengarna stannar först hos Stripe' },
      { t: 'p', x: 'När kunden betalar hamnar pengarna på ditt **Stripe-saldo**. Stripe drar sin avgift direkt.' },
      { t: 'p', x: 'Några dagar senare betalar Stripe ut till ditt bankkonto. En utbetalning innehåller ofta flera betalningar, minus avgifter och återbetalningar.' },
      { t: 'p', x: 'Därför går det inte att bokföra bara utbetalningen. Då försvinner avgiften, momsen blir fel och ingen faktura blir betald.' },

      { t: 'h2', x: 'Stripe-saldot får ett eget konto' },
      { t: 'p', x: 'Behandla saldot som ett eget litet konto. I BAS 2026 passar **1686 Fordringar för kontokort och kuponger**. Tidigare användes ofta 1580.' },
      { t: 'p', x: 'Allt som händer i Stripe går via det kontot. När utbetalningen kommer flyttas pengarna till **1930 Företagskonto**, och 1686 går ner till noll igen.' },
      { t: 'table', caption: 'Kunden betalar en faktura på 1 250 kr med kort', head: ['Händelse', 'Debet', 'Kredit'], rows: [
        ['Kunden betalar fakturan', '1686 Stripe-saldo 1 250', '1510 Kundfordringar 1 250'],
        ['Stripes avgift', '6570 Bankkostnader 22', '1686 Stripe-saldo 22'],
        ['Stripe betalar ut', '1930 Företagskonto 1 228', '1686 Stripe-saldo 1 228'],
      ] },
      { t: 'p', x: 'Momsen på fakturan bokfördes redan när du skickade den. Betalningen nollar bara kundfordran.' },

      { t: 'h2', x: 'Försäljning utan faktura bokförs med moms' },
      { t: 'p', x: 'Säljer du i en webbshop eller via en betallänk finns ingen faktura. Då är betalningen själva försäljningen, och momsen bokförs samtidigt.' },
      { t: 'table', caption: 'Webbshopsköp på 500 kr med 25 % moms', head: ['Konto', 'Debet', 'Kredit'], rows: [
        ['1686 Stripe-saldo', '500', ''],
        ['3001 Försäljning 25 % moms', '', '400'],
        ['2611 Utgående moms 25 %', '', '100'],
      ] },
      { t: 'p', x: 'Säljer du böcker eller livsmedel gäller 6 % (för livsmedel tillfälligt till och med 2027, annars 12 %). Säljer du till företag i andra EU-länder kan det vara omvänd moms. Läs mer i [momsdeklaration steg för steg](/blogg/moms-deklaration-steg-for-steg).' },

      { t: 'h2', x: 'Stripes kortavgift är utan moms' },
      { t: 'p', x: 'Avgiften för att ta emot en kortbetalning är en finansiell tjänst. Den har ingen moms, varken att dra av eller att redovisa som omvänd moms.' },
      { t: 'p', x: 'Andra Stripe-tjänster, som Billing eller Radar, kan ha moms. Stripe skickar en månadsfaktura för avgifterna. Spara den som underlag.' },

      { t: 'h2', x: 'Återbetalningar vänder försäljningen' },
      { t: 'p', x: 'När du betalar tillbaka till en kund bokförs försäljningen och momsen i omvänd riktning. Pengarna går ut från Stripe-saldot, 1686.' },

      { t: 'h2', x: 'Utbetalningen bokförs en gång' },
      { t: 'p', x: 'Utbetalningen syns både i Stripe och på ditt bankkontoutdrag. Bokför den bara på ett av ställena. Annars hamnar pengarna två gånger på 1930.' },
      { t: 'callout', kind: 'tips', title: 'Stäm av 1686 varje månad', x: 'Saldot på 1686 ska vara samma som ditt saldo i Stripe. Skiljer det sig har en betalning, avgift eller utbetalning inte bokförts.' },

      { t: 'h2', x: 'Så gör Bokix det åt dig' },
      { t: 'p', x: 'Kopplar du Stripe till Bokix får fakturan en **Betala nu**-knapp. Kunden betalar med kort, Apple Pay eller Google Pay, och fakturan bokförs som betald mot 1686.' },
      { t: 'p', x: 'Varje morgon hämtar Bokix alla nya transaktioner från Stripe: betalningar, avgifter, återbetalningar och utbetalningar. När du kopplar Stripe kommer de senaste 90 dagarna direkt.' },
      { t: 'image', shot: 'stripe' },
      { t: 'steps', x: [
        { h: 'Avgifter och utbetalningar', p: 'Allt kommer från Stripe, så de bokförs med ett klick. Med Bokför alla säkra tar du alla på en gång.' },
        { h: 'Försäljning utan faktura', p: 'Du väljer momssats och intäktskonto. Bokix föreslår det du valde förra gången, men gissar aldrig.' },
        { h: 'Återbetalningar', p: 'Bokförs på samma sätt, i omvänd riktning.' },
      ] },
      { t: 'p', x: 'Läs mer om kopplingen på [Integrationer](/integrationer), eller hur fakturan fungerar i [faktureringsprogrammet](/faktureringsprogram).' },
    ],
    faq: [
      { q: 'Vilket konto ska Stripe-saldot bokföras på?', a: '1686 Fordringar för kontokort och kuponger i BAS 2026. Tidigare användes 1580. Kontot går ner till noll när Stripe betalar ut till banken.' },
      { q: 'Har Stripes avgift moms?', a: 'Avgiften för kortbetalningar är en momsfri finansiell tjänst. Andra tjänster, som Stripe Billing eller Radar, kan ha moms med omvänd skattskyldighet.' },
      { q: 'Räcker det att bokföra utbetalningen från Stripe?', a: 'Nej. Utbetalningen är flera betalningar minus avgifter. Varje försäljning och avgift behöver bokföras för sig, så att moms och resultat blir rätt.' },
    ],
  },
  {
    slug: 'valja-bokforingsprogram',
    path: '/blogg/valja-bokforingsprogram',
    category: 'Kom igång',
    title: 'Så väljer du bokföringsprogram',
    seoTitle: 'Bokföringsprogram för småföretag: så väljer du rätt',
    seoDescription: 'Vad ska ett bokföringsprogram klara för just ditt företag? Nio saker att jämföra, vad varje bolagsform behöver och när ett program inte passar.',
    excerpt: 'Nio saker att jämföra innan du bestämmer dig.',
    image: '/blog/valja-bokforingsprogram-hero.jpg',
    imageAlt: 'Tecknad checklista med saker att jämföra, en blyertspenna och en lapp som frågar vad som ingår i priset',
    datePublished: '2026-10-12',
    dateModified: '2026-10-12',
    readTime: '~7 min läsning',
    tldr: [
      'Börja med din bolagsform. Enskild firma behöver NE-bilagan, aktiebolag behöver INK2 och årsredovisning.',
      'Jämför vad som ingår i priset, inte bara grundpriset. Lön, fakturor och kvitton kostar extra i en del program.',
      'Se till att du kan ta med bokföringen ut igen. SIE4 är standardformatet som alla svenska program kan läsa.',
    ],
    body: [
      { t: 'p', x: 'Alla bokföringsprogram i Sverige följer samma lag och samma kontoplan, BAS. Skillnaden är vad programmet gör åt dig och vad som ingår i priset.' },
      { t: 'p', x: 'Välj efter ditt företag, inte efter vem som syns mest.' },

      { t: 'h2', x: 'Börja med din bolagsform' },
      { t: 'p', x: 'Bolagsformen avgör vad programmet måste klara när året är slut. Den löpande bokföringen är lik för alla, men deklarationen och bokslutet skiljer sig.' },
      { t: 'table', caption: 'Vad bolagsformen kräver vid årets slut', head: ['Bolagsform', 'Deklaration', 'Bokslut'], rows: [
        ['Enskild firma', 'NE-bilagan i din egen deklaration', 'Förenklat årsbokslut (K1) om omsättningen normalt är högst 3 miljoner kr'],
        ['Aktiebolag', 'Inkomstdeklaration 2 (INK2)', 'Årsredovisning (K2 eller K3) till Bolagsverket inom sju månader'],
        ['Handelsbolag och KB', 'Inkomstdeklaration 4 (INK4), och delägarna deklarerar sin andel (N3A)', 'Årsbokslut, årsredovisning bara för större bolag'],
        ['Ekonomisk förening', 'Inkomstdeklaration 2 (INK2)', 'Årsredovisning'],
      ] },
      { t: 'p', x: 'Läs mer om vad Bokix gör för din bolagsform: [enskild firma](/bokforingsprogram-enskild-firma), [aktiebolag](/bokforingsprogram-aktiebolag), [handelsbolag](/bokforingsprogram-handelsbolag) och [ekonomisk förening](/bokforingsprogram-ekonomisk-forening).' },
      { t: 'image', shot: 'startsida', caption: 'Så ser startsidan ut i Bokix: resultatet hittills i år och det som ska göras.' },

      { t: 'h2', x: 'Nio saker att jämföra' },
      { t: 'checklist', x: [
        'Behöver du kunna debet och kredit, eller finns det ett enkelt läge där du väljer vad som hänt?',
        'Kan kvitton läsas av från ett foto, så att du slipper skriva in belopp och moms själv?',
        'Klarar fakturorna det du behöver: egen logga, ROT och RUT, kortbetalning?',
        'Räknas momsdeklarationen fram ur bokföringen, för din period (månad, kvartal eller år)?',
        'Ingår lön med skattetabeller, arbetsgivardeklaration (AGI) och lönebesked, eller kostar det extra?',
        'Klarar programmet bokslutet för din bolagsform: NE-bilaga, INK2 eller årsredovisning?',
        'Hur kommer banken in i bokföringen: direkt bankkoppling eller kontoutdrag som fil?',
        'Kan du flytta in din gamla bokföring, och ta med den ut igen, med en SIE4-fil?',
        'Vad ingår i priset? Räkna på hela året med det du faktiskt använder.',
      ] },
      { t: 'callout', kind: 'tips', title: 'Prova med ditt eget underlag', x: 'De flesta program har en gratis provperiod. Lägg in några riktiga kvitton och en faktura under provperioden i stället för att bara titta runt. Då märker du snabbt vad som går smidigt och vad som skaver.' },

      { t: 'h2', x: 'Vad ett bokföringsprogram kostar' },
      { t: 'p', x: 'Priserna ligger ofta mellan ett hundratal och några hundra kronor i månaden. Men grundpriset säger lite, eftersom lön, fler användare eller kvitton kan kosta extra.' },
      { t: 'p', x: 'Räkna på det du faktiskt kommer att använda, och kolla om priset är med eller utan moms.' },
      { t: 'p', x: 'Bokix kostar 129 kr/mån utan anställda och 179 kr/mån med anställda, med årsplan 109 respektive 149 kr/mån. Ingen moms tillkommer. Se [priser](/priser).' },

      { t: 'h2', x: 'Att byta program är enklare än det låter' },
      { t: 'p', x: 'Alla svenska bokföringsprogram kan spara bokföringen som en SIE4-fil. Den läser du in i det nya programmet, och då följer kontoplan, verifikationer och balanser med.' },
      { t: 'p', x: 'Kundregister och kvittobilder följer oftast inte med, så spara dem från det gamla programmet. Läs mer i [Flytta bokföringen med SIE4](/blogg/sie4-flytta-bokforing).' },

      { t: 'h2', x: 'När Bokix inte passar' },
      { t: 'p', x: 'Bokix är byggt för småföretag som vill ha det enkelt. Det passar sämre om du behöver något av det här:' },
      { t: 'ul', x: [
        'Direkt bankkoppling. Bokix läser in kontoutdrag som fil.',
        'E-faktura via Peppol, som Bokix inte har.',
        'Att programmet lämnar in deklarationer automatiskt. I Bokix laddar du ned filen och lämnar in själv med BankID.',
        'Fler än tre personer som ska arbeta i bokföringen.',
      ] },
      { t: 'p', x: 'Passar inget av det in på dig är Bokix värt att prova. De första 30 dagarna är gratis.' },
    ],
    faq: [
      { q: 'Vilket bokföringsprogram är bäst för småföretag?', a: 'Det som klarar din bolagsform hela året, som du förstår utan att kunna bokföring och där det du använder ingår i priset. Jämför de nio punkterna i guiden och prova med ditt eget underlag under provperioden.' },
      { q: 'Behöver jag ett bokföringsprogram?', a: 'Lagen kräver att du bokför, inte att du använder ett program. Men ett program räknar fram momsen och bokslutet ur det du redan bokfört och sparar underlagen på samma ställe, vilket sparar mycket tid och minskar risken för fel.' },
      { q: 'Vad kostar ett bokföringsprogram?', a: 'Ofta mellan ett hundratal och några hundra kronor i månaden. Jämför vad som ingår, eftersom lön, fler användare och kvittohantering är tillägg i en del program.' },
      { q: 'Kan jag byta bokföringsprogram mitt i året?', a: 'Ja. Exportera en SIE4-fil ur det gamla programmet och läs in den i det nya. Många byter vid ett periodskifte, till exempel vid ett nytt kvartal, för att det blir enklast att stämma av.' },
      { q: 'Vilket bokföringsprogram passar en enskild firma?', a: 'Ett som ger dig NE-bilagan ur bokföringen och klarar moms och fakturor utan att du behöver kunna debet och kredit. Läs mer om Bokix för enskild firma.' },
    ],
  },
  {
    slug: 'enkel-bokforing',
    path: '/enkel-bokforing',
    category: 'Så funkar Bokix',
    title: 'Från kvitto till moms',
    seoTitle: 'Enkel bokföring: från kvitto till moms',
    seoDescription: 'Så sköter Bokix jobbet mellan kvitto och moms: kvitton läses av, fakturor bokförs och det osäkra hamnar i Granskning. Du behöver inte kunna bokföring.',
    excerpt: 'Så tar Bokix hand om jobbet mellan kvittot och deklarationen.',
    image: '/blog/enkel-bokforing.jpg',
    imageAlt: 'Tecknat kvitto från en kontorshandel bredvid en telefon som visar belopp, moms och konto, med en stämpel där det står Bokförd',
    datePublished: '2026-09-13',
    dateModified: '2026-09-20',
    readTime: '~8 min läsning',
    tldr: [
      'Bokix gör grovjobbet: läser av kvitton, bokför fakturor, matchar betalningar och kontoutdrag och förbereder momsen.',
      'Det som är osäkert gissas aldrig fram i tysthet. Det hamnar i Granskning, med anledningen utskriven, och du avgör det.',
      'Moms ingår i båda prisnivåerna, lön i nivån med personal, och hela bokföringen går alltid att exportera som SIE4.',
    ],
    body: [
      { t: 'p', x: 'Bokföring är en lång rad små händelser: ett kvitto, en faktura, en betalning. Varje händelse ska bli en verifikation med rätt konto och rätt moms. Det är där tiden går.' },
      { t: 'p', x: 'Bokix har en enkel regel: **det du inte kan gör Bokix åt dig, och det som är osäkert gissas aldrig fram.** Så här fungerar det, från kvitto till moms.' },

      { t: 'h2', x: 'Så delas jobbet mellan dig och Bokix' },
      { t: 'p', x: 'Din del är den som bara du kan göra: fota kvittot, skriva fakturan och avgöra det som är oklart. Resten sköter Bokix.' },
      { t: 'table', caption: 'Vem gör vad', head: ['Du', 'Bokix'], rows: [
        ['Fotar kvittot eller laddar upp en pdf', 'Läser av datum, belopp, moms och kvittonummer'],
        ['Skriver och skickar fakturan', 'Bokför den, matchar kortbetalningen och håller koll på förfallodatum'],
        ['Läser in kontoutdraget från banken', 'Matchar raderna mot dina obetalda fakturor'],
        ['Avgör det som är osäkert', 'Samlar det i Granskning, med anledningen utskriven'],
        ['Lämnar in momsdeklarationen', 'Sammanställer den ruta för ruta och påminner i god tid'],
      ] },
      { t: 'diagram', id: 'enkel-flow', caption: 'Varje händelse tar en av två vägar. Det säkra blir en verifikation, det osäkra stannar i Granskning tills du har avgjort det.' },

      { t: 'h2', x: 'Kvitton: fota, så läser Bokix' },
      { t: 'p', x: 'Du behöver inte skriva in datum och belopp själv:' },
      { t: 'steps', x: [
        { h: 'Fota eller ladda upp', p: 'Ta en bild med mobilen, eller ladda upp en bild eller pdf. Texten läses direkt i webbläsaren.' },
        { h: 'Bokix fyller i', p: 'Datum, belopp, momssats och kvittonummer fylls i. Har du bokfört samma butik förut fylls även kontot i, som förra gången. Annars väljer du kontot själv, Bokix gissar inte.' },
        { h: 'Du kontrollerar', p: 'Varje avläst fält har en liten markering, och den försvinner så fort du ändrar fältet själv. Det du ser är alltid ett förslag, aldrig ett påstående.' },
      ] },
      { t: 'callout', kind: 'tips', title: 'Varför ett förslag och inte en automatik?', x: 'En avläsning kan ha fel: en fläck, ett vikt hörn eller en handlare som skriver ut momsen på ett ovanligt sätt. Genom att alltid visa avläsningen som något du kan ändra fångar du felet innan det hamnar i bokföringen. Vill du se hur avläsningen fungerar utan att skapa konto kan du prova det gratis: [Skanna kvitto](/verktyg/skanna-kvitto).' },

      { t: 'h2', x: 'Fakturor: skriv, skicka, bocka av' },
      { t: 'p', x: 'Du väljer bland fyra fakturamallar och lägger till din egen logotyp.' },
      { t: 'ul', x: [
        '**Kortbetalning på fakturan.** Kunden kan betala direkt på fakturan via Stripe. Betalningen matchas mot rätt faktura och blir en färdig verifikation, utan att du behöver stämma av något i efterhand.',
        '**Påminnelser.** När en faktura passerat förfallodatum skickas en betalningspåminnelse automatiskt.',
        '**ROT och RUT.** Avdraget räknas på arbetskostnaden och visas både på fakturan och i underlaget till Skatteverket.',
        '**Leverantörsfakturor.** De registreras snabbt och bokförs automatiskt när du valt konto.',
        '**Din avsändare.** Fakturan kan skickas från din egen e-postdomän i stället för en delad avsändaradress.',
      ] },

      { t: 'h2', x: 'Granskning: det osäkra stannar hos dig' },
      { t: 'p', x: 'Ett suddigt kvitto, en Swish utan tydlig avsändare eller en summa som inte går ihop. Där blir en gissning dyr.' },
      { t: 'diagram', id: 'review-queue', caption: 'Så kan Granskning se ut. Varje rad har en tydlig anledning till att Bokix stannade.' },
      { t: 'p', x: 'Därför hamnar sådant i Granskning, med anledningen utskriven. Bokix föreslår konto utifrån det du bokfört förut, men du bestämmer. Du ser felet samma dag, inte tre månader senare.' },
      { t: 'callout', kind: 'info', title: 'Tyst gissning är det som blir dyrt', x: 'Ett fel som bokförts i tysthet syns först vid bokslut eller när revisorn frågar. Ett fel som Bokix stannar på syns direkt, med orsaken bredvid. Därför är Granskning en funktion och inte ett undantag.' },

      { t: 'h2', x: 'Kontoutdrag: läs in filen, ingen bankinloggning' },
      { t: 'steps', x: [
        { h: 'Exportera filen', p: 'Hämta kontoutdraget som en fil ur din internetbank. Det fungerar på samma sätt oavsett vilken bank du har.' },
        { h: 'Läs in den i Bokix', p: 'Filen läser du in precis som vanligt. Du behöver aldrig lämna ut några bankuppgifter eller inloggningar.' },
        { h: 'Raderna matchas', p: 'Transaktionerna matchas mot dina obetalda kund- och leverantörsfakturor, så att de som är betalda kan bockas av.' },
      ] },
      { t: 'p', x: 'Vill du se hur exporten går till i just din bank finns en guide här: [Koppla banken till Bokix](/koppla-bank).' },

      { t: 'h2', x: 'Moms, lön och skatt: förberett åt dig' },
      { t: 'h3', x: 'Momsdeklarationen' },
      { t: 'p', x: 'Bokix sammanställer momsdeklarationen ruta för ruta, som pdf och som eSKD-fil som du laddar upp hos Skatteverket. Satserna 25, 12 och 6 % stöds. Du får en påminnelse i god tid före varje deadline.' },
      { t: 'h3', x: 'Lön och personal' },
      { t: 'p', x: 'Har du anställda gör lönekörningen det här åt dig:' },
      { t: 'ul', x: [
        'Skatteavdrag enligt Skatteverkets skattetabeller.',
        'Lönebesked som pdf till varje anställd.',
        'Arbetsgivaravgifter efter ålder och semesteravsättning.',
        'En AGI-fil till Skatteverket och en betalfil till banken.',
      ] },
      { t: 'p', x: 'Lön ingår i nivån med personal.' },
      { t: 'h3', x: 'Bokslut' },
      { t: 'p', x: 'Ett bokslutsflöde stämmer av och låser räkenskapsåret. För aktiebolag förbereds också inkomstdeklaration 2 med räkenskapsschema (INK2R) och SRU-filer.' },
      { t: 'callout', kind: 'tips', title: 'Aldrig skickat utan din signatur', x: 'Allt som ska in hos Skatteverket förbereds åt dig, men skickas aldrig automatiskt. Du kontrollerar och lämnar in själv.' },

      { t: 'h2', x: 'För vilka passar Bokix?' },
      { t: 'p', x: 'Enskild firma, aktiebolag, handelsbolag, kommanditbolag, ekonomisk och ideell förening samt stiftelse. Bokix känner av bolagsformen från organisationsnumret. Du kan ha flera företag och bjuda in din redovisningskonsult utan kostnad.' },

      { t: 'h2', x: 'Ingen inlåsning' },
      { t: 'p', x: 'Hela bokföringen går att spara som en SIE4-fil, standarden alla svenska program kan läsa. Du behöver inte fråga oss om lov. Läs mer i [Flytta bokföringen med SIE4](/blogg/sie4-flytta-bokforing).' },

      { t: 'h2', x: 'Vad kostar det?' },
      { t: 'p', x: '**129 kr/mån** utan anställda och **179 kr/mån** med anställda. Fakturor, bokföring och moms ingår i båda, och månadsplanen har ingen bindningstid. Priserna är slutbelopp.' },
      { t: 'p', x: 'De första 30 dagarna är gratis. Avslutar du innan dess kostar det ingenting. Se [Priser](/priser).' },
    ],
    faq: [
      { q: 'Behöver jag kunna bokföring sedan innan?', a: 'Nej. Verifikationer skapas automatiskt utifrån dina kvitton och fakturor. Det enda som kräver din uppmärksamhet hamnar i Granskning, med tydlig anledning till varför. Resten sköts av Bokix.' },
      { q: 'Hur läser Bokix av mina kvitton?', a: 'Fota kvittot eller ladda upp en bild eller pdf. Bokix läser av datum, belopp, momssats och kvittonummer. Kontot fylls i när du har bokfört samma butik förut. Allt går att ändra innan det bokförs.' },
      { q: 'Vad händer med det Bokix är osäker på?', a: 'Det bokförs inte i tysthet. Det hamnar i Granskning med anledningen utskriven, till exempel en betalning utan tydlig avsändare eller ett kvitto som inte gick att läsa fullt ut, och du avgör hur det ska bokföras.' },
      { q: 'Kan jag koppla banken till Bokix?', a: 'Du exporterar kontoutdraget som en fil ur din internetbank och läser in det i Bokix. Raderna matchas mot dina obetalda kund- och leverantörsfakturor. Du behöver aldrig lämna ut några bankuppgifter eller inloggningar.' },
      { q: 'Ingår moms och lön i priset?', a: 'Ja. Momsdeklarationen ingår i båda prisnivåerna. Lönekörning med skatteavdrag, AGI-fil och betalfil ingår i nivån med personal, 179 kr/mån. Inget av det är ett separat tillägg.' },
      { q: 'Kan jag ta med mig bokföringen om jag vill byta senare?', a: 'Ja. Din bokföring går att exportera som SIE4-fil, standardformatet svenska bokföringsprogram och redovisningskonsulter använder. Din data är aldrig inlåst.' },
    ],
  },
  // ── Artiklar med `body` renderas av BlogPostPage.jsx på /blogg/<slug> ──
  // Ett inlägg skrivs alltså HÄR, en gång, och får sida, listkort,
  // schema.org-data, sitemap-post och förrendering av sig själv (routes.js,
  // entry-server.jsx, AppRouter.jsx och prerender.mjs läser alla den här
  // listan). Enda manuella steget är en rewrite-rad i vercel.json.
  //
  // Fält utöver de vanliga: category (etikett). tldr och faq finns kvar i
  // en del inlägg men visas inte sedan 2026-10-13 (användaren ville ha en
  // vanlig blogg utan Kort svar och frågelista). Skriv in det i texten.
  //
  // Blocktyper (t):
  //   h2 (får ankare), h3, p, ul, ol,
  //   steps  { x: [{ h, p }] }            numrerade stegkort
  //   checklist { x: [text] }             bockad lista
  //   callout { kind: info|tips|warn, title, x, logo?, logoAlt? }
  //   code   { title, x, notes: [{ k, v }] }   kodruta + förklaringslista
  //   table  { head, rows, caption }
  //   diagram { id, caption }             se BlogDiagrams.jsx
  //   programs                            exportguide per program (migrationSources.js)
  // I text kan [länktext](/sökväg) och **fetstil** användas.
  //
  // Absolut regel, som på övriga marknadssidor: bara sådant som stämmer
  // med produkten (SwitchPage.jsx, UfPage.jsx, utils/ufMode.js) eller är
  // allmänt etablerad fakta. Inga påhittade siffror eller löften.
  {
    slug: 'sie4-flytta-bokforing',
    path: '/blogg/sie4-flytta-bokforing',
    category: 'Byta program',
    title: 'Flytta bokföringen med SIE4',
    seoTitle: 'SIE4: så flyttar du bokföringen till nytt program',
    seoDescription: 'Vad SIE4 är, hur filen ser ut inuti och hur du exporterar, läser in och kontrollerar din bokföring när du byter bokföringsprogram, utan att tappa historiken.',
    excerpt: 'Exportera, läs in och kontrollera, utan att tappa historiken.',
    image: '/blog/sie4-hero.jpg',
    imageAlt: 'Tecknad SIE-fil med rader som #VER och #TRANS på väg från en gammal låda till en ny',
    datePublished: '2026-09-20',
    dateModified: '2026-09-20',
    readTime: '~7 min läsning',
    tldr: [
      'SIE4 är den svenska standardfilen för att flytta hela bokföringen mellan program: kontoplan, ingående balanser och varje verifikation.',
      'Exportera SIE typ 4 ur det gamla programmet, läs in filen i det nya, granska kontomappningen och stäm av resultat- och balansräkningen.',
      'Spara originalfilen. Räkenskapsinformation ska bevaras i sju år.',
    ],
    body: [
      { t: 'p', x: 'Byter du bokföringsprogram behöver du inte skriva in något på nytt. Nästan alla svenska program kan spara och läsa samma fil, SIE. Därför tar ett byte en eftermiddag, inte en vecka.' },

      { t: 'h2', x: 'Vad är SIE?' },
      { t: 'p', x: 'SIE står för **Standard Import Export**. Det är ett svenskt filformat för att flytta bokföring mellan program, eller lämna den till revisorn. En fil från Fortnox går att läsa in i Bokix, och tvärtom.' },
      { t: 'callout', kind: 'info', title: 'Det är bara text', x: 'En SIE-fil är vanlig textfil, oftast med filändelsen .se. Du kan öppna den i ett textprogram och läsa den. Det är bra för att förstå vad som flyttas, men redigera den inte för hand.' },

      { t: 'h2', x: 'SIE 1 till 4: vilken typ ska du välja?' },
      { t: 'p', x: 'Det finns fyra typer, och varje typ innehåller allt den föregående gör plus något mer. När du byter program vill du ha **typ 4**, eftersom det är den enda som innehåller själva verifikationerna.' },
      { t: 'table', caption: 'De fyra SIE-typerna', head: ['Typ', 'Innehåller', 'Passar för'], rows: [
        ['SIE 1', 'Saldon per konto och räkenskapsår', 'Enkla slutsiffror'],
        ['SIE 2', 'Typ 1 plus saldon per period, alltså per månad', 'Rapportering månad för månad'],
        ['SIE 3', 'Typ 2 plus saldon per objekt, till exempel projekt eller kostnadsställe', 'Uppföljning per projekt'],
        ['**SIE 4**', 'Allt ovan plus **varje verifikation med alla konteringsrader**', '**Byta program: historiken följer med**'],
      ] },
      { t: 'callout', kind: 'tips', title: 'Möter du 4E eller 4I?', x: 'Beteckningarna 4E och 4I är varianter av typ 4. 4E är exportfilen med hela bokföringen, och det är den du vill ha. 4I är en mindre importfil som bara är avsedd för att lägga in verifikationer i ett program som redan har en bokföring.' },

      { t: 'h2', x: 'Så ser en SIE4-fil ut' },
      { t: 'p', x: 'Varje rad börjar med ett #-tecken följt av en etikett. Här är en förenklad fil för ett påhittat bolag med två verifikationer: en kundfaktura på 12 500 kr inklusive moms, och betalningen av den.' },
      { t: 'code', title: 'exempelbolaget.se', x: `#FLAGGA 0
#PROGRAM "Exempelprogram" 1.0
#FORMAT PC8
#GEN 20261231
#SIETYP 4
#FNAMN "Exempelbolaget AB"
#ORGNR 556000-0000
#RAR 0 20260101 20261231
#KONTO 1510 "Kundfordringar"
#KONTO 1930 "Företagskonto"
#KONTO 2081 "Aktiekapital"
#KONTO 2611 "Utgående moms på försäljning inom Sverige, 25 %"
#KONTO 3001 "Försäljning inom Sverige, 25 % moms"
#IB 0 1930 25000.00
#IB 0 2081 -25000.00
#VER "A" "1" 20260105 "Kundfaktura 1001"
{
   #TRANS 1510 {} 12500.00
   #TRANS 3001 {} -10000.00
   #TRANS 2611 {} -2500.00
}
#VER "A" "2" 20260120 "Inbetalning faktura 1001"
{
   #TRANS 1930 {} 12500.00
   #TRANS 1510 {} -12500.00
}
#UB 0 1930 37500.00
#UB 0 2081 -25000.00
#UB 0 2611 -2500.00
#RES 0 3001 -10000.00`, notes: [
        { k: '#FLAGGA', v: 'Anger om filen redan lästs in. 0 betyder att den inte gjort det.' },
        { k: '#PROGRAM', v: 'Vilket program som skrev filen.' },
        { k: '#FORMAT PC8', v: 'Teckenuppsättningen. PC8 är den gamla DOS-tabellen som SIE-filer traditionellt använder.' },
        { k: '#SIETYP 4', v: 'Filen är av typ 4 och innehåller alltså verifikationer.' },
        { k: '#FNAMN, #ORGNR', v: 'Företagets namn och organisationsnummer.' },
        { k: '#RAR 0', v: 'Räkenskapsåret. 0 är det aktuella året, -1 är året före.' },
        { k: '#KONTO', v: 'Kontoplanen: vilka konton som används och vad de heter.' },
        { k: '#IB, #UB', v: 'Ingående och utgående balans per balanskonto (klass 1 och 2).' },
        { k: '#RES', v: 'Årets summa per resultatkonto (klass 3 till 8).' },
        { k: '#VER, #TRANS', v: 'En verifikation med sina konteringsrader mellan klammerparenteserna.' },
      ] },
      { t: 'p', x: 'Så här läser du den första verifikationen. Samma tre konteringsrader, uppställda som i en vanlig bokföring:' },
      { t: 'table', caption: 'Verifikation A1 (Kundfaktura 1001) i vanlig bokföringsform', head: ['Konto', 'Namn', 'Debet', 'Kredit'], rows: [
        ['1510', 'Kundfordringar', '12 500', ''],
        ['3001', 'Försäljning inom Sverige, 25 % moms', '', '10 000'],
        ['2611', 'Utgående moms på försäljning', '', '2 500'],
        ['**Summa**', '', '**12 500**', '**12 500**'],
      ] },
      { t: 'p', x: 'Två saker att lägga märke till:' },
      { t: 'ul', x: [
        'Debet är positivt och kredit negativt. **Varje verifikation blir noll** när du summerar den.',
        'Balanskonton ligger i #IB och #UB. Resultatkonton ligger i #RES.',
      ] },
      { t: 'diagram', id: 'sie-balance', caption: 'Samma kontroll gör du efter bytet: ingående balans plus årets verifikationer ska ge utgående balans.' },
      { t: 'callout', kind: 'warn', title: 'Ser å, ä och ö konstiga ut?', x: 'SIE-filer sparas traditionellt i teckentabellen PC8. Öppnar du filen i ett program som antar en annan tabell blir å, ä och ö fel. Det är bara visningen som blir fel, inte filen, och programmet som läser in den känner igen #FORMAT-raden. Spara alltså inte om filen från ett textprogram.' },

      { t: 'h2', x: 'Steg 1: exportera SIE4 ur ditt nuvarande program' },
      { t: 'p', x: 'Välj **SIE typ 4** och de räkenskapsår du vill ta med. Menyerna ändras ibland, så se det här som en riktning:' },
      { t: 'programs' },
      { t: 'callout', kind: 'tips', title: 'Hittar du ingen SIE-export?', x: 'Sök efter "SIE" eller "Exportera bokföring" i programmets hjälpcenter. Finns ingen export i ditt paket kan supporten ofta ta fram filen åt dig. Bokföringen är din, oavsett vem som skött den. Vill du se en guide per program finns den här: [Byt bokföringsprogram till Bokix](/byt-bokforingsprogram).' },

      { t: 'h2', x: 'Steg 2: läs in filen i Bokix' },
      { t: 'steps', x: [
        { h: 'Ladda upp filen', p: 'Under Inställningar finns importen från andra bokföringsprogram. Guiden läser filen och visar vad den hittade: konton, verifikationer och ingående balanser.' },
        { h: 'Granska kontomappningen', p: 'Konton som saknas i din kontoplan, eller som heter något annat i filen, flaggas var för sig så att du bestämmer var de ska hamna.' },
        { h: 'Bekräfta importen', p: 'Ingenting skrivs in i bokföringen förrän du bekräftar i sista steget. Fram till dess kan du backa utan att något hänt.' },
        { h: 'Bokför vidare', p: 'Historiken ligger inne och du fortsätter löpande från den dag du bytte.' },
      ] },

      { t: 'h2', x: 'Steg 3: kontrollera att allt stämmer' },
      { t: 'p', x: 'Lägg tio minuter på det här innan du säger upp det gamla programmet:' },
      { t: 'checklist', x: [
        'Jämför resultat- och balansräkningen för det senaste avslutade räkenskapsåret i det gamla och det nya programmet. Summorna ska vara identiska.',
        'Kontrollera att ingående balanser för innevarande år stämmer med utgående balanser föregående år.',
        'Titta igenom verifikationslistan: antalet och numreringen ska se rimlig ut.',
        'Stäm av bankkontot. Saldot på företagskontot vid årsskiftet ska stämma med kontoutdraget.',
      ] },
      { t: 'callout', kind: 'info', title: 'En SIE-fil flyttar bokföringen, inte allt annat', x: 'Filen innehåller konton, balanser och verifikationer. Den innehåller inte kvittobilder, bifogade dokument eller öppna fakturor som fortfarande ligger och väntar på betalning. Kund- och leverantörsfakturor som är obetalda vid bytet behöver du därför ofta stämma av eller lägga in separat.' },

      { t: 'h2', x: 'Vanliga problem och hur du löser dem' },
      { t: 'h3', x: 'Summorna stämmer inte' },
      { t: 'p', x: 'Kontrollera först att du exporterade rätt räkenskapsår och typ 4. Titta sedan på ingående balans: den ska vara lika med föregående års utgående balans. Har du fortsatt bokföra i det gamla programmet efter exporten behöver du exportera på nytt.' },
      { t: 'h3', x: 'Konton saknas eller heter något annat' },
      { t: 'p', x: 'Det är vanligt. Företag lägger till egna konton, och programmen döper ibland samma konto olika. Importguiden visar dem i kontomappningen så att du väljer var de ska hamna i stället för att de gissas.' },
      { t: 'h3', x: 'Importen ger ett felmeddelande' },
      { t: 'p', x: 'Kontrollera att filen verkligen är en SIE-fil av typ 4, och inte en rapport eller en pdf som råkat få fel filändelse. Öppna den i ett textprogram: första raderna ska börja med #FLAGGA och #SIETYP 4.' },
      { t: 'h3', x: 'Programmet saknar SIE-export' },
      { t: 'p', x: 'Be supporten om en SIE4-fil för räkenskapsåret. Som fallback kan du spara resultat- och balansräkning och huvudbok som pdf, men då följer inte verifikationerna med som data och du får bygga ingående balanser för hand.' },

      { t: 'h2', x: 'Spara originalet i sju år' },
      { t: 'p', x: 'Bokföringen ska sparas i sju år efter utgången av det kalenderår då räkenskapsåret slutade. Spara SIE-filen, och gärna en pdf av bokföringen, innan du säger upp det gamla programmet.' },

      { t: 'h2', x: 'Ingen inlåsning åt andra hållet heller' },
      { t: 'p', x: 'Samma fil fungerar åt andra hållet. Från Bokix kan du när som helst spara hela bokföringen som SIE4, utan att fråga oss om lov.' },
    ],
    faq: [
      { q: 'Vad betyder SIE?', a: 'SIE står för Standard Import Export. Det är ett svenskt filformat för att flytta bokföringsdata mellan bokföringsprogram och lämna över den till en revisor.' },
      { q: 'Vad är skillnaden mellan SIE4 och de andra SIE-typerna?', a: 'Typ 1 till 3 innehåller saldon, till exempel per konto, period eller objekt. Typ 4 innehåller dessutom varje verifikation med alla konteringsrader, och det är den du behöver när du byter program och vill behålla historiken.' },
      { q: 'Kan jag öppna en SIE-fil själv?', a: 'Ja, den är en vanlig textfil. Du kan öppna den i ett textprogram för att titta på innehållet. Redigera den inte och spara om den, eftersom teckentabellen kan gå förlorad och å, ä och ö då blir fel.' },
      { q: 'Vad följer inte med i en SIE-fil?', a: 'Bokföringen följer med: kontoplan, balanser och verifikationer. Kvittobilder, bifogade dokument och inställningar i det gamla programmet ingår inte, och obetalda fakturor behöver ofta stämmas av separat.' },
      { q: 'Hur länge ska jag spara SIE-filen?', a: 'Räkenskapsinformation ska enligt bokföringslagen bevaras i sju år efter utgången av det kalenderår då räkenskapsåret avslutades. Spara filen tills dess, och fråga din revisor om du är osäker.' },
      { q: 'Kan jag exportera min bokföring från Bokix?', a: 'Ja. Du kan när som helst exportera hela bokföringen som en SIE4-fil och ta den med till ett annat program.' },
    ],
  },
  {
    slug: 'bokforing-uf-foretag',
    path: '/blogg/bokforing-uf-foretag',
    // Dolt (2026-10-20): UF är inte i fokus. Sidan finns kvar för den som har
    // länken men listas inte, syns inte i sitemap/llms och har noindex.
    hidden: true,
    category: 'UF-företag',
    title: 'Bokföring för UF-företag',
    seoTitle: 'Bokföring för UF-företag: så gör ni under året',
    seoDescription: 'Vad ett UF-företag behöver bokföra, en checklista för underlag, fem vanor som gör bokslutet enkelt och de vanligaste misstagen. Med exempel från ett UF-år.',
    excerpt: 'Vad ni ska bokföra och fem vanor som gör bokslutet enkelt.',
    image: '/blog/uf-hero.jpg',
    imageAlt: 'Tecknat spiralblock där ett UF-företag skrivit upp startkapital, inköp och försäljning, bredvid en hög mynt',
    datePublished: '2026-09-20',
    dateModified: '2026-09-20',
    readTime: '~6 min läsning',
    tldr: [
      'Bokför allt som rör pengar i företaget och spara ett underlag för varje händelse: faktura, kvitto eller en rad på kontoutdraget.',
      'Bokför löpande, till exempel en gång i veckan, i stället för allt på en gång i maj.',
      'Bokix har ett eget UF-konto med bara de delar ett UF-företag använder. Det är gratis i tre månader och kräver inget organisationsnummer.',
    ],
    body: [
      { t: 'p', x: 'Ett UF-företag finns i ett läsår, men bokföringen ska vara i ordning hela vägen. Ni behöver inte kunna mycket. Det viktiga är en vana: låt inget ligga.' },
      { t: 'diagram', id: 'uf-year', caption: 'UF-året i fyra faser. Bokföringen följer med hela vägen, den är inget som görs först i slutet.' },

      { t: 'h2', x: 'Vad behöver ett UF-företag bokföra?' },
      { t: 'p', x: 'Allt som rör pengar: försäljning, inköp, kostnader och betalningar.' },
      { t: 'p', x: 'Varje händelse ska ha ett **underlag** som visar vad som hänt, till exempel en faktura, ett kvitto eller en rad på kontoutdraget. Var noga med underlagen från början.' },
      { t: 'callout', kind: 'info', title: 'Följ alltid UF:s egna riktlinjer', logo: '/logos/uf-logo.svg', logoAlt: 'Ung Företagsamhet', x: 'Ung Företagsamhet har egna riktlinjer och material för bokföring och bokslut. Följ alltid dem och fråga er UF-rådgivare om något är oklart. Den här artikeln är en allmän guide, inte en ersättning. Bokix är ett fristående bokföringsprogram och drivs inte av, och är inte i samarbete med, Ung Företagsamhet.' },

      { t: 'h2', x: 'Vanliga händelser i ett UF-företag' },
      { t: 'p', x: 'De flesta UF-företag har samma händelser hela året:' },
      { t: 'table', caption: 'Händelser, underlag och vad ni ska tänka på', head: ['Händelse', 'Underlag', 'Att tänka på'], rows: [
        ['Startkapital från de som går in i företaget', 'Lista över vem som betalat in vad, och kontoutdraget', 'Bokför insättningen på företagskontot så att startpengarna syns från dag ett.'],
        ['Försäljning på mässa eller via Swish', 'Kvitto, kassalista eller Swish-rader på kontoutdraget', 'Skriv ner vad ni sålde och för hur mycket samma dag, inte veckor senare.'],
        ['Faktura till en kund', 'Fakturan', 'Skriv den när affären är klar och bocka av när den är betald.'],
        ['Inköp av material', 'Kvittot', 'Fota det direkt. Kvittot ska visa vad som köpts, inte bara summan.'],
        ['Utlägg med privata pengar', 'Kvitto och en notering om vem som lagt ut', 'Ta reda på i förväg hur ni gör med återbetalning enligt UF:s riktlinjer.'],
        ['Avgifter från banken', 'Kontoutdraget', 'Syns bara där, och är lätta att glömma tills det inte stämmer.'],
      ] },

      { t: 'h2', x: 'Fem vanor som gör bokslutet enkelt' },
      { t: 'steps', x: [
        { h: 'Spara varje kvitto', p: 'Fota det direkt och lägg upp det, i stället för att låta en hög växa i väskan. Ett kvitto som tappats bort går sällan att ersätta.' },
        { h: 'Bokför löpande', p: 'En gång i veckan eller efter varje mässa är bättre än allt på en gång i maj. Det är också mycket lättare att komma ihåg vad något var för en vecka sedan än för sex månader sedan.' },
        { h: 'Skriv fakturan när affären är klar', p: 'Håll ordning på vem som betalat och skicka en påminnelse när förfallodatumet passerat.' },
        { h: 'Stäm av mot banken', p: 'Gå igenom kontoutdraget och se att varje rad har en motsvarighet i bokföringen. Det är så ni hittar avgifter och betalningar ni glömt.' },
        { h: 'Kolla resultatet under året', p: 'Ser siffrorna märkliga ut är det enklare att rätta i oktober än i april.' },
      ] },

      { t: 'h2', x: 'Vanliga misstag att undvika' },
      { t: 'ul', x: [
        '**Privat och företag blandas.** Betala företagets saker från företagets konto. Blir det ändå ett privat utlägg, notera det direkt.',
        '**Kvitton utan bild.** Kassakvitton bleknar. Fota dem samma dag.',
        '**Att vänta till slutet.** Bokslutet blir då ett detektivarbete i stället för en genomgång.',
        '**Bokföring utan underlag.** Saknas underlaget, skriv ner vad som hände och vem som kan intyga det, så fort ni märker det.',
        '**Glömda bankavgifter.** De syns bara på kontoutdraget. Läs in det regelbundet.',
      ] },

      { t: 'h2', x: 'Det här kan ni göra i Bokix' },
      { t: 'p', x: 'Bokix har ett eget UF-konto som bara innehåller de delar ett UF-företag använder:' },
      { t: 'ul', x: [
        '**Fakturor:** skicka på mejl och håll koll på vem som betalat.',
        '**Kvitton:** fota och lägg upp, så läser Bokix av datum, belopp och moms.',
        '**Bokföring:** BAS-kontoplanen används automatiskt, så ni behöver inte veta vilka konton som finns.',
        '**Bank:** läs in kontoutdraget så matchas raderna mot era fakturor.',
        '**Granskning:** fångar det som ser fel ut i stället för att gissa i tysthet.',
        '**Rapporter och årsbokslut:** resultat och balans, och ett sätt att stänga året när ni är klara.',
      ] },
      { t: 'p', x: 'Menyn är kortare än i ett vanligt företag. Offerter, projekt och lön finns inte, eftersom ett UF-företag normalt inte har anställda och säljer direkt. Ni skriver fakturan när affären är klar.' },

      { t: 'h2', x: 'Vad kostar det?' },
      { t: 'p', x: 'UF-kontot är gratis i tre månader. Ni behöver inget organisationsnummer och lämnar inga betaluppgifter. Upp till fem fakturor per dygn ryms, vilket räcker gott för ett UF-företag. Alla villkor står på sidan [Bokix för UF-företag](/uf).' },
    ],
    faq: [
      { q: 'Måste ett UF-företag bokföra?', a: 'Bokföring och bokslut är en viktig del av UF-året, och Ung Företagsamhet har egna riktlinjer för hur det ska göras. Följ dem och fråga er UF-rådgivare om något är oklart.' },
      { q: 'Behöver vi ett organisationsnummer för att använda Bokix?', a: 'Nej. UF-kontot i Bokix kräver inget organisationsnummer och inga betaluppgifter, och det är gratis i tre månader.' },
      { q: 'Vad är ett underlag?', a: 'Ett underlag är det som visar att en händelse har skett: en faktura, ett kvitto eller en rad på kontoutdraget. Varje bokförd händelse ska ha ett.' },
      { q: 'Hur ofta ska vi bokföra?', a: 'Ju oftare desto enklare. En gång i veckan, eller efter varje mässa, är en bra vana. Då minns ni vad varje händelse var och bokslutet blir en genomgång i stället för ett detektivarbete.' },
      { q: 'Kan vi använda ett vanligt bokföringsprogram i stället?', a: 'Ja, men ett vanligt program har många delar ett UF-företag inte använder. Har er skola eller UF-rådgivare särskilda krav på programmet, följ dem.' },
    ],
  },
  {
    slug: 'moms-deklaration-steg-for-steg',
    path: '/blogg/moms-deklaration-steg-for-steg',
    category: 'Moms',
    title: 'Momsdeklaration steg för steg',
    seoTitle: 'Momsdeklaration steg för steg: datum och rutor',
    seoDescription: 'Så gör du momsdeklarationen: vem som ska redovisa moms och hur ofta, alla datum för 2026, vilka rutor beloppen hamnar i och en checklista i fyra steg.',
    excerpt: 'Datum, rutor och en checklista i fyra steg.',
    image: '/blog/moms-deklaration-hero.jpg',
    imageAlt: 'Tecknad kalender som visar 12 februari bredvid en momsdeklaration med rutorna 05, 10, 48 och 49',
    datePublished: '2026-09-22',
    dateModified: '2026-09-22',
    readTime: '~7 min läsning',
    tldr: [
      'De flesta mindre företag redovisar moms kvartalsvis. Förfallodagen är den 12:e i andra månaden efter kvartalet, utom när den månaden är januari eller augusti, då är det den 17:e.',
      'Deklarationen är utgående moms minus ingående moms, ruta för ruta enligt SKV 4700. Betalningen ska vara hos Skatteverket samma dag som deklarationen.',
      'Fyra steg varje gång: kontrollera att allt är bokfört, granska rutorna, låt momsen bokföras, och lämna in. Ingenting skickas automatiskt, du signerar alltid själv.',
    ],
    body: [
      { t: 'p', x: 'Momsdeklarationen är enklare än den ser ut. Det är momsen du tagit ut av dina kunder, minus momsen du själv betalat på inköp.' },
      { t: 'p', x: 'Här är datumen, rutorna och de fyra stegen.' },
      { t: 'diagram', id: 'moms-steps', caption: 'Samma fyra steg varje kvartal. Bokix håller reda på datumen och räknar ut rutorna, men signaturen är alltid din.' },

      { t: 'h2', x: 'Vem ska redovisa moms, och hur ofta?' },
      { t: 'p', x: 'Säljer du momspliktiga varor eller tjänster ska du vara momsregistrerad och lämna momsdeklaration. Hur ofta beror på omsättningen. Skatteverket bestämmer, och perioden står i ditt registreringsbevis.' },
      { t: 'table', caption: 'Redovisningsperioder', head: ['Period', 'Kräver', 'Deklareras'], rows: [
        ['Årsvis', 'Beskattningsbar omsättning på högst 1 miljon kr, vanligast bland enskilda firmor', 'I samma deklaration som inkomstskatten'],
        ['Kvartalsvis', 'Beskattningsbar omsättning på högst 40 miljoner kr, vanligast för aktiebolag och enskilda firmor', 'Fyra gånger per år, en period i taget'],
        ['Månadsvis', 'Krävs över 40 miljoner kr i omsättning, eller väljs själv av ett mindre företag', 'Tolv gånger per år'],
      ] },
      { t: 'callout', kind: 'info', title: 'Osäker på din period?', x: 'Perioden står i beslutet från momsregistreringen och i Skatteverkets e-tjänst. Resten av texten utgår från kvartal, det vanligaste.' },

      { t: 'h2', x: 'När ska deklarationen vara inne?' },
      { t: 'p', x: 'Deklaration och betalning ska vara hos Skatteverket senast **den 12:e i andra månaden efter kvartalet**. I januari och augusti gäller **den 17:e** i stället. Är det helg flyttas datumet till nästa vardag.' },
      { t: 'table', caption: 'Kvartalsvisa deadlines 2026 (helgframflyttning inräknad)', head: ['Period', 'Avser', 'Senast'], rows: [
        ['Kvartal 1', 'Januari–mars', '12 maj 2026'],
        ['Kvartal 2', 'April–juni', '17 augusti 2026'],
        ['Kvartal 3', 'Juli–september', '12 november 2026'],
        ['Kvartal 4', 'Oktober–december', '12 februari 2027'],
      ] },
      { t: 'p', x: 'Se ditt nästa datum i verktyget [Momsdatum](/verktyg/momsdatum).' },
      { t: 'callout', kind: 'warn', title: 'För sent inlämnad eller betald', x: 'Missar du datumet riskerar du en förseningsavgift, och en obetald moms räntebeläggs. Är du osäker på om du hinner, lämna en så korrekt deklaration du kan i tid hellre än en perfekt en för sent, du kan begära omprövning i efterhand om något visar sig fel.' },

      { t: 'h2', x: 'Vad räknas in i deklarationen?' },
      { t: 'p', x: '**Utgående moms** är den du tagit ut av kunderna. **Ingående moms** är den du betalat på inköp. Skillnaden betalar du in, eller får tillbaka.' },
      { t: 'table', caption: 'De vanligaste rutorna (SKV 4700)', head: ['Ruta', 'Vad den visar'], rows: [
        ['05', 'Momspliktig försäljning för perioden, exklusive moms'],
        ['10 / 11 / 12', 'Utgående moms på försäljningen: 25 %, 12 % respektive 6 %'],
        ['48', 'Ingående moms du har rätt att dra av på periodens inköp'],
        ['49', '**Moms att betala eller få tillbaka**, 10+11+12 minus 48'],
      ] },
      { t: 'p', x: 'Köper du tjänster från ett utländskt företag utan svensk moms redovisar du ofta momsen själv, i rutorna 21, 22 och 30–32. Kontrollera sådana inköp innan perioden stängs.' },

      { t: 'h2', x: 'Så gör du i fyra steg' },
      { t: 'steps', x: [
        { h: '1. Kontrollera att allt är bokfört', p: 'Gå igenom att kvartalets kvitton, fakturor och kontoutdrag faktiskt kommit in i bokföringen. Ligger något kvar i Granskning ska det avgöras innan deklarationen sammanställs, annars saknas det i uträkningen.' },
        { h: '2. Granska rutorna', p: 'Bokix räknar ihop utgående och ingående moms ur verifikationerna och sammanställer dem ruta för ruta. Stäm av att beloppen ser rimliga ut mot vad du minns av kvartalet, särskilt om något ovanligt hänt: en stor engångsförsäljning, ett dyrare inköp eller en tjänst köpt från utlandet.' },
        { h: '3. Låt momsen bokföras', p: 'När du är klar bokförs momsskulden (eller momsfordran, om du ska få tillbaka) automatiskt mot rätt konto, så att bokföringen och deklarationen stämmer mot varandra.' },
        { h: '4. Lämna in hos Skatteverket', p: 'Ladda upp filen i Skatteverkets e-tjänst, eller fyll i rutorna för hand efter pdf:en om du föredrar det. Du loggar in och signerar med BankID hos Skatteverket, det är alltid du som lämnar in, aldrig Bokix.' },
      ] },
      { t: 'callout', kind: 'tips', title: 'Se hela flödet innan du börjar', x: 'I Bokix samlas kvartalets status under Skatt och bokslut. Där markerar du perioden som inlämnad när du är klar. Läs mer under [Funktioner](/funktioner).' },
      { t: 'image', shot: 'moms' },

      { t: 'h2', x: 'Bra att veta' },
      { t: 'h3', x: 'Mer ingående än utgående moms' },
      { t: 'p', x: 'Då blir ruta 49 negativ och du får tillbaka skillnaden från Skatteverket.' },
      { t: 'h3', x: 'Fel i en inlämnad deklaration' },
      { t: 'p', x: 'Du begär omprövning hos Skatteverket. Rätta också bokföringen, så att nästa period blir rätt.' },
      { t: 'h3', x: 'Månad, kvartal eller år' },
      { t: 'p', x: 'Det bestämmer Skatteverket utifrån omsättningen. Bokix följer perioden i ditt registreringsbevis.' },

      { t: 'h2', x: 'Ingen gissning, ingen automatisk inlämning' },
      { t: 'p', x: 'Rutorna räknas ur din bokföring, aldrig ur en uppskattning. Det som är osäkert stannar i Granskning.' },
      { t: 'p', x: 'Ingenting skickas till Skatteverket åt dig. Bokix förbereder, du lämnar in med BankID.' },
    ],
    faq: [
      { q: 'Vem ska lämna momsdeklaration?', a: 'De flesta som säljer momspliktiga varor eller tjänster i Sverige och är momsregistrerade. Hur ofta du ska deklarera, månadsvis, kvartalsvis eller årsvis, beslutar Skatteverket utifrån din omsättning.' },
      { q: 'När ska momsdeklarationen vara inne 2026?', a: 'Vid kvartalsvis redovisning: kvartal 1 senast 12 maj, kvartal 2 senast 17 augusti, kvartal 3 senast 12 november och kvartal 4 senast 12 februari 2027. Landar datumet på en helg flyttas det till nästa vardag.' },
      { q: 'Varför är förfallodagen den 17:e i augusti och januari, men den 12:e annars?', a: 'Skatteverkets egna uppehåll kring sommaren och nyåret flyttar fram gränsen just de månaderna. Alla andra månader gäller den 12:e.' },
      { q: 'Vilka rutor är viktigast i momsdeklarationen?', a: 'Ruta 05 visar den momspliktiga försäljningen, 10–12 den utgående momsen per skattesats, 48 den ingående momsen du får dra av, och 49 mellanskillnaden, det du ska betala eller få tillbaka.' },
      { q: 'Bokför och skickar Bokix momsen automatiskt?', a: 'Bokix sammanställer deklarationen ur din bokföring och bokför momsskulden eller -fordran, men skickar aldrig in något hos Skatteverket åt dig. Du laddar upp filen eller fyller i uppgifterna och signerar alltid själv med BankID.' },
      { q: 'Vad händer om jag missar deadlinen?', a: 'En försenad deklaration kan ge en förseningsavgift, och en försenad betalning räntebeläggs. Lämna in så snart du kan även om du är sen, i stället för att vänta till en senare period.' },
    ],
  },
  {
    slug: 'spara-kvitton-bokforingslagen',
    path: '/blogg/spara-kvitton-bokforingslagen',
    category: 'Underlag',
    title: 'Hur länge ska kvitton sparas?',
    seoTitle: 'Spara kvitton: vad du måste spara och hur länge',
    seoDescription: 'Vilka underlag bokföringslagen kräver, hur länge de ska sparas och när du får slänga papperskvittot efter att ha fotat det.',
    excerpt: 'Sju år, och när du får slänga papperskvittot.',
    image: '/blog/spara-kvitton-hero.jpg',
    imageAlt: 'Tecknad arkivlåda märkt 7 år med kvitton ovanför och en telefon med ett fotat kvitto',
    datePublished: '2026-09-23',
    dateModified: '2026-09-23',
    readTime: '~5 min läsning',
    tldr: [
      'Varje bokförd händelse ska ha en verifikation, alltså ett underlag som visar vad som hänt, ett kvitto, en faktura eller en rad på kontoutdraget.',
      'Räkenskapsinformation ska enligt bokföringslagen sparas i sju år, räknat från utgången av det kalenderår räkenskapsåret avslutades.',
      'Sedan en lagändring 1 juli 2024 får du slänga pappersoriginalet direkt efter att du fotat eller skannat det, så länge kopian är hel, läsbar och oförändrad.',
    ],
    body: [
      { t: 'p', x: 'Här är vad lagen säger om kvitton: vad som ska sparas, hur länge, och när du får slänga papperet.' },
      { t: 'diagram', id: 'receipt-archive', caption: 'Kvittot fotas, kopian sparas i sju år, och sedan 2024 behöver du inte spara papperet också.' },

      { t: 'h2', x: 'Vad är en verifikation?' },
      { t: 'p', x: 'Allt du bokför ska ha en **verifikation**, ett underlag som visar att det hänt. Det kan vara ett kvitto, en faktura eller en rad på kontoutdraget.' },
      { t: 'p', x: 'Verifikationen ska visa vad som hänt, när och hur mycket.' },
      { t: 'callout', kind: 'info', title: 'Ingen verifikation, ingen bokföring', x: 'Utan underlag går det inte att bokföra rätt. Leta först efter kvittot, till exempel på mejl eller i en app.' },

      { t: 'h2', x: 'Spara i sju år' },
      { t: 'p', x: 'Verifikationer, bokföring och årsredovisning ska sparas i **sju år** efter utgången av det kalenderår då räkenskapsåret slutade (bokföringslagen 7 kap.).' },
      { t: 'p', x: 'Ett räkenskapsår som slutar 31 december 2026 sparas alltså till och med 2033.' },
      { t: 'p', x: 'Det gäller både papper och digitalt.' },

      { t: 'h2', x: 'Papperet får slängas efter foto' },
      { t: 'p', x: 'Sedan **1 juli 2024** får du slänga papperskvittot när du fotat eller skannat det, om två villkor uppfylls:' },
      { t: 'ul', x: [
        '**Informationen är överförd till en annan form**, ett foto, en skanning eller ett digitalt kvitto.',
        '**Överföringen får inte riskera att informationen ändras eller går förlorad.** Bilden ska vara hel, läsbar och stämma med originalet.',
      ] },
      { t: 'p', x: 'Ett vanligt mobilfoto duger om det är helt och går att läsa. Ett kvitto på mejl eller i en app är redan originalet.' },
      { t: 'callout', kind: 'tips', title: 'Fota direkt, inte i efterhand', x: 'Kvitton från kassaremsa bleknar ofta inom några månader. Fota eller ladda upp kvittot samma dag du får det, innan det blir oläsligt. Med [Skanna kvitto](/verktyg/skanna-kvitto) kan du testa hur avläsningen fungerar utan att skapa konto.' },

      { t: 'h2', x: 'Bygg en vana, inte en kvittohög' },
      { t: 'p', x: 'Fota kvittot direkt när du får det. I Bokix läses datum, belopp och moms av, och kvittot sparas i sju år.' },
      { t: 'image', shot: 'kvitton' },
      { t: 'p', x: 'Har du redan en hög? Fota det som går att läsa och skriv ner det som har bleknat.' },

      { t: 'h2', x: 'Om ett kvitto saknas helt' },
      { t: 'p', x: 'Be butiken om en kopia. Många kan skicka en i efterhand.' },
      { t: 'p', x: 'Går det inte, skriv ner vad du köpte, datum och belopp. En anteckning är bättre än ingenting.' },
    ],
    faq: [
      { q: 'Kan jag slänga originalet efter att jag skannat eller fotat det?', a: 'Ja, sedan en lagändring 1 juli 2024. Villkoren är att informationen är överförd till en annan form (foto, skanning, digitalt kvitto) och att överföringen inte riskerar att ändra eller förlora informationen, bilden ska vara hel och läsbar.' },
      { q: 'Hur länge sparar jag underlag?', a: 'Sju år, räknat från utgången av det kalenderår då räkenskapsåret avslutades. Det gäller kvitton, fakturor och all annan räkenskapsinformation.' },
      { q: 'Vad gör jag om ett kvitto saknas?', a: 'Be om en kopia från leverantören om möjligt. Går inte det, notera vad köpet gällde, datum och belopp så noggrant du kan. Bäst är att fota kvittot direkt när du får det, så uppstår problemet aldrig.' },
      { q: 'Räknas ett kvitto på mejl eller i en app som ett original?', a: 'Ja. Ett digitalt kvitto är redan i digital form, och det finns inget pappersoriginal att ta ställning till. Spara det digitala kvittot i sju år på samma sätt.' },
      { q: 'Måste jag spara kvitton även för små belopp?', a: 'Ja, samma regler gäller oavsett belopp. Varje bokförd händelse ska ha ett underlag.' },
    ],
  },
  {
    slug: 'bokslut-checklista',
    path: '/blogg/bokslut-checklista',
    category: 'Bokslut',
    title: 'Bokslut i nio steg',
    seoTitle: 'Bokslut för småföretag: checklista i nio steg',
    seoDescription: 'Nio steg från sista bokföringen till ett låst räkenskapsår: avstämning, avskrivningar, periodiseringar och tidsgränserna för bokslut och årsredovisning.',
    excerpt: 'Från sista verifikationen till ett låst räkenskapsår.',
    image: '/blog/bokslut-checklista-hero.jpg',
    imageAlt: 'Tecknade pärmar för tre räkenskapsår bredvid ett hänglås',
    datePublished: '2026-09-24',
    dateModified: '2026-09-24',
    readTime: '~6 min läsning',
    tldr: [
      'Bokslutet stämmer av året: banken, avskrivningar, periodiseringar och lager, innan resultatet beräknas och räkenskapsåret låses.',
      'Enskild firma med en omsättning på högst 3 miljoner kr kan använda förenklat årsbokslut (K1). Aktiebolag gör alltid en fullständig årsredovisning.',
      'Aktiebolagets årsredovisning ska vara hos Bolagsverket senast sju månader efter räkenskapsårets slut, annars väntar förseningsavgifter.',
    ],
    body: [
      { t: 'p', x: 'Bokslutet är en avstämning av det du redan bokfört, plus några poster som hör till årets slut. Gör stegen i ordning så är det bara en checklista.' },

      { t: 'h2', x: 'De nio stegen' },
      { t: 'checklist', x: [
        'Stäm av bankkontot. Saldot i bokföringen ska stämma med kontoutdraget vid räkenskapsårets slut.',
        'Bokför årets sista kundfakturor, så att intäkter hamnar i rätt räkenskapsår.',
        'Bokför årets sista leverantörsfakturor, av samma anledning.',
        'Kör den sista lönekörningen för året, inklusive semesterlöneskuld och sociala avgifter.',
        'Gör avskrivningar på inventarier och andra anläggningstillgångar.',
        'Gör periodiseringar: kostnader och intäkter som hör till ett annat år flyttas dit.',
        'Inventera lager och pågående arbeten, om verksamheten har det.',
        'Beräkna och bokför årets resultat.',
        'Lås räkenskapsåret så att inget bokförs i det av misstag i efterhand.',
      ] },
      { t: 'callout', kind: 'info', title: 'Ordningen spelar roll', x: 'Avskrivningar och periodiseringar ska vara gjorda innan resultatet beräknas, annars stämmer inte resultatet. Bankavstämningen görs först eftersom den ofta avslöjar transaktioner som inte bokförts än.' },

      { t: 'h2', x: 'Två nyckelbegrepp' },
      { t: 'h3', x: 'Avskrivning' },
      { t: 'p', x: 'En dator eller maskin dras inte av direkt. Kostnaden delas upp över flera år, och varje års del är avskrivningen.' },
      { t: 'h3', x: 'Periodisering' },
      { t: 'p', x: 'En kostnad hör till det år den gäller, inte året fakturan kom. Betalar du i december en försäkring för nästa år, flyttas kostnaden till nästa år.' },

      { t: 'h2', x: 'Förenklat årsbokslut eller fullständig årsredovisning?' },
      { t: 'p', x: 'Vilken typ av bokslut som krävs beror på bolagsform och storlek.' },
      { t: 'table', caption: 'Vilket bokslut passar', head: ['Bolagsform', 'Kräver', 'Klart senast'], rows: [
        ['Enskild firma, omsättning normalt högst 3 miljoner kr', 'Förenklat årsbokslut (K1)', '30 juni året efter, som underlag till NE-bilagan'],
        ['Enskild firma, större omsättning', 'Fullständigt årsbokslut', 'Inför deklarationen'],
        ['Aktiebolag (alla storlekar)', 'Fullständig årsredovisning (K2 eller K3)', 'Senast 7 månader efter räkenskapsårets slut, hos Bolagsverket'],
      ] },
      { t: 'p', x: 'Ett förenklat årsbokslut lämnas inte in. Du sparar det med bokföringen och använder det till NE-bilagan.' },
      { t: 'p', x: 'Gränsen gäller omsättningen du **normalt** har. Ett enstaka år över gränsen ändrar inte det.' },
      { t: 'callout', kind: 'warn', title: 'Aktiebolagets deadline är sträng', x: 'Missar ett aktiebolag 7-månadersgränsen till Bolagsverket väntar förseningsavgifter, och fortsätter dröjsmålet kan Bolagsverket besluta om tvångslikvidation. Bolagsstämman ska hållas senast 6 månader efter räkenskapsårets slut, så att årsredovisningen hinner lämnas in inom den sjunde.' },

      { t: 'h2', x: 'Vad händer efter bokslutet?' },
      { t: 'p', x: '**Enskild firma:** bokslutet blir underlag för NE-bilagan i din deklaration.' },
      { t: 'p', x: '**Aktiebolag:** årsredovisningen går till Bolagsverket, och bolaget lämnar INK2 med INK2R och INK2S till Skatteverket.' },
      { t: 'p', x: 'Läs mer om vad som gäller vid deklarationen i [Skatt och bokslut](/funktioner), eller om din bolagsform i [ordlistan](/ordlista) under K2 och K3.' },
    ],
    faq: [
      { q: 'När ska bokslutet vara klart?', a: 'Ett förenklat årsbokslut ska vara klart senast 30 juni året efter räkenskapsåret, som grund för NE-bilagan. Ett aktiebolags årsredovisning ska vara hos Bolagsverket senast sju månader efter räkenskapsårets slut.' },
      { q: 'Måste alla göra periodiseringar?', a: 'De flesta mindre bokslut har åtminstone någon periodisering, till exempel en försäkring eller ett abonnemang som sträcker sig över årsskiftet. Har du inga sådana poster behövs ingen periodisering det året.' },
      { q: 'Vad är förenklat årsbokslut?', a: 'Ett bokslut enligt K1-regelverket för enskilda näringsidkare med en omsättning som normalt inte överstiger 3 miljoner kr. Det lämnas inte in till Skatteverket utan sparas som underlag för NE-bilagan.' },
      { q: 'Vad är skillnaden mellan K2 och K3?', a: 'Båda är regelverk för fullständig årsredovisning. K2 är förenklat och schablonmässigt, K3 ger mer utrymme för egna bedömningar och krävs för större företag. De flesta mindre aktiebolag väljer K2.' },
      { q: 'Vad händer om ett aktiebolag missar deadlinen till Bolagsverket?', a: 'Förseningsavgifter tillkommer stegvis, och fortsätter dröjsmålet kan Bolagsverket besluta om tvångslikvidation. Lämna in så snart som möjligt även om ni är sena.' },
    ],
  },
  {
    slug: 'lon-eller-utdelning-ab',
    path: '/blogg/lon-eller-utdelning-ab',
    category: 'Aktiebolag',
    title: 'Lön eller utdelning?',
    seoTitle: 'Lön eller utdelning i aktiebolag: så väljer du',
    seoDescription: 'Två sätt att ta ut pengar ur ett fåmansföretag, med olika skatt och olika följder för pension och sjukpenning. Principerna, förklarade enkelt.',
    excerpt: 'Två sätt att ta ut pengar ur aktiebolaget, och vad som skiljer.',
    image: '/blog/lon-eller-utdelning-hero.jpg',
    imageAlt: 'Tecknat lönebesked på ena sidan och ett cirkeldiagram med en utbruten bit på den andra',
    datePublished: '2026-09-25',
    dateModified: '2026-09-25',
    readTime: '~6 min läsning',
    tldr: [
      'Lön kostar bolaget arbetsgivaravgifter men ger dig pensionsgrundande och sjukpenninggrundande inkomst, direkt beskattad varje månad.',
      'Utdelning beslutas på bolagsstämman, kräver utdelningsbara medel i bolaget och beskattas olika inom och utanför gränsbeloppet, men ger ingen pensionsrätt.',
      'Reglerna (särskilt 3:12) och beloppen ändras år till år. Den här artikeln förklarar principerna, inte siffrorna. Räkna på ditt eget läge i verktygen.',
    ],
    body: [
      { t: 'p', x: 'Äger du ett aktiebolag kan du ta ut pengar som lön eller som utdelning. De har olika skatt, olika krav och olika betydelse för din pension.' },
      { t: 'p', x: 'Beloppen ändras varje år, så här förklaras bara principerna. Siffrorna räknar du fram i verktygen.' },
      { t: 'diagram', id: 'pay-or-dividend', caption: 'Samma bolag, två olika vägar ut. Ingenting hindrar dig från att kombinera dem.' },
      { t: 'callout', kind: 'warn', title: 'Inte personlig skatterådgivning', x: 'Reglerna för fåmansföretag (3:12-reglerna) är detaljerade och ändras ofta. Prata med en revisor inför stora beslut.' },

      { t: 'h2', x: 'Lön: enklare, och den ger pensionsrätt' },
      { t: 'p', x: 'Bolaget betalar lönen plus arbetsgivaravgifter. Du betalar skatt på lönen varje månad, som på vilken lön som helst.' },
      { t: 'p', x: 'Fördelen är att lön ger **pension och sjukpenning**. Utan lön byggs ingen allmän pension upp från bolaget.' },

      { t: 'h2', x: 'Utdelning: kräver ett beslut och utdelningsbara medel' },
      { t: 'p', x: 'Utdelning beslutas på bolagsstämman, oftast en gång om året. Bolaget måste ha **utdelningsbara medel**, alltså fritt eget kapital.' },
      { t: 'p', x: 'Utdelning inom ditt **gränsbelopp** beskattas lägre än den del som går över. Gränsbeloppet räknas fram för varje ägare och år.' },
      { t: 'p', x: 'Utdelning ger ingen pension eller sjukpenning.' },
      { t: 'callout', kind: 'tips', title: 'Räkna på ditt eget läge', x: 'Gränsbelopp, skiktgränser och arbetsgivaravgifter ändras år till år. Räkna fram aktuella belopp i [Utdelning](/verktyg/utdelning) och [Lönekalkylator](/verktyg/lonekalkylator) i stället för att utgå från förra årets siffror.' },

      { t: 'h2', x: 'Både lön och utdelning' },
      { t: 'p', x: 'Ja. Många tar en lön och fyller på med utdelning. Lönen kan också göra gränsbeloppet större.' },
      { t: 'p', x: 'Du måste inte ta lön för att få ta utdelning. Rätt balans beror på bolagets resultat och din situation.' },

      { t: 'h2', x: 'Så syns det i bokföringen' },
      { t: 'p', x: '**Lön** bokförs som lönekostnad, skatteavdrag och arbetsgivaravgifter.' },
      { t: 'p', x: '**Utdelning** bokförs som en skuld till dig tills den betalas ut, och minskar bolagets fria egna kapital.' },
      { t: 'p', x: 'I Bokix ger lönekörningen lönebesked, skatteavdrag och betalfil. Utdelningen hjälper dig hålla koll på beslut och gränsbelopp. Läs mer under [Funktioner](/funktioner).' },
    ],
    faq: [
      { q: 'Kan jag ta både lön och utdelning?', a: 'Ja. Många ägare av fåmansföretag kombinerar ett löneuttag med utdelning. Vad som är rätt balans beror på bolagets resultat och din egen situation. Rådgör med en revisor för ditt specifika läge.' },
      { q: 'Måste jag ha lön för att ta utdelning?', a: 'Nej, det finns ingen generell plikt att ta lön för att få ta utdelning. Löneuttag kan däremot påverka hur stort ditt gränsbelopp blir enligt 3:12-reglerna, beroende på vilken beräkningsmodell som används.' },
      { q: 'Vad är gränsbelopp?', a: 'Den del av utdelningen som beskattas till den lägre skattesatsen för kvalificerade andelar i ett fåmansföretag. Det räknas fram per ägare och år och ändras med reglerna, se [Utdelning](/verktyg/utdelning) för aktuell uträkning.' },
      { q: 'Ger utdelning pensionsrätt?', a: 'Nej. Bara lön räknas som pensionsgrundande och sjukpenninggrundande inkomst. Tar du enbart utdelning byggs ingen allmän pension upp från den inkomsten.' },
      { q: 'Ändras reglerna ofta?', a: 'Ja, särskilt 3:12-reglerna och de belopp som styr gränsbeloppet ändras återkommande. Den här artikeln beskriver principerna, räkna fram aktuella belopp i verktygen eller fråga en rådgivare inför ett enskilt beslut.' },
    ],
  },
  {
    slug: 'enskild-firma-bokforing-ne',
    path: '/blogg/enskild-firma-bokforing-ne',
    category: 'Enskild firma',
    title: 'Enskild firma och NE-bilagan',
    seoTitle: 'Enskild firma: bokföring, egenavgifter, NE-bilaga',
    seoDescription: 'Så bokför du eget uttag och egen insättning, vad egenavgifter är och hur NE-bilagan hänger ihop med bokföringen i en enskild firma.',
    excerpt: 'Eget uttag, egenavgifter och hur NE-bilagan fylls i.',
    image: '/blog/enskild-firma-ne-hero.jpg',
    imageAlt: 'Tecknad NE-bilaga med ifyllda rader och en penna',
    datePublished: '2026-09-26',
    dateModified: '2026-09-26',
    readTime: '~6 min läsning',
    tldr: [
      'I en enskild firma är du och firman samma person juridiskt. Det finns ingen lön till dig själv, bara eget uttag och egen insättning.',
      'Du betalar egenavgifter i stället för arbetsgivaravgifter, och skatt på det som blir kvar efter kostnaderna, inte på det du tar ut.',
      'NE-bilagan byggs på din bokföring och lämnas med din inkomstdeklaration. Bokix förbereder den som pdf, men den lämnas i Skatteverkets e-tjänst eller på blankett, inte som SRU-fil.',
    ],
    body: [
      { t: 'p', x: 'En enskild firma är enkel att starta. Men bokföringen skiljer sig från ett aktiebolag, eftersom firman och du är samma person.' },
      { t: 'diagram', id: 'enskild-firma-flow', caption: 'Firman och du är samma person. Pengarna rör sig mellan er, men beskattas hos dig en gång om året.' },

      { t: 'h2', x: 'Firman och du är juridiskt samma person' },
      { t: 'p', x: 'En enskild firma är ingen egen juridisk person. Du driver den i eget namn och ansvarar själv för avtal och skulder.' },
      { t: 'p', x: 'I bokföringen hålls pengarna ändå isär med **eget uttag** och **egen insättning**. Då syns firmans resultat.' },

      { t: 'h2', x: 'Eget uttag och egen insättning' },
      { t: 'p', x: 'Tar du pengar ur firman till dig själv är det ett **eget uttag**, inte lön. Det bokförs på konto **2013 Övriga egna uttag**.' },
      { t: 'p', x: 'Uttaget beskattas inte i sig. Du betalar skatt på firmans överskott, oavsett hur mycket du tagit ut.' },
      { t: 'p', x: 'Sätter du in egna pengar i firman är det en **egen insättning**, konto **2018 Övriga egna insättningar**.' },
      { t: 'callout', kind: 'info', title: 'Inget lönebesked, ingen preliminärskatt på uttaget', x: 'Ett eget uttag ger dig ingen lönespecifikation och drar ingen skatt vid uttaget. Skatten på firmans resultat betalas i stället som preliminärskatt och stäms av i deklarationen.' },

      { t: 'h2', x: 'Egenavgifter i stället för arbetsgivaravgifter' },
      { t: 'p', x: 'I en enskild firma betalar du **egenavgifter** på överskottet. De liknar arbetsgivaravgifter men räknas på annat sätt.' },
      { t: 'p', x: 'Med F-skatt betalar du preliminärt varje månad. I deklarationen stäms det av mot det riktiga resultatet.' },
      { t: 'p', x: 'Procentsatsen beror på din ålder och ändras ibland. Räkna fram din i [Egenavgifter](/verktyg/egenavgifter).' },

      { t: 'h2', x: 'NE-bilagan' },
      { t: 'p', x: 'NE-bilagan är blanketten där firmans resultat redovisas i din deklaration. Siffrorna kommer från bokslutet.' },
      { t: 'p', x: 'Bokix fyller i NE-bilagan som en **pdf**. Du kontrollerar den och för in siffrorna i Skatteverkets e-tjänst.' },
      { t: 'callout', kind: 'tips', title: 'Bokslutet kommer innan bilagan', x: 'NE-bilagan är bara så bra som bokslutet den bygger på. Har du en omsättning på högst 3 miljoner kr räcker ett förenklat årsbokslut (K1), se [Bokslut för småföretag](/blogg/bokslut-checklista) för hela checklistan innan du fyller i NE.' },

      { t: 'h2', x: 'Bra att veta' },
      { t: 'h3', x: 'Eget bankkonto för firman' },
      { t: 'p', x: 'Det är inget krav, men det gör bokföringen mycket enklare. Då hör allt på kontot till firman.' },
      { t: 'h3', x: 'Så bokförs ett eget uttag' },
      { t: 'p', x: 'Från företagskontot mot konto 2013, utan moms. Det är ingen kostnad och påverkar inte resultatet.' },
      { t: 'h3', x: 'När egenavgifterna betalas' },
      { t: 'p', x: 'Varje månad via F-skatten, utifrån din uppskattning. Sedan stäms det av i deklarationen.' },
    ],
    faq: [
      { q: 'Måste jag ha ett eget bankkonto för firman?', a: 'Det är inget lagkrav, men starkt rekommenderat. Ett separat konto gör det mycket enklare att hålla isär firmans transaktioner från din privata ekonomi.' },
      { q: 'Hur bokför jag eget uttag?', a: 'Som en överföring mot konto 2013 Övriga egna uttag. Det egna uttaget är inte en kostnad och beskattas inte i sig, det är firmans totala resultat som beskattas.' },
      { q: 'När betalar jag egenavgifter?', a: 'Preliminärt löpande via F-skatten under året, och slutligt avstämt mot det faktiska resultatet i din inkomstdeklaration. Aktuell procentsats finns i verktyget Egenavgifter.' },
      { q: 'Vad är NE-bilagan?', a: 'Blanketten där resultatet av din enskilda näringsverksamhet redovisas i din inkomstdeklaration. Den bygger på ditt förenklade årsbokslut, alltså din bokföring omflyttad till NE-bilagans rader.' },
      { q: 'Kan Bokix skicka in NE-bilagan åt mig?', a: 'Nej. Bokix förbereder NE-bilagan som en ifylld pdf utifrån din bokföring, men du för själv in uppgifterna i Skatteverkets e-tjänst eller på blanketten, det finns i dagsläget ingen SRU-fil för NE.' },
    ],
  },
];

// ── Källor per artikel ──────────────────────────────────────────────────
// Visas som "Källor" under varje artikel och som citation i schema.org
// (BlogPostPage.jsx). En riktig blogg visar var uppgifterna kommer ifrån,
// och AI-tjänster väger in källorna. Skatteverkets länkar är samma som i
// utils/rulesRegistry.js (kontrollerade där); lagtexterna ligger hos
// Riksdagen. Lägg till källor här när en artikel skrivs.
const SKV = (path) => `https://www.skatteverket.se${path}`;
const RIKSDAGEN = (slug) => `https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/${slug}/`;
const SRC = {
  belopp2026: { name: 'Skatteverket: Belopp och procent inkomstår 2026', url: SKV('/foretag/skatterochavdrag/beloppochprocent/2026.106.1522bf3f19aea8075ba3294.html') },
  traktamente: { name: 'Skatteverket: Traktamente och bilersättning för arbetsgivare', url: SKV('/foretag/arbetsgivare/lonochersattning/traktamenteochbilersattning.4.361dc8c15312eff6fd1703e.html') },
  representation: { name: 'Skatteverket: Avdrag för moms vid representation', url: SKV('/foretag/moms/kopavarorochtjanster/avdragformomsvidrepresentation.4.15532c7b1442f256baec84b.html') },
  moms: { name: 'Skatteverket: Moms', url: SKV('/foretag/moms.4.18e1b10334ebe8bc80002497.html') },
  momsXml: { name: 'Skatteverket: Schemalager (XML)', url: SKV('/foretag/etjansterochblanketter/allaetjanster/schemalagerxml.4.dfe345a107ebcc9baf80006452.html') },
  avgifter: { name: 'Skatteverket: Arbetsgivaravgifter', url: SKV('/foretag/arbetsgivare/arbetsgivaravgifterochskatteavdrag/arbetsgivaravgifter.4.233f91f71260075abe8800020817.html') },
  egenavgifter: { name: 'Skatteverket: Egenavgifter och särskild löneskatt', url: SKV('/foretag/drivaforetag/foretagsformer/enskildnaringsverksamhet/egenavgifterochsarskildloneskatt.4.361dc8c15312eff6fd1f678.html') },
  sru: { name: 'Skatteverket: Teknisk information om filöverföring', url: SKV('/foretag/inkomstdeklaration/forredovisningsbyraer/tekniskinformationomfiloverforing.4.13948c0e18e810bfa0cca8.html') },
  bas: { name: 'BAS-kontogruppen: Kontoplaner', url: 'https://www.bas.se/kontoplaner/' },
  bfl: { name: 'Bokföringslag (1999:1078)', url: RIKSDAGEN('bokforingslag-19991078_sfs-1999-1078') },
  arl: { name: 'Årsredovisningslag (1995:1554)', url: RIKSDAGEN('arsredovisningslag-19951554_sfs-1995-1554') },
  abl: { name: 'Aktiebolagslag (2005:551)', url: RIKSDAGEN('aktiebolagslag-2005551_sfs-2005-551') },
  il: { name: 'Inkomstskattelag (1999:1229)', url: RIKSDAGEN('inkomstskattelag-19991229_sfs-1999-1229') },
};
const POST_SOURCES = {
  'bolagsskatt-aktiebolag': [SRC.belopp2026, SRC.il, SRC.bas],
  'periodiseringsfond': [SRC.il, SRC.belopp2026, SRC.bas],
  'arsredovisning-aktiebolag': [SRC.arl, SRC.abl],
  'bokfora-milersattning': [SRC.traktamente, SRC.belopp2026, SRC.bas],
  'bokfora-friskvard': [SRC.belopp2026, SRC.bas],
  'bokfora-representation': [SRC.representation, SRC.bas],
  'bokfora-stripe': [SRC.moms, SRC.bfl, SRC.bas],
  'valja-bokforingsprogram': [SRC.bfl],
  'enkel-bokforing': [SRC.bfl, SRC.bas],
  'sie4-flytta-bokforing': [SRC.bfl],
  'moms-deklaration-steg-for-steg': [SRC.moms, SRC.momsXml],
  'spara-kvitton-bokforingslagen': [SRC.bfl],
  'bokslut-checklista': [SRC.bfl, SRC.arl],
  'lon-eller-utdelning-ab': [SRC.avgifter, SRC.belopp2026, SRC.abl],
  'enskild-firma-bokforing-ne': [SRC.egenavgifter, SRC.belopp2026, SRC.sru],
};
for (const post of BLOG_POSTS) post.sources = POST_SOURCES[post.slug] || [];
