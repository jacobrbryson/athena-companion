import { useCallback, useEffect, useRef, useState } from 'react';
import { localDay } from '../api/healthPlan';
import { symptomsApi, type SymptomEntry, type SymptomHistory } from '../api/symptoms';
import { Icon, shortDate } from './HealthPage';
import { SEVERITY, SymptomForm, clockNow } from './SymptomForm';
import { agoWords, daysBetween, quickKinds } from './symptomMath';

/** The last year of entries; the Health page's card and the Symptoms page both read it. */
export function useSymptoms() {
  const [data, setData] = useState<SymptomHistory | null>(null);
  const [error, setError] = useState('');
  const asked = useRef(0);
  const load = useCallback(() => {
    const mine = ++asked.current;
    symptomsApi.list().then(d => { if (mine === asked.current) { setData(d); setError(''); } })
      .catch(e => { if (mine === asked.current) setError((e as Error).message || 'Your symptoms couldn’t load.'); });
  }, []);
  useEffect(load, [load]);
  return { data, error, load };
}

export const severityWords = (n: number | null) => (n ? `${SEVERITY[n - 1]} (${n} of 5)` : 'Not rated');
export function Level({ value }: { value: number | null }) {
  return <span className={`sym-level${value ? ` sym-l${value}` : ''}`} role="img" aria-label={severityWords(value)} title={severityWords(value)}>{value ?? '–'}</span>;
}
const clock = (t: string | null) => (t ? new Date(`2000-01-01T${t}`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '');

/** "Day 3 · since Dec 10, 2:00 PM". */
export function goingWords(e: SymptomEntry, today: string) {
  const n = daysBetween(e.started_on, today);
  const at = clock(e.started_time);
  return n <= 0 ? (at ? `Since ${at} today` : 'Since today') : `Day ${n + 1} · since ${shortDate(e.started_on)}${at ? `, ${at}` : ''}`;
}
/** "2:00 PM – 5:30 PM", "to Dec 4", or nothing for one day with no times. */
export function spanWords(e: SymptomEntry) {
  const from = clock(e.started_time), to = clock(e.ended_time);
  if (e.ongoing) return from ? `from ${from}, still going` : 'still going';
  if (e.ended_on !== e.started_on) return `${from ? `${from} ` : ''}to ${shortDate(e.ended_on!)}${to ? `, ${to}` : ''}`;
  return from && to ? `${from} – ${to}` : from ? `from ${from}` : to ? `until ${to}` : '';
}

/** What's still going, each with the one tap that ends it now. */
export function StillGoing({ entries, today, onEdit, onEnded }: { entries: SymptomEntry[]; today: string; onEdit: (e: SymptomEntry) => void; onEnded: (e: SymptomEntry) => void }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const end = async (e: SymptomEntry) => {
    setBusy(e.uuid); setError('');
    try { onEnded((await symptomsApi.update(e.uuid, { ended_on: localDay(), ended_time: clockNow() })).entry); }
    catch (err) { setError((err as Error).message || 'Couldn’t save that.'); } finally { setBusy(''); }
  };
  return <><ul className="sym-going-list">{entries.map(e => <li key={e.uuid}>
    <button type="button" className="sym-row" onClick={() => onEdit(e)} aria-label={`Edit ${e.name}`}><Level value={e.severity} /><span><strong>{e.name}</strong><small>{goingWords(e, today)}</small></span></button>
    <button type="button" className="sym-over" disabled={!!busy} aria-label={`${e.name}: it’s over`} onClick={() => void end(e)}>{busy === e.uuid ? 'Saving…' : 'It’s over'}</button>
  </li>)}</ul>{error && <p className="hp-error" role="alert">{error}</p>}</>;
}

export function QuickLog({ data, onPick }: { data: SymptomHistory; onPick: (kind?: string) => void }) {
  return <div className="sym-quick">
    {quickKinds(data.entries, data.kinds).map(k => <button key={k.kind} type="button" onClick={() => onPick(k.kind)}><Icon name="plus" />{k.name}</button>)}
    <button type="button" className="sym-quick-more" onClick={() => onPick()}>Something else</button>
  </div>;
}

/** The Health page's card: what's going on now, the quick buttons, and the way to the history. */
export function SymptomsCard({ onHistory }: { onHistory: () => void }) {
  const { data, error, load } = useSymptoms();
  const [form, setForm] = useState<null | { entry: SymptomEntry | null; kind?: string }>(null);
  const close = useCallback(() => setForm(null), []);
  const going = data?.entries.filter(e => e.ongoing) ?? [];
  const last = data?.entries.find(e => !e.ongoing);
  return <section className="hp-panel hp-symptoms">
    <header><h2>Symptoms</h2><button type="button" className="hp-link" onClick={onHistory}>History <Icon name="arrowRight" /></button></header>
    {error && <p className="hp-empty">{error} <button type="button" className="hp-link" onClick={load}>Retry</button></p>}
    {!data && !error && <p className="hp-empty">Loading…</p>}
    {data && <>
      {going.length ? <StillGoing entries={going} today={data.today} onEdit={entry => setForm({ entry })} onEnded={load} />
        : <p className="hp-empty">{last ? `Nothing going on. Last: ${last.name.toLowerCase()}, ${agoWords(last.ended_on!, data.today)}.` : 'Nothing logged yet. Only you can see what you log here.'}</p>}
      <QuickLog data={data} onPick={kind => setForm({ entry: null, kind })} />
    </>}
    {form && data && <SymptomForm {...form} kinds={data.kinds} onClose={close} onSaved={() => { setForm(null); load(); }} />}
  </section>;
}
