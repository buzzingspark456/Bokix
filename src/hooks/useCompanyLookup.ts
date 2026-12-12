import { useCallback, useEffect, useRef, useState } from 'react';
import { lookupCompanyByOrgNumber, searchCompaniesByName } from '../utils/companyLookup';
import { detectOrgType } from '../utils/orgType';
import { niceCase, formatPostalCode } from '../utils/registryText';
import type { RegistryCompany } from '../utils/companyLookup';

/** Fälten uppslaget fyller i. */
export type LookupField = 'name' | 'orgNr' | 'address' | 'postalCode' | 'city' | 'legalForm';
/** Läget för uppslaget på org.nr; notFound när numret inte finns i registret. */
export type OrgLookupState = { status: 'idle' | 'loading' | 'done' | 'error' | 'firma'; message: string; notFound?: boolean };
type NameSearchState = { status: 'idle' | 'loading' | 'error'; message: string };

const NAME_DEBOUNCE_MS = 500;
const NAME_MIN_CHARS = 3;

// Delad autouppslagslogik för Kunder/Leverantörer (Contacts.jsx) och
// registreringens "Ditt företag"-steg (Auth.jsx) — antingen exakt via
// organisationsnummer (10 siffror, ett träff-eller-inte-uppslag) eller
// fritextsökning på namn med en resultatlista att välja mellan. `set` är
// formulärets egen set(key, value)-setter (samma signatur i alla tre
// användningsställena), så hooken bara behöver känna till FÄLTNAMNEN, inte
// hela formulärobjektet eller vilket formulär den används i.
//
// Kundfeedback: ska inte kräva ett extra klick/Enter/blur — hela poängen
// är att slippa kunna organisationsnumret utantill. Så fort 10 siffror är
// ifyllda (handleOrgNrChange, kallas från fältets egen onChange) slår den
// upp automatiskt; namnsökningen (queueNameSearch, samma ställe) körs
// debounced medan man skriver, ingen knapp krävs. searchByName/lookupByOrgNr
// finns kvar odebouncerade också — sökknappen i UI:t använder dem direkt
// för en omedelbar omsökning om något gick fel eller listan känns fel.
//
// Byggd för att aldrig blockera manuell inmatning: både "hittades inte"
// och "krediterna slut för månaden" (402, se api/company-access.js) visas
// bara som en kort, icke-blockerande textrad — formuläret fungerar exakt
// som innan uppslaget fanns om något går fel.
export function useCompanyLookup(set: (key: LookupField, value: string) => void) {
  const [orgLookup, setOrgLookup] = useState<OrgLookupState>({ status: 'idle', message: '' }); // idle|loading|done|error|firma
  const [nameResults, setNameResults] = useState<RegistryCompany[]>([]);
  const [nameSearch, setNameSearch] = useState<NameSearchState>({ status: 'idle', message: '' });
  // Hela träffen som senast fylldes i (registreringsdatum, senaste
  // årsredovisningens räkenskapsår m.m.), för formulär som vill mer än
  // namn och adress, se FiscalYearVatFields.jsx.
  const [lastCompany, setLastCompany] = useState<RegistryCompany | null>(null);

  // nameRequestSeq förhindrar en kapplöpning utan extra state-omrenderingar:
  // ignorerar ett SVAR som hinner komma tillbaka efter ett senare, mer
  // aktuellt sökanrop (annars kan en snabbt uppskriven kortare sökning
  // "vinna" över resultatet av det man faktiskt hann skriva färdigt).
  // (org.nummer-uppslaget hade tidigare en motsvarande lastOrgNrQueried-ref
  // för att stoppa dubbletter — borttagen, se handleOrgNrChange nedan för
  // varför den var både obehövlig och orsaken till en riktig bugg.)
  const nameDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nameRequestSeq = useRef(0);

  useEffect(() => () => {
    if (nameDebounceRef.current) clearTimeout(nameDebounceRef.current);
  }, []);

  const applyCompany = useCallback((company: RegistryCompany | null | undefined) => {
    if (!company) return;
    setLastCompany(company);
    set('name', company.name || '');
    set('orgNr', company.orgNumber || '');
    // Registren skriver ofta med versaler ("STOCKHOLM"); vanlig skrivning
    // och "111 53" innan det hamnar i formuläret.
    if (company.street) set('address', niceCase(company.street));
    if (company.postalCode) set('postalCode', formatPostalCode(company.postalCode));
    if (company.city) set('city', niceCase(company.city));
    // FöretagsAPI's own legalForm (e.g. "AB", "HB") — the register's actual
    // answer, not the local digit-position guess in utils/orgType.js. Passed
    // through as an extra field the same way address/postalCode/city already
    // are; a caller's `set` that doesn't know this key just ignores it,
    // same as any other consumer of this hook that hasn't opted in.
    if (company.legalForm) set('legalForm', company.legalForm);
    // Samma bekräftelse ("Hämtat från bolagsregistret") oavsett om träffen
    // kom via organisationsnumret eller ett val i namnlistan; förut visades
    // den bara för nummervägen.
    setOrgLookup({ status: 'done', message: `Uppgifter hämtade: ${company.name}` });
    if (nameDebounceRef.current) clearTimeout(nameDebounceRef.current);
    setNameResults([]);
    setNameSearch({ status: 'idle', message: '' });
  }, [set]);

  const lookupByOrgNr = useCallback(async (rawOrgNr: unknown) => {
    const digits = String(rawOrgNr || '').replace(/\D/g, '');
    if (digits.length !== 10) return;
    // Enskild firma har inget eget organisationsnummer att slå upp —
    // ägarens personnummer ÄR numret (se orgType.js:s kommentar för regeln,
    // tredje siffran 0/1). FöretagsAPI är Bolagsverkets bolagsregister och
    // kommer ALDRIG ha en träff för ett sådant nummer (enskilda firmor är
    // inte egna juridiska personer, alltså inte registrerade där) — att
    // ändå skicka det vidare vore bara ett bortkastat (kredit-belagt, se
    // 402-hanteringen nedan) anrop som garanterat svarar "hittades inte",
    // och ett onödigt utskick av ett personnummer till en extern tjänst.
    // Kundfeedback: det här är FÖRVÄNTAT beteende, inte ett misslyckat
    // uppslag — men delade tidigare samma 'error'-status (och därmed samma
    // röda/varnande styling) som ett faktiskt "hittades inte", vilket lästes
    // som "trasigt" istället för "så här ska det se ut för enskild firma".
    // Egen status ('firma') så Auth.jsx/Contacts.jsx kan visa den med en
    // neutral, informativ stil — samma meddelandetext som innan.
    if (detectOrgType(digits) === 'Enskild firma') {
      setOrgLookup({
        status: 'firma',
        message: 'Enskild firma drivs av en privatperson (personnumret är firmans nummer) — inget bolagsregister att slå upp. Fyll i namnet manuellt.',
      });
      return;
    }
    setOrgLookup({ status: 'loading', message: '' });
    try {
      const company = await lookupCompanyByOrgNumber(digits);
      if (!company) {
        setOrgLookup({ status: 'error', notFound: true, message: 'Inget företag hittades för det organisationsnumret.' });
        return;
      }
      applyCompany(company);
      setOrgLookup({ status: 'done', message: `Uppgifter hämtade: ${company.name}` });
    } catch (error) {
      setOrgLookup({ status: 'error', message: (error as Error | null)?.message || 'Kunde inte slå upp organisationsnumret just nu.' });
    }
  }, [applyCompany]);

  // Kallas direkt från org.nummer-fältets onChange (inte bara onBlur) —
  // triggar sig själv så fort 10 siffror är ifyllda, ingen fältväxling
  // krävs. No-op tills dess.
  //
  // Kundfeedback (två omgångar): fungerade första gången, men om man
  // raderade fältet och skrev in SAMMA nummer igen (t.ex. för att testa
  // igen) hände ingenting alls — varken laddning eller felmeddelande.
  // Orsaken var en lastOrgNrQueried-ref som skulle skydda mot att spamma
  // om SAMMA 10 siffror — men den var både obehövlig (webbläsarens onChange
  // fyrar bara vid en FAKTISK värdeändring, så samma 10 siffror kan aldrig
  // trigga två gånger i rad utan en ändring emellan) och trasig i just det
  // här fallet: ersätts hela fältets innehåll i EN operation (markera allt +
  // klistra in, eller skriv över en markering) hinner värdet aldrig passera
  // en mellanliggande <10-siffror-onChange, så refen nollställdes aldrig
  // och guarden blockerade det medvetna omförsöket. Bortplockad helt —
  // finns inget kvar att skydda mot.
  const handleOrgNrChange = useCallback((rawValue: unknown) => {
    const digits = String(rawValue || '').replace(/\D/g, '');
    if (digits.length !== 10) return;
    lookupByOrgNr(digits);
  }, [lookupByOrgNr]);

  const searchByName = useCallback(async (name: unknown) => {
    const query = String(name || '').trim();
    if (query.length < 2) return;
    const requestId = ++nameRequestSeq.current;
    setNameSearch({ status: 'loading', message: '' });
    try {
      const companies = await searchCompaniesByName(query, 5);
      if (requestId !== nameRequestSeq.current) return; // ett nyare anrop har redan tagit över
      setNameResults(companies);
      setNameSearch(companies.length
        ? { status: 'idle', message: '' }
        : { status: 'error', message: 'Inga företag hittades med det namnet.' });
    } catch (error) {
      if (requestId !== nameRequestSeq.current) return;
      setNameResults([]);
      setNameSearch({ status: 'error', message: (error as Error | null)?.message || 'Kunde inte söka just nu.' });
    }
  }, []);

  // Kallas direkt från namn-fältets onChange — väntar NAME_DEBOUNCE_MS
  // efter senaste tangenttryck (avbryter en tidigare väntande sökning om
  // användaren hinner skriva mer under tiden) innan den faktiskt söker,
  // så det inte går ett API-anrop per bokstav.
  const queueNameSearch = useCallback((name: unknown) => {
    if (nameDebounceRef.current) clearTimeout(nameDebounceRef.current);
    const query = String(name || '').trim();
    if (query.length < NAME_MIN_CHARS) {
      nameRequestSeq.current += 1; // ogiltigförklara ett ev. redan pågående svar
      setNameResults([]);
      setNameSearch({ status: 'idle', message: '' });
      return;
    }
    nameDebounceRef.current = setTimeout(() => { searchByName(query); }, NAME_DEBOUNCE_MS);
  }, [searchByName]);

  const clearNameResults = useCallback(() => {
    if (nameDebounceRef.current) clearTimeout(nameDebounceRef.current);
    setNameResults([]);
    setNameSearch({ status: 'idle', message: '' });
  }, []);

  return {
    orgLookup, lookupByOrgNr, handleOrgNrChange,
    nameResults, nameSearch, searchByName, queueNameSearch,
    applyCompany, clearNameResults, lastCompany,
  };
}
