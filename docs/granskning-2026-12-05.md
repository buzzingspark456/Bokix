# Teknisk granskning 2026-12-05

Granskat i repot (kod, migrationer, schema, tester, konfiguration) och med
körningar lokalt och mot testprojektet bokix-test. Inget har körts eller
ändrats i produktionen, utöver migrationen `20261205_ocr_kvot.sql` som ägaren
själv körde.

## A. Helhetsbedömning

Bokix har grunderna på plats: RLS på alla 24 tabeller, serverkontroll i alla
API-vägar, idempotent bokföring av Stripe-händelser, skydd mot ändring av
bokförda verifikationer, krypterad kopia utanför Supabase fyra gånger per
dygn, ett återställningsprov som går att köra och larm till grundarna via
mejl. CI kör audit, lint, tester och bygge.

Det som inte kan styrkas utifrån repot:

- att kopian faktiskt går att återställa i dag (provet finns men har inte
  körts automatiskt, se P1);
- att larmen når fram (de skickas med Resend; ingen kvittens finns);
- kapacitet över de belastningstal som mätts nedan; inga påståenden om 1 000,
  5 000 eller 10 000 företag går att göra än;
- Supabase-planens gränser (anslutningar, PITR, retention) och Vercels
  miljöer, som bara syns i respektive konsol.

## B. Status per område

| Område | Status |
|---|---|
| 1. Backend/API: auktorisering | Implementerat och verifierat (alla 30 API-vägar har inloggning, cron-hemlighet, signerad token eller webhook-signatur; tester finns) |
| 1. Backend/API: idempotens och samtidighet | Delvis implementerat (Stripe-händelser dedupliceras på eventId; sparningar har krockkontroll per post; ingen kö för tunga jobb) |
| 1. Backend/API: timeouts | Delvis implementerat (delade räknare har 1,5 s timeout; nattjobben har tidsbudget; externa anrop varierar) |
| 2. RLS och företagsisolering | Implementerat men ej verifierat mot alla roller (RLS på 24/24 tabeller, 28 policyer, ingen `USING (true)`; tabeller utan policy är stängda för klienten; inget automatiskt test som loggar in som fel företag mot alla tabeller) |
| 2. Index och frågeplaner | Delvis implementerat (index för position, datum och borttagna poster; inga EXPLAIN-mätningar i produktion) |
| 3. Bokföringsintegritet | Delvis implementerat (bokförda verifikationer skyddas av trigger; avrundning till 3740 för automatiska bokningar; helårstest med facit; ny nattlig kontroll av obalans och dubbla nummer, se nedan) |
| 3. SIE4 import/export | Implementerat och verifierat lokalt (rundresa i helårstestet; strömmande import testad med 0,84 GB) |
| 4. Auth och säkerhet | Delvis implementerat (passkeys och tvåfaktor finns för användare; admin utan tvåstegskrav enligt ägarens beslut; captcha avstängd sedan 2026-12-05) |
| 5. Backup | Implementerat men ej verifierat (databas och filer krypteras till R2 fyra gånger per dygn, 35 dagar; återställningsprov finns som skript och nu som månadsjobb, men kräver hemligheter i GitHub) |
| 6. Bakgrundsjobb | Delvis implementerat (Vercel cron med tidsbudget och fortsättning nästa körning; ingen hållbar kö eller dead-letter) |
| 7. CI/CD | Delvis implementerat (CI kör audit, lint, test, bygge; ingen staging-miljö som tar emot deploy före produktion; migrationer körs för hand) |
| 8. Övervakning | Delvis implementerat (statuskontroll var 5:e minut, Sentry, larm via mejl för backup, cron, mejlfel, krascher, Vision-tak och nu bokföringsfel; ingen mätning av långsamma anrop eller DB-kapacitet) |
| 9. Skalning | Delvis mätt (se F) |

## C. Fynd

