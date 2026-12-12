import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BRAND } from '../../utils/brandColors';
import { Check, ArrowRight } from '../icons';
import MarketingLayout, { Reveal } from './MarketingLayout';
import { SERIF, INK, INK_SOFT, MUTED, CARD_BORDER, CARD_SHADOW } from './marketingTokens';
import { PageMeta } from '../../utils/seo';
import Turnstile from '../Turnstile';
import {
  BOOKING_TIMES, BOOKING_MODES, BOOKING_REASONS, bookingReason, bookingMinutes, isSlotFree, bookableDays, slotKey, formatSlot, bookingIcs,
} from '../../utils/demoBooking';
import { dateTimeFormat } from '../../utils/intlCache';
import type { CaptchaHandle } from '../Turnstile';

type BookingMode = keyof typeof BOOKING_MODES;
type BookingReason = keyof typeof BOOKING_REASONS;

// Egen bokning av en genomgång, i stället för Googles inbäddade
// bokningskalender. Tre steg i samma kort: välj dag och tid, fyll i
// uppgifter, klart. Bokningen landar i admin-panelens Inkorg och som mejl
// (api/contact.js, kind: 'booking'); den som bokar får en bekräftelse med
// kalenderfil. Tider och regler i utils/demoBooking.js.

const WEEKDAYS = ['mån', 'tis', 'ons', 'tors', 'fre', 'lör', 'sön'];

function monthKey(date: string) { return date.slice(0, 7); }

function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number);
  const s = dateTimeFormat('sv-SE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Rutor för en månad, måndag först. null = tom ruta före den 1:a.
function monthCells(key: string) {
  const [y, m] = key.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= count; d++) cells.push(`${key}-${String(d).padStart(2, '0')}`);
  return cells;
}

