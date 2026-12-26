import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { localDay } from '../api/healthPlan';
import { bloodPressureApi, pressureWeekApi, type BpDraft, type BpReading, type BpSaved, type BpSlot, type BpWeek, type BpWeekState } from '../api/healthRecords';
import { androidCall, isAndroidCompanion } from '../native/android';
import { Icon, Modal, noon, Ring } from './HealthPage';
import { BP_CATEGORY, clock12, doctorText, nextWords, weekDays } from './healthRecordMath';

/**
 * "Measure for a week" (2026-12-25): the seven days on the Blood Pressure
 * page, picking its two times, and the guide a reminder opens. The guide
 * works without a week too. Everything it saves is an ordinary sitting.
 */

const REST_SECONDS = 5 * 60, GAP_SECONDS = 60;
const pair = (r: { systolic: number | null; diastolic: number | null }) => `${r.systolic}/${r.diastolic}`;
const dayName = (date: string, weekday: 'short' | 'long' = 'short') => noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', weekday });
const dayDate = (date: string) => noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric' });

/** `state` stays null until it loads, and on a server that doesn't have it yet. */
export function useBpWeek() {
  const [state, setState] = useState<BpWeekState | null>(null);
  const load = useCallback(() => { pressureWeekApi.get().then(setState).catch(() => undefined); }, []);
  useEffect(() => {
    load();
    // Back from the lock screen a session may have opened or passed.
    const seen = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [load]);
  return { state, setState, load };
}

const SAYS = { done: 'done', missed: 'missed', due: 'ready now', upcoming: 'to come' };
function Mark({ slot }: { slot: BpSlot }) {
  const says = `${dayName(slot.date, 'long')} ${slot.part}: ${slot.status === 'done' ? pair(slot) : SAYS[slot.status]}`;
  return <i className={`bpw-mark bpw-${slot.status}`} role="img" aria-label={says} title={says}>{slot.status === 'done' ? <Icon name="check" /> : slot.status === 'missed' ? <Icon name="minus" /> : null}</i>;
}

function WeekGrid({ week }: { week: BpWeek }) {
  const row = (part: BpSlot['part']) => week.slots.filter(s => s.part === part).map(s => <Mark key={s.date} slot={s} />);
  return <div className="bpw-grid">
    <span />{weekDays(week).map(d => <small key={d} className={d === week.today ? 'on' : ''}>{dayName(d)}</small>)}
    <span title="Morning"><Icon name="sun" /></span>{row('morning')}
    <span title="Evening"><Icon name="moon" /></span>{row('evening')}
  </div>;
}

export function PressureWeek({ week, reminders, onMeasure, onTimes, onChanged }: { week: BpWeek; reminders: boolean; onMeasure: () => void; onTimes: () => void; onChanged: () => void }) {
  const [ending, setEnding] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const closeSheet = useCallback(() => setSheet(false), []);
  const end = async () => {
    setBusy(true); setError('');
    try { await pressureWeekApi.end(); onChanged(); } catch (e) { setError((e as Error).message || 'Couldn’t end it.'); } finally { setBusy(false); setEnding(false); }
  };
  const problem = error && <p className="hp-error" role="alert">{error}</p>;
  if (week.finished) {
    const { overall, morning, evening, week: verdict } = week.report!;
    return <section className="hp-panel">
      <header><h2><Icon name="check" className="nut-cyan" /> Your week is done</h2><span>{week.done} of 14</span></header>
      {overall ? <>
        <div className="hr-head"><p><strong>{pair(overall)}</strong><small>mm Hg</small></p>
          <span>{verdict.category ? `Week’s average · ${BP_CATEGORY[verdict.category]}` : `From ${verdict.days === 1 ? 'one day' : `${verdict.days} days`}. An average you can rely on needs ${verdict.needed}.`}</span></div>
        {morning && evening && <div className="hr-compare bpw-halves"><div><small>Mornings</small><strong>{pair(morning)}</strong></div><div><small>Evenings</small><strong>{pair(evening)}</strong></div></div>}
      </> : <p className="hp-empty">Nothing was measured this week. You can start another any time.</p>}
      <div className="sym-quick hr-after">
        {overall && <button type="button" onClick={() => setSheet(true)}><Icon name="list" />Show my doctor</button>}
        <button type="button" onClick={onTimes}><Icon name="calendar" />Another week</button>
        <button type="button" disabled={busy} onClick={() => void end()}><Icon name="check" />Put away</button></div>
      {problem}
      {sheet && <DoctorSheet week={week} onClose={closeSheet} />}
    </section>;
  }
  return <section className="hp-panel bpw">
    <header><h2><Icon name="calendar" className="nut-cyan" /> Your week</h2><span>{week.day < 1 ? `Starts ${dayName(week.starts_on, 'long')}` : `Day ${week.day} of 7`}</span></header>
    <WeekGrid week={week} />
    <div className="bpw-next"><p><small>Next</small>{nextWords(week)}</p>
      <button type="button" className="dashboard-chat-cta" onClick={onMeasure}>Measure now <span>↗</span></button></div>
    {!reminders && <p className="hp-empty">Reminders can’t reach your phone yet. Turn on phone notifications in Athena’s settings.</p>}
    {problem}
    <div className="bpw-foot">{ending ? <><span>End this week? Your readings stay.</span><button type="button" className="hp-link" disabled={busy} onClick={() => void end()}>End it</button><button type="button" className="hp-link" onClick={() => setEnding(false)}>Keep going</button></>
      : <><button type="button" className="hp-link" onClick={onTimes}>Change times</button><button type="button" className="hp-link" onClick={() => setEnding(true)}>End early</button></>}</div>
  </section>;
}

/** Pick the two times. The same dialog changes them later. */
export function WeekSetup({ state, onClose, onSaved }: { state: BpWeekState; onClose: () => void; onSaved: (s: BpWeekState) => void }) {
  const running = !!state.week && !state.week.finished;
  const [morning, setMorning] = useState(state.week?.morning ?? '07:30');
  const [evening, setEvening] = useState(state.week?.evening ?? '20:30');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { onSaved(await pressureWeekApi.start(morning, evening)); onClose(); }
    catch (err) { setError((err as Error).message || 'Couldn’t save that.'); setBusy(false); }
  };
  return <Modal eyebrow="BLOOD PRESSURE" title={running ? 'Change times' : 'Measure for a week'} onClose={onClose}>
    <form className="hp-form bpw-setup" onSubmit={save}>
      {!running && <p className="hp-span">Two readings, morning and evening, for 7 days. That gives an average you and your doctor can rely on. I’ll remind you each time and walk you through it.</p>}
      <label><span><Icon name="sun" /> Morning</span><input type="time" required value={morning} onChange={e => setMorning(e.target.value)} /></label>
      <label><span><Icon name="moon" /> Evening</span><input type="time" required value={evening} onChange={e => setEvening(e.target.value)} /></label>
      {!state.reminders && <p className="hp-span hp-empty">Reminders can’t reach your phone yet. Turn on phone notifications in Athena’s settings.</p>}
      {!running && <p className="hp-span hp-empty">Miss one? Carry on, it won’t start over. Reminders stop after the week.</p>}
      {error && <p className="hp-error hp-span" role="alert">{error}</p>}
      <div className="hp-span hp-form-actions"><button type="submit" className="dashboard-chat-cta" disabled={busy}>{busy ? 'Saving…' : running ? 'Save' : 'Start my week'} <span>↗</span></button></div>
    </form>
  </Modal>;
}

