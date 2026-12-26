import { useCallback, useEffect, useState } from 'react';
import { preventionApi, type PreventionGroup, type PreventionItem, type PreventionList, type PreventionScreenings } from '../api/healthRecords';
import { localDay } from '../api/healthPlan';
import { Icon, Modal, noon } from './HealthPage';
import { PageHeader } from './PageHeader';
import './health.css';
import './nutrition.css';
import './symptoms.css';
import './healthRecords.css';

/**
 * The prevention checklist: the Health page's card and /health/prevention
 * (2026-12-26). What applies, and when, is core_api's preventionCatalog.js;
 * this shows it and records dates. "No date yet" is never called overdue.
 * Only the person sees it.
 */

const day = (date: string) => noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', year: 'numeric' });
const GROUPS: { id: PreventionGroup; title: string; blurb?: string }[] = [
  { id: 'todo', title: 'To do', blurb: 'Had one of these already? Tap it and say when.' },
  { id: 'ask', title: 'Ask your doctor', blurb: 'These depend on you, so they’re a conversation and not a to-do.' },
  { id: 'done', title: 'Up to date' },
  { id: 'later', title: 'Coming later' },
  { id: 'off', title: 'Not for me' },
];

/** Where one stands, in a few words. */
function stands(i: PreventionItem): string {
  const had = i.done_on ? `${i.from_records ? 'From your records, ' : 'Had '}${day(i.done_on)}` : i.had ? 'Had it' : null;
  if (i.group === 'later') return `From age ${i.from_age}, in ${i.from_year}`;
  if (i.group === 'off') return i.when;
  if (i.group === 'done') return [had, i.due_on ? `next ${day(i.due_on)}` : 'nothing more needed'].filter(Boolean).join(' · ');
  if (i.due_on) return `${i.overdue ? 'Was due' : 'Due'} ${day(i.due_on)}${i.done_on ? ` · last ${day(i.done_on)}` : ''}`;
  return i.when;
}

function usePrevention() {
  const [data, setData] = useState<PreventionList | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { preventionApi.list().then(d => { setData(d); setError(''); }).catch(e => setError((e as Error).message || 'Your checklist couldn’t load.')); }, []);
  useEffect(load, [load]);
  return { data, setData, error, load };
}

/** The Health page's card: what's left to do, by name. */
export function PreventionCard({ onOpen }: { onOpen: () => void }) {
  const { data, error, load } = usePrevention();
  const todo = data?.items.filter(i => i.group === 'todo') ?? [];
  const done = data?.items.filter(i => i.group === 'done').length ?? 0;
  return <section className="hp-panel hr-card hp-prevention">
    <header><h2>Prevention</h2>{data && !data.needs_setup && <button type="button" className="hp-link" onClick={onOpen}>Checklist <Icon name="arrowRight" /></button>}</header>
    {error && <p className="hp-empty">{error} <button type="button" className="hp-link" onClick={load}>Retry</button></p>}
    {!data && !error && <p className="hp-empty">Loading…</p>}
    {data?.needs_setup && <><p className="hp-empty">The vaccines and screenings that fit your age, and which you’ve already had. Only you can see this.</p>
      <div className="sym-quick hr-after"><button type="button" onClick={onOpen}><Icon name="check" />Set it up</button></div></>}
    {data && !data.needs_setup && <>
      <p className="hr-line">{todo.length ? `${todo.length} to do · ${done} up to date` : `You’re up to date on all ${done}.`}</p>
      {todo.length > 0 && <ul className="lab-brief pvn-brief">{todo.slice(0, 3).map(i => <li key={i.id}><strong>{i.name}</strong><small className={i.overdue ? 'pvn-over' : undefined}>{stands(i)}</small></li>)}</ul>}
      {todo.length > 3 && <p className="hr-line">and {todo.length - 3} more</p>}
    </>}
  </section>;
}