| Prio | Flöde | Påverkan | Evidens | Säkerhet | Åtgärd | Test |
|---|---|---|---|---|---|---|
| P0 | Stripe-betalning till faktura | Händelsen kvitterades innan betalningen var sparad. Stängdes fliken innan nästa sparning blev fakturan aldrig markerad betald, och händelsen kom inte tillbaka. Kvitterades även när fakturan inte var inläst än. | `src/App.jsx` (useEffect för stripe_payment_events, före fixen: claim före handleRegisterInvoicePayment) | Bekräftad i kod | **Åtgärdat**: kvittering först när verifikationen finns i sparad data; annars bokförs betalningen (dubblettspärr på eventId) och kvitteras nästa gång. `src/utils/stripeEventApply.js` | `src/utils/stripeEventApply.test.js` (5) |
| P0 | Bokföringsfel i produktion | Inget larmade om en verifikation som inte går jämnt ut eller ett dubbelt nummer. | `api/_systemEvents.js` saknade sådan larmtyp | Bekräftad | **Åtgärdat i kod**: `bookkeeping_issues()` + index, körs i nattjobbet, larmar `bookkeeping_issue`. Kräver `supabase/migrations/20261205_bokforingskontroll.sql` i produktionen. | `api/_companyCopy.test.js` (2) |
| P1 | Återställning | Provet kördes bara för hand; ingen bevisad återställning sedan det skrevs. | `scripts/aterstallningsprov.mjs` | Bekräftad | **Delvis åtgärdat**: månadsjobb `.github/workflows/aterstallningsprov.yml`. Kräver hemligheter i GitHub (lista i filen), helst en R2-nyckel som bara får läsa. | Körs av jobbet |
| P1 | SIE-import av stora filer | Hela filen lästes in som en text; filer över ca 0,5–2 GB kraschade fliken. | `src/utils/sieImport.js` (parseSieFile på hela ArrayBuffer) | Bekräftad | **Åtgärdat**: `parseSieStream` läser i bitar om 8 MB; stora filer räknas först och bara de senaste åren upp till 250 000 verifikationer läses in. | `src/utils/sieImportStream.test.js` (5), `scripts/sie-stor-fil.mjs` |
| P1 | Admin utan tvåsteg | Den som kommer över ett adminkonto når /internal. | Ägarens beslut 2026-10 (minnesanteckning) | Bekräftad | Slå på tvåsteg för adminkonton (passkey finns redan). Ägarens beslut. | — |
| P1 | Registrering utan captcha | Bottar kan skapa konton direkt mot Supabase Auth. | Captcha avstängd 2026-12-05 | Bekräftad | Slå på Turnstile igen i Supabase Auth, eller använd en "before user created"-hook med egna regler. Kräver ändring i Supabase-konsolen. | — |
| P2 | Läsa företagen (load_companies) | På testprojektet planar det ut vid ca 60 anrop/s; vid 100 samtidiga p95 ~10 s och fel. Hela företaget skickas i ett svar. | Belastningstestet, `src/utils/tableStore.js` (loadFromTables) | Uppmätt på testprojektet, ej på produktionen | Kör `scripts/belastningstest.mjs` mot en instans i produktionens storlek; om taket är liknande: läs listor sida för sida eller bara senaste året vid start. | `scripts/belastningstest.mjs` |
| P2 | Kopian utanför Supabase | Varje körning läser hela databasen och listar alla filer. Med tusentals företag kan det passera 300 s; då larmar `backup_failed`/`backup_stale` men kopian blir inaktuell. | `api/_offsiteBackup.js:280` (writeDatabaseDump + listBucket varje körning) | Trolig vid tillväxt | Mät körtiden i loggen varje vecka; när den passerar ca 150 s: inkrementell dump av ändrade poster och filer listade per företag. | — |
| P2 | Nattlig jämförelse | `company-copy` jämför ett konto i taget med tidsbudget; fortsätter nästa natt. Vid tusentals konton tar ett varv flera nätter. | `api/cron/company-copy.js` | Trolig | Acceptabelt nu; mät hur många konton som hinns per natt. | — |
| P2 | Stripe, samma session | Byter användaren företag fram och tillbaka inom sekunden efter en bokad betalning kan kvitteringen ske innan sparningen. | `src/App.jsx` (deps på activeCompanyId) | Låg | Acceptabelt; sparningen sker inom sekunder. | — |
| P3 | Migrationer | Körs för hand i SQL-editorn; inget i repot visar vilka som körts. | `supabase/migrations/` | Bekräftad | Logga körda migrationer i en tabell eller använd `supabase db push` mot produktionen. | — |

## D. Öppna frågor som bara ägaren kan bekräfta

