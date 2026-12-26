import { useLocation, useNavigate } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { localDay } from '../api/healthPlan';
import { bloodPressureApi, type BpHistory, type BpSitting } from '../api/healthRecords';
import { Icon, Modal, noon, shortDate } from './HealthPage';
import { HealthTrendChart } from './HealthTrendChart';
import { PageHeader } from './PageHeader';
import { BpGuide, PressureWeek, useBpWeek, WeekSetup } from './BpWeek';
import { addDays, BP_CATEGORY as CATEGORY, bpAverage, type BpAverage } from './healthRecordMath';
import './health.css';
import './nutrition.css';
import './symptoms.css';
import './healthRecords.css';

/**
 * Blood pressure: the Health page's card, the form, and /health/blood-pressure
 * (2026-12-25). The headline is the 7-day average; one sitting never gets a
 * category. Only the person sees it.
 */

const RANGES = [30, 90, 365] as const;
const SHOWN = 12;
const BLUE = '#3987e5', ORANGE = '#d95926';
const clock = (t: string | null) => (t ? new Date(`2000-01-01T${t}`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '');
const pair = (r: { systolic: number; diastolic: number }) => `${r.systolic}/${r.diastolic}`;
const when = (s: BpSitting) => [shortDate(s.taken_on), clock(s.taken_time)].filter(Boolean).join(', ');

function useBloodPressure() {
  const [data, setData] = useState<BpHistory | null>(null);
  const [error, setError] = useState('');
  const asked = useRef(0);
  const load = useCallback(() => {
    const mine = ++asked.current;
    bloodPressureApi.list().then(d => { if (mine === asked.current) { setData(d); setError(''); } })
      .catch(e => { if (mine === asked.current) setError((e as Error).message || 'Your blood pressure couldn’t load.'); });
  }, []);
  useEffect(load, [load]);
  return { data, error, load };
}

/** The week's average, or how far off one is, with the latest sitting under it. */
function Headline({ data }: { data: BpHistory }) {
  const { week, sittings: [latest] } = data;
  if (!latest) return <p className="hp-empty">Nothing logged yet. Two readings a minute apart, sitting quietly, is the usual way. Only you can see these.</p>;
  return <div className="hr-head">
    <p><strong>{week.category ? pair(week as { systolic: number; diastolic: number }) : pair(latest)}</strong><small>mm Hg</small></p>
    <span>{week.category ? `7-day average · ${CATEGORY[week.category]}` : `Latest reading, ${when(latest)}`}</span>
    <small>{week.category ? `Latest: ${pair(latest)}, ${when(latest)}` : `To see your average, measure on ${week.needed} days within a week${week.days ? ` (${week.days} so far)` : ''}.`}</small>
  </div>;
}

const blankReading = { systolic: '', diastolic: '', pulse: '' };
const textOf = (n: number | null) => (n == null ? '' : String(n));
/** Log a sitting, or fix one. A very high reading is saved, then answered with the server's fixed words. */
function BpForm({ sitting, onClose, onSaved }: { sitting: BpSitting | null; onClose: () => void; onSaved: (s: BpSitting) => void }) {
  const today = localDay();
  const [readings, setReadings] = useState(sitting ? sitting.readings.map(r => ({ systolic: textOf(r.systolic), diastolic: textOf(r.diastolic), pulse: textOf(r.pulse) })) : [blankReading]);
  const [d, setD] = useState({
    taken_on: sitting?.taken_on ?? today, taken_time: sitting ? sitting.taken_time ?? '' : new Date().toTimeString().slice(0, 5), arm: sitting?.arm ?? '', notes: sitting?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const set = (i: number, key: keyof typeof blankReading, v: string) => setReadings(rs => rs.map((r, n) => (n === i ? { ...r, [key]: v } : r)));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const body = {
      taken_on: d.taken_on, taken_time: d.taken_time || null, arm: (d.arm || null) as BpSitting['arm'], notes: d.notes.trim() || null,
      readings: readings.map(r => ({ systolic: Number(r.systolic), diastolic: Number(r.diastolic), pulse: r.pulse ? Number(r.pulse) : null })),
    };
    try {
      const saved = sitting ? await bloodPressureApi.update(sitting.uuid, body) : await bloodPressureApi.add(body);
      onSaved(saved.sitting);
      if (saved.warning) setWarning(saved.warning); else onClose();
    } catch (err) { setError((err as Error).message || 'Couldn’t save that.'); setBusy(false); }
  };
  if (warning) return <Modal eyebrow="BLOOD PRESSURE" title="Saved" onClose={onClose}>
    <div className="hr-warning" role="alert"><Icon name="heart" /><p>{warning}</p></div>
    <div className="hp-form-actions"><button type="button" className="dashboard-chat-cta" onClick={onClose}>OK</button></div>
  </Modal>;
  return <Modal eyebrow="BLOOD PRESSURE" title={sitting ? 'Edit reading' : 'Log blood pressure'} onClose={onClose}>
    <form className="hp-form sym-form" onSubmit={save}>
      {readings.map((r, i) => <fieldset key={i} className="hp-span hr-reading">
        <legend>{readings.length > 1 ? `Reading ${i + 1}` : 'Reading'}{readings.length > 1 && <button type="button" className="hp-link" onClick={() => setReadings(rs => rs.filter((_, n) => n !== i))}>Remove</button>}</legend>
        <label>Top number<input inputMode="numeric" pattern="[0-9]*" required autoFocus={i === readings.length - 1} value={r.systolic} maxLength={3} placeholder="118" onChange={e => set(i, 'systolic', e.target.value)} /></label>
        <label>Bottom number<input inputMode="numeric" pattern="[0-9]*" required value={r.diastolic} maxLength={3} placeholder="76" onChange={e => set(i, 'diastolic', e.target.value)} /></label>
        <label>Pulse (optional)<input inputMode="numeric" pattern="[0-9]*" value={r.pulse} maxLength={3} placeholder="60" onChange={e => set(i, 'pulse', e.target.value)} /></label>
      </fieldset>)}
      {readings.length < 5 && <button type="button" className="hp-link hp-span" onClick={() => setReadings(rs => [...rs, blankReading])}><Icon name="plus" /> Add {readings.length === 1 ? 'a second' : 'another'} reading</button>}
      <label>Day<input type="date" required value={d.taken_on} max={today} onChange={e => setD({ ...d, taken_on: e.target.value })} /></label>
      <label>Time (optional)<input type="time" value={d.taken_time} onChange={e => setD({ ...d, taken_time: e.target.value })} /></label>
      <details className="hp-span hr-more" open={!!(sitting?.arm || sitting?.notes)}><summary>More</summary>
        <label>Arm<select value={d.arm} onChange={e => setD({ ...d, arm: e.target.value as typeof d.arm })}><option value="">Not said</option><option value="left">Left</option><option value="right">Right</option></select></label>
        <label>Note<input value={d.notes} maxLength={500} placeholder="At the doctor’s" onChange={e => setD({ ...d, notes: e.target.value })} /></label>
      </details>
      {error && <p className="hp-error hp-span" role="alert">{error}</p>}
      <div className="hp-span hp-form-actions"><button type="submit" className="dashboard-chat-cta" disabled={busy}>{busy ? 'Saving…' : sitting ? 'Save' : 'Log it'} <span>↗</span></button></div>
    </form>
  </Modal>;
}

/** The Health page's card. */
export function BloodPressureCard({ onHistory }: { onHistory: () => void }) {
  const { data, error, load } = useBloodPressure();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <section className="hp-panel hr-card">
    <header><h2>Blood Pressure</h2><button type="button" className="hp-link" onClick={onHistory}>History <Icon name="arrowRight" /></button></header>
    {error && <p className="hp-empty">{error} <button type="button" className="hp-link" onClick={load}>Retry</button></p>}
    {!data && !error && <p className="hp-empty">Loading…</p>}
    {data && <><Headline data={data} /><div className="sym-quick"><button type="button" onClick={() => setOpen(true)}><Icon name="plus" />Log a reading</button></div></>}
    {open && <BpForm sitting={null} onClose={close} onSaved={load} />}
  </section>;
}

function Compare({ title, now, before, nowName, beforeName }: { title: string; now: BpAverage | null; before: BpAverage | null; nowName: string; beforeName: string }) {
  const cell = (a: BpAverage, name: string) => <div><small>{name}</small><strong>{pair(a)}</strong><small>measured {a.sittings === 1 ? 'once' : `${a.sittings} times`}</small></div>;
  // Half a comparison says nothing.
  if (!now || !before) return null;
  return <section className="hp-panel"><header><h2>{title}</h2></header><div className="hr-compare">{cell(now, nowName)}{cell(before, beforeName)}</div></section>;
}

export function BloodPressurePage({ onAsk, onHealth }: { onAsk: (text: string) => void; onHealth: () => void }) {
  const { data, error, load } = useBloodPressure();
  const [form, setForm] = useState<null | { sitting: BpSitting | null }>(null);
  const [range, setRange] = useState<typeof RANGES[number]>(90);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string; undo?: () => void } | null>(null);
  const close = useCallback(() => setForm(null), []);
  const plan = useBpWeek();
  const [guide, setGuide] = useState(false);
  const [setup, setSetup] = useState(false);
  const closeGuide = useCallback(() => setGuide(false), []);
  const closeSetup = useCallback(() => setSetup(false), []);
  const reloadWeek = plan.load;
  const measured = useCallback(() => { load(); reloadWeek(); }, [load, reloadWeek]);
  // A reminder's link (?measure=1) opens the guide, once.
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!new URLSearchParams(search).has('measure')) return;
    setGuide(true);
    navigate(pathname, { replace: true });
  }, [search, pathname, navigate]);
  const today = data?.today || localDay();
  const from = addDays(today, -(range - 1));
  const sittings = useMemo(() => data?.sittings ?? [], [data]);
  const inRange = useMemo(() => sittings.filter(s => s.taken_on >= from), [sittings, from]);
  const oldest = [...inRange].reverse();
  const shown = all ? inRange : inRange.slice(0, SHOWN);

  const run = async (fn: () => Promise<unknown>, text: string, undo?: () => void) => {
    setBusy(true); setNote(null);
    try { await fn(); setNote({ ok: true, text, undo }); measured(); }
    catch (e) { setNote({ ok: false, text: (e as Error).message || 'Couldn’t save that.' }); } finally { setBusy(false); }
  };
  const remove = (s: BpSitting) => void run(() => bloodPressureApi.remove(s.uuid), `Removed ${pair(s)}.`, () => void run(() => bloodPressureApi.add(s), `${pair(s)} is back.`));
  const line = (key: 'systolic' | 'diastolic') => oldest.map(s => ({ date: s.taken_on, value: s.average?.[key] ?? null }));
  const dots = (key: 'systolic' | 'diastolic') => oldest.map(s => ({ date: s.taken_on, value: s[key] }));

  return <div className="hp nut sym">
    <PageHeader eyebrow="HEALTH & PERFORMANCE" title="Blood Pressure" blurb="Your average over time, not one number on one day. Nobody else in the family can see this."
      controls={<div className="nut-controls"><button type="button" className="hp-link" onClick={onHealth}><Icon name="chevronLeft" /> Health</button>
        {sittings.length > 0 && <button type="button" className="hp-link" onClick={() => onAsk('Go over my blood pressure readings: the average, and how they’ve moved.')}>Ask Athena <Icon name="arrowRight" /></button>}</div>} />
    {note && <p className={`nut-note${note.ok ? '' : ' nut-note-bad'}`} role={note.ok ? 'status' : 'alert'}>{note.text}{note.undo && <button type="button" className="hp-link" disabled={busy} onClick={note.undo}>Undo</button>}</p>}
    {error && <p className="dashboard-notice" role="status">{error} <button type="button" className="hp-link" onClick={load}>Retry</button></p>}
    <div className="nut-body">{!data ? (!error && <p className="hp-empty">Loading…</p>) : <>
      <div className="nut-grid"><section className="hp-panel">
        <header><h2><Icon name="heart" className="nut-cyan" /> Your blood pressure</h2></header><Headline data={data} />
        <div className="sym-quick hr-after"><button type="button" onClick={() => setForm({ sitting: null })}><Icon name="plus" />Log a reading</button>
          {plan.state && !plan.state.week && <button type="button" onClick={() => setSetup(true)}><Icon name="calendar" />Measure for a week</button>}</div>
      </section></div>
      {plan.state?.week && <div className="nut-grid"><PressureWeek week={plan.state.week} reminders={plan.state.reminders} onMeasure={() => setGuide(true)} onTimes={() => setSetup(true)} onChanged={reloadWeek} /></div>}
      {sittings.length > 0 && <>
        {sittings.length > 1 && <div className="nut-grid"><section className="hp-panel">
          <header><h2><Icon name="chart" className="nut-cyan" /> Trend</h2>
            <label className="nut-range"><select aria-label="Time range" value={range} onChange={e => { setRange(Number(e.target.value) as typeof range); setAll(false); }}>
              {RANGES.map(r => <option key={r} value={r}>Last {r === 365 ? 'year' : `${r} days`}</option>)}</select></label></header>
          {inRange.length ? <>
            <p className="hr-legend"><span><i style={{ background: BLUE }} />Top number</span><span><i style={{ background: ORANGE }} />Bottom number</span><span>Dots: each time you measured · Lines: 7-day average</span></p>
            <HealthTrendChart from={from} to={today} label={`Blood pressure, last ${range} days. Every reading is listed under History.`}
              series={[{ name: 'Top number', color: BLUE, points: dots('systolic'), line: line('systolic') }, { name: 'Bottom number', color: ORANGE, points: dots('diastolic'), line: line('diastolic') }]}
              tip={date => inRange.filter(s => s.taken_on === date).map(s => `${pair(s)}${s.taken_time ? ` at ${clock(s.taken_time)}` : ''}`)} />
          </> : <p className="hp-empty">Nothing logged in this time.</p>}
        </section></div>}
        <div className="nut-grid nut-g2-even sym-top hr-compares">
          <Compare title="Compared with before" now={bpAverage(sittings, from, today)} before={range === 365 ? null : bpAverage(sittings, addDays(from, -range), addDays(from, -1))} nowName={range === 365 ? 'Last year' : `Last ${range} days`} beforeName="Before that" />
          <Compare title="Time of day" now={bpAverage(sittings, from, today, s => !!s.taken_time && s.taken_time < '12:00')} before={bpAverage(sittings, from, today, s => !!s.taken_time && s.taken_time >= '12:00')} nowName="Before noon" beforeName="After noon" />
        </div>
        <div className="nut-grid"><section className="hp-panel">
          <header><h2><Icon name="list" className="nut-cyan" /> History</h2></header>
          {shown.length ? <ul className="sym-history">{shown.map(s => <li key={s.uuid}>
            <button type="button" className="sym-row" onClick={() => setForm({ sitting: s })} aria-label={`Edit ${pair(s)}, ${when(s)}`}><strong className="hr-pair">{pair(s)}</strong>
              <span><small>{[noon(s.taken_on).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }), clock(s.taken_time), s.pulse && `pulse ${s.pulse}`, s.readings.length > 1 && `average of ${s.readings.length}`, s.arm && `${s.arm} arm`].filter(Boolean).join(' · ')}</small>{s.notes && <em>{s.notes}</em>}</span></button>
            <button type="button" className="sym-remove" disabled={busy} aria-label={`Remove ${pair(s)}, ${when(s)}`} title="Remove" onClick={() => remove(s)}><Icon name="trash" /></button>
          </li>)}</ul> : <p className="hp-empty">Nothing logged in this time.</p>}
          {shown.length < inRange.length && <button type="button" className="hp-link hp-view-all" onClick={() => setAll(true)}>Show all {inRange.length} <Icon name="arrowRight" /></button>}
        </section></div>
      </>}
    </>}</div>
    {form && <BpForm {...form} onClose={close} onSaved={s => { setNote({ ok: true, text: `Saved ${pair(s)}.` }); measured(); }} />}
    {setup && plan.state && <WeekSetup state={plan.state} onClose={closeSetup} onSaved={plan.setState} />}
    {guide && <BpGuide week={plan.state?.week ?? null} onClose={closeGuide} onSaved={measured} />}
  </div>;
}
