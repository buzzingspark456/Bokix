import { lazy, Suspense, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import LandingPage from './components/LandingPage';
// Bara lokalt: registreringens frågor fristående (src/dev/DevOnboarding.jsx).
const DevOnboarding = import.meta.env.DEV ? lazy(() => import('./dev/DevOnboarding')) : null;
// Bara lokalt: appvyerna en och en, för scripts/render-mockups.mjs.
const DevMockup = import.meta.env.DEV ? lazy(() => import('./dev/DevMockup')) : null;
import CookieBanner from './components/CookieBanner';
import { allLocalizedRoutes } from './content/marketing/routes';
import { isAppHost, shouldForwardToApp, appUrl, readAppIntent, adoptTransferredSession } from './utils/appHost';
import { ARTICLE_ROUTES } from './content/marketing/articleRoutes';
import { GUIDE_GROUPS } from './content/marketing/guides';
import { ORG_TYPE_PAGES } from './content/marketing/orgTypes';
import { FEATURE_PAGES } from './content/marketing/featurePages';
import { capturePosthogPageview } from './utils/posthog.js';
import { getAuthStorage, isStandaloneApp, rememberUntil, setRememberUntil } from './utils/authStorage';

// ── Marknads-/juridiksidorna — flyttade hit rakt av från App.jsx (se
// kommentaren vid App-komponentens topp där för VARFÖR). Samma lazy()-
// anrop som innan, bara i en annan fil. ──
const FeaturesPage = lazy(() => import('./components/marketing/FeaturesPage'));
const PricingPage = lazy(() => import('./components/marketing/PricingPage'));
const PlansPreviewPage = lazy(() => import('./components/marketing/PlansPreviewPage'));
const AboutPage = lazy(() => import('./components/marketing/AboutPage'));
const RulesPage = lazy(() => import('./components/marketing/RulesPage'));
const ContactPage = lazy(() => import('./components/marketing/ContactPage'));
const BookingPage = lazy(() => import('./components/marketing/BookingPage'));
const GmailConnectCallback = lazy(() => import('./components/GmailConnectCallback'));
// LÄRDOM, från en bugg på en numera borttagen sida: en statisk sida måste
// stå på ALLA fyra ställen — route här, förrendering i entry-server.jsx,
// rewrite i vercel.json och rad i public/sitemap.xml. Saknas routen faller
// besökaren på catch-all nedan och kastas till startsidan, trots att den
// förrenderade HTML-filen finns.
// "Byt bokföringsprogram" — den praktiska HUR-sidan (SIE4-export ur det
// gamla programmet → import i Bokix). Måste stå på samma fyra ställen som
// varje annan statisk
// marknadssida: här, i PRERENDER_ROUTES/PAGES (entry-server.jsx), i
// vercel.json:s rewrites och i public/sitemap.xml.
const SwitchPage = lazy(() => import('./components/marketing/SwitchPage'));
// Bokföringsprogram per bolagsform, innehållet i content/marketing/orgTypes.js.
const OrgTypePage = lazy(() => import('./components/marketing/OrgTypePage'));
// "Koppla banken" — systersidan till SwitchPage: samma sorts HUR-sida, fast
// för kontoutdraget i stället för bokföringshistoriken. Står på samma fyra
// ställen som varje annan statisk marknadssida: här, i PRERENDER_ROUTES/
// PAGES (entry-server.jsx), i vercel.json:s rewrites och i sitemap.xml.
const BankPage = lazy(() => import('./components/marketing/BankPage'));
// "Bokix för UF-företag" — eget erbjudande OCH en egen, mindre produkt
// (utils/ufMode.js). Samma fyra ställen som varje annan statisk
// marknadssida: här, i PRERENDER_ROUTES/PAGES (entry-server.jsx), i
// vercel.json:s rewrites och i public/sitemap.xml.
// Fria verktyg (/verktyg + räknarna), ordlistan, integrationssidan och
// säkerhetssidan — alla publika, alla lazy av samma skäl som ovan: en
// besökare som bara ska till startsidan ska inte hämta dem.
const ToolsHubPage = lazy(() => import('./components/marketing/tools/ToolsHubPage'));
const ScanReceiptPage = lazy(() => import('./components/marketing/tools/ScanReceiptPage'));
const MomsKalkylatorPage = lazy(() => import('./components/marketing/tools/MomsKalkylatorPage'));
const LonekalkylatorPage = lazy(() => import('./components/marketing/tools/LonekalkylatorPage'));
const EgenavgifterPage = lazy(() => import('./components/marketing/tools/EgenavgifterPage'));
const RotRutKalkylatorPage = lazy(() => import('./components/marketing/tools/RotRutKalkylatorPage'));
const DrojsmalsrantaPage = lazy(() => import('./components/marketing/tools/DrojsmalsrantaPage'));
// Utdelning/3:12 — de nya reglerna som gäller från 1 januari 2026 (se
// UtdelningPage.jsx för varför sidan är så uttalad om vilket år den avser).
const UtdelningPage = lazy(() => import('./components/marketing/tools/UtdelningPage'));
// "Momsdatum" och "Deadline för årsredovisningen" — samma sorts fria
// verktyg som ovan, fast med logiken (nextVatDeadlinePublic/
// calcAnnualReportDeadline) återanvänd rakt av från den inloggade appens
// egen, redan verifierade deadline-matte (declarationDeadlines.js), se
// freeToolCalculations.js:s filkommentar för resonemanget.
const MomsDatumPage = lazy(() => import('./components/marketing/tools/MomsDatumPage'));
const ArsredovisningPage = lazy(() => import('./components/marketing/tools/ArsredovisningPage'));
const OrdlistaPage = lazy(() => import('./components/marketing/OrdlistaPage'));
const GuidesPage = lazy(() => import('./components/marketing/GuidesPage'));
const GuideVideoPage = lazy(() => import('./components/marketing/GuideVideoPage'));
const BokixFactsPage = lazy(() => import('./components/marketing/BokixFactsPage'));
const HomeScreenPage = lazy(() => import('./components/marketing/HomeScreenPage'));
const FaqPage = lazy(() => import('./components/marketing/FaqPage'));
const PayrollPage = lazy(() => import('./components/marketing/PayrollPage'));
const BookkeepingPage = lazy(() => import('./components/marketing/BookkeepingPage'));
const BlogPage = lazy(() => import('./components/marketing/BlogPage'));
const BlogPostPage = lazy(() => import('./components/marketing/BlogPostPage'));
const NewsPage = lazy(() => import('./components/marketing/NewsPage'));
const StatusPage = lazy(() => import('./components/marketing/StatusPage'));
const LogosPage = lazy(() => import('./components/marketing/LogosPage'));
// Det dolda admin-läget — ingen länk till den någonstans i den publika
// navigeringen, se InternalApp.jsx för behörighetskollen (klient-sidan är
// bara UI, den riktiga spärren är api/admin/index.js:s ADMIN_EMAILS).
const InternalApp = lazy(() => import('./components/internal/InternalApp'));
const IntegrationsPage = lazy(() => import('./components/marketing/IntegrationsPage'));
const SecurityPage = lazy(() => import('./components/marketing/SecurityPage'));
const PrivacyPolicy = lazy(() => import('./components/PrivacyPolicy'));
const TermsPolicy = lazy(() => import('./components/TermsPolicy'));
const CookiesPolicy = lazy(() => import('./components/CookiesPolicy'));
const PersonuppgiftsBitradesAvtal = lazy(() => import('./components/PersonuppgiftsBitradesAvtal'));
const InviteRedeem = lazy(() => import('./components/InviteRedeem'));

// Den INLOGGADE bokföringsappen — Stripe, Supabase, sidomeny, lönehantering,
// allt. Lazy-laddad: bara RootRoute nedan avgör OM/NÄR den ens hämtas.
// Väntar även in engelskan för den som valt det (i18n/index.js, languageReady).
const App = lazy(() => Promise.all([import('./App'), import('./i18n').then(m => m.languageReady)]).then(([m]) => m));

// Identisk minimalkopia av App.jsx:s egen RouteLoadingFallback — kan inte
// importera den därifrån, den filen är precis det som fortfarande laddas
// i det ögonblicket den här ska visas.
function AppLoadingFallback() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 'calc(100vh / var(--app-zoom, 1))', background: 'var(--bg-page, #f4f7f5)' }}>
      <div style={{ width: 28, height: 28, borderRadius: '50%', border: '3px solid rgba(11,99,41,0.25)', borderTopColor: '#0b6329', animation: 'spin 0.8s linear infinite' }} />
    </div>
  );
}

