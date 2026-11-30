// ── Textinnehåll för "/" (LandingPage.jsx) per språk. sv är ordagrant
// samma text som redan stod hårdkodad i komponenten (ren extraktion).
// en/no/dk/fi är äkta, varumärkesskrivna texter för läsare som ska driva
// ett SVENSKT bolag men läser på sitt eget språk — samma produkt/regler/
// bolagsformer/myndigheter (Bolagsverket, Skatteverket, SIE4, BAS) på
// alla fem språk, bara orden byts. Bolagsformerna (companyTypes) ger den
// officiella svenska termen i parentes, eftersom de inte har en exakt
// motsvarighet i NO/DK/FI lagstiftning. KRÄVER granskning av en
// modersmålstalare innan lansering för no/dk/fi.
export const LANDING_CONTENT = {
  sv: {
    meta: {
      // Startsidan är Bokix egen sida: namnet först, sedan vad Bokix är.
      title: 'Bokix bokföring: bokföringsprogram för småföretag, från 129 kr/mån',
      description: 'Bokix bokföring är ett komplett bokföringsprogram för småföretag. Kvitton, fakturor, moms, lön, bokslut och årsredovisning i ett program, för alla bolagsformer. Från 129 kr/mån.',
    },
    schema: {
      orgDescription: 'Bokix är ett svenskt bokföringsprogram på webben för småföretag. Bokföring, fakturering, kvitton, moms, lön, bokslut och årsredovisning finns i samma program, och mycket sköts automatiskt: kvitton läses av, betalningar matchas mot fakturor och skatten räknas ut i bokslutet. Det är ett komplett program till ett lågt pris, så du får mycket för pengarna.',
      softwareDescription: 'Bokföring, fakturering, lönehantering och momsredovisning för svenska företag i alla bolagsformer.',
    },
    hero: {
      // 2026-11-29: användarens val. Vad man får står i underrubriken och avsnitten under.
      titlePrefix: 'Enkel bokföring',
      titleSuffix: 'till ett rimligt ',
      titleEm: 'pris.',
      subtitle: 'Kvitton, fakturor, moms, lön och bokslut i ett program. Bokix räknar åt dig och säger till när något är osäkert.',
      ctaPrimary: 'Prova gratis',
      ctaSecondary: 'Se demo',
    },
    companyTypes: ['Enskild firma', 'Aktiebolag (AB)', 'Handelsbolag / KB', 'Ekonomisk förening', 'Ideell förening / stiftelse'],
    companyTypesHeading: 'Ett bokföringsprogram för alla bolagsformer',
    // Bolagsformer med en egen sida (content/marketing/orgTypes.js).
    companyTypeLinks: {
      'Enskild firma': '/bokforingsprogram-enskild-firma',
      'Aktiebolag (AB)': '/bokforingsprogram-aktiebolag',
      'Handelsbolag / KB': '/bokforingsprogram-handelsbolag',
      'Ekonomisk förening': '/bokforingsprogram-ekonomisk-forening',
      'Ideell förening / stiftelse': '/bokforingsprogram-ideell-forening',
    },
    features: {
      heading: 'Allt företaget behöver under året',
      subheading: 'Bokföring, fakturor, moms, lön och bokslut på samma ställe.',
      items: [
        { title: 'Bokföring', desc: 'Fota kvittot. Bokix läser av beloppet och momsen och frågar om det som är oklart.' },
        { title: 'Underlag', desc: 'Allt som ska bokföras samlas på ett ställe.' },
        { title: 'Mejl', desc: 'Företagets egen mejladress för kvitton och fakturor.' },
        { title: 'Fakturor', desc: 'Skicka fakturan från din egen e-post. Kunden kan betala med kort.' },
        { title: 'Leverantörsfakturor', desc: 'Se vad som ska betalas och betala flera fakturor på en gång.' },
        { title: 'Bank', desc: 'Läs in kontoutdraget, så matchar Bokix betalningarna åt dig.' },
        { title: 'Moms och bokslut', desc: 'Momsen räknas ut ur det du har bokfört. Filen laddar du upp hos Skatteverket.' },
        { title: 'Lön', desc: 'Lönebesked, arbetsgivardeklaration och betalfil till banken.' },
        { title: 'Offerter', desc: 'Gör om en accepterad offert till en faktura.' },
        { title: 'Order', desc: 'Från accepterad offert till leverans och faktura.' },
        { title: 'Projekt', desc: 'Tid och resultat per uppdrag.' },
        { title: 'Lager', desc: 'Antal och värde per vara, och en lista till inventeringen.' },
        { title: 'Rapporter', desc: 'Resultat- och balansräkning när du vill.' },
      ],
      allLink: 'Se alla funktioner i detalj',
    },
    connections: {
      heading: 'Fungerar ihop med det du redan använder',
      subheading: 'Mindre att skriva av, mer som sker av sig självt.',
      // Användarens val 2026-11-29: rubriken Kommande integrationer, inget datum.
      soonLabel: 'Kommande integrationer',
      cards: {
        stripe: { title: 'Stripe', text: 'Hämta betalningarna och bokför alla med ett klick.' },
        gmail: { title: 'Gmail', text: 'Skicka fakturor från din egen e-post.' },
        zettle: { title: 'Zettle', text: 'Kassaförsäljningen bokförs av sig själv.' },
        bolagsverket: { title: 'Bolagsverket', text: 'Skriv organisationsnumret, Bokix fyller i resten.' },
        skatteverket: { title: 'Skatteverket', text: 'Färdiga filer för moms och deklarationer.' },
      },
    },
    trustPoints: ['Byggt efter svensk bokföringslag', 'GDPR', 'BAS-kontoplan'],
    bank: {
      heading: 'Läs in kontoutdraget, Bokix matchar resten',
      subheading: 'Ladda upp kontoutdraget från din bank. Bokix matchar betalningarna mot fakturor och kvitton, och du lämnar aldrig ut någon bankinloggning.',
      // Grundarens beslut 2026-11-21: säg att direktkopplingen är på gång.
      soon: 'Direkt bankkoppling',
      cta: 'Se hur bankimporten fungerar',
    },
    switchProgram: {
      heading: 'Byt utan att börja om',
      subheading: 'Exportera en SIE4-fil från ditt gamla program och läs in den i Bokix. Konton, verifikationer och balanser följer med.',
      cta: 'Se hur bytet går till',
    },
    security: {
      heading: 'Din bokföring är i trygga händer',
      subheading: 'Det viktigaste i korthet.',
      cta: 'Läs mer om säkerheten',
    },
    pricing: {
      heading: 'Mycket bokföring för pengarna',
      subheading: 'Samma bokföring och fakturering i båda, skillnaden är om du har personal på lönelistan.',
      monthly: 'Månadsvis',
      yearly: 'Årsplan',
      yearlyBadge: 'spara upp till 360 kr/år',
      freeTrialSuffix: 'gratis i 30 dagar',
      yearlySavingsNote: (kr) => `Dras varje månad · du sparar ${kr} kr per år`,
      cta: 'Skapa konto gratis',
      yearlyMinimumNote: (months) => `Dras varje månad som vanligt. Minst ${months} månader, sedan säger du upp när du vill.`,
      seeAllLink: 'Se allt som ingår →',
    },
    faqTeaser: {
      heading: 'Vanliga frågor',
      subheading: 'Det mesta du undrar över innan du sätter igång.',
      cardTitle: 'Se alla vanliga frågor',
      cardSubtitle: 'Pris, bolagsform, support och mer',
    },
    demoOverlay: {
      ariaLabel: 'Produktdemo',
      title: 'Demo',
      sampleData: 'Exempeldata',
      close: 'Stäng demo',
    },
  },
};