function DoctorSheet({ week, onClose }: { week: BpWeek; onClose: () => void }) {
  const [copied, setCopied] = useState('');
  const { overall, morning, evening } = week.report!;
  const copy = () => navigator.clipboard.writeText(doctorText(week)).then(() => setCopied('Copied'), () => setCopied('Couldn’t copy'));
  const slot = (date: string, part: BpSlot['part']) => { const s = week.slots.find(x => x.date === date && x.part === part); return s?.systolic ? pair(s) : '–'; };
  const line = (name: string, a: typeof overall) => a && <div><small>{name}</small><strong>{pair(a)}</strong></div>;
  return <Modal eyebrow={`HOME READINGS · ${dayDate(week.starts_on)} – ${dayDate(week.ends_on)}`.toUpperCase()} title="Blood pressure" onClose={onClose}>
    <div className="hr-compare bpw-sum">{line('Average', overall)}{line('Mornings', morning)}{line('Evenings', evening)}</div>
    <table className="bpw-table"><thead><tr><th>Day</th><th>Morning</th><th>Evening</th></tr></thead>
      <tbody>{weekDays(week).map(d => <tr key={d}><th>{dayName(d)} <small>{dayDate(d)}</small></th><td>{slot(d, 'morning')}</td><td>{slot(d, 'evening')}</td></tr>)}</tbody></table>
    <p className="hp-empty">mm Hg. Each number is the average of the readings taken at that time.</p>
    <div className="hp-form-actions"><span role="status" className="hp-sub">{copied}</span><button type="button" className="dashboard-chat-cta" onClick={() => void copy()}>Copy <span>↗</span></button></div>
  </Modal>;
}