// Supabase (@supabase/supabase-js, se src/supabaseClient.js) sparar sessionen
// under nyckeln `sb-<projekt-ref>-auth-token`, där <projekt-ref> är
// subdomänen i VITE_SUPABASE_URL — exakt samma uträkning klienten själv gör
// internt (SupabaseClient-konstruktorn). Räknad här UTAN att importera
// @supabase/supabase-js alls, så den här filen (och därmed marknadssidans
// bunt) aldrig behöver dra in Supabase-klienten bara för att kolla om en
// session-nyckel råkar finnas i storage.
//
// sessionStorage, INTE localStorage (kundönskemål: förbli inloggad så
// länge fliken är öppen, men kräva ny inloggning nästa gång sajten öppnas
// efter att den stängts) — se supabaseClient.js:s egen kommentar om
// storage-valet där. Måste hållas i synk: klienten där och kollen här
// måste läsa ur SAMMA storage, annars slutar den här optimeringen fungera
// tyst (en redan inloggad användare skulle se ett onödigt landningssides-
// flimmer innan App.jsx själv hinner läsa sessionen på sitt eget sätt).
function getSupabaseSessionKey() {
  try {
    const url = new URL(import.meta.env.VITE_SUPABASE_URL);
    return `sb-${url.hostname.split('.')[0]}-auth-token`;
  } catch {
    return null;
  }
}

