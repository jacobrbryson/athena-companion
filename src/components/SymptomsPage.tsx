import { useCallback, useMemo, useState } from 'react';
import { localDay } from '../api/healthPlan';
import { symptomsApi, type SymptomEntry } from '../api/symptoms';
import { Icon, noon } from './HealthPage';
import { PageHeader } from './PageHeader';
import { SymptomForm } from './SymptomForm';
import { Level, QuickLog, StillGoing, severityWords, spanWords, useSymptoms } from './SymptomParts';
import { addDays, addMonths, agoWords, byDay, daysOf, monthCells, totalsOf } from './symptomMath';
import './health.css';
import './nutrition.css';
import './symptoms.css';

/**
 * /health/symptoms (2026-12-12): log one, end what's still going, and look
 * back over a year of them. Only the person sees it; the family's shared
 * health watch is a separate thing. Counts only, never a cause.
 */

const RANGES = [30, 90, 365] as const;
const SHOWN = 12;
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fmt = (date: string, o: Intl.DateTimeFormatOptions) => noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', ...o });
const longDay = (date: string) => fmt(date, { month: 'long', day: 'numeric' });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function SymptomsPage({ onAsk, onHealth }: { onAsk: (text: string) => void; onHealth: () => void }) {
  const { data, error, load } = useSymptoms();
  const [form, setForm] = useState<null | { entry: SymptomEntry | null; kind?: string; day?: string }>(null);
  const [range, setRange] = useState<typeof RANGES[number]>(90);
  const [month, setMonth] = useState(() => localDay().slice(0, 7));
  const [day, setDay] = useState<string | null>(null);
  // The symptom picked in How often, by its lower-case name: it narrows the calendar and the history.
  const [only, setOnly] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string; undo?: () => void } | null>(null);
  const close = useCallback(() => setForm(null), []);

  const today = data?.today || localDay();
  const from = addDays(today, -(range - 1));
  const entries = useMemo(() => data?.entries ?? [], [data]);
  const going = entries.filter(e => e.ongoing);
  const totals = useMemo(() => totalsOf(entries, from, today), [entries, from, today]);
  const named = useMemo(() => entries.filter(e => !only || e.name.toLowerCase() === only), [entries, only]);
  const days = useMemo(() => byDay(named, data?.from ?? today, today), [named, data, today]);
  const listed = named.filter(e => (day ? daysOf(e, day, day) : daysOf(e, from, today)).length);
  const shown = day || all ? listed : listed.slice(0, SHOWN);
  const most = Math.max(1, ...totals.map(t => t.days));

  const run = async (fn: () => Promise<unknown>, text: string, undo?: () => void) => {
    setBusy(true); setNote(null);
    try { await fn(); setNote({ ok: true, text, undo }); load(); }
    catch (e) { setNote({ ok: false, text: (e as Error).message || 'Couldn’t save that.' }); } finally { setBusy(false); }
  };
  const remove = (e: SymptomEntry) => void run(() => symptomsApi.remove(e.uuid), `Removed ${e.name.toLowerCase()}.`,
    () => void run(() => symptomsApi.add({
      kind: e.kind, label: e.label, severity: e.severity, started_on: e.started_on, started_time: e.started_time, notes: e.notes, source: e.source,
      ...(e.ongoing ? { ongoing: true } : { ended_on: e.ended_on, ended_time: e.ended_time }),
    }), `${e.name} is back.`));
  const ended = (e: SymptomEntry) => {
    setNote({ ok: true, text: `${e.name} marked as over.`, undo: () => void run(() => symptomsApi.update(e.uuid, { ongoing: true }), `${e.name} is still going.`) });
    load();
  };

  const calendar = () => <section className="hp-panel sym-cal-panel">
    <header><h2><Icon name="calendar" className="nut-cyan" /> {fmt(`${month}-01`, { month: 'long', year: 'numeric' })}</h2>
      <div className="sym-months">
        <button type="button" aria-label="Month before" disabled={!data || month <= data.from.slice(0, 7)} onClick={() => setMonth(m => addMonths(m, -1))}><Icon name="chevronLeft" /></button>
        <button type="button" aria-label="Month after" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(m => addMonths(m, 1))}><Icon name="chevron" /></button>
      </div></header>
    <div className="sym-cal">
      {WEEK.map(w => <small key={w} aria-hidden="true">{w}</small>)}
      {monthCells(month).map((date, i) => {
        if (!date) return <span key={i} />;
        const on = days.get(date);
        const what = on ? on.entries.map(e => `${e.name}, ${severityWords(e.severity)}`).join('; ') : 'Nothing logged';
        return <button key={date} type="button" disabled={date > today} aria-pressed={day === date} aria-label={`${longDay(date)}: ${what}`} title={what}
          className={`${on ? (on.worst ? `sym-l${on.worst}` : 'sym-unrated') : ''}${date === today ? ' sym-today' : ''}`}
          onClick={() => setDay(d => (d === date ? null : date))}>{Number(date.slice(8))}</button>;
      })}
    </div>
    <p className="sym-key"><span>Worst that day: 1</span>{[1, 2, 3, 4, 5].map(n => <i key={n} className={`sym-l${n}`} />)}<span>5</span><i className="sym-unrated" /><span>Not rated</span></p>
  </section>;

  const often = () => <section className="hp-panel">
    <header><h2><Icon name="chart" className="nut-cyan" /> How often</h2>
      <label className="nut-range"><select aria-label="Time range" value={range} onChange={e => { setRange(Number(e.target.value) as typeof range); setAll(false); setOnly(null); }}>
        {RANGES.map(r => <option key={r} value={r}>Last {r === 365 ? 'year' : `${r} days`}</option>)}</select></label></header>
    {totals.length ? <ul className="sym-totals">{totals.map(t => {
      const key = t.name.toLowerCase();
      return <li key={key}><button type="button" aria-pressed={only === key} onClick={() => setOnly(o => (o === key ? null : key))}>
        <span><strong>{t.name}</strong><b>{plural(t.days, 'day')}</b></span>
        <span className="sym-bar"><i style={{ width: `${(t.days / most) * 100}%` }} /></span>
        <small>{[plural(t.times, 'time'), t.average != null && `average ${t.average} of 5`, t.ongoing ? 'still going' : `last ${agoWords(t.last, today)}`].filter(Boolean).join(' · ')}</small>
      </button></li>;
    })}</ul> : <p className="hp-empty">Nothing logged in this time.</p>}
  </section>;

  const history = () => <section className="hp-panel">
    <header><h2><Icon name="list" className="nut-cyan" /> {day ? fmt(day, { weekday: 'long', month: 'short', day: 'numeric' }) : 'History'}</h2>
      {day && <button type="button" className="hp-link" onClick={() => setForm({ entry: null, day })}><Icon name="plus" /> Log one this day</button>}</header>
    {(day || only) && <div className="sym-filters">
      {day && <button type="button" onClick={() => setDay(null)} aria-label="Show every day">{fmt(day, { month: 'short', day: 'numeric' })} <Icon name="close" /></button>}
      {only && <button type="button" onClick={() => setOnly(null)} aria-label="Show every symptom">{totals.find(t => t.name.toLowerCase() === only)?.name ?? only} <Icon name="close" /></button>}</div>}
    {shown.length ? <ul className="sym-history">{shown.map(e => <li key={e.uuid}>
      <button type="button" className="sym-row" onClick={() => setForm({ entry: e })} aria-label={`Edit ${e.name}, ${longDay(e.started_on)}`}><Level value={e.severity} />
        <span><strong>{e.name}</strong><small>{[fmt(e.started_on, { weekday: 'short', month: 'short', day: 'numeric' }), spanWords(e)].filter(Boolean).join(' · ')}</small>{e.notes && <em>{e.notes}</em>}</span></button>
      <button type="button" className="sym-remove" disabled={busy} aria-label={`Remove ${e.name}, ${longDay(e.started_on)}`} title="Remove" onClick={() => remove(e)}><Icon name="trash" /></button>
    </li>)}</ul> : <p className="hp-empty">{day ? 'Nothing logged that day.' : entries.length ? 'Nothing logged in this time.' : 'Nothing logged yet.'}</p>}
    {shown.length < listed.length && <button type="button" className="hp-link hp-view-all" onClick={() => setAll(true)}>Show all {listed.length} <Icon name="arrowRight" /></button>}
  </section>;

  return <div className="hp nut sym">
    <PageHeader eyebrow="HEALTH & PERFORMANCE" title="Symptoms" blurb="What you felt, when, and how bad. Nobody else in the family can see this."
      controls={<div className="nut-controls"><button type="button" className="hp-link" onClick={onHealth}><Icon name="chevronLeft" /> Health</button>
        {entries.length > 0 && <button type="button" className="hp-link" onClick={() => onAsk('Go over the symptoms I’ve logged in the last 30 days: what, how often, and how bad.')}>Ask Athena <Icon name="arrowRight" /></button>}</div>} />
    {note && <p className={`nut-note${note.ok ? '' : ' nut-note-bad'}`} role={note.ok ? 'status' : 'alert'}>{note.text}{note.undo && <button type="button" className="hp-link" disabled={busy} onClick={note.undo}>Undo</button>}</p>}
    {error && <p className="dashboard-notice" role="status">{error} <button type="button" className="hp-link" onClick={load}>Retry</button></p>}
    <div className="nut-body">{!data ? (!error && <p className="hp-empty">Loading…</p>) : <>
      <div className={`nut-grid${going.length ? ' nut-g2-even sym-top' : ''}`}>
        {going.length > 0 && <section className="hp-panel"><header><h2><Icon name="clock" className="nut-cyan" /> Still going</h2></header>
          <StillGoing entries={going} today={today} onEdit={entry => setForm({ entry })} onEnded={ended} /></section>}
        <section className="hp-panel"><header><h2><Icon name="plus" className="nut-cyan" /> Log a symptom</h2></header><QuickLog data={data} onPick={kind => setForm({ entry: null, kind })} /></section>
      </div>
      <div className="nut-grid nut-g2-even sym-top">{calendar()}{often()}</div>
      <div className="nut-grid">{history()}</div>
    </>}</div>
    {/* Outside .nut-body: a size container would trap this fixed layer. */}
    {form && data && <SymptomForm {...form} kinds={data.kinds} onClose={close}
      onSaved={e => { setNote({ ok: true, text: `${form.entry ? 'Saved' : 'Logged'} ${e.name.toLowerCase()}.` }); setForm(null); load(); }} />}
  </div>;
}