1. Kör `supabase/migrations/20261205_bokforingskontroll.sql` i produktionen (SQL-editorn). Kontroll efteråt: `select * from public.bookkeeping_issues(now() - interval '30 days');`. Tom lista betyder att inget hittades.
2. `20261201_security_fixes.sql` är tom lokalt, men produktionens strukturdump från 2026-12-02 (`supabase/schema/produktion.sql`) innehåller dess triggrar och `claim_stripe_payment_event`. Den är alltså körd. Återställ den lokala filen från git (`git checkout supabase/migrations/20261201_security_fixes.sql`) så att repot stämmer.
3. Supabase: plan, PITR på eller av, antal anslutningar, Auth-gränser för inloggning.
4. Lägg in hemligheterna för återställningsprovet i GitHub och kör jobbet en gång för hand (Actions → Återställningsprov → Run workflow).
5. Kontrollera att larmmejlen kommer fram: /internal → Systemstatus, eller utlös ett testlarm.
6. Vercel: att Preview-miljön inte använder produktionens nycklar.
7. Tvåsteg för admin och ersättning för captcha (C, P1).

## E. Plan

- **P0, gjort lokalt (ej pushat)**: Stripe-kvittering, bokföringslarm. Blockeras av: push och migrationen ovan.
- **P1**: återställningsprov varje månad (blockeras av hemligheter i GitHub), tvåsteg för admin, skydd vid registrering, test som loggar in som ett annat företag mot varje tabell (RLS).
- **P2**: mät backupens körtid och nattjämförelsens takt varje vecka; mät p95 för load_companies och save_company_changes i produktion via Supabase-loggen.
- **P3**: inkrementell backup, kö för tunga jobb, läsrepliker: bara när mätningarna ovan visar behov.

## F. Steg för 100 till 10 000 företag (förslag, inte löften)

Mätt 2026-12-05 mot bokix-test (samma kod, mindre plan än produktionen): se
`test-results/belastning-*.txt` och tabellen nedan. Varje inloggat företag
läser sina företag och sparar en verifikation, alla samtidigt.

Uppmätt (varje företag har ca 300 verifikationer, varje omgång alla samtidigt):

| Samtidiga företag | Läsa p50 / p95 | Spara p50 / p95 | Fel | Anrop/s |
|---|---|---|---|---|
| 20 | 199 / 359 ms | 70 / 446 ms | 0 | 63 |
| 50 | 609 / 1 391 ms | 275 / 1 034 ms | 0 | 57 |
| 100 | 2 079 / 9 919 ms | 282 / 6 618 ms | 178 av 500 läsningar, 20 sparningar | 10 |

Testprojektet tar runt 60 anrop per sekund oavsett antal; över det växer
väntetiden och vid 100 samtidiga börjar anrop falla bort. Det är ett tak för
testprojektets storlek (troligen minsta instansen), inte nödvändigtvis för
produktionen. 100 företag som läser exakt samtidigt motsvarar i praktiken
betydligt fler kunder, eftersom alla inte är inne på samma sekund. Mät samma
skript mot en kopia med produktionens instansstorlek innan något sägs om
1 000 eller fler, och titta på load_companies: den skickar hela företaget i
ett svar, vilket blir tyngre ju fler verifikationer företaget har.

| Steg | Förslag på mål (p95) | Vad som ska mätas först |
|---|---|---|
| 100 | läsa < 500 ms, spara < 500 ms | uppnått upp till 20 samtidiga på testprojektet; inte vid 50 och 100 |
| 500 | samma | belastningstestet med 500; Supabase-anslutningar; backupens körtid |
| 1 000 | samma | backup under 150 s; nattjämförelsen hinner ett varv per vecka |
| 5 000 | läsa < 800 ms | inkrementell backup; index på company_records mätta med EXPLAIN |
| 10 000 | läsa < 1 s | kö för tunga jobb; större Supabase-plan; eventuellt läsreplik |

Belastningstalen är förslag tills de har testats på produktionens plan.

## G. Körda tester och bygge (2026-12-05)

- Hela testsviten: 3 877 passerade, 1 hoppades över (med alla ändringar ovan).
- `vite build`: lyckades.
- Apptester i webbläsare (lokalt, med låtsasdata): planer Solo/Team/Handel, Kom igång, leverantörsfaktura med avläsning.
- SIE: `scripts/sie-stor-fil.mjs` med en fil på 0,84 GB (6,7 miljoner verifikationer): 30 s, högst 958 MB minne, senaste året inläst, äldre år överhoppade med varning.
- Belastning: `scripts/belastningstest.mjs` mot bokix-test, se tabellen i F.
- Inte testat: produktionens databas, återställning från riktig kopia, larmleverans, Stripe mot riktiga betalningar.