// Avgör om App-bunten (den inloggade appen) ska laddas DIREKT vid första
// målning av "/", istället för att först visa LandingPage. Måste vara
// FÖRSIKTIGT konservativ — att av misstag visa bara LandingPage när det
// egentligen var en riktig inloggnings-/betal-länk skulle tysta trasa
// sönder e-postbekräftelse, lösenordsåterställning och Stripe-flöden:
//
//  1. Redan sparad Supabase-session i den här webbläsaren (återkommande
//     inloggad användare) — samma nyckel klienten själv skulle läsa.
//  2. En Supabase auth-callback i URL:ens hash (e-postbekräftelse,
//     inbjudan, lösenordsåterställning skickar alla `#access_token=...`
//     eller `#error=...` hit) — supabase-js läser och tolkar denna
//     automatiskt vid klient-initiering (detectSessionInUrl), vilket bara
//     händer om App.jsx (och därmed dess Supabase-klient) faktiskt laddas.
//  3. Frågeparametrar App.jsx:s egna useEffects redan explicit lyssnar på
//     (Stripe-anslutning, prenumerations-checkout-status).
//
// Allt annat (den vanliga förstagångsbesökaren på "/") får den lätta
// marknadsbunten, ingenting mer.
export function shouldLoadAppImmediately() {
  if (typeof window === 'undefined') return false;
  // app.bokix.se: inloggning som följde med från www.bokix.se (utils/appHost.js).
  try { if (isAppHost()) adoptTransferredSession(getAuthStorage(), getSupabaseSessionKey(), setRememberUntil); } catch { /* inget */ }
  try {
    const sessionKey = getSupabaseSessionKey();
    if (sessionKey && getAuthStorage()?.getItem(sessionKey)) return true;
  } catch { /* privat läge/blockerad storage — inte ett skäl att anta inloggad */ }

  const hash = window.location.hash || '';
  if (/access_token=|refresh_token=|type=(recovery|signup|invite)|error=/.test(hash)) return true;

  const search = window.location.search || '';
  if (/[?&](stripe_connect|subscription_checkout)=/.test(search)) return true;

  // Öppnad från hemskärmen (manifest.webmanifest start_url /?app=1, eller
  // körd som fristående app): då vill man in i appen, inte se startsidan.
  if (/[?&]app=1\b/.test(search)) return true;
  if (isStandaloneApp()) return true;

  return false;
}

// "/" — startsidan när utloggad, den riktiga appen när inloggad (eller på
// väg in). Samma `location.state.enterApp`-flagga som App.jsx redan läste
// (satt av MarketingHeader/PricingPage m.fl. via `navigate('/', {state:
// {enterApp:true}}}`) återanvänds rakt av — ingen ny mekanism, bara samma
// signal lyssnad på från ett steg längre ut.
// Marknadssidorna får zooma (WCAG 1.4.4: förrenderad HTML har en viewport
// utan user-scalable=no, se scripts/prerender.mjs). Den inloggade appen har
// fält som iOS zoomar in på om de är för små, så den behåller det gamla
// låset så länge den är monterad och släpper det när man är tillbaka på en
// marknadssida.
const ZOOM_LOCK = ', maximum-scale=1.0, user-scalable=no';
function AppViewportLock() {
  useEffect(() => {
    const meta = document.querySelector('meta[name="viewport"]');
    if (!meta) return undefined;
    // Bara zoomlåset läggs till/tas bort; resten av taggen (t.ex.
    // viewport-fit=cover) lämnas som den är.
    const base = (meta.getAttribute('content') || '').replace(ZOOM_LOCK, '');
    meta.setAttribute('content', base + ZOOM_LOCK);
    return () => meta.setAttribute('content', base);
  }, []);
  return null;
}

