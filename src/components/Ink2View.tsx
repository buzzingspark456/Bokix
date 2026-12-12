import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, FileText, AlertTriangle } from './icons';
import { INK2S_ROWS, INK2S_INFO_ROWS, computeInk2s, suggestInk2s, resolveInk2sValues } from '../utils/ink2s';
import { downloadInk2rSru } from '../utils/sruExport';
import { previewInk2Pdf } from '../utils/ink2Pdf';
import { downloadFilledSkv2002 } from '../utils/skvBlankett';
import { coopDividendDeduction } from '../utils/patronageRefund';
import { ink2sAdjustmentsFor, previousUnderskottFor, computeCorporateTax, paysCorporateTax, pensionCostsFor } from '../utils/corporateTax';
import { incomeDeclarationDueDate, daysFromToday } from '../utils/declarationDeadlines';
import { detectOrgType } from '../utils/orgType';
import { t, dateLocale } from '../i18n';
import { numberFormat, dateTimeFormat } from '../utils/intlCache';
import type { computeInk2r } from '../utils/ink2r';
import type { Ink2rResultat } from '../utils/ink2rResultat';
import type { FiscalYearRef } from '../utils/ledgerTypes';
import type { SetCompany, Verification } from '../types/domain';

/** Övriga uppgifter och svar per år (company.ink2Info[år]). */
type Ink2Info = { info?: Record<string, number | string>; answers?: Record<string, boolean>; slpBase?: number | string; [key: string]: unknown };
type Ink2Company = {
  orgNr?: string;
  ink2s?: Record<string, Record<string, unknown>>;
  ink2Info?: Record<string, Ink2Info>;
  coopDividend?: Record<string, Record<string, unknown>>;
  ink2Checked?: Record<string, string | undefined>;
  taxFilings?: Record<string, { at: string }>;
  annualReports?: Record<string, { dividend?: unknown }>;
  [key: string]: unknown;
};

interface Ink2ViewProps {
  company: Ink2Company | null | undefined;
  fy: FiscalYearRef;
  verifications?: Verification[];
  ink2r: ReturnType<typeof computeInk2r>;
  ink2rResultat: Ink2rResultat;
  isLocked: boolean;
  sruMissing?: string[];
  warnings?: string[];
  setCompanyInfo?: SetCompany<Ink2Company>;
  onNavigateToTab?: (tab: string) => void;
  onOpenYearEnd?: () => void;
  scheduleDetails?: React.ReactNode;
}

const SKV_EFILE = 'https://sso.skatteverket.se/fv_ext/fv_web/login.do';
const kr = (v: number | null | undefined) => `${numberFormat('sv-SE').format(Math.round(v || 0))} kr`;
const daysText = (n: number) => (n < 0 ? t('ui.forsenad') : n === 0 ? t('ui.idag_2') : n === 1 ? t('ui.imorgon') : t('ui.om_dagar', { daysLeft: n }));

