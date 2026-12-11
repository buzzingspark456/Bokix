import React, { useMemo, useState } from 'react';
import { Plus, AlertTriangle, Printer } from './icons';
import ListTable from './shared/ListTable';
import { confirmDialog } from './shared/ConfirmDialog';
import { sharesIn, currentHoldings, checkShareRegister, ownershipShares } from '../utils/shareRegister';
import type { CompanySettings } from '../types/domain';
import type { ShareHolding } from '../utils/shareRegister';

/** En post i aktieboken, som den sparas i company.shareRegister.holdings. */
interface Holding extends ShareHolding {
  id: string;
  name: string;
  idNumber: string;
  address: string;
  from: number;
  to: number;
  shareClass: string;
  date: string;
  note: string;
  endedAt?: string;
  endedNote?: string;
}
interface ShareRegisterData { holdings?: Holding[]; totalShares?: string | number; updatedAt?: string }
type ShareCompany = CompanySettings & { shareRegister?: ShareRegisterData };
/** Formulärets fält: aktienumren är text tills posten sparas. */
interface HoldingForm extends ShareHolding {
  id?: string;
  name: string;
  idNumber: string;
  address: string;
  from: string | number;
  to: string | number;
  shareClass: string;
  date: string;
  note: string;
  transferFrom?: string;
}
type FormKey = 'name' | 'idNumber' | 'address' | 'from' | 'to' | 'shareClass' | 'date' | 'note';

// Aktiebok (2026-11-28), flik under Skatt och bokslut → Översikt för
// aktiebolag. Sparas på företaget (company.shareRegister). Aktiebolagslagen
// 5 kap.: namn, person-/organisationsnummer, postadress, antal aktier,
// aktienummer, aktieslag och datum. En överlåtelse avslutar säljarens post och
// lägger upp köparens, så att historiken finns kvar.

const pad = (n: number) => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `sh_${Date.now()}_${Math.random().toString(36).slice(2)}`);
const empty = (): HoldingForm => ({ name: '', idNumber: '', address: '', from: '', to: '', shareClass: 'Stamaktier', date: todayIso(), note: '' });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);