const SHOW: [PreventionScreenings, string][] = [['men', 'Men’s'], ['women', 'Women’s'], ['both', 'Both']];
/** Which screenings to show, and a birth year when the profile has no birthday. */
function Setup({ data, onSaved, onCancel }: { data: PreventionList; onSaved: (d: PreventionList) => void; onCancel?: () => void }) {
  const [screenings, setScreenings] = useState<PreventionScreenings | null>(data.setup.screenings);
  const [year, setYear] = useState(data.setup.birth_year ? String(data.setup.birth_year) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!screenings) { setError('Pick which screenings to show.'); return; }
    setBusy(true); setError('');
    try { onSaved(await preventionApi.setup(screenings, data.setup.knows_birthday || !year.trim() ? null : Number(year))); }
    catch (err) { setError((err as Error).message || 'Couldn’t save that.'); setBusy(false); }
  };
  return <form className="hp-form pvn-setup" onSubmit={save}>
    <fieldset className="hp-span"><legend>Which screenings should I show?</legend>
      <div className="sym-quick">{SHOW.map(([id, name]) => <button key={id} type="button" aria-pressed={screenings === id} onClick={() => { setScreenings(id); setError(''); }}>{name}</button>)}</div>
      <p className="hp-each">Mammograms, prostate and a few others are only for some people. The rest are for everyone.</p></fieldset>
    {!data.setup.knows_birthday && <label className="hp-span">Year you were born<input inputMode="numeric" maxLength={4} value={year} onChange={e => setYear(e.target.value)} placeholder="1985" /></label>}
    {error && <p className="hp-error hp-span" role="alert">{error}</p>}
    <div className="hp-span hp-form-actions">{onCancel && <button type="button" className="hp-link" onClick={onCancel}>Cancel</button>}
      <button type="submit" className="dashboard-chat-cta" disabled={busy}>{busy ? 'Saving…' : data.needs_setup ? 'Show my checklist' : 'Save'} <span>↗</span></button></div>
  </form>;
}

