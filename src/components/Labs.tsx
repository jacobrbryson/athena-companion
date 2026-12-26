import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { localDay } from '../api/healthPlan';
import { labsApi, type LabHistory, type LabReport, type LabResult } from '../api/healthRecords';
import { Icon, Modal, noon } from './HealthPage';
import { HealthTrendChart } from './HealthTrendChart';
import { LabSheet } from './LabSheet';
import { PageHeader } from './PageHeader';
import { addDays, addMonths, changeOf, rangeWords, seriesOf, tidy, valueWords, type LabSeries } from './healthRecordMath';
import './health.css';
import './nutrition.css';
import './symptoms.css';
import './healthRecords.css';

/**
 * Lab results: the Health page's card and /health/labs (2026-12-25). In or out
 * of range means the range printed on that report; a change is a number, never
 * "better" or "worse". Only the person sees it.
 */

const BLUE = '#3987e5';
const day = (date: string) => noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const PLACE: Record<'high' | 'low' | 'in', string> = { high: 'Above range', low: 'Below range', in: 'In range' };
/** Where it sits, with the lab's own range: "Above range (0–100)". Only what's outside stands out. */
const Place = ({ r }: { r: Pick<LabResult, 'status' | 'ref_low' | 'ref_high'> }) => <span className={`lab-place lab-place-${r.status ?? 'none'}`}>
  {(r.status === 'high' || r.status === 'low') && <Icon name={r.status === 'high' ? 'up' : 'down'} />}{r.status ? `${PLACE[r.status]} (${rangeWords(r)})` : 'No range printed'}</span>;
const isOut = (r: LabResult) => r.status === 'high' || r.status === 'low';

/** One test, two short lines. The date only when it's older than the latest report. */
function Test({ series, latest, onOpen }: { series: LabSeries; latest: string; onOpen: (key: string) => void }) {
  const [now] = series.points, change = changeOf(series.points);
  return <li><button type="button" onClick={() => onOpen(series.key)}>
    <strong>{series.name}</strong><b>{valueWords(now)} <small>{series.unit}</small></b>
    <span><Place r={now} />{now.on !== latest && <small className="lab-old"> · {day(now.on)}</small>}</span>
    <small>{change == null ? '' : change === 0 ? 'No change' : `${signed(change)} since ${noon(series.points[1].on).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', year: 'numeric' })}`}</small>
  </button></li>;
}
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${tidy(Math.abs(n))}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function useLabs() {
  const [data, setData] = useState<LabHistory | null>(null);
  const [error, setError] = useState('');
  const asked = useRef(0);
  const load = useCallback(() => {
    const mine = ++asked.current;
    labsApi.list().then(d => { if (mine === asked.current) { setData(d); setError(''); } })
      .catch(e => { if (mine === asked.current) setError((e as Error).message || 'Your labs couldn’t load.'); });
  }, []);
  useEffect(load, [load]);
  return { data, error, load };
}

