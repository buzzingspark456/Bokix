// ── De ritade appvyerna som bildfiler (2026-12-09) ─────────────────────
// Vyerna på marknadssidorna (FeatureMockup i LandingFeatureGrid.jsx) är kod,
// inte bilder, så Google bildsök ser dem inte. Användaren vill behålla de
// ritade vyerna på sidorna, så varje vy fotas också till en bildfil
// (scripts/render-mockups.mjs → public/product/app/bokix-<file>.jpg).
// Prerender lägger bilden i bildsitemapen och som ImageObject på varje sida
// där vyn syns. Ny vy i SCENES: lägg till den här och kör skriptet.

export const MOCKUP_IMAGES = {
  bok: { file: 'verifikation', name: 'Verifikation med kvitto och konton' },
  underlag: { file: 'underlag', name: 'Kvitton och fakturor som läses av' },
  mejl: { file: 'underlag-mejl', name: 'Underlag som kommit med mejl' },
  fak: { file: 'kundfakturor', name: 'Kundfakturor och betalningar' },
  lev: { file: 'leverantorsfakturor', name: 'Leverantörsfakturor att betala' },
  bank: { file: 'bank', name: 'Banktransaktioner som bokförs' },
  moms: { file: 'momsdeklaration', name: 'Momsdeklaration ifylld ur bokföringen' },
  lon: { file: 'lon', name: 'Lön och anställda' },
  off: { file: 'offerter', name: 'Offerter till kunder' },
  order: { file: 'order', name: 'Order från kunder' },
  proj: { file: 'projekt', name: 'Projekt och tidrapportering' },
  lager: { file: 'lager', name: 'Lager och lagervärde' },
  rap: { file: 'rapporter', name: 'Rapporter över företagets ekonomi' },
  fakNy: { file: 'ny-faktura', name: 'Ny kundfaktura' },
  fakPdf: { file: 'faktura-pdf', name: 'Faktura som PDF' },
  kunder: { file: 'kunder', name: 'Kundregister' },
  lonKorning: { file: 'lonekorning', name: 'Lönekörning med skatt och arbetsgivaravgift' },
  semester: { file: 'semester', name: 'Semester och semesterlön' },
  anstalld: { file: 'anstalld', name: 'Uppgifter om en anställd' },
  prissattning: { file: 'prissattning', name: 'Prissättning och marginal' },
  artiklar: { file: 'artiklar', name: 'Artiklar med pris och lagersaldo' },
  start: { file: 'startsida', name: 'Startsidan med resultat och att göra' },
  resultat: { file: 'resultatrakning', name: 'Resultaträkning' },
  anl: { file: 'anlaggningstillgangar', name: 'Anläggningstillgångar' },
  anlVer: { file: 'avskrivning', name: 'Avskrivning av en inventarie' },
  attgora: { file: 'skatt-och-bokslut', name: 'Skatt och bokslut: att göra' },
  attgoraEf: { file: 'skatt-och-bokslut-enskild-firma', name: 'Skatt och bokslut för enskild firma' },
  attgoraIdeell: { file: 'skatt-och-bokslut-ideell-forening', name: 'Skatt och bokslut för ideell förening' },
  ne: { file: 'ne-bilaga', name: 'NE-bilagan med förslag ur bokföringen' },
  ink2: { file: 'ink2', name: 'Inkomstdeklaration 2 (INK2) för aktiebolag' },
  arsred: { file: 'arsredovisning', name: 'Årsredovisning enligt K2' },
  delagare: { file: 'delagare', name: 'Delägare i handelsbolag' },
  ink4: { file: 'ink4', name: 'Inkomstdeklaration 4 (INK4) för handelsbolag' },
  ink3: { file: 'ink3', name: 'Inkomstdeklaration 3 (INK3) för ideell förening' },
};

export const mockupImagePath = (scene) => MOCKUP_IMAGES[scene] ? `/product/app/bokix-${MOCKUP_IMAGES[scene].file}.jpg` : null;
export const mockupImageName = (scene) => MOCKUP_IMAGES[scene] ? `${MOCKUP_IMAGES[scene].name} i Bokix` : null;