/** One item: why it matters, and when they had it. */
function Detail({ item, onClose, onSaved, onAsk }: { item: PreventionItem; onClose: () => void; onSaved: (d: PreventionList, note: string) => void; onAsk: (text: string) => void }) {
  const own = item.had && !item.from_records;
  const [on, setOn] = useState(own ? item.done_on || '' : '');
  const [unsure, setUnsure] = useState(own && !item.done_on);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<PreventionList>, note: string) => {
    setBusy(true); setError('');
    try { onSaved(await fn(), note); } catch (e) { setError((e as Error).message || 'Couldn’t save that.'); setBusy(false); }
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!on && !unsure) { setError('Pick the day you had it. A close guess is fine.'); return; }
    if (item.choices && !choice) { setError('Pick which test it was, so I know when the next one is due.'); return; }
    void run(() => preventionApi.save(item.id, { status: 'done', done_on: unsure ? null : on, choice: choice || null }), `Saved: ${item.name}.`);
  };
  return <Modal title={item.name} eyebrow={item.kind === 'vaccine' ? 'VACCINE' : 'SCREENING'} onClose={onClose}>
    <p className="pvn-why">{item.why}</p>
    <dl className="pvn-facts"><div><dt>When</dt><dd>{item.when}</dd></div><div><dt>Source</dt><dd>{item.by}</dd></div>
      {item.had && <div><dt>Yours</dt><dd>{[item.done_on ? day(item.done_on) : 'Had it, no date', item.from_records && 'from your readings or labs', item.due_on && `next ${day(item.due_on)}`].filter(Boolean).join(' · ')}</dd></div>}</dl>
    {item.group === 'off' ? <div className="hp-form-actions pvn-acts"><button type="button" className="dashboard-chat-cta" disabled={busy} onClick={() => void run(() => preventionApi.clear(item.id), `${item.name} is back on your list.`)}>Put it back on my list <span>↗</span></button></div>
      : <form className="hp-form" onSubmit={save}>
        {item.choices && <label className="hp-span">Which test<select value={choice} onChange={e => { setChoice(e.target.value); setError(''); }}><option value="">Choose…</option>{item.choices.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        {!unsure && <label className="hp-span">When you had it<input type="date" value={on} max={localDay()} onChange={e => { setOn(e.target.value); setError(''); }} /></label>}
        {item.once && <label className="hp-span hp-check"><input type="checkbox" checked={unsure} onChange={e => { setUnsure(e.target.checked); setError(''); }} /> I’ve had it, but I don’t know when</label>}
        {error && <p className="hp-error hp-span" role="alert">{error}</p>}
        <div className="hp-span hp-form-actions pvn-acts">
          {own ? <button type="button" className="hp-link hp-danger" disabled={busy} onClick={() => void run(() => preventionApi.clear(item.id), `Cleared: ${item.name}.`)}>Clear</button>
            : <button type="button" className="hp-link" disabled={busy} onClick={() => void run(() => preventionApi.save(item.id, { status: 'not_for_me' }), `${item.name} moved to Not for me.`)}>Not for me</button>}
          <button type="button" className="hp-link" onClick={() => onAsk(`Tell me about this one on my prevention checklist: ${item.name}. Why would I want it, and what should I ask my doctor?`)}>Ask Athena</button>
          <button type="submit" className="dashboard-chat-cta" disabled={busy}>{busy ? 'Saving…' : 'Save'} <span>↗</span></button>
        </div>
      </form>}
  </Modal>;
}

export function PreventionPage({ onAsk, onHealth }: { onAsk: (text: string) => void; onHealth: () => void }) {
  const { data, setData, error, load } = usePrevention();
  const [open, setOpen] = useState<PreventionItem | null>(null);
  const [changing, setChanging] = useState(false);
  const [note, setNote] = useState('');
  const close = useCallback(() => setOpen(null), []);
  const setup = !!data && (data.needs_setup || changing);
  return <div className="hp nut sym">
    <PageHeader eyebrow="HEALTH & PERFORMANCE" title="Prevention" blurb="The vaccines and screenings that fit your age. Nobody else in the family can see this."
      controls={<div className="nut-controls"><button type="button" className="hp-link" onClick={onHealth}><Icon name="chevronLeft" /> Health</button>
        {data && !data.needs_setup && <button type="button" className="hp-link" onClick={() => onAsk('Go over my prevention checklist: what should I do first, and what should I ask my doctor?')}>Ask Athena <Icon name="arrowRight" /></button>}</div>} />
    {note && <p className="nut-note" role="status">{note}</p>}
    {error && <p className="dashboard-notice" role="status">{error} <button type="button" className="hp-link" onClick={load}>Retry</button></p>}
    <div className="nut-body">{!data ? (!error && <p className="hp-empty">Loading…</p>)
      : setup ? <div className="nut-grid"><section className="hp-panel"><header><h2>Set up your checklist</h2></header>
        <Setup data={data} onSaved={d => { setData(d); setChanging(false); setNote(''); }} onCancel={data.needs_setup ? undefined : () => setChanging(false)} /></section></div>
        : <>{GROUPS.map(g => {
          const items = data.items.filter(i => i.group === g.id);
          if (!items.length) return null;
          return <div key={g.id} className="nut-grid"><section className="hp-panel">
            <header><h2>{g.title} <small className="pvn-count">{items.length}</small></h2></header>
            {g.blurb && <p className="hr-line">{g.blurb}</p>}
            <ul className="pvn-list">{items.map(i => <li key={i.id}><button type="button" onClick={() => { setNote(''); setOpen(i); }}>
              <span className={`pvn-mark pvn-${i.group}`}>{i.group === 'done' && <Icon name="check" />}</span>
              <span><strong>{i.name}</strong><small className={i.overdue ? 'pvn-over' : undefined}>{stands(i)}</small></span><Icon name="chevron" /></button></li>)}</ul>
          </section></div>;
        })}
        <p className="pvn-foot">For adults at ordinary risk, from US guidelines checked in December 2026. A condition, a medicine or your family’s history can change what you need, so go over it with your doctor. <button type="button" className="hp-link" onClick={() => { setNote(''); setChanging(true); }}>Change which screenings I see</button></p></>}
    </div>
    {open && <Detail key={open.id} item={open} onClose={close} onAsk={onAsk} onSaved={(d, text) => { setData(d); setNote(text); setOpen(null); }} />}
  </div>;
}