// ---------------------------------------------------------------------------
// The guide
// ---------------------------------------------------------------------------

type Step = 'ready' | 'rest' | 'first' | 'gap' | 'second' | 'done';

/** Two soft notes, so eyes can stay closed. Made on a tap, which is when a page may start sound. */
function useChime() {
  const audio = useRef<AudioContext | null>(null);
  useEffect(() => () => { void audio.current?.close().catch(() => undefined); }, []);
  const arm = useCallback(() => { try { audio.current ??= new AudioContext(); void audio.current.resume(); } catch { /* silent then */ } }, []);
  const ring = useCallback(() => {
    try { navigator.vibrate?.(200); } catch { /* not on this device */ }
    const a = audio.current;
    if (!a) return;
    [523, 784].forEach((hz, i) => {
      const tone = a.createOscillator(), level = a.createGain(), at = a.currentTime + i * 0.28;
      tone.frequency.value = hz;
      level.gain.setValueAtTime(0, at); level.gain.linearRampToValueAtTime(0.18, at + 0.03); level.gain.exponentialRampToValueAtTime(0.001, at + 0.9);
      tone.connect(level).connect(a.destination); tone.start(at); tone.stop(at + 1);
    });
  }, []);
  return { arm, ring };
}

/** Keeps the screen on while `on`: through the app on the phone, the browser's own way elsewhere. */
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on) return;
    if (isAndroidCompanion()) {
      void androidCall('keepAwake', { on: true }).catch(() => undefined);
      return () => { void androidCall('keepAwake', { on: false }).catch(() => undefined); };
    }
    const lock = navigator.wakeLock?.request('screen').catch(() => null);
    return () => { void lock?.then(l => l?.release()).catch(() => undefined); };
  }, [on]);
}

/** Counts down by the clock, so a locked screen doesn't stretch it. */
function Countdown({ seconds, children, onDone }: { seconds: number; children: string; onDone: () => void }) {
  const [until] = useState(() => Date.now() + seconds * 1000);
  const [left, setLeft] = useState(seconds);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    let over = false;
    const tick = () => {
      const now = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(now);
      if (!now && !over) { over = true; done.current(); }
    };
    const timer = window.setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [until]);
  return <div className="bpw-timer" role="timer" aria-label={`${left} seconds left`}><Ring value={left} max={seconds} color="#3987e5" size={190} stroke={10}><strong>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</strong><small>{children}</small></Ring></div>;
}

function ReadingForm({ button, busy, error, onSave }: { button: string; busy: boolean; error: string; onSave: (r: BpReading) => void }) {
  const [r, setR] = useState({ systolic: '', diastolic: '', pulse: '' });
  const field = (key: keyof typeof r, name: string, required: boolean) => <label>{name}<input inputMode="numeric" pattern="[0-9]*" required={required} autoFocus={key === 'systolic'} maxLength={3} value={r[key]} onChange={e => setR({ ...r, [key]: e.target.value })} /></label>;
  return <form className="hp-form bpw-reading" onSubmit={e => { e.preventDefault(); onSave({ systolic: Number(r.systolic), diastolic: Number(r.diastolic), pulse: r.pulse ? Number(r.pulse) : null }); }}>
    {field('systolic', 'Top number', true)}{field('diastolic', 'Bottom number', true)}{field('pulse', 'Pulse (optional)', false)}
    {error && <p className="hp-error hp-span" role="alert">{error}</p>}
    <button type="submit" className="dashboard-chat-cta hp-span" disabled={busy}>{busy ? 'Saving…' : button}</button>
  </form>;
}

