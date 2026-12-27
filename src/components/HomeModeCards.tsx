import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { DashboardIcon } from './icons';
import { GroceryList, useGroceryList, useProvisions } from './GroceryList';
import { Icon } from './HealthPage';
import { HOME_MODES, type HomeMode } from './homeModes';

/** The menu button beside Ask Athena (owner, 2026-12-27): which arrangement of Home to show. */
export function HomeModeMenu({ mode, onChange }: { mode: HomeMode; onChange: (mode: HomeMode) => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = () => [...(wrap.current?.querySelectorAll<HTMLButtonElement>('[role=menuitemradio]') ?? [])];
  const close = () => { setOpen(false); button.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus();
    const outside = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key === 'Tab') { setOpen(false); return; }
    const all = items(), at = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? (at + 1) % all.length : e.key === 'ArrowUp' ? (at + all.length - 1) % all.length : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    all[next]?.focus();
  };
  const current = HOME_MODES.find(m => m.id === mode)!;
  return <div className="dh-mode-menu" ref={wrap} onKeyDown={onKeyDown}>
    <button ref={button} type="button" className="dh-mode-button" aria-haspopup="menu" aria-expanded={open} aria-label={`Dashboard mode: ${current.label}`} onClick={() => setOpen(o => !o)}>
      <DashboardIcon name={current.icon} bare /><span>{current.label}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    {open && <div className="dh-mode-list" role="menu" aria-label="Dashboard mode">
      {HOME_MODES.map(m => <button key={m.id} type="button" role="menuitemradio" aria-checked={m.id === mode} tabIndex={-1} onClick={() => { onChange(m.id); close(); }}>
        <DashboardIcon name={m.icon} bare /><span className="dh-mode-text"><strong>{m.label}</strong><small>{m.title}</small></span>{m.id === mode && <i aria-hidden="true">✓</i>}
      </button>)}
    </div>}
  </div>;
}

/** A focused mode's one-line heading, in place of the constellation. */
export function HomeModeHead({ mode, action }: { mode: HomeMode; action?: ReactNode }) {
  const m = HOME_MODES.find(x => x.id === mode)!;
  return <header className="dh-mode-head"><div><h1>{m.label}</h1><p>{m.title}</p></div>{action}</header>;
}

/** The shared Keep list on Home: tick off and add, the same as Provisions. */
export function GroceryCard({ note, onProvisions }: { note: ReactNode; onProvisions: () => void }) {
  const { data, loading, error, reload, patch } = useProvisions();
  const ready = data?.status === 'ready' ? data : null;
  const grocery = useGroceryList(ready, patch);
  return <section className="hp-panel">
    <header><h2>Grocery List</h2><button type="button" className="hp-link" onClick={onProvisions}>Meal ideas &amp; pantry <Icon name="arrowRight" /></button></header>
    {note || (ready ? <GroceryList grocery={grocery} />
      : loading ? <p className="hp-empty">Reading the grocery list…</p>
        : data?.status === 'not_connected' ? <p className="hp-empty">No grocery list shared yet. <button type="button" className="hp-link" onClick={onProvisions}>Set it up</button></p>
          : <p className="hp-empty">{error || 'The grocery list is unavailable.'} <button type="button" className="hp-link" onClick={() => reload()}>Retry</button></p>)}
  </section>;
}