function dayLabel(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  const s = dateTimeFormat('sv-SE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function downloadIcs(slot: string, mode: BookingMode, reason: BookingReason) {
  const blob = new Blob([bookingIcs({ slot, mode, reason })], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'genomgang-bokix.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function BookingPage() {
  // ?om= från länken man kom från (se BOOKING_REASONS). Rubriken följer
  // länken; valet i formuläret kan ändras och skickas med bokningen.
  const [searchParams] = useSearchParams();
  const [reason, setReason] = useState(() => bookingReason(searchParams.get('om')));
  const intro = BOOKING_REASONS[bookingReason(searchParams.get('om'))];
  const days = useMemo(() => bookableDays(), []);
  const months = useMemo(() => [...new Set(days.map(monthKey))], [days]);
  const [monthIdx, setMonthIdx] = useState(0);
  const [busy, setBusy] = useState<Parameters<typeof isSlotFree>[2]>([]);
  const [mode, setMode] = useState<BookingMode>('video');
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [step, setStep] = useState('pick'); // pick | details | done
  const [form, setForm] = useState({ name: '', email: '', company: '', phone: '', note: '' });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  // Cloudflare-kollen körs först när man trycker Boka tiden.
  const captchaRef = useRef<CaptchaHandle>(null);
  const [captchaRound, setCaptchaRound] = useState(0);

  const loadBusy = () => fetch('/api/contact', { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : { busy: [] }))
    .then(d => setBusy(Array.isArray(d.busy) ? d.busy : []))
    .catch(() => {});

  useEffect(() => { loadBusy(); }, []);

  const minutes = bookingMinutes(reason);
  const freeTimes = (d: string) => BOOKING_TIMES.filter(t => isSlotFree(slotKey(d, t), minutes, busy));
  const isOpen = (d: string) => days.includes(d) && freeTimes(d).length > 0;
  const slot = date && time ? slotKey(date, time) : null;
  const update = (field: keyof typeof form, value: string) => setForm(f => ({ ...f, [field]: value }));

  const pickDate = (d: string) => { setDate(d); setTime(null); setError(''); };

  // Ett längre möte kan krocka med nästa bokning; då får man välja om.
  const pickReason = (next: BookingReason) => {
    setReason(next);
    if (slot && !isSlotFree(slot, bookingMinutes(next), busy)) {
      setTime(null);
      setStep('pick');
      setError(`Tiden räcker inte för ${bookingMinutes(next)} minuter. Välj en annan.`);
    }
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending || !slot) return;
    setSending(true);
    setError('');
    try {
      let captchaToken = null;
      try {
        captchaToken = await captchaRef.current?.execute();
      } catch {
        throw new Error('Kunde inte verifiera att du inte är en robot. Ladda om sidan och försök igen. Har du en annonsblockerare, pausa den för bokix.se.');
      }
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'booking', slot, mode, reason, ...form, captchaToken: captchaToken || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.taken) {
        await loadBusy();
        setTime(null);
        setStep('pick');
        setError(data.error);
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Det gick inte att boka. Försök igen.');
      setStep('done');
    } catch (err) {
      setError((err as Error).message || 'Det gick inte att boka. Försök igen.');
    } finally {
      setSending(false);
      setCaptchaRound(n => n + 1);
    }
  }

  const month = months[monthIdx] || months[0];

  return (
    <MarketingLayout>
      <PageMeta
        title="Boka en genomgång | Bokix"
        description="Boka en kostnadsfri genomgång av Bokix via video eller telefon. Välj dag och tid direkt på sidan."
        path="/boka-genomgang"
      />
      <style>{`
        .bk-facts { list-style: none; margin: 26px 0 30px; padding: 0; display: flex; justify-content: center; flex-wrap: wrap; gap: 10px 28px; }
        .bk-facts li { display: inline-flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; color: ${INK}; }
        .bk-facts svg { color: var(--mkt-accent-green-fg); flex-shrink: 0; }
        .bk-cta { display: inline-flex; align-items: center; gap: 8px; padding: 14px 26px; border-radius: 12px; background: ${BRAND.green}; color: #fff; font-size: 15.5px; font-weight: 600; text-decoration: none; transition: transform .15s ease, box-shadow .15s ease; box-shadow: 0 6px 18px rgba(11, 99, 41, .22); }
        .bk-cta:hover { transform: translateY(-1px); box-shadow: 0 10px 24px rgba(11, 99, 41, .28); }
        .bk-cta svg { transition: transform .15s ease; }
        .bk-cta:hover svg { transform: translateX(3px); }
        #boka { scroll-margin-top: 96px; }
        .bk-card { display: grid; grid-template-columns: 290px 1fr; background: var(--mkt-card-bg); border: 1px solid ${CARD_BORDER}; border-radius: 22px; box-shadow: ${CARD_SHADOW}; overflow: hidden; }
        .bk-side { padding: 30px 28px; border-right: 1px solid var(--mkt-border-soft); }
        .bk-main { padding: 30px 32px 32px; min-height: 440px; }
        .bk-pick { display: grid; grid-template-columns: 1fr 200px; gap: 30px; }
        .bk-seg { display: grid; grid-template-columns: 1fr 1fr; padding: 4px; border-radius: 12px; background: var(--mkt-page-bg); border: 1px solid var(--mkt-border-soft); }
        .bk-seg button { padding: 9px 6px; border: none; border-radius: 9px; background: transparent; color: ${INK_SOFT}; font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer; transition: background .15s, color .15s, box-shadow .15s; }
        .bk-seg button[aria-pressed="true"] { background: var(--mkt-card-bg); color: ${INK}; box-shadow: 0 1px 3px rgba(0,0,0,.12); }
        .bk-nav { width: 34px; height: 34px; border-radius: 50%; border: 1px solid var(--mkt-border-soft); background: transparent; color: ${INK}; font: inherit; font-size: 17px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
        .bk-nav:disabled { opacity: .3; cursor: default; }
        .bk-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
        .bk-wd { text-align: center; font-size: 11.5px; font-weight: 600; color: ${MUTED}; text-transform: uppercase; letter-spacing: .04em; padding-bottom: 6px; }
        .bk-day { aspect-ratio: 1; max-height: 48px; width: 100%; border: none; border-radius: 50%; background: transparent; font: inherit; font-size: 14.5px; color: ${MUTED}; opacity: .45; cursor: default; }
        .bk-day.open { opacity: 1; color: var(--mkt-accent-green-fg); font-weight: 700; background: var(--mkt-accent-green-soft); cursor: pointer; transition: transform .12s, background .15s; }
        .bk-day.open:hover { transform: scale(1.06); }
        .bk-day.sel { background: ${BRAND.green}; color: #fff; }
        .bk-times { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .bk-time { padding: 11px 8px; border-radius: 10px; border: 1.5px solid ${CARD_BORDER}; background: transparent; color: ${INK}; font: inherit; font-size: 14.5px; font-weight: 600; cursor: pointer; transition: border-color .15s, background .15s, color .15s; }
        .bk-time:hover { border-color: ${BRAND.green}; }
        .bk-time.sel { background: ${BRAND.green}; border-color: ${BRAND.green}; color: #fff; }
        .bk-btn { padding: 13px 24px; background: ${BRAND.green}; color: #fff; border: none; border-radius: 11px; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; }
        .bk-btn:disabled { opacity: .55; cursor: not-allowed; }
        .bk-link { background: none; border: none; padding: 0; font: inherit; font-size: 13.5px; font-weight: 600; color: ${INK}; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
        .bk-input { display: block; width: 100%; box-sizing: border-box; padding: 12px 14px; font: inherit; font-size: 15px; color: ${INK}; background: var(--mkt-page-bg); border: 1.5px solid ${CARD_BORDER}; border-radius: 10px; outline: none; transition: border-color .15s; }
        .bk-input:focus { border-color: ${INK}; }
        .bk-label { display: block; font-size: 13.5px; font-weight: 600; color: ${INK}; margin-bottom: 7px; }
        .bk-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
        .bk-fade { animation: bkFade .25s ease; }
        @keyframes bkFade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
        @media (max-width: 860px) {
          .bk-card { grid-template-columns: 1fr; }
          .bk-side { border-right: none; border-bottom: 1px solid var(--mkt-border-soft); padding: 22px 20px; }
          .bk-main { padding: 22px 20px 26px; min-height: 0; }
          .bk-pick { grid-template-columns: 1fr; gap: 22px; }
          .bk-times { grid-template-columns: repeat(3, 1fr); }
          .bk-row { grid-template-columns: 1fr; }
        }
      `}</style>

      {/* Toppen svarar på varför man ska boka innan kalendern kommer: en
          fråga, ett kort löfte, tre fakta och en knapp ner till tiderna. */}
      <section style={{ padding: '140px 24px 48px', background: 'var(--mkt-page-bg)' }}>
        <Reveal style={{ maxWidth: '660px', margin: '0 auto', textAlign: 'center' }}>
          <h1 style={{ fontFamily: SERIF, fontSize: 'clamp(34px, 5.4vw, 54px)', fontWeight: 700, letterSpacing: '-0.015em', color: INK, margin: '0 0 18px', lineHeight: 1.1 }}>
            {intro.title}
          </h1>
          <p style={{ fontSize: '17px', color: INK_SOFT, lineHeight: 1.65, margin: '0 auto', maxWidth: '560px' }}>
            {intro.lead}
          </p>
          <ul className="bk-facts">
            {[`${intro.minutes} minuter`, 'Kostnadsfritt', 'Inget att förbereda'].map(fact => (
              <li key={fact}><Check size={18} aria-hidden />{fact}</li>
            ))}
          </ul>
          <a href="#boka" className="bk-cta" onClick={(e) => { e.preventDefault(); document.getElementById('boka')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
            Välj en tid
            <ArrowRight size={17} aria-hidden />
          </a>
        </Reveal>
      </section>

      <section id="boka" style={{ padding: '16px 16px 110px', background: 'var(--mkt-page-bg)' }}>
        <Reveal scale style={{ maxWidth: '940px', margin: '0 auto' }}>
          {step === 'done' ? (
            <div className="bk-card bk-fade" style={{ gridTemplateColumns: '1fr' }}>
              <div style={{ padding: 'clamp(28px, 6vw, 56px)', textAlign: 'center', maxWidth: '560px', margin: '0 auto' }}>
                <div style={{ fontSize: '13px', fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: BRAND.green, marginBottom: '14px' }}>Bokat</div>
                <h2 style={{ fontFamily: SERIF, fontSize: 'clamp(26px, 4vw, 34px)', fontWeight: 700, color: INK, margin: '0 0 12px', lineHeight: 1.2 }}>
                  Vi ses {formatSlot(slot)}
                </h2>
                <p style={{ fontSize: '15.5px', color: INK_SOFT, lineHeight: 1.65, margin: '0 0 28px' }}>
                  {mode === 'phone' ? `Vi ringer dig på ${form.phone}.` : 'Vi mejlar en länk till videomötet innan dess.'}{' '}
                  En bekräftelse är på väg till {form.email}.
                </p>
                <button type="button" className="bk-btn" onClick={() => downloadIcs(slot!, mode, reason)}>Lägg till i kalendern</button>
              </div>
            </div>
          ) : (
            <div className="bk-card">
              <aside className="bk-side">
                <h2 style={{ fontFamily: SERIF, fontSize: '23px', fontWeight: 700, color: INK, margin: '0 0 4px', lineHeight: 1.25 }}>{BOOKING_REASONS[reason].label}</h2>
                <div style={{ fontSize: '14.5px', color: INK_SOFT, marginBottom: '24px' }}>{minutes} minuter</div>

                <label className="bk-label" htmlFor="bk-reason">Vad vill du prata om?</label>
                <select id="bk-reason" className="bk-input" style={{ marginBottom: '20px' }} value={reason} onChange={e => pickReason(e.target.value as BookingReason)}>
                  {Object.entries(BOOKING_REASONS).map(([key, r]) => <option key={key} value={key}>{r.label} ({r.minutes} min)</option>)}
                </select>

                <div className="bk-label">Hur vill du ses?</div>
                <div className="bk-seg" role="group" aria-label="Mötesform">
                  {Object.entries(BOOKING_MODES).map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key as BookingMode)}>{label}</button>
                  ))}
                </div>

                {slot && (
                  <div className="bk-fade" style={{ marginTop: '24px', paddingTop: '20px', borderTop: '1px solid var(--mkt-border-soft)' }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: MUTED, marginBottom: '4px' }}>Vald tid</div>
                    <div style={{ fontSize: '15.5px', fontWeight: 700, color: INK, lineHeight: 1.4 }}>{dayLabel(date!)}</div>
                    <div style={{ fontSize: '15px', color: INK_SOFT }}>kl. {time}–{addMinutes(time!, minutes)}</div>
                    {step === 'details' && (
                      <button type="button" className="bk-link" style={{ marginTop: '10px' }} onClick={() => setStep('pick')}>Ändra tid</button>
                    )}
                  </div>
                )}
              </aside>

              <div className="bk-main">
                {step === 'pick' ? (
                  <div className="bk-pick bk-fade">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '18px' }}>
                        <h3 style={{ fontSize: '17px', fontWeight: 700, color: INK, margin: 0 }}>{month ? monthLabel(month) : ''}</h3>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button type="button" className="bk-nav" aria-label="Föregående månad" disabled={monthIdx === 0} onClick={() => setMonthIdx(i => i - 1)}>‹</button>
                          <button type="button" className="bk-nav" aria-label="Nästa månad" disabled={monthIdx >= months.length - 1} onClick={() => setMonthIdx(i => i + 1)}>›</button>
                        </div>
                      </div>
                      <div className="bk-grid">
                        {WEEKDAYS.map(w => <div key={w} className="bk-wd">{w}</div>)}
                        {month && monthCells(month).map((d, i) => (
                          d === null ? <div key={`e${i}`} /> : (
                            <button
                              key={d}
                              type="button"
                              disabled={!isOpen(d)}
                              aria-label={dayLabel(d)}
                              aria-pressed={date === d}
                              className={`bk-day${isOpen(d) ? ' open' : ''}${date === d ? ' sel' : ''}`}
                              onClick={() => pickDate(d)}
                            >
                              {Number(d.slice(8))}
                            </button>
                          )
                        ))}
                      </div>
                      {error && <div style={{ color: 'var(--mkt-accent-red-fg)', fontSize: '13.5px', marginTop: '16px' }}>{error}</div>}
                    </div>

                    <div>
                      {date ? (
                        <>
                          <div style={{ fontSize: '14px', fontWeight: 700, color: INK, marginBottom: '12px' }}>{dayLabel(date)}</div>
                          <div className="bk-times bk-fade" key={date}>
                            {freeTimes(date).map(t => (
                              <button key={t} type="button" className={`bk-time${time === t ? ' sel' : ''}`} onClick={() => setTime(t)}>{t}</button>
                            ))}
                          </div>
                          <button type="button" className="bk-btn" style={{ width: '100%', marginTop: '14px' }} disabled={!time} onClick={() => { setError(''); setStep('details'); }}>
                            Nästa
                          </button>
                        </>
                      ) : (
                        <div style={{ fontSize: '14px', color: MUTED, paddingTop: '52px', lineHeight: 1.6 }}>Välj en dag för att se lediga tider.</div>
                      )}
                    </div>
                  </div>
                ) : (
                  <form className="bk-fade" onSubmit={submit}>
                    <h3 style={{ fontSize: '17px', fontWeight: 700, color: INK, margin: '0 0 20px' }}>Dina uppgifter</h3>
                    <div className="bk-row">
                      <div>
                        <label className="bk-label" htmlFor="bk-name">Namn</label>
                        <input id="bk-name" className="bk-input" required autoComplete="name" value={form.name} onChange={e => update('name', e.target.value)} />
                      </div>
                      <div>
                        <label className="bk-label" htmlFor="bk-company">Företag</label>
                        <input id="bk-company" className="bk-input" autoComplete="organization" placeholder="Valfritt" value={form.company} onChange={e => update('company', e.target.value)} />
                      </div>
                    </div>
                    <div className="bk-row">
                      <div>
                        <label className="bk-label" htmlFor="bk-email">E-post</label>
                        <input id="bk-email" type="email" className="bk-input" required autoComplete="email" value={form.email} onChange={e => update('email', e.target.value)} />
                      </div>
                      <div>
                        <label className="bk-label" htmlFor="bk-phone">Telefon</label>
                        <input id="bk-phone" type="tel" className="bk-input" autoComplete="tel" required={mode === 'phone'} placeholder={mode === 'phone' ? '' : 'Valfritt'} value={form.phone} onChange={e => update('phone', e.target.value)} />
                      </div>
                    </div>
                    <div style={{ marginBottom: '18px' }}>
                      <label className="bk-label" htmlFor="bk-note">Något särskilt du vill att vi tittar på?</label>
                      <textarea id="bk-note" className="bk-input" rows={3} placeholder="Valfritt" style={{ resize: 'vertical', minHeight: '90px' }} value={form.note} onChange={e => update('note', e.target.value)} />
                    </div>
                    <Turnstile key={captchaRound} ref={captchaRef} onDemand />
                    {error && <div style={{ color: 'var(--mkt-accent-red-fg)', fontSize: '13.5px', margin: '10px 0 0' }}>{error}</div>}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '18px', marginTop: '18px', flexWrap: 'wrap' }}>
                      <button type="submit" className="bk-btn" disabled={sending}>{sending ? 'Bokar…' : 'Boka tiden'}</button>
                      <button type="button" className="bk-link" onClick={() => setStep('pick')}>Tillbaka</button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </Reveal>
      </section>
    </MarketingLayout>
  );
}

function addMinutes(time: string, minutes: number) {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