const TITLES: Record<Step, string> = { ready: 'Get ready', rest: 'Rest', first: 'First reading', gap: 'One minute', second: 'Second reading', done: 'Saved' };
const TIPS: [string, string][] = [
  ['user', 'Sit with your back supported and feet flat.'],
  ['heart', 'Cuff on a bare arm, resting at heart height.'],
  ['clock', 'No coffee, exercise or nicotine in the last 30 minutes.'],
];

/** Rest, read, wait, read. The first reading is saved right away, so nothing is lost if it's closed there. */
export function BpGuide({ week, onClose, onSaved }: { week: BpWeek | null; onClose: () => void; onSaved: () => void }) {
  const [step, setStep] = useState<Step>('ready');
  const [first, setFirst] = useState<BpDraft | null>(null);
  const [saved, setSaved] = useState<BpSaved | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { arm, ring } = useChime();
  useAwake(step !== 'done');
  const save = async (r: BpReading) => {
    setBusy(true); setError('');
    try {
      if (!saved || !first) {
        const draft: BpDraft = { taken_on: localDay(), taken_time: new Date().toTimeString().slice(0, 5), arm: null, notes: null, readings: [r] };
        setSaved(await bloodPressureApi.add(draft));
        setFirst(draft); setStep('gap');
      } else {
        setSaved(await bloodPressureApi.update(saved.sitting.uuid, { ...first, readings: [...first.readings, r] }));
        setStep('done');
      }
      onSaved();
    } catch (e) { setError((e as Error).message || 'Couldn’t save that.'); } finally { setBusy(false); }
  };
  const warning = saved?.warning && <div className="hr-warning" role="alert"><Icon name="heart" /><p>{saved.warning}</p></div>;
  const steps: Step[] = ['ready', 'rest', 'first', 'gap', 'second'];
  return <Modal eyebrow="BLOOD PRESSURE" title={TITLES[step]} onClose={onClose} steady>
    <div className="bpw-guide">
      {step !== 'done' && <ol className="bpw-steps" aria-label={`Step ${steps.indexOf(step) + 1} of 5`}>{steps.map((s, i) => <li key={s} className={i <= steps.indexOf(step) ? 'on' : ''} />)}</ol>}
      {step === 'ready' && <>
        <ul className="bpw-tips">{TIPS.map(([icon, text]) => <li key={icon}><Icon name={icon} />{text}</li>)}</ul>
        <button type="button" className="dashboard-chat-cta" onClick={() => { arm(); setStep('rest'); }}>Start 5-minute rest</button>
        <button type="button" className="hp-link" onClick={() => { arm(); setStep('first'); }}>I’ve already rested</button>
      </>}
      {step === 'rest' && <>
        <Countdown seconds={REST_SECONDS} onDone={() => { ring(); setStep('first'); }}>sit quietly</Countdown>
        <p>No talking or scrolling. I’ll chime when it’s time.</p>
        <button type="button" className="hp-link" onClick={() => setStep('first')}>Skip</button>
      </>}
      {step === 'first' && <><p>Start your cuff, then enter what it shows.</p><ReadingForm key="first" button="Save" busy={busy} error={error} onSave={r => void save(r)} /></>}
      {step === 'gap' && <>
        {warning}
        <Countdown seconds={GAP_SECONDS} onDone={() => { ring(); setStep('second'); }}>stay still</Countdown>
        <p>First reading saved. Leave the cuff on.</p>
        <button type="button" className="hp-link" onClick={() => setStep('second')}>Skip</button>
      </>}
      {step === 'second' && <>{warning}<p>Start your cuff again, then enter what it shows.</p><ReadingForm key="second" button="Save" busy={busy} error={error} onSave={r => void save(r)} /></>}
      {step === 'done' && saved && <>
        {warning}
        <div className="bpw-result"><strong>{pair(saved.sitting)}</strong><small>average of {saved.sitting.readings.map(pair).join(' and ')}</small></div>
        {week && <p>{week.finished ? 'That was the last one. Your week is done.' : week.next ? `${week.done} of 14 done. Next: ${nextWords(week).replace(/^./, c => c.toLowerCase())}.` : ''}</p>}
        <button type="button" className="dashboard-chat-cta" onClick={onClose}>Done</button>
      </>}
    </div>
  </Modal>;
}