const RECHECK_IN = [[3, '3 months'], [6, '6 months'], [12, '1 year']] as const;
/** The day they mean to test again by. It only shows here; nothing is sent. */
function RecheckSheet({ on, onClose, onSaved }: { on: string | null; onClose: () => void; onSaved: () => void }) {
  const today = localDay();
  const [date, setDate] = useState(on ?? addMonths(today, 3));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (next: string | null) => {
    setBusy(true); setError('');
    try { await labsApi.recheck(next); onSaved(); } catch (e) { setError((e as Error).message || 'Couldn’t save that.'); setBusy(false); }
  };
  return <Modal title="Recheck by" eyebrow="LABS" onClose={onClose}>
    <form className="hp-form" onSubmit={e => { e.preventDefault(); void save(date); }}>
      <div className="hp-span sym-quick lab-recheck-in" role="group" aria-label="How long from today">{RECHECK_IN.map(([months, label]) => {
        const day = addMonths(today, months);
        return <button key={months} type="button" aria-pressed={date === day} onClick={() => setDate(day)}>{label}</button>;
      })}</div>
      <label className="hp-span">Or pick the day<input type="date" required value={date} min={today} max={addMonths(today, 36)} onChange={e => setDate(e.target.value)} /></label>
      <p className="health-modal-hint hp-span">Cholesterol usually shows a change in diet within 2 to 3 months. Your doctor may want some tests sooner. The date stays on this card until you save results from around then; I won’t send a reminder.</p>
      {error && <p className="hp-error hp-span" role="alert">{error}</p>}
      <div className="hp-span hp-form-actions pvn-acts">{on && <button type="button" className="hp-link hp-danger" disabled={busy} onClick={() => void save(null)}>Remove date</button>}
        <button type="submit" className="dashboard-chat-cta" disabled={busy || !date}>{busy ? 'Saving…' : 'Save'} <span>↗</span></button></div>
    </form>
  </Modal>;
}
/** The date line and the buttons under the latest report, the same on the card and the page. */
function LabActions({ data, onAdd, onChanged }: { data: LabHistory; onAdd: () => void; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const on = data.recheck_on ?? null;
  return <>
    {on && <p className={`lab-recheck${on < localDay() ? ' lab-recheck-due' : ''}`}><Icon name="calendar" /><span>{on < localDay() ? 'Recheck was due' : 'Recheck by'} <strong>{day(on)}</strong></span><button type="button" className="hp-link" onClick={() => setOpen(true)}>Change</button></p>}
    <div className="sym-quick hr-after"><button type="button" onClick={onAdd}><Icon name="plus" />Add results</button>
      {!on && data.reports.length > 0 && <button type="button" onClick={() => setOpen(true)}><Icon name="calendar" />Set a recheck date</button>}</div>
    {open && <RecheckSheet on={on} onClose={close} onSaved={() => { close(); onChanged(); }} />}
  </>;
}

/** The Health page's card: the latest report, and what was outside its range. */
export function LabsCard({ onHistory }: { onHistory: () => void }) {
  const { data, error, load } = useLabs();
  const [adding, setAdding] = useState(false);
  const close = useCallback(() => setAdding(false), []);
  const latest = data?.reports[0];
  const out = latest?.results.filter(isOut) ?? [];
  return <section className="hp-panel hr-card">
    <header><h2>Labs</h2><button type="button" className="hp-link" onClick={onHistory}>All results <Icon name="arrowRight" /></button></header>
    {error && <p className="hp-empty">{error} <button type="button" className="hp-link" onClick={load}>Retry</button></p>}
    {!data && !error && <p className="hp-empty">Loading…</p>}
    {data && !latest && <p className="hp-empty">Nothing saved yet. Photograph a lab report and check the numbers, and I’ll follow them over time. Only you can see these.</p>}
    {latest && <>
      <p className="hr-line">{day(latest.collected_on)} · {plural(latest.results.length, 'result')}{out.length ? `, ${out.length} outside the lab’s range` : ''}</p>
      {out.length > 0 && <ul className="lab-brief">{out.slice(0, 4).map(r => <li key={r.uuid}><strong>{r.name}</strong><b>{valueWords(r)} <small>{r.unit}</small></b><Place r={r} /></li>)}</ul>}
      {out.length > 4 && <p className="hr-line">and {out.length - 4} more</p>}
    </>}
    {data && <LabActions data={data} onAdd={() => setAdding(true)} onChanged={load} />}
    {adding && data && <LabSheet history={data} report={null} onClose={close} onSaved={() => { close(); load(); }} />}
  </section>;
}

function Detail({ series, onClose, onAsk }: { series: LabSeries; onClose: () => void; onAsk: (text: string) => void }) {
  const points = [...series.points].reverse();
  const first = points[0].on, last = points[points.length - 1].on;
  // A little air either side, so one result isn't pinned to the edge.
  const pad = Math.max(14, Math.round((noon(last).getTime() - noon(first).getTime()) / 86400000 / 20));
  return <Modal eyebrow="LABS" title={series.name} onClose={onClose} wide>
    <div className="lab-detail">
      {points.length > 1 && <><HealthTrendChart from={addDays(first, -pad)} to={addDays(last, pad)} label={`${series.name} over time. Every result is listed below.`}
        series={[{ name: series.name, color: BLUE, points: points.map(p => ({ date: p.on, value: p.value, open: !!p.comparator })), line: points.map(p => ({ date: p.on, value: p.comparator ? null : p.value })) }]}
        band={points.map(p => ({ date: p.on, low: p.ref_low, high: p.ref_high }))}
        tip={date => points.filter(p => p.on === date).map(p => `${valueWords(p)} ${p.unit ?? ''}`)} />
      <p className="hr-legend">{points.some(p => p.ref_low != null || p.ref_high != null) && <span><i className="hr-band-key" />The lab’s range on each report</span>}{points.some(p => p.comparator) && <span><i className="hr-open-key" />A limit, not a measured value</span>}</p></>}
      <ul className="lab-points">{series.points.map(p => <li key={p.uuid}><span>{day(p.on)}{p.marker === 'glucose' && <small>{p.fasting == null ? ' · fasting not known' : p.fasting ? ' · fasting' : ' · not fasting'}</small>}</span><b>{valueWords(p)} <small>{p.unit}</small></b><Place r={p} /></li>)}</ul>
      <button type="button" className="hp-link" onClick={() => onAsk(`What does ${series.name} measure, and what do my results show?`)}>Ask Athena what this measures <Icon name="arrowRight" /></button>
      <p className="nut-fine">The range is this lab’s, not a target. Take questions about a result to your doctor.</p>
    </div>
  </Modal>;
}

export function LabsPage({ onAsk, onHealth }: { onAsk: (text: string) => void; onHealth: () => void }) {
  const { data, error, load } = useLabs();
  const [sheet, setSheet] = useState<null | { report: LabReport | null }>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string; undo?: () => void } | null>(null);
  const closeSheet = useCallback(() => setSheet(null), []);
  const closeDetail = useCallback(() => setOpen(null), []);
  const series = useMemo(() => (data ? seriesOf(data) : []), [data]);
  const groups = data ? data.groups.map(g => ({ ...g, series: series.filter(s => s.group === g.id) })).filter(g => g.series.length) : [];
  const detail = series.find(s => s.key === open);
  const latest = data?.reports[0];
  const on = latest?.collected_on ?? '';
  const out = series.filter(s => s.points[0].on === on && isOut(s.points[0]));

  const run = async (fn: () => Promise<unknown>, text: string, undo?: () => void) => {
    setBusy(true); setNote(null);
    try { await fn(); setNote({ ok: true, text, undo }); load(); }
    catch (e) { setNote({ ok: false, text: (e as Error).message || 'Couldn’t save that.' }); } finally { setBusy(false); }
  };
  const remove = (r: LabReport) => void run(() => labsApi.remove(r.uuid), `Removed the ${day(r.collected_on)} report.`, () => void run(() => labsApi.restore(r.uuid), 'The report is back.'));

  return <div className="hp nut sym">
    <PageHeader eyebrow="HEALTH & PERFORMANCE" title="Labs" blurb="Every blood test you’ve saved, over the years. Nobody else in the family can see this."
      controls={<div className="nut-controls"><button type="button" className="hp-link" onClick={onHealth}><Icon name="chevronLeft" /> Health</button>
        {series.length > 0 && <button type="button" className="hp-link" onClick={() => onAsk('Go over my latest lab results: what’s outside the range, what changed, and what to ask my doctor.')}>Ask Athena <Icon name="arrowRight" /></button>}</div>} />
    {note && <p className={`nut-note${note.ok ? '' : ' nut-note-bad'}`} role={note.ok ? 'status' : 'alert'}>{note.text}{note.undo && <button type="button" className="hp-link" disabled={busy} onClick={note.undo}>Undo</button>}</p>}
    {error && <p className="dashboard-notice" role="status">{error} <button type="button" className="hp-link" onClick={load}>Retry</button></p>}
    <div className="nut-body">{!data ? (!error && <p className="hp-empty">Loading…</p>) : <>
      <div className="nut-grid"><section className="hp-panel">
        <header><h2>{latest ? 'Latest report' : 'Add your first report'}</h2></header>
        {latest ? <>
          <p className="hr-line">{[day(on), latest.lab_name, plural(latest.results.length, 'result')].filter(Boolean).join(' · ')}</p>
          <p className="lab-sum">{out.length ? `${out.length} outside the lab’s range` : 'Nothing outside the lab’s range'}</p>
          {out.length > 0 && <ul className="lab-list lab-list-wide">{out.map(s => <Test key={s.key} series={s} latest={on} onOpen={setOpen} />)}</ul>}
        </> : <p className="hp-empty">Photograph a lab report or type it in, and each test is followed from one report to the next.</p>}
        <LabActions data={data} onAdd={() => setSheet({ report: null })} onChanged={load} />
      </section></div>
      {groups.length > 0 && <div className="lab-groups">{groups.map(g => <section key={g.id} className="hp-panel">
        <header><h2>{g.name}</h2></header>
        <ul className="lab-list">{g.series.map(s => <Test key={s.key} series={s} latest={on} onOpen={setOpen} />)}</ul>
      </section>)}</div>}
      {latest && <div className="nut-grid"><section className="hp-panel">
        <header><h2><Icon name="list" className="nut-cyan" /> Reports</h2></header>
        <ul className="sym-history">{data.reports.map(r => <li key={r.uuid}>
          <button type="button" className="sym-row" onClick={() => setSheet({ report: r })} aria-label={`Edit the ${day(r.collected_on)} report`}>
            <span><strong>{day(r.collected_on)}</strong><small>{[plural(r.results.length, 'result'), r.lab_name, r.fasting_hours != null ? `fasted ${r.fasting_hours} hours` : r.fasting == null ? null : r.fasting ? 'fasting' : 'not fasting'].filter(Boolean).join(' · ')}</small>{r.notes && <em>{r.notes}</em>}</span></button>
          <button type="button" className="sym-remove" disabled={busy} aria-label={`Remove the ${day(r.collected_on)} report`} title="Remove" onClick={() => remove(r)}><Icon name="trash" /></button>
        </li>)}</ul>
      </section></div>}
    </>}</div>
    {detail && <Detail series={detail} onClose={closeDetail} onAsk={onAsk} />}
    {sheet && data && <LabSheet {...sheet} history={data} onClose={closeSheet} onSaved={n => { setNote({ ok: true, text: `Saved ${plural(n, 'result')}.` }); setSheet(null); load(); }} />}
  </div>;
}
