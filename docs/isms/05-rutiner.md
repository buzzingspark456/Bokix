# Rutiner

Områdesrutiner som stödjer informationssäkerhetspolicyn. Version 1,
2026-10-18. Ägare: informationssäkerhetsansvarig.

## Klassning

| Nivå | Exempel | Regler |
|---|---|---|
| Konfidentiell | Kundernas bokföring, kvitton, löner, personnummer, inloggningsuppgifter, hemliga nycklar, nattkopior | Bara i Supabase, R2 och leverantörernas system. Aldrig i git, chatt, mejl eller på egna diskar. Läses bara när kunden bett om hjälp eller vid incident |
| Intern | Källkod, dessa dokument, statistik utan personuppgifter, felrapporter | Privat GitHub-repo och delad mapp. Delas inte utanför Bokix |
| Öppen | Webbplatsen, bloggen, guider, villkor | Får publiceras |

Kunddata som tas ut för support (t.ex. en export för att hitta ett fel) raderas
när ärendet är löst och noteras i bevisloggen.

## Behörigheter

- Varje person har eget konto hos varje leverantör. Inga delade inloggningar.
- Tvåfaktor med passkey eller app krävs på alla adminkonton (Å1). Nödkoder
  sparas i lösenordshanterarens delade valv (Å13).
- Service role-nyckeln för Supabase finns bara i Vercels miljövariabler och i
  grundarnas lokala `.env`. Den används lokalt bara för läsning och
  felsökning, eller för skript som är beskrivna i koden.
- Ändringar direkt i produktionsdatabasen (SQL i Supabase-konsolen) görs bara
  med en SQL-fil i git (`supabase-ÅÅÅÅ-MM-DD-*.sql`) och meddelas den andra
  grundaren.
- Att läsa en kunds data görs bara när kunden bett om hjälp eller vid
  incident, och noteras i bevisloggen med datum, kund och orsak.
