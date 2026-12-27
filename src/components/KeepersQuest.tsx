import { useCallback, useEffect, useState } from 'react';
import { AthenaAvatar } from './AthenaAvatar';
import { KidCamera } from './KidCamera';
import { keepersApi, kidSound, photoForProof, type KeepersItem, type KeepersReport, type KeepersState } from '../api/kid';
import './kid.css';

/**
 * The Ready Keepers (owner, 2026-12-27): a kid counts their share of the
 * family's supplies, one card each. The family's list updates as soon as they
 * send it. Athena's lines come from the server, authored and picked by code.
 */
const said = (e: unknown) => (e instanceof Error && e.message ? e.message : "That didn't save. Try again.");
const answered = (i: KeepersItem) => !i.report ? '' : i.report.level ? i.words![i.report.level] : `${i.report.amount}${i.report.working != null ? ` (${i.report.working} work)` : ''}`;

function Counter({ label, value, max, onChange }: { label: string; value: number | null; max: number; onChange: (n: number) => void }) {
  const set = (n: number) => onChange(Math.max(0, Math.min(max, n)));
  return <div className="keep-counter" role="group" aria-label={label}>
    <button type="button" onClick={() => set((value ?? 1) - 1)} disabled={value === 0} aria-label="One less">−</button>
    <input inputMode="numeric" value={value ?? ''} placeholder="?" aria-label={label} onChange={e => set(Number(e.target.value.replace(/\D/g, '').slice(0, 3)) || 0)} />
    <button type="button" onClick={() => set((value ?? 0) + 1)} disabled={value != null && value >= max} aria-label="One more">+</button>
  </div>;
}

function ItemCard({ item, busy, onSend }: { item: KeepersItem; busy: boolean; onSend: (r: KeepersReport, photo: File | null) => void }) {
  const [amount, setAmount] = useState(item.report?.amount ?? 0);
  // Blank until they answer, so skipping it can't report every flashlight dead.
  const [working, setWorking] = useState<number | null>(item.report?.working ?? null);
  const waiting = !!item.working && amount > 0 && working == null;
  const [photo, setPhoto] = useState<File | null>(null);
  const setCount = (n: number) => { setAmount(n); setWorking(w => (w == null ? null : Math.min(w, n))); };
  return <section className="taste-card">
    <p className="keep-emoji" aria-hidden>{item.emoji}</p>
    <h3>{item.ask}</h3>
    <p className="taste-note">{item.tip}</p>
    <KidCamera className="kid-btn" disabled={busy} onPhoto={setPhoto}>{photo ? '📸 Got it! Take another?' : '📸 Add a photo'}</KidCamera>
    {item.kind === 'level' ? <div className="taste-other">{(['good', 'low', 'out'] as const).map(l => <button key={l} type="button" className="kid-btn kid-btn-primary" disabled={busy} onClick={() => onSend({ level: l }, photo)}>{item.words![l]}</button>)}</div>
      : <>
        <Counter label={item.ask} value={amount} max={999} onChange={setCount} />
        {item.working && amount > 0 && <><p className="keep-ask">{item.working}</p><Counter label={item.working} value={working} max={amount} onChange={setWorking} /></>}
        <button type="button" className="kid-btn kid-btn-primary" disabled={busy || waiting} onClick={() => onSend({ amount, ...(item.working ? { working: working ?? 0 } : {}) }, photo)}>{busy ? 'Sending…' : amount === 0 ? 'We have none' : '✔ That’s my count'}</button>
      </>}
  </section>;
}

export function KeepersQuest({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<KeepersState | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const load = useCallback(() => keepersApi.state()
    .then(r => { setState(r.readiness); setNote(''); }, () => setNote("Athena can't reach the list right now. Try again in a minute."))
    .finally(() => setLoaded(true)), []);
  useEffect(() => { void load(); }, [load]);

  const current = state?.items.find(i => (picked ? i.key === picked : !i.report));
  const send = async (item: KeepersItem, report: KeepersReport, photo: File | null) => {
    setBusy(true); setNote('');
    try {
      const wasDone = state?.finished;
      const r = await keepersApi.report(item.key, { ...report, ...(photo ? await photoForProof(photo) : {}) });
      setState(r.readiness);
      setPicked(null);
      if (r.readiness.finished && !wasDone) kidSound.chime();
    } catch (e) { setNote(said(e)); } finally { setBusy(false); }
  };

  return <div className="taste" role="dialog" aria-label="The Ready Keepers">
    <header className="taste-head"><span aria-hidden>🔦</span><h2>The Ready Keepers</h2><button type="button" className="kid-btn" onClick={onClose} aria-label="Close">✕</button></header>
    {state && !state.locked && <div className="taste-progress" aria-label={`${state.done} of ${state.total} counted`}><div className="taste-bar"><i style={{ width: `${(state.done / state.total) * 100}%` }} /></div><b>{state.done} / {state.total}</b></div>}
    {state?.say && <div className="taste-athena" aria-live="polite"><AthenaAvatar className="taste-face" /><p className="taste-bubble">{state.say.join(' ')}</p></div>}
    {!loaded && <p className="taste-note">Loading your list…</p>}
    {loaded && !state && !note && <p className="taste-note">There’s no Ready Keepers mission going right now.</p>}
    {state?.locked && state.opensAt && <p className="taste-note">It opens {new Date(state.opensAt).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}.</p>}
    {state?.live && current && <ItemCard key={current.key} item={current} busy={busy} onSend={(r, p) => void send(current, r, p)} />}
    {state?.finished && !picked && <section className="taste-card taste-done"><p className="taste-trophy" aria-hidden>🏅</p><h3>All counted!</h3><p>Your family’s list has your numbers on it.</p></section>}
    {note && <p className="taste-note taste-warn" role="alert">{note} {!state && <button type="button" className="kid-btn" onClick={() => void load()}>Try again</button>}</p>}
    {state && state.done > 0 && <section className="taste-answers"><ul>{state.items.filter(i => i.report).map(i => <li key={i.key}>
      <button type="button" disabled={!state.live || busy} onClick={() => setPicked(i.key)}><span>{i.emoji} {i.name}</span><em>{answered(i)}</em></button></li>)}</ul></section>}
  </div>;
}
