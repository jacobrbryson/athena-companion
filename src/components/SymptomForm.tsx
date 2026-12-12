import { useState, type FormEvent } from 'react';
import { localDay } from '../api/healthPlan';
import { symptomsApi, type SymptomEntry } from '../api/symptoms';
import { Modal } from './HealthPage';
import './symptoms.css';

export const SEVERITY = ['Barely there', 'Mild', 'Moderate', 'Bad', 'The worst'];
export const clockNow = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Log one, or fix one. A new one opens as started now and still going, the usual reason to reach for it. */
export function SymptomForm({ entry, kind, day, kinds, onClose, onSaved }: {
  entry: SymptomEntry | null;
  /** What a quick button picked. */
  kind?: string;
  /** A past day picked on the calendar: logged as over that day. */
  day?: string;
  kinds: { kind: string; name: string }[];
  onClose: () => void; onSaved: (entry: SymptomEntry) => void;
}) {
  const today = localDay();
  const past = !entry && !!day && day < today;
  const [d, setD] = useState({
    kind: entry?.kind ?? kind ?? '', label: entry?.label ?? '', severity: entry?.severity ?? null as number | null,
    started_on: entry?.started_on ?? (past ? day! : today), started_time: entry ? entry.started_time ?? '' : past ? '' : clockNow(),
    ongoing: entry ? entry.ongoing : !past,
    // Null follows the start date until they pick a day of their own.
    ended_on: entry?.ended_on ?? null as string | null, ended_time: entry?.ended_time ?? '', notes: entry?.notes ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD(x => ({ ...x, [k]: v }));
  // Their own words show for "other", and for one that already had some.
  const worded = d.kind === 'other' || (!!entry?.label && d.kind === entry.kind);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const body = {
      kind: d.kind, label: worded ? d.label.trim() || null : null, severity: d.severity, notes: d.notes.trim() || null,
      started_on: d.started_on, started_time: d.started_time || null,
      ...(d.ongoing ? { ongoing: true } : { ended_on: d.ended_on ?? d.started_on, ended_time: d.ended_time || null }),
    };
    try { onSaved((entry ? await symptomsApi.update(entry.uuid, body) : await symptomsApi.add(body)).entry); }
    catch (err) { setError((err as Error).message || 'Couldn’t save that.'); setBusy(false); }
  };
  return <Modal eyebrow="SYMPTOMS" title={entry ? 'Edit symptom' : 'Log a symptom'} onClose={onClose}>
    <form className="hp-form sym-form" onSubmit={save}>
      <label className="hp-span">What was it?
        <select value={d.kind} required onChange={e => set('kind', e.target.value)}>
          <option value="" disabled>Choose one</option>
          {kinds.map(k => <option key={k.kind} value={k.kind}>{k.kind === 'other' ? 'Something else' : k.name}</option>)}
        </select></label>
      {worded && <label className="hp-span">In your words<input value={d.label} maxLength={80} required={d.kind === 'other'} onChange={e => set('label', e.target.value)} placeholder="Sore wrist" /></label>}
      <fieldset className="hp-span sym-severity">
        <legend>How bad? <span>{d.severity ? SEVERITY[d.severity - 1] : 'Optional'}</span></legend>
        <div>{SEVERITY.map((word, i) => <button key={word} type="button" aria-pressed={d.severity === i + 1} aria-label={`${i + 1}, ${word}`} title={word} className={`sym-l${i + 1}`}
          onClick={() => set('severity', d.severity === i + 1 ? null : i + 1)}>{i + 1}</button>)}</div>
      </fieldset>
      <label>Started<input type="date" value={d.started_on} max={today} required onChange={e => set('started_on', e.target.value)} /></label>
      <label>Time (optional)<input type="time" value={d.started_time} onChange={e => set('started_time', e.target.value)} /></label>
      <div className="hp-span hp-tabs sym-going" role="group" aria-label="Is it over?">
        <button type="button" aria-pressed={d.ongoing} className={d.ongoing ? 'active' : ''} onClick={() => set('ongoing', true)}>Still going</button>
        <button type="button" aria-pressed={!d.ongoing} className={d.ongoing ? '' : 'active'} onClick={() => setD(x => ({ ...x, ongoing: false, ended_on: entry?.ongoing ? x.ended_on ?? today : x.ended_on }))}>It’s over</button>
      </div>
      {!d.ongoing && <>
        <label>Ended<input type="date" value={d.ended_on ?? d.started_on} min={d.started_on} max={today} required onChange={e => set('ended_on', e.target.value || null)} /></label>
        <label>Time (optional)<input type="time" value={d.ended_time} onChange={e => set('ended_time', e.target.value)} /></label>
      </>}
      <label className="hp-span">Note (optional)<textarea rows={2} value={d.notes} maxLength={500} onChange={e => set('notes', e.target.value)} placeholder="Behind the eyes, took ibuprofen" /></label>
      {error && <p className="hp-error hp-span" role="alert">{error}</p>}
      <div className="hp-span hp-form-actions"><button type="submit" className="dashboard-chat-cta" disabled={busy}>{busy ? 'Saving…' : entry ? 'Save' : 'Log it'} <span>↗</span></button></div>
    </form>
  </Modal>;
}