// www.bokix.se → app.bokix.se med adress, avsikt och inloggning (utils/appHost.js).
let forwarding = false;
function forwardToApp(intent = null) {
  // Bara en gång: en andra körning (StrictMode) hade skickat vidare utan inloggningen.
  if (forwarding) return;
  forwarding = true;
  let session = null;
  try {
    const key = getSupabaseSessionKey();
    const raw = key && getAuthStorage()?.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      session = parsed?.currentSession || parsed;
      // Förnyelsetoken får bara användas på ett ställe: den lämnar www nu.
      getAuthStorage().removeItem(key);
      try { localStorage.removeItem(key); sessionStorage.removeItem(key); } catch { /* inget */ }
    }
  } catch { /* ingen sparad inloggning */ }
  window.location.replace(appUrl({ search: window.location.search, hash: window.location.hash, intent, session, rememberUntil: rememberUntil() }));
}

function RootRoute({ locale = 'sv' }) {
  const location = useLocation();
  const navigate = useNavigate();
  // app.bokix.se är alltid appen.
  const [wantsApp, setWantsApp] = useState(() => shouldLoadAppImmediately() || isAppHost());
  const forward = shouldForwardToApp();

  useEffect(() => {
    if (location.state?.enterApp) setWantsApp(true);
  }, [location.state]);

  // app.bokix.se: marknadssidornas knappar skickar ?auth=signup&plan=… hit.
  useEffect(() => {
    if (!isAppHost()) return;
    const r = readAppIntent(location.search);
    if (r) navigate({ pathname: '/', search: r.search, hash: location.hash }, { replace: true, state: r.intent });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // www.bokix.se: den som ska in i appen skickas till app.bokix.se.
  useEffect(() => {
    if (!(forward && wantsApp)) return;
    const st = location.state?.enterApp ? location.state : null;
    // Registrering utan valt abonnemang: välj nivå på /priser här på www först.
    if (st?.authMode === 'signup' && !st.plan && !st.uf && !st.invite) { setWantsApp(false); navigate('/priser', { replace: true }); return; }
    forwardToApp(st);
  }, [forward, wantsApp]); // eslint-disable-line react-hooks/exhaustive-deps

  if (forward && wantsApp) return <AppLoadingFallback />;

  if (wantsApp) {
    return (
      <>
        <AppViewportLock />
        <Suspense fallback={<AppLoadingFallback />}>
          <App />
        </Suspense>
      </>
    );
  }

  return (
    <LandingPage
      locale={locale}
      onEnterApp={(mode, plan, options) => {
        // Samma state-flagga som App.jsx:s egen useEffect förväntar sig
        // (och rensar) direkt efter mount, så Auth-skärmen visas direkt
        // istället för att App.jsx skulle rendera sin EGEN LandingPage-gren
        // en gång till ovanpå den här. authMode följer med samma väg så
        // "Kom igång"/"Skapa konto" landar på registrering, inte inloggning.
        // `plan` är abonnemanget besökaren klickade i prissektionen — utan
        // det skulle registreringen alltid anta den dyraste nivån oavsett
        // vilket kort som klickades.
        // `options.uf` sätts av /uf-sidans knappar (marketing/UfPage.jsx) —
        // registreringen ska då starta i UF-läge: inget organisationsnummer,
        // inget betalsteg. Går samma väg som `plan` (location.state), inte
        // via en egen mekanism.
        // Registrering utan valt abonnemang går via /priser (se App.jsx).
        if (mode === 'signup' && !plan && !options?.uf) { navigate('/priser'); return; }
        navigate('.', { state: { enterApp: true, authMode: mode, ...(plan ? { plan } : {}), ...(options?.uf ? { uf: true } : {}) } });
        setWantsApp(true);
      }}
    />
  );
}

// Kundönskemål ("när man trycker på policy eller sektion ska den alltid
// gå högst upp") — React Router byter INTE scrollposition automatiskt vid
// en <Link>-navigering (till skillnad från en vanlig, icke-SPA sidladdning)
// — stod man t.ex. och läste FAQ:n längst ner på startsidan och klickade
// "Integritetspolicy" i sidfoten, monterades PrivacyPolicy fortfarande
// scrollad lika långt ner. Nyckt på `pathname` (inte hela `location` —
// hash-ändringar, t.ex. Supabase-inloggningslänkar i RootRoute ovan, eller
// den inloggade appens egen aktiva-flik-hash i App.jsx, ska INTE trigga
// detta) och en instant hopp (inte smooth) — matchar hur en vanlig
// sidladdning redan beter sig, till skillnad från loggans EGEN smooth-
// scroll vid klick på samma sida (MarketingLayout.jsx), som är en annan,
// avsiktligt mjukare animation för ett annat fall (redan på sidan).
// Sökvägar som hör till appen på app.bokix.se; allt annat hör till www.
const APP_HOST_PATHS = /^\/(?:$|invite|internal|koppla-mejl|dev\/|privacy|terms|cookies|pub|gdpr)/;
function AppHostGuard() {
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    if (isAppHost() && !APP_HOST_PATHS.test(pathname)) window.location.replace(`https://www.bokix.se${pathname}${search}${hash}`);
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const id = hash.replace('#', '');
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

// PostHog har ingen egen sidladdning att haka autocapture på i en SPA —
// bara den allra första sidan hade räknats, se capture_pageview:false i
// utils/posthog.js. Ett eget $pageview per routebyte i stället, samma
// useLocation-mönster som ScrollToTop ovan. capturePosthogPageview() är
// själv ett no-op tills PostHog faktiskt är igång (samtycke + fördröjd
// uppstart, main.jsx), så den här kan monteras ovillkorligt.
function PageviewTracker() {
  const location = useLocation();
  useEffect(() => {
    capturePosthogPageview();
  }, [location.pathname, location.search]);
  return null;
}

// Bassökväg → element-fabrik för de sidor som har minst en översättning
// (TRANSLATED_ROUTES i content/marketing/routes.js). Lägg till en rad här
// när en ny sida får sitt första icke-svenska språk i Fas 2 — routen för
// varje enskilt språk genereras sedan automatiskt av allLocalizedRoutes().
const LOCALIZED_PAGE_COMPONENTS = {
  '/': (locale) => <RootRoute locale={locale} />,
  '/priser': (locale) => <Suspense fallback={<AppLoadingFallback />}><PricingPage locale={locale} /></Suspense>,
};

export default function AppRouter() {
  return (
    <>
      <AppHostGuard />
      <ScrollToTop />
      <PageviewTracker />
      <Routes>
        <Route path="/" element={<RootRoute />} />
        {DevOnboarding && <Route path="/dev/onboarding" element={<Suspense fallback={<AppLoadingFallback />}><DevOnboarding /></Suspense>} />}
        {DevMockup && <Route path="/dev/mockup" element={<Suspense fallback={<AppLoadingFallback />}><DevMockup /></Suspense>} />}
        {/* Sitemap (Sida 29) — varje marknadssida en egen riktig route/URL,
            inte ett skroll-ankare på startsidan. Loggan i MarketingLayout
            går alltid till "/" oavsett vilken av dessa man står på. */}
        <Route path="/funktioner" element={<Suspense fallback={<AppLoadingFallback />}><FeaturesPage /></Suspense>} />
        <Route path="/priser" element={<Suspense fallback={<AppLoadingFallback />}><PricingPage /></Suspense>} />
        {/* Förhandsvisning av planerna efter AB (2026-11-25), bara lokalt. */}
        {import.meta.env.DEV && <Route path="/planer-forslag" element={<Suspense fallback={<AppLoadingFallback />}><PlansPreviewPage /></Suspense>} />}
        <Route path="/om-oss" element={<Suspense fallback={<AppLoadingFallback />}><AboutPage /></Suspense>} />
        <Route path="/belopp-och-regler" element={<Suspense fallback={<AppLoadingFallback />}><RulesPage /></Suspense>} />
        <Route path="/kontakt" element={<Suspense fallback={<AppLoadingFallback />}><ContactPage /></Suspense>} />
        <Route path="/boka-genomgang" element={<Suspense fallback={<AppLoadingFallback />}><BookingPage /></Suspense>} />
        {/* Googles callback efter "Logga in med Google" i Inställningar.
            MÅSTE vara exakt den här sökvägen: adressen är registrerad hos
            Google och får inte innehålla någon frågesträng. Att det är en
            vy i appen och inte en serverlös funktion är också medvetet —
            se api/_gmail.js. Inte förrenderad och inte i sitemap: sidan är
            bara ett mellansteg, inte något att hitta i en sökmotor. */}
        <Route path="/koppla-mejl" element={<Suspense fallback={<AppLoadingFallback />}><GmailConnectCallback /></Suspense>} />
        <Route path="/byt-bokforingsprogram" element={<Suspense fallback={<AppLoadingFallback />}><SwitchPage /></Suspense>} />
        {[...ORG_TYPE_PAGES, ...FEATURE_PAGES].map(p => (
          <Route key={p.path} path={p.path} element={<Suspense fallback={<AppLoadingFallback />}><OrgTypePage path={p.path} /></Suspense>} />
        ))}
        <Route path="/koppla-bank" element={<Suspense fallback={<AppLoadingFallback />}><BankPage /></Suspense>} />
        <Route path="/uf" element={<Navigate to="/" replace />} />
        <Route path="/integrationer" element={<Suspense fallback={<AppLoadingFallback />}><IntegrationsPage /></Suspense>} />
        <Route path="/sakerhet" element={<Suspense fallback={<AppLoadingFallback />}><SecurityPage /></Suspense>} />
        <Route path="/bokforing" element={<Suspense fallback={<AppLoadingFallback />}><BookkeepingPage /></Suspense>} />
        <Route path="/lon" element={<Suspense fallback={<AppLoadingFallback />}><PayrollPage /></Suspense>} />
        <Route path="/lon-arbetsgivare" element={<Navigate to="/lon" replace />} />
        <Route path="/ordlista" element={<Suspense fallback={<AppLoadingFallback />}><OrdlistaPage /></Suspense>} />
        <Route path="/guider" element={<Suspense fallback={<AppLoadingFallback />}><GuidesPage /></Suspense>} />
        {GUIDE_GROUPS.flatMap(group => group.guides).map(guide => (
          <Route
            key={guide.slug}
            path={`/guider/${guide.slug}`}
            element={<Suspense fallback={<AppLoadingFallback />}><GuideVideoPage slug={guide.slug} /></Suspense>}
          />
        ))}
        <Route path="/bokix-i-korthet" element={<Suspense fallback={<AppLoadingFallback />}><BokixFactsPage /></Suspense>} />
        <Route path="/lagg-till-pa-hemskarmen" element={<Suspense fallback={<AppLoadingFallback />}><HomeScreenPage /></Suspense>} />
        <Route path="/vanliga-fragor" element={<Suspense fallback={<AppLoadingFallback />}><FaqPage /></Suspense>} />
        <Route path="/blogg" element={<Suspense fallback={<AppLoadingFallback />}><BlogPage /></Suspense>} />
        <Route path="/nyheter" element={<Suspense fallback={<AppLoadingFallback />}><NewsPage /></Suspense>} />
        <Route path="/status" element={<Suspense fallback={<AppLoadingFallback />}><StatusPage /></Suspense>} />
        {/* Varumärkessida för direktlänkning. Noindex i PageMeta och
            X-Robots-Tag i vercel.json; medvetet inte förrenderad eller i sitemap. */}
        <Route path="/logotyper" element={<Suspense fallback={<AppLoadingFallback />}><LogosPage /></Suspense>} />
        {/* Artiklar med `body` i blog.js och news.js — en route per inlägg, härledd ur listan. */}
        {ARTICLE_ROUTES.map(p => (
          <Route key={p.slug} path={p.path} element={<Suspense fallback={<AppLoadingFallback />}><BlogPostPage slug={p.slug} /></Suspense>} />
        ))}
        <Route path="/internal" element={<Suspense fallback={<AppLoadingFallback />}><InternalApp /></Suspense>} />
        {/* Verktygsnavet + räknarna. Sökvägarna måste hållas i
            synk med TOOLS i marketing/tools/toolsConfig.js (sidfoten,
            navet och korsläkarna bygger sina länkar därifrån), med
            PRERENDER_ROUTES i entry-server.jsx och med rewrites i
            vercel.json — samma tre ställen som varje annan statisk
            marknadssida redan står på. */}
        <Route path="/verktyg" element={<Suspense fallback={<AppLoadingFallback />}><ToolsHubPage /></Suspense>} />
        <Route path="/verktyg/skanna-kvitto" element={<Suspense fallback={<AppLoadingFallback />}><ScanReceiptPage /></Suspense>} />
        <Route path="/verktyg/momskalkylator" element={<Suspense fallback={<AppLoadingFallback />}><MomsKalkylatorPage /></Suspense>} />
        <Route path="/verktyg/lonekalkylator" element={<Suspense fallback={<AppLoadingFallback />}><LonekalkylatorPage /></Suspense>} />
        <Route path="/verktyg/egenavgifter" element={<Suspense fallback={<AppLoadingFallback />}><EgenavgifterPage /></Suspense>} />
        <Route path="/verktyg/rot-rut" element={<Suspense fallback={<AppLoadingFallback />}><RotRutKalkylatorPage /></Suspense>} />
        <Route path="/verktyg/drojsmalsranta" element={<Suspense fallback={<AppLoadingFallback />}><DrojsmalsrantaPage /></Suspense>} />
        <Route path="/verktyg/utdelning" element={<Suspense fallback={<AppLoadingFallback />}><UtdelningPage /></Suspense>} />
        <Route path="/verktyg/momsdatum" element={<Suspense fallback={<AppLoadingFallback />}><MomsDatumPage /></Suspense>} />
        <Route path="/verktyg/arsredovisning" element={<Suspense fallback={<AppLoadingFallback />}><ArsredovisningPage /></Suspense>} />
        {/* Prefixerade EN/NO/DK/FI-varianter (/no/priser osv.) av de sidor
            som faktiskt har äkta översatt text — se TRANSLATED_ROUTES i
            content/marketing/routes.js, den enda platsen att utöka när
            fler sidor får fler språk. LOCALIZED_PAGE_COMPONENTS nedan
            behöver då en rad till (samma komponent som redan används ovan,
            bara med `locale` vidareskickad); routen genereras här av
            allLocalizedRoutes() så den aldrig kan glida isär från
            entry-server.jsx:s förrendering av samma lista. */}
        {allLocalizedRoutes()
          .filter(({ locale }) => locale !== 'sv')
          .map(({ fullPath, locale, basePath }) => {
            const element = LOCALIZED_PAGE_COMPONENTS[basePath]?.(locale);
            return element ? <Route key={fullPath} path={fullPath} element={element} /> : null;
          })}
        <Route path="/privacy" element={<Suspense fallback={<AppLoadingFallback />}><PrivacyPolicy /></Suspense>} />
        <Route path="/terms" element={<Suspense fallback={<AppLoadingFallback />}><TermsPolicy /></Suspense>} />
        {/* GDPR-innehållet är nu fullt inbakat i den utökade Integritetspolicyn
            (avsnitt 6, "Dina rättigheter") — en egen tunnare GDPR-sida skulle
            bara bli en sämre, lätt-att-glömma-uppdatera dubblett. */}
        <Route path="/gdpr" element={<Navigate to="/privacy" replace />} />
        <Route path="/cookies" element={<Suspense fallback={<AppLoadingFallback />}><CookiesPolicy /></Suspense>} />
        <Route path="/pub" element={<Suspense fallback={<AppLoadingFallback />}><PersonuppgiftsBitradesAvtal /></Suspense>} />
        {/* Länken i inbjudningsmejlet (max 3 användare/företag, se
            supabase-setup.sql: company_members) — se InviteRedeem.jsx för
            varför den inte gör något RLS-uppslag själv, bara sparar tokenet
            och skickar vidare till inloggning/registrering. */}
        <Route path="/invite" element={<Suspense fallback={<AppLoadingFallback />}><InviteRedeem /></Suspense>} />
        {/* Okänd sökväg (t.ex. en gammal djuplänk in i den inloggade appen)
            — samma "/" -fallback som förut. RootRoute ovan avgör sedan
            själv, via shouldLoadAppImmediately, om det ska bli App eller
            LandingPage. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {/* Monterad utanför <Routes> så den syns på ALLA sidor — marknad OCH
          (eftersom AppRouter alltid ligger utanpå App också) den inloggade
          appen. Bara EN instans totalt, till skillnad från tidigare då
          App.jsx hade sin egen — App.jsx monterar INTE längre någon egen,
          se kommentaren i den filen. */}
      <CookieBanner />
    </>
  );
}