// Inkomstdeklaration 2 som ett arbetsflöde: överst status och knappar,
// sedan tre delar (bokföringen, skatten, inlämningen) och sist detaljerna.
// INK2S förifylls ur bokföringen (ink2s.js: suggestInk2s) och allt följer
// med i SRU-filen (sruExport.js). Sparas per räkenskapsår i company.ink2s,
// "kontrollerad" i company.ink2Checked och "inlämnad" i taxFilings (ink:år),
// samma nyckel som Översikten.
export default function Ink2View({
  company, fy, verifications = [], ink2r, ink2rResultat, isLocked, sruMissing = [], warnings = [],
  setCompanyInfo, onNavigateToTab, onOpenYearEnd, scheduleDetails,
}: Ink2ViewProps) {
  const scheduleRef = useRef<HTMLDivElement>(null);
  const adjRef = useRef<HTMLDivElement>(null);
  const fyKey = fy.key;

  // Förra årets underskott (4.16) blir årets 4.14a, om det deklarerades i Bokix.
  const previousUnderskott = useMemo(() => previousUnderskottFor(company, verifications, fy), [verifications, fy, company]);

  const refundAdjustments = useMemo(
    () => ink2sAdjustmentsFor(company, verifications, fy),
    [company, verifications, fy],
  );
  // Utdelning på insatser, föreslagen i årsredovisningen för året.
  const isAssociation = detectOrgType(company?.orgNr) === 'Ekonomisk förening';
  const proposedDividend = Number(company?.annualReports?.[fyKey]?.dividend) || 0;
  const coopAnswers = company?.coopDividend?.[fyKey] || {};
  const coopDiv = coopDividendDeduction({ dividend: proposedDividend, ...coopAnswers });
  const suggestion = useMemo(() => suggestInk2s({ verifications, fy, previousUnderskott, adjustments: refundAdjustments }), [verifications, fy, previousUnderskott, refundAdjustments]);
  const saved = company?.ink2s?.[fyKey] || {};
  const values = resolveInk2sValues(saved, suggestion.suggestions);
  const ink2s = computeInk2s(values, ink2rResultat.total);
  // Skatten enligt deklarationen ska vara den som bokförts i bokslutet.
  // Har en justering ändrats efteråt, eller 4.3a skrivits in för hand,
  // stämmer de inte längre och det sägs här.
  const taxCheck = useMemo(() => (paysCorporateTax(detectOrgType(company?.orgNr)) ? computeCorporateTax({ company, verifications, fy }) : null), [company, verifications, fy]);
  const taxWarnings = [
    ...(taxCheck && Math.abs(taxCheck.toBook) >= 1 ? [t(isLocked ? 'corpTax.ink2MismatchLocked' : 'corpTax.ink2Mismatch', { tax: kr(taxCheck.tax), booked: kr(taxCheck.bookedTax) })] : []),
    ...(taxCheck && taxCheck.manual4_3aMismatch !== null ? [t('corpTax.ink2Manual43a', { value: kr(taxCheck.manual4_3aMismatch), booked: kr(taxCheck.bookedTax) })] : []),
  ];
  const allWarnings = [...warnings, ...taxWarnings];

  const update = (patch: (prev: Ink2Company) => Partial<Ink2Company>) => setCompanyInfo?.(prev => ({ ...prev, ...patch(prev) }));
  const setValue = (key: string, raw: unknown) => update(prev => ({ ink2s: { ...(prev.ink2s || {}), [fyKey]: { ...(prev.ink2s?.[fyKey] || {}), [key]: raw } } }));
  // Övriga uppgifter (1.4, 4.20, 4.21) och svaren om konsult och revision,
  // sparade per år i company.ink2Info. Pensionskostnaderna föreslås ur 7410–7419.
  const ink2Info: Ink2Info = company?.ink2Info?.[fyKey] || {};
  const answers = ink2Info.answers || {};
  const pensionCosts = useMemo(() => pensionCostsFor(verifications, fy), [verifications, fy]);
  const setInfo = (part: 'info' | 'answers' | null, key: string, value: unknown) => update(prev => {
    const cur = prev.ink2Info?.[fyKey] || {};
    const next: Ink2Info = part ? { ...cur, [part]: { ...(cur[part] || {}), [key]: value } } : { ...cur, [key]: value };
    return { ink2Info: { ...(prev.ink2Info || {}), [fyKey]: next } };
  });
  const pick = (own: unknown, sug: number) => (own === undefined || own === null || own === '' ? sug : Number(own) || 0);
  const ink2Extra = {
    info: Object.fromEntries(INK2S_INFO_ROWS.map(def => [def.key, pick(ink2Info.info?.[def.key], def.key === '4.21' ? pensionCosts : 0)])),
    answers,
    slpBase: pick(ink2Info.slpBase, pensionCosts),
  };
  const setCoop = (key: string, value: unknown) => update(prev => ({ coopDividend: { ...(prev.coopDividend || {}), [fyKey]: { ...(prev.coopDividend?.[fyKey] || {}), [key]: value } } }));
  const taxChecked = Boolean(company?.ink2Checked?.[fyKey]);
  const setChecked = (on: boolean) => update(prev => ({ ink2Checked: { ...(prev.ink2Checked || {}), [fyKey]: on ? new Date().toISOString() : undefined } }));
  const filedKey = `ink:${fyKey}`;
  const filedAt = company?.taxFilings?.[filedKey]?.at || null;
  const toggleFiled = () => update(prev => {
    const next: Record<string, { at: string }> = { ...(prev.taxFilings || {}) };
    if (next[filedKey]) delete next[filedKey]; else next[filedKey] = { at: new Date().toISOString() };
    return { taxFilings: next };
  });

  const hasBooks = ink2r.rows.length > 0;
  const booksOk = hasBooks && ink2r.balanced;
  const sruReady = booksOk && sruMissing.length === 0;
  const allReady = isLocked && booksOk && taxChecked && sruMissing.length === 0;
  const left = [!booksOk, !taxChecked, sruMissing.length > 0].filter(Boolean).length;
  const prefilled = Object.keys(suggestion.suggestions).length;

  const due = incomeDeclarationDueDate({ orgType: detectOrgType(company?.orgNr), fyEnd: fy.end });
  const daysLeft = due ? daysFromToday(due) : null;
  const fmtDue = due ? dateTimeFormat(dateLocale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(due) : '';

  const status = filedAt ? t('ink2Ui.stFiled', { date: new Date(filedAt).toLocaleDateString('sv-SE') })
    : !isLocked ? t('ink2Ui.stLock')
    : left === 0 ? t('ink2Ui.stReady')
    : left === 1 ? t('ink2Ui.stAlmost')
    : t('ink2Ui.stLeft', { n: left });
  const tone = filedAt || allReady ? 'done' : daysLeft != null && daysLeft < 0 ? 'late' : 'warn';

  const downloadSru = () => downloadInk2rSru(company, ink2r, ink2rResultat.rows, { start: fy.start, end: fy.end }, ink2s, ink2Extra);
  const previewPdf = () => previewInk2Pdf({ company, fyLabel: fy.label, ink2r, resultRows: ink2rResultat.rows, ink2s });
  // Skatteverkets egen blankett, ifylld (utils/skvBlankett.js).
  const [officialBusy, setOfficialBusy] = useState(false);
  const [officialError, setOfficialError] = useState('');
  const downloadOfficial = async () => {
    setOfficialBusy(true); setOfficialError('');
    try { await downloadFilledSkv2002({ company, fy, ink2r, resultRows: ink2rResultat.rows, ink2s, extra: ink2Extra }); }
    catch (err) { setOfficialError((err as Error).message || t('ink2Ui.officialError')); }
    finally { setOfficialBusy(false); }
  };
  const scrollTo = (ref: React.RefObject<HTMLElement | null>) => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const Pill = ({ kind }: { kind: 'done' | 'check' | 'missing' | 'wait' }) => {
    const map: Record<string, [string, string]> = { done: ['ok', t('ink2Ui.pillDone')], check: ['warn', t('ink2Ui.pillCheck')], missing: ['late', t('ink2Ui.pillMissing')], wait: ['mute', t('ink2Ui.pillWaiting')] };
    const [cls, label] = map[kind];
    return <span className={`agi-pill ${cls}`}>{label}</span>;
  };

  const groups: { title: string; rows: typeof INK2S_ROWS[number][] }[] = [];
  INK2S_ROWS.forEach(def => {
    let g = groups.find(x => x.title === def.group);
    if (!g) { g = { title: def.group, rows: [] }; groups.push(g); }
    g.rows.push(def);
  });

  return (
    <div className="fp-page ink2v">
      {/* Status och huvudknappar */}
      <section className={`fp-strip ${tone}`}>
        <div>
          <div className="fp-strip-title">{(filedAt || allReady) && <CheckCircle2 size={18} />}{t('ink2Ui.title', { label: fy.label })}</div>
          <div className="fp-strip-sub">
            <strong>{status}</strong>
            {!filedAt && due ? <> · {t('ink2Ui.due', { date: fmtDue })} ({daysText(daysLeft!)})</> : null}
          </div>
          <div className="fp-hint" style={{ marginTop: '6px' }}>{t('ink2Ui.lead')}</div>
        </div>
        <div className="fp-actions">
          {!isLocked && onOpenYearEnd ? (
            <button type="button" className="agi-btn primary" onClick={onOpenYearEnd}>{t('ink2Ui.lockBtn')}</button>
          ) : (
            <button type="button" className={`agi-btn${allReady && !filedAt ? ' primary' : ''}`} onClick={downloadSru} disabled={!sruReady}>
              <Download size={15} /> {t('ink2Ui.sru')}
            </button>
          )}
          {allReady && (
            <button type="button" className="agi-btn" onClick={toggleFiled}>
              {filedAt ? t('ink2Ui.undoFiled') : <><CheckCircle2 size={15} /> {t('ink2Ui.markFiled')}</>}
            </button>
          )}
        </div>
      </section>

      {allWarnings.length > 0 && (
        <div className="fp-warn" role="status">
          {allWarnings.map(w => <div key={w}><AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} /> <span>{w}</span></div>)}
        </div>
      )}

      {/* Tre delar */}
      <div className="ink2v-cards">
        <div className="ink2v-card">
          <div className="ink2v-card-head"><span>{t('ink2Ui.books')}</span><Pill kind={!hasBooks ? 'missing' : booksOk ? 'done' : 'check'} /></div>
          <p>{!hasBooks ? t('ink2Ui.booksNone', { label: fy.label }) : booksOk ? t('ink2Ui.booksOk') : t('ink2Ui.booksDiff', { amount: kr(Math.abs(ink2r.difference)) })}</p>
          <button type="button" className="ink2v-link" onClick={() => scrollTo(scheduleRef)}>{t('ink2Ui.booksBtn')}</button>
        </div>
        <div className="ink2v-card">
          <div className="ink2v-card-head"><span>{t('ink2Ui.tax')}</span><Pill kind={taxChecked ? 'done' : 'check'} /></div>
          <p>{taxChecked ? t('ink2Ui.taxOk') : prefilled ? t('ink2Ui.taxPrefilled', { n: prefilled }) : t('ink2Ui.taxTodo')}</p>
          <button type="button" className="ink2v-link" onClick={() => scrollTo(adjRef)}>{t('ink2Ui.taxBtn')}</button>
        </div>
        <div className="ink2v-card">
          <div className="ink2v-card-head"><span>{t('ink2Ui.filing')}</span><Pill kind={filedAt || allReady ? 'done' : sruMissing.length ? 'missing' : 'wait'} /></div>
          <p>{sruMissing.length ? t('ink2Ui.filingMissing', { fields: sruMissing.join(', ') }) : allReady ? t('ink2Ui.filingOk') : t('ink2Ui.filingWait')}</p>
          <div className="ink2v-card-actions">
            <button type="button" className="agi-btn" onClick={downloadOfficial} disabled={!hasBooks || officialBusy}><FileText size={14} /> {officialBusy ? t('ink2Ui.officialBusy') : t('ink2Ui.official')}</button>
            <button type="button" className="agi-btn" onClick={previewPdf} disabled={!hasBooks}>{t('ink2Ui.pdf')}</button>
            {sruMissing.length > 0 && onNavigateToTab
              ? <button type="button" className="agi-btn" onClick={() => onNavigateToTab('settings')}>{t('ink2Ui.settingsBtn')}</button>
              : <button type="button" className="agi-btn" onClick={downloadSru} disabled={!sruReady}><Download size={14} /> SRU</button>}
            <a className={`agi-btn${allReady && !filedAt ? ' primary' : ''}`} href={SKV_EFILE} target="_blank" rel="noopener noreferrer">{t('ink2Ui.skv')} <ExternalLink size={13} /></a>
          </div>
          {officialError && <div className="fp-hint bad">{officialError}</div>}
        </div>
      </div>

      {/* Detaljer: INK2R */}
      <section className="fp-section" ref={scheduleRef}>
        <h3 className="fp-title" style={{ marginBottom: '2px' }}>{t('ink2Ui.scheduleTitle')}</h3>
        <div className="fp-hint" style={{ marginTop: 0, marginBottom: '14px' }}>{t('ink2Ui.scheduleSub')}</div>
        {scheduleDetails}
      </section>

      {/* Detaljer: INK2S. En centrerad kolumn: summering överst, sedan varje
          rad med blankettens tecken (+ läggs till, − dras av) och sist det
          skattemässiga resultatet. */}
      <section className="fp-section" ref={adjRef}>
        <div className="ink2v-adj">
          <h3 className="fp-title" style={{ marginBottom: '2px' }}>{t('ink2Ui.adjTitle')}</h3>
          <div className="fp-hint" style={{ marginTop: 0, marginBottom: '16px' }}>{t('ink2Ui.adjSub')}</div>

          <div className="ink2v-sum">
            <div>
              <span>{ink2s.arsResultatForlust ? t('ink2Ui.result42') : t('ink2Ui.result41')}</span>
              <strong>{kr(Math.abs(ink2rResultat.total))}</strong>
            </div>
            <div className="op">{ink2s.adjustments < 0 ? '−' : '+'}</div>
            <div>
              <span>{t('ink2Ui.adjustments')}</span>
              <strong>{kr(Math.abs(ink2s.adjustments))}</strong>
            </div>
            <div className="op">=</div>
            <div className="res">
              <span>{ink2s.underskott ? t('ink2Ui.underskott') : t('ink2Ui.overskott')}</span>
              <strong>{kr(ink2s.underskott || ink2s.overskott)}</strong>
            </div>
          </div>

          {isAssociation && proposedDividend > 0 && (
            <div className="ink2v-group">
              <div className="ink2v-group-title">{t('coopDiv.title')}</div>
              <div className="fp-hint" style={{ marginTop: 0 }}>{t('coopDiv.text', { amount: kr(proposedDividend) })}</div>
              <div className="ink2v-coop-q">
                <span>{t('coopDiv.qCooperative')}</span>
                <span style={{ display: 'inline-flex', gap: 6 }}>
                  {[[true, t('ink4.yes')], [false, t('ink4.no')]].map(([val, text]) => (
                    <button key={text} type="button" className={coopAnswers.cooperative === val ? 'agi-btn primary' : 'agi-btn'} aria-pressed={coopAnswers.cooperative === val} onClick={() => setCoop('cooperative', val)}>{text}</button>
                  ))}
                </span>
              </div>
              {coopAnswers.cooperative === true && (
                <label className="ink2v-coop-q">
                  <span>{t('coopDiv.qCompanies')}</span>
                  <input type="number" min="0" className="fp-input" style={{ maxWidth: 160 }} value={(coopAnswers.toCompanies ?? '') as number | string} placeholder="0" onChange={e => setCoop('toCompanies', e.target.value === '' ? '' : Number(e.target.value))} />
                </label>
              )}
              <div className="fp-hint" style={{ marginTop: 4 }}>
                {coopAnswers.cooperative === false ? t('coopDiv.notCooperative')
                  : coopAnswers.cooperative === true ? (coopDiv.smallShare ? t('coopDiv.smallShare', { amount: kr(coopDiv.deductible) }) : t('coopDiv.deductible', { amount: kr(coopDiv.deductible) }))
                  : t('coopDiv.answer')}
              </div>
            </div>
          )}

          {groups.map(g => (
            <div key={g.title} className="ink2v-group">
              <div className="ink2v-group-title">{g.title}</div>
              {g.rows.map(def => {
                const sug = suggestion.suggestions[def.key];
                const own = saved[def.key];
                const usingSuggestion = sug != null && (own === undefined || own === null || own === '');
                const shown = usingSuggestion ? sug : (own ?? '');
                const hasValue = Number(shown) !== 0 && shown !== '';
                const from = suggestion.accounts[def.key]?.map(a => a.account).join(', ');
                return (
                  <div key={def.key} className={`ink2v-row${hasValue ? ' filled' : ''}`}>
                    <span className="ink2v-no">{def.row}</span>
                    <span className="ink2v-label">
                      {def.label}
                      {sug != null && (
                        <small className="ink2v-sug">
                          {usingSuggestion ? t('ink2Ui.suggested') : <button type="button" className="ink2v-link" onClick={() => setValue(def.key, '')}>{t('ink2Ui.useSuggestion')} ({kr(sug)})</button>}
                          {def.key === '4.6a' && suggestion.rate != null ? ` · ${t('ink2Ui.fundsNote', { funds: kr(suggestion.fundsAtStart), rate: String(suggestion.rate).replace('.', ',') })}` : from ? ` · ${t('ink2Ui.fromAccounts', { list: from })}` : ''}
                        </small>
                      )}
                    </span>
                    <span className={`ink2v-sign s${def.sign === '+' ? 'p' : def.sign === '-' ? 'm' : 'b'}`} aria-hidden="true">{def.sign === '-' ? '−' : def.sign}</span>
                    <span className="ink2v-amount">
                      <input
                        type="number" inputMode="decimal" step="1" min={def.sign === '±' ? undefined : 0}
                        className={`fp-input ink2v-input${usingSuggestion ? ' suggested' : ''}`}
                        value={shown as number | string}
                        placeholder="–"
                        disabled={Boolean(filedAt)}
                        onChange={e => setValue(def.key, e.target.value)}
                        aria-label={`${def.row} ${def.label}`}
                      />
                    </span>
                  </div>
                );
              })}
            </div>
          ))}

          <div className="ink2v-row total">
            <span className="ink2v-no">{ink2s.underskott ? '4.16' : '4.15'}</span>
            <span className="ink2v-label">{t('ink2Ui.taxableResult')}: {ink2s.underskott ? t('ink2Ui.underskott') : t('ink2Ui.overskott')}</span>
            <span className="ink2v-sign" aria-hidden="true">=</span>
            <span className="ink2v-amount">{kr(ink2s.underskott || ink2s.overskott)}</span>
          </div>

          {/* Övriga uppgifter: 1.4, 4.20, 4.21 och frågorna om konsult och
              revision (sida 4). Påverkar inte skatten men följer med i
              SRU-filen och på Skatteverkets blankett. */}
          <div className="ink2v-group">
            <div className="ink2v-group-title">{t('ink2Info.title')}</div>
            {[
              { key: 'slpBase', row: '1.4', label: t('ink2Info.slpBase').replace(/^1\.4 /, ''), sug: pensionCosts },
              ...INK2S_INFO_ROWS.map(def => ({ key: def.key, row: def.key, label: def.label, sug: def.key === '4.21' ? pensionCosts : null, info: true })),
            ].map((r: { key: string; row: string; label: string; sug: number | null; info?: boolean }) => {
              const own = r.info ? ink2Info.info?.[r.key] : ink2Info.slpBase;
              const usingSuggestion = r.sug! > 0 && (own === undefined || own === null || own === '');
              const shown = usingSuggestion ? r.sug : (own ?? '');
              return (
                <div key={r.key} className={`ink2v-row${Number(shown) ? ' filled' : ''}`}>
                  <span className="ink2v-no">{r.row}</span>
                  <span className="ink2v-label">
                    {r.label}
                    {r.sug! > 0 && (
                      <small className="ink2v-sug">
                        {usingSuggestion ? t('ink2Info.fromPension') : <button type="button" className="ink2v-link" onClick={() => setInfo(r.info ? 'info' : null, r.key, '')}>{t('ink2Ui.useSuggestion')} ({kr(r.sug)})</button>}
                      </small>
                    )}
                  </span>
                  <span className="ink2v-sign" aria-hidden="true" />
                  <span className="ink2v-amount">
                    <input
                      type="number" inputMode="decimal" step="1" min={0}
                      className={`fp-input ink2v-input${usingSuggestion ? ' suggested' : ''}`}
                      value={shown as number | string} placeholder="–" disabled={Boolean(filedAt)}
                      onChange={e => setInfo(r.info ? 'info' : null, r.key, e.target.value)}
                      aria-label={`${r.row} ${r.label}`}
                    />
                  </span>
                </div>
              );
            })}
            {[['consultant', t('ink2Info.qConsultant')], ['audited', t('ink2Info.qAudited')]].map(([key, label]) => (
              <div key={key} className="ink2v-coop-q">
                <span>{label}</span>
                <span style={{ display: 'inline-flex', gap: 6 }}>
                  {[[true, t('ink4.yes')], [false, t('ink4.no')]].map(([val, text]) => (
                    <button key={text} type="button" disabled={Boolean(filedAt)} className={answers[key] === val ? 'agi-btn primary' : 'agi-btn'} aria-pressed={answers[key] === val} onClick={() => setInfo('answers', key, val)}>{text}</button>
                  ))}
                </span>
              </div>
            ))}
            {(answers.consultant === undefined || answers.audited === undefined) && <div className="fp-hint" style={{ marginTop: 4 }}>{t('ink2Info.answersMissing')}</div>}
          </div>

          <div className="fp-foot" style={{ justifyContent: 'center' }}>
            {taxChecked
              ? <button type="button" className="agi-btn" onClick={() => setChecked(false)} disabled={Boolean(filedAt)}>{t('ink2Ui.undoChecked')}</button>
              : <button type="button" className="agi-btn primary" onClick={() => setChecked(true)}><CheckCircle2 size={15} /> {t('ink2Ui.confirmChecked')}</button>}
          </div>
        </div>
      </section>
    </div>
  );
}
