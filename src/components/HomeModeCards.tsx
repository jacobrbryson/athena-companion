import { useEffect, useRef, type ReactNode } from 'react';
import { SectionTabs } from './PageTabs';
import { GroceryList, useGroceryList, useProvisions } from './GroceryList';
import { Icon } from './HealthPage';
import { HOME_MODES, type HomeMode } from './homeModes';

/** The switch across the top of Home. */
export function HomeModeSwitch({ mode, onChange }: { mode: HomeMode; onChange: (mode: HomeMode) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  // On a phone the bar scrolls sideways: keep the chosen mode in sight, without moving the page.
  useEffect(() => {
    const nav = bar.current?.querySelector<HTMLElement>('.property-nav');
    const tab = nav?.querySelector<HTMLElement>('[aria-selected=true]');
    if (nav && tab) nav.scrollLeft += tab.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - tab.offsetWidth) / 2;
  }, [mode]);
  return <div className="dh-modes" ref={bar}>
    <SectionTabs tabs={HOME_MODES} active={mode} onChange={onChange} label="Dashboard mode" panelId="home-mode-panel" />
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