- **Varje kvartal** går driftansvarig igenom vem som har åtkomst hos varje
  leverantör i [06-register.md](06-register.md#leverantörer), tar bort det som
  inte behövs och noterar genomgången i bevisloggen.
- Adminpanelen (`/internal`, `api/admin`) är bara öppen för adresserna i
  `ADMIN_EMAILS` (api/_systemEvents.js).

## Kryptering och nycklar

- All trafik går över HTTPS. HSTS är på (api/_security.js).
- Data i vila krypteras av Supabase, Vercel och Cloudflare.
- Nattkopian krypteras med AES-256-GCM innan den lämnar Supabase
  (`BACKUP_ENCRYPTION_KEY`). Kundernas e-postlösenord och Gmail-tokens
  krypteras med `EMAIL_SECRET_KEY`.
- Hemliga nycklar finns bara i Vercels miljövariabler och lokal `.env`
  (som är i .gitignore). De skickas aldrig i chatt, mejl eller ärenden.
- En nyckel rullas direkt om den kan ha visats för någon annan, och annars
  när en person slutar. `BACKUP_ENCRYPTION_KEY` rullas inte utan att gamla
  kopior först går att läsa; den gamla nyckeln sparas i valvet så länge
  kopior krypterade med den finns.
- Förteckning över nycklarna och var de används: miljövariablerna i
  `.env.example` och listan i api/admin/index.js (Systemstatus).

## Säkerhetskopior och återställning

- Fyra gånger per dygn (02, 08, 14 och 20 UTC) krypteras databasens tabeller
  och filerna och kopieras till R2-bucketen `bokix-backup` (EU) av
  api/cron/offsite-backup.js. Nattkopian (02) sparas i 35 dagar, dagkopiorna
  i 48 timmar, så att högst sex timmar går förlorade. Uteblir en körning
  larmar status-check (backup_stale) en timme senare.
- Kopian innehåller data, inte databasens struktur (tabeller, RLS, triggrar,
  funktioner). Strukturen finns i `supabase/schema/produktion.sql` (pg_dump
  `--schema-only --no-owner --schema=public --schema=private`) och lagringens
  buckets och regler i `supabase/schema/produktion-lagring.sql`. Tas om vid
  varje kvartalsprov och jämförs med bokix-test, som ska ha samma struktur
  innan `npm run db:prov` körs.
- Räkenskapsinformation arkiveras i sjuårsarkivet (bucket `bokix-arkiv`)
  innan något raderas.
- När en kunds data krymper kraftigt sparas förra versionen i
  `user_data_history` i 30 dagar.
- Supabase Pro ger dessutom dagliga säkerhetskopior hos Supabase (Å7).
- **Varje kvartal**: kör `npm run db:prov`. Det återställer alla konton ur
  senaste kopian till bokix-test, jämför dem med kopian, avkrypterar alla
  filer och tar bort testkontona efteråt. Notera tid, resultat och fel i
  bevisloggen (Å6). Ett misslyckat prov är en avvikelse.
  Ordning för ett konto i tabelläget: user_data med `state.companies = {}`,
  sedan storage_modes (`tables_only`), sedan companies utan
  `settings.lockedFiscalYears`, sedan company_records och sist låsen.
  Läggs user_data in med företagen före storage_modes bygger triggern
  sync_companies ett eget företag ur blobben. Finns låsen när posterna läggs
  in kastar guard_verification_records tyst varje bokförd verifikation i ett
  låst år. Stripe-konto och Zettle-nycklar
  rensas av kopplingsskyddet och läggs tillbaka med
  set_company_stripe_account / set_company_zettle_tokens.
- Systemstatus i `/internal` visar om nattkopian gått igenom; ett
  misslyckande ger larmmejl (backup_failed).

## Incidenter

En incident är allt som kan ha röjt, ändrat eller gjort kunddata eller
tjänsten otillgänglig: läckt nyckel, misstänkt intrång, en kund som ser fel
företags data, borttappad dator, nätfiske som lyckats, längre avbrott.

1. **Upptäck och meddela.** Den som märker något meddelar den andra grundaren
   direkt (telefon, inte bara mejl). Skriv ned tid och vad som syns.
2. **Begränsa.** Rulla nycklar, logga ut sessioner, stäng av konton eller
   funktioner som läcker. Spara loggar (Vercel, Supabase, system_events)
   innan något ändras.
3. **Bedöm.** Vilka kunder och vilka uppgifter berörs? Är det en
   personuppgiftsincident?
4. **Anmäl.** Personuppgiftsincident som inte är osannolik att medföra risk:
   anmäl till IMY inom 72 timmar från upptäckt. Hög risk för de registrerade:
   informera berörda kunder utan onödigt dröjsmål. Brott: polisanmälan.
   Leverantörens fel: kontakta leverantören.
5. **Åtgärda och återställ.** Rätta orsaken, återställ data vid behov.
6. **Lär.** Skriv incidentrapport i [07-uppfoljning.md](07-uppfoljning.md#avvikelser-och-incidenter):
   vad hände, orsak, åtgärd, lärdom, ny eller ändrad risk.

Kontakter: IMY (imy.se, e-tjänst för anmälan), CERT-SE (cert.se), Supabase,
Vercel och Stripes supportsidor.

## Leverantörer

- Innan en ny tjänst får hantera konfidentiell information: kontrollera var
  data lagras (EU föredras), om personuppgiftsbiträdesavtal finns, vilka
  certifieringar leverantören har och hur man kommer ut (export). Lägg in den
  i [06-register.md](06-register.md#leverantörer).
- Personuppgiftsbiträdesavtal godkänns och sparas för varje leverantör som
  behandlar personuppgifter (Å12). Underbiträden listas i integritetspolicyn.
- En gång per år: gå igenom registret, ändrade villkor och leverantörernas
  säkerhetsincidenter.

## Utveckling och ändringar

- All kod och alla databasändringar finns i git. Drift sker bara genom push
  till `main`, som Vercel bygger.
- CI (.github/workflows/ci.yml) kör lint, tester och bygge på varje push.
- Före ändringar i `api/`, SQL-filer, inloggning, betalning eller delning med
  konsult: säkerhetsgranskning och tester som täcker ändringen (Å11).
- Krav på ny kod: klienten når bara data genom radnivåskydd; allt som kräver
  service role-nyckeln görs i `api/` med kontroll av inloggning och
  behörighet; indata valideras; inga hemligheter i klientkoden (bara
  `VITE_`-variabler som är publika).
- Testdata är påhittad (scripts/big-company-seed.mjs, demoföretaget). Riktig
  kunddata kopieras aldrig till utveckling.
- Beroenden: package-lock.json checkas in. Säkerhetsuppdateringar från
  Dependabot tas inom 14 dagar för höga och kritiska (Å9).

## Enheter och distansarbete

- Datorer: krypterad disk (BitLocker eller FileVault), skärmlås efter högst
  5 minuter, automatiska uppdateringar, inbyggt skydd mot skadlig kod på.
- Telefoner: kodlås eller biometri, Hitta min enhet på, uppdateringar på.
- Kunddata sparas inte på USB-minnen eller externa diskar.
- Offentliga nätverk: bara HTTPS-tjänster; inga ändringar i produktion från
  delade datorer.
- En enhet som säljs eller kasseras återställs först till fabriksläge.
- Förlorad enhet är en incident: logga ut alla sessioner och rulla nycklar som
  fanns på enheten.

## Personal

Bokix har i dag inga anställda. När någon börjar:
- sekretessavtal och dessa rutiner innan åtkomst till kunddata
- eget konto med minsta möjliga behörighet hos varje leverantör
- genomgång av rutinerna, noterad i bevisloggen

När någon slutar: alla konton stängs samma dag, nycklar personen kunnat se
rullas, utrustning lämnas tillbaka. Sekretessen gäller även efter avslut.

## Kontinuitet

Om Supabase eller Vercel ligger nere länge:
1. Meddela kunderna på /nyheter och via e-post att tjänsten är nere och att
   datan är säker.
2. Kunderna har en kopia av det de senast öppnat i sin webbläsare.
3. Vid längre avbrott: återställ från nattkopian i R2 till ett nytt
   Supabase-projekt (samma skript som vid återställningsprovet) och peka om
   miljövariablerna i Vercel.
4. Om en grundare blir otillgänglig har den andra åtkomst till allt via det
   delade valvet (Å13).

## Begäran från myndighet

Skatteverket gör revision hos den som är bokföringsskyldig
(skatteförfarandelagen 41 kap. 3 §), alltså hos kunden. Kunden tar själv fram
allt under Skatt och bokslut → Underlag till Skatteverket eller revisor
(SIE4, verifikationslista, alla underlag och en läs mig-fil). Det är det
vanliga fallet och det vi hänvisar till.

Om en myndighet (Skatteverket, polis, Ekobrottsmyndigheten, Kronofogden)
vänder sig direkt till Bokix och vill ha en kunds uppgifter:
1. Kräv begäran skriftligt. Lämna aldrig ut något per telefon eller till en
   adress vi inte själva har kontrollerat.
2. Kontrollera att begäran är äkta: ring myndighetens växel (numret från
   myndighetens egen webbplats, inte från begäran) och fråga efter
   handläggaren.
3. Be om lagstödet (paragraf och beslut). Är det oklart om vi är skyldiga
   att lämna ut något: fråga en jurist innan något lämnas ut.
4. Berätta för kunden, om inte myndigheten skriftligt förbjudit det med
   stöd i lag. Föreslå i första hand att kunden själv lämnar paketet.
5. Lämna bara det som efterfrågas: rätt företag, rätt period, rätt slags
   uppgifter. Inget annat konto, inga andra företag.
6. Logga i registret (06-register.md): datum, myndighet, handläggare,
   lagstöd, vad som lämnades ut, hur och om kunden informerades.

Öppen fråga (2026-11-23): om Skatteverket genom föreläggande kan kräva
kunduppgifter direkt från en molntjänst som Bokix är inte utrett. Ta det med
juristen (se rekommendationer att göra senare).
