import React from 'react';

// ── Delat för /byt-bokforingsprogram och /koppla-bank (2026-11-30) ──────
// Samma upplägg på båda: välj ditt program eller din bank i rutnätet, så
// visas vad du gör där. Numrerade steg under. Produktsidornas stil.

export function PickGrid<T extends { id: string; name: React.ReactNode }>({ items, selected, onSelect, renderTile, otherLabel, otherTile }: { items: T[]; selected: string | null | undefined; onSelect: (id: string) => void; renderTile: (it: T) => React.ReactNode; otherLabel: React.ReactNode; otherTile: React.ReactNode }) {
  return (
    <div className="pkr-grid" role="group">
      {items.map(it => (
        <button key={it.id} type="button" className={'pkr-tile' + (selected === it.id ? ' is-on' : '')} aria-pressed={selected === it.id} onClick={() => onSelect(it.id)}>
          {renderTile(it)}
          <span className="pkr-name">{it.name}</span>
        </button>
      ))}
      <button type="button" className={'pkr-tile' + (selected === 'other' ? ' is-on' : '')} aria-pressed={selected === 'other'} onClick={() => onSelect('other')}>
        {otherTile}
        <span className="pkr-name">{otherLabel}</span>
      </button>
    </div>
  );
}

export function NumberedSteps({ steps }: { steps: Array<{ title: string; body: React.ReactNode }> }) {
  return (
    <ol className="pkr-steps">
      {steps.map((s, i) => (
        <li key={s.title} className="pkr-step">
          <span className="pkr-num" aria-hidden="true">{i + 1}</span>
          <h3>{s.title}</h3>
          <p>{s.body}</p>
        </li>
      ))}
    </ol>
  );
}

export const PICKER_CSS = `
.pkr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 10px; }
.pkr-tile { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 10px 10px 12px; border-radius: 16px; cursor: pointer; font: inherit; background: var(--mkt-card-bg); border: 1.5px solid var(--mkt-card-border); transition: border-color .15s, background .15s, transform .15s; }
.pkr-tile:hover { transform: translateY(-2px); border-color: var(--mkt-ink-soft); }
.pkr-tile.is-on { border-color: var(--mkt-accent-green-fg); background: var(--mkt-accent-green-soft); }
.pkr-tile:focus-visible { outline: 2px solid var(--mkt-accent-green-fg); outline-offset: 2px; }
.pkr-logo { display: grid; place-items: center; width: 100%; height: 64px; border-radius: 12px; background: #fff; border: 1px solid var(--mkt-card-border); color: var(--mkt-muted); font-size: 22px; font-weight: 800; }
html[data-theme="dark"] #lp-root .pkr-logo { background: #22382a; border-color: #2f4a35; color: #cfe0d4; }
.pkr-name { font-size: 13px; font-weight: 700; color: var(--mkt-ink); text-align: center; line-height: 1.3; }
/* Rutorna under varandra i full bredd (användaren 2026-11-30). */
.pkr-panel { margin-top: 18px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.pkr-check { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 24px; }
.pkr-compare { margin: 16px 0 0; } .pkr-compare a { font-weight: 700; color: var(--mkt-accent-green-fg); text-decoration: none; }
.pkr-card { padding: 26px 26px; border-radius: 22px; background: var(--mkt-card-bg); border: 1px solid var(--mkt-card-border); }
.pkr-card h3 { margin: 0 0 14px; font-size: 18px; font-weight: 700; color: var(--mkt-ink); }
.pkr-card ol { margin: 0; padding-left: 20px; display: grid; gap: 8px; font-size: 15px; line-height: 1.55; color: var(--mkt-ink-soft); }
.pkr-card .pkr-hint { margin: 14px 0 0; font-size: 13px; color: var(--mkt-muted); }
.pkr-path { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.pkr-path span { padding: 7px 12px; border-radius: 9px; background: var(--mkt-ivory); border: 1px solid var(--mkt-card-border); font-size: 13.5px; font-weight: 600; color: var(--mkt-ink-soft); }
.pkr-path i { font-style: normal; color: var(--mkt-muted); }
.pkr-check { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; }
.pkr-check li { display: flex; gap: 10px; align-items: center; font-size: 15px; color: var(--mkt-ink); }
.pkr-check li i { flex: none; display: grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; font-style: normal; font-size: 12px; font-weight: 800; color: #fff; background: var(--mkt-accent-green-fg); }
.pkr-check li.is-no { color: var(--mkt-muted); }
.pkr-check li.is-no i { background: var(--mkt-border-soft); color: var(--mkt-muted); }
.pkr-check small { color: var(--mkt-muted); font-size: 12.5px; }
.pkr-sub { margin: 18px 0 8px; font-size: 12.5px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--mkt-muted); }
.pkr-steps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 20px; position: relative; }
.pkr-steps::before { content: ''; position: absolute; top: 22px; left: 12%; right: 12%; height: 2px; background: linear-gradient(90deg, var(--mkt-accent-green-soft), var(--mkt-accent-green-fg), var(--mkt-accent-green-soft)); opacity: .5; }
.pkr-step { position: relative; text-align: center; padding: 0 6px; }
.pkr-num { position: relative; display: inline-grid; place-items: center; width: 46px; height: 46px; border-radius: 50%; font-size: 17px; font-weight: 800; color: #fff; background: var(--mkt-accent-green-fg); box-shadow: 0 0 0 7px var(--mkt-page-bg), 0 12px 24px -10px rgba(11, 99, 41, 0.6); margin-bottom: 18px; }
.pkr-step h3 { margin: 0 0 8px; font-size: 18px; font-weight: 700; color: var(--mkt-ink); }
.pkr-step p { margin: 0; font-size: 15px; line-height: 1.55; color: var(--mkt-ink-soft); text-wrap: pretty; }
@media (max-width: 640px) { .pkr-check { grid-template-columns: 1fr; } }
@media (max-width: 900px) { .pkr-panel { grid-template-columns: 1fr; } .pkr-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px 18px; } .pkr-steps::before { display: none; } }
@media (max-width: 560px) { .pkr-steps { grid-template-columns: 1fr; } .pkr-step { text-align: left; display: grid; grid-template-columns: 46px 1fr; column-gap: 14px; } .pkr-num { grid-row: span 2; margin: 0; } }
`;