export default function ShareRegister({ company, setCompanyInfo, readOnly = false }: {
  company: ShareCompany | null | undefined;
  setCompanyInfo: (company: ShareCompany) => void;
  readOnly?: boolean;
}) {
  const register: ShareRegisterData = company?.shareRegister || {};
  const holdings = useMemo((): Holding[] => register.holdings || [], [register.holdings]);
  const totalShares = register.totalShares || '';
  const [form, setForm] = useState<HoldingForm | null>(null); // { ...fält, id?, transferFrom? }
  const [error, setError] = useState('');

  const now = currentHoldings(holdings);
  const history = holdings.filter(h => h.endedAt).sort((a, b) => (b.endedAt || '').localeCompare(a.endedAt || ''));
  const check = checkShareRegister(holdings, Number(totalShares) || null);
  const shares = ownershipShares(holdings);
  const percentOf = (h: Holding) => shares.find(o => (o.idNumber || o.name) === (h.idNumber || h.name))?.percent;

  const save = (nextHoldings: Holding[], patch: Partial<ShareRegisterData> = {}) => setCompanyInfo({ ...company, shareRegister: { ...register, holdings: nextHoldings, ...patch, updatedAt: new Date().toISOString() } });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const f = form!;
    if (!f.name.trim() || !f.idNumber.trim()) return setError('Namn och person- eller organisationsnummer behövs.');
    if (!(Number(f.from) >= 1) || !(Number(f.to) >= Number(f.from))) return setError('Ange aktienummer från och till, till exempel 1–500.');
    const entry: Holding = { id: f.id || newId(), name: f.name.trim(), idNumber: f.idNumber.trim(), address: f.address.trim(), from: Number(f.from), to: Number(f.to), shareClass: f.shareClass || 'Stamaktier', date: f.date || todayIso(), note: f.note.trim() };
    let next = f.id ? holdings.map(h => (h.id === f.id ? { ...h, ...entry } : h)) : [...holdings, entry];
    // Överlåtelse: säljarens post slutar samma dag som köparens börjar.
    if (f.transferFrom) next = next.map(h => (h.id === f.transferFrom ? { ...h, endedAt: entry.date, endedNote: `Överlåten till ${entry.name}` } : h));
    save(next);
    setForm(null);
  };

  const transfer = (h: Holding) => setForm({ ...empty(), from: h.from, to: h.to, shareClass: h.shareClass, transferFrom: h.id, note: `Förvärvad från ${h.name}` });
  const edit = (h: Holding) => setForm({ ...empty(), ...h });
  const remove = async (h: Holding) => {
    if (!(await confirmDialog(`Ta bort ${h.name} ur aktieboken? Gör bara det om posten blev fel. Vid en försäljning, använd Överlåt så att historiken finns kvar.`))) return;
    save(holdings.filter(x => x.id !== h.id));
  };

  const print = () => {
    const rows = now.sort((a, b) => a.from - b.from).map(h => `<tr><td>${esc(h.name)}</td><td>${esc(h.idNumber)}</td><td>${esc(h.address)}</td><td>${h.from}–${h.to}</td><td style="text-align:right">${sharesIn(h)}</td><td>${esc(h.shareClass)}</td><td>${esc(h.date)}</td></tr>`).join('');
    const hist = history.map(h => `<tr><td>${esc(h.name)}</td><td>${esc(h.idNumber)}</td><td>${h.from}–${h.to}</td><td>${esc(h.date)}</td><td>${esc(h.endedAt)}</td><td>${esc(h.endedNote || '')}</td></tr>`).join('');
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!doctype html><meta charset="utf-8"><title>Aktiebok ${esc(company?.name)}</title><style>body{font-family:Arial,sans-serif;margin:32px;color:#111}h1{font-size:22px;margin:0}p{margin:4px 0 18px;color:#555}table{width:100%;border-collapse:collapse;margin-bottom:24px;font-size:12px}th,td{border-bottom:1px solid #ccc;padding:6px;text-align:left}th{background:#f3f3f3}</style>
<h1>Aktiebok</h1><p>${esc(company?.name)} · ${esc(company?.orgNr)} · Utskriven ${todayIso()} · Totalt ${check.sum} aktier</p>
<table><tr><th>Aktieägare</th><th>Person-/org.nr</th><th>Postadress</th><th>Aktienummer</th><th>Antal</th><th>Aktieslag</th><th>Införd</th></tr>${rows}</table>
${hist ? `<h2 style="font-size:15px">Tidigare ägare</h2><table><tr><th>Aktieägare</th><th>Person-/org.nr</th><th>Aktienummer</th><th>Från</th><th>Till</th><th>Anteckning</th></tr>${hist}</table>` : ''}
<script>window.print()</script>`);
    w.document.close();
  };

  const field = (k: FormKey, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className="fp-label">{label}</label><input className="fp-input" value={form![k] ?? ''} onChange={e => setForm(f => ({ ...f!, [k]: e.target.value }))} {...props} /></div>
  );

  return (
    <div className="fp-page">
      <section className={`fp-strip${check.problems.length ? ' warn' : ''}`}>
        <div>
          <div className="fp-strip-title">Aktiebok</div>
          <div className="fp-strip-sub">Vilka som äger aktierna i bolaget. Styrelsen ska hålla den aktuell, och den ska kunna visas för den som har rätt att se den.</div>
        </div>
        {!form && !readOnly && (
          <div className="fp-actions">
            <button type="button" className="agi-btn" onClick={print} disabled={!now.length}><Printer size={15} /> Skriv ut</button>
            <button type="button" className="agi-btn primary" onClick={() => setForm(empty())}><Plus size={15} /> Ny ägare</button>
          </div>
        )}
      </section>

      <div className="fp-stats">
        <div className="fp-stat"><div className="fp-stat-label">Aktier i boken</div><div className="fp-stat-value">{check.sum}</div></div>
        <div className="fp-stat"><div className="fp-stat-label">Ägare</div><div className="fp-stat-value">{shares.length}</div></div>
        <div className="fp-stat">
          <div className="fp-stat-label">Aktier i bolaget</div>
          <input type="number" min="1" className="fp-input" style={{ marginTop: 4, maxWidth: 160 }} value={totalShares} disabled={readOnly} placeholder="Enligt bolagsordningen" onChange={e => save(holdings, { totalShares: e.target.value })} />
        </div>
      </div>

      {check.problems.length > 0 && (
        <div className="fp-section" style={{ borderColor: 'var(--status-amber-border, var(--border))' }}>
          {check.problems.map((p, i) => <div key={i} style={{ display: 'flex', gap: 8, fontSize: 13.5, color: 'var(--status-amber-text)', padding: '3px 0' }}><AlertTriangle size={15} /> {p.text}</div>)}
        </div>
      )}

      {form && (
        <form onSubmit={submit} className="fp-section">
          <h3 className="fp-title">{form.transferFrom ? 'Överlåtelse: ny ägare' : form.id ? 'Ändra post' : 'Ny ägare'}</h3>
          <div className="fp-fields">
            <div className="fp-grid-2">
              {field('name', 'Namn')}
              {field('idNumber', 'Person- eller organisationsnummer')}
              {field('address', 'Postadress')}
              {field('shareClass', 'Aktieslag')}
              {field('from', 'Aktienummer från', { type: 'number', min: 1 })}
              {field('to', 'Aktienummer till', { type: 'number', min: 1 })}
              {field('date', form.transferFrom ? 'Datum för överlåtelsen' : 'Införd', { type: 'date' })}
              {field('note', 'Anteckning (valfri)')}
            </div>
            {Number(form.to) >= Number(form.from) && Number(form.from) >= 1 && <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>{sharesIn(form)} aktier</p>}
            {error && <p style={{ fontSize: 13, color: 'var(--status-red-text)', margin: 0 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="agi-btn primary">Spara</button>
              <button type="button" className="agi-btn" onClick={() => { setForm(null); setError(''); }}>Avbryt</button>
            </div>
          </div>
        </form>
      )}

      <div className="fp-section">
        <h3 className="fp-title">Aktieägare</h3>
        {now.length === 0 ? (
          <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: 0 }}>Aktieboken är tom. Lägg in ägarna med aktienummer, till exempel 1–500 för den som äger de första 500 aktierna.</p>
        ) : (
          <ListTable
            rows={[...now].sort((a, b) => a.from - b.from)}
            rowKey={h => h.id}
            columns={[
              { key: 'name', label: 'Aktieägare', render: h => <span><b>{h.name}</b><br /><span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{h.idNumber}{h.address ? ` · ${h.address}` : ''}</span></span> },
              { key: 'nr', label: 'Aktienummer', render: h => `${h.from}–${h.to}` },
              { key: 'count', label: 'Antal', align: 'right', render: h => sharesIn(h) },
              { key: 'pct', label: 'Andel', align: 'right', render: h => (percentOf(h) != null ? `${percentOf(h)} %` : '–') },
              { key: 'date', label: 'Införd', render: h => h.date },
              ...(readOnly ? [] : [{ key: 'act', label: '', align: 'right' as const, render: (h: Holding) => (
                <span style={{ display: 'inline-flex', gap: 6 }}>
                  <button type="button" className="agi-btn" onClick={() => transfer(h)}>Överlåt</button>
                  <button type="button" className="agi-btn" onClick={() => edit(h)}>Ändra</button>
                  <button type="button" className="agi-btn" onClick={() => remove(h)}>Ta bort</button>
                </span>
              ) }]),
            ]}
          />
        )}
      </div>

      {history.length > 0 && (
        <div className="fp-section">
          <h3 className="fp-title">Tidigare ägare</h3>
          <ListTable
            rows={history}
            rowKey={h => h.id}
            columns={[
              { key: 'name', label: 'Aktieägare', render: h => <span><b>{h.name}</b><br /><span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{h.idNumber}</span></span> },
              { key: 'nr', label: 'Aktienummer', render: h => `${h.from}–${h.to}` },
              { key: 'from', label: 'Från', render: h => h.date },
              { key: 'to', label: 'Till', render: h => h.endedAt },
              { key: 'note', label: 'Anteckning', render: h => h.endedNote || '' },
            ]}
          />
        </div>
      )}
    </div>
  );
}
