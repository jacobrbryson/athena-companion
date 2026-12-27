import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { actionsApi } from '../api/companion';
import { readinessApi, type ReadyAnswer, type ReadyBoard, type ReadyItem, type ReadyLevel, type ReadyMedicine, type ReadyTone } from '../api/readiness';
import { DASHBOARD_REFRESH_EVENT } from '../athena/useChat';
import { Drawer } from './Drawer';
import './readiness.css';

/**
 * The readiness board (owner, 2026-12-26/27): what we'd be short of if the
 * power went out tonight. A slim strip on Home, the whole board in House mode.
 * Every color comes with a word, so nothing rests on telling yellow from orange.
 */
const WORD: Record<ReadyTone, string> = { orange: 'Needs attention', yellow: 'Do soon', gray: 'Check it', green: 'Ready' };
const MARK: Record<ReadyTone, string> = { orange: '!', yellow: '–', gray: '?', green: '✓' };
const LEVELS: ReadyLevel[] = ['good', 'low', 'out'];
const said = (e: unknown) => (e instanceof Error && e.message ? e.message : 'That didn’t save. Try again.');
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function useReadiness(enabled = true) {
  const [data, setData] = useState<ReadyBoard | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => readinessApi.board().then(d => { setData(d); setError(''); }, e => setError(said(e))), []);
  useEffect(() => {
    if (!enabled) return;
    void load();
    const seen = () => { if (!document.hidden) void load(); };
    window.addEventListener(DASHBOARD_REFRESH_EVENT, load);
    document.addEventListener('visibilitychange', seen);
    return () => { window.removeEventListener(DASHBOARD_REFRESH_EVENT, load); document.removeEventListener('visibilitychange', seen); };
  }, [enabled, load]);
  return { data, error, load, setData };
}
type Store = ReturnType<typeof useReadiness>;

/** Home's one line under the tiles. Says nothing at all when the board can't be read. */
export function ReadinessStrip({ store }: { store: Store }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const b = store.data;
  if (!b) return null;
  const worst = b.items.filter(i => i.tone !== 'green').slice(0, 2);
  const head = b.tone === 'green' ? `Ready · all ${b.items.length} checked` : b.attention ? `Readiness: ${b.attention} need${b.attention === 1 ? 's' : ''} attention` : `Readiness: ${b.unchecked} to check`;
  return <>
    <button type="button" className={`rdy-strip rdy-${b.tone}`} onClick={() => setOpen(true)}>
      <i className="rdy-mark" aria-hidden="true">{MARK[b.tone]}</i><strong>{head}</strong>
      {worst.length > 0 && <span>{worst.map(i => `${i.name}: ${i.reason}`).join(' · ')}</span>}
    </button>
    {open && createPortal(<Drawer eyebrow="If the power went out tonight" title="Readiness" onClose={close} wide><ReadinessBoard store={store} /></Drawer>, document.body)}
  </>;
}

export function ReadinessPanel({ store }: { store: Store }) {
  return <section className="hp-panel rdy-panel">
    <header><h2>Readiness</h2><span>If the power went out tonight</span></header>
    <ReadinessBoard store={store} />
  </section>;
}

function ReadinessBoard({ store }: { store: Store }) {
  const { data, error, load, setData } = store;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  // Check everything: the items in the order they stood when it started.
  const [walk, setWalk] = useState<string[] | null>(null);
  const [adding, setAdding] = useState('');
  const run = async (fn: () => Promise<ReadyBoard>) => {
    setBusy(true); setProblem('');
    try { setData(await fn()); return true; } catch (e) { setProblem(said(e)); return false; } finally { setBusy(false); }
  };
  if (!data) return <p className="rdy-empty">{error ? <>{error} <button type="button" className="rdy-link" onClick={() => void load()}>Retry</button></> : 'Loading…'}</p>;
  const walking = walk ? data.items.find(i => i.key === walk[0]) : null;
  const next = () => setWalk(w => (w && w.length > 1 ? w.slice(1) : null));
  const row = (i: ReadyItem, inWalk = false) => <ItemRow key={`${inWalk ? 'walk:' : ''}${i.key}:${i.checkedAt}`} item={i} medicines={data.medicines} busy={busy} run={run} open={inWalk} onDone={inWalk ? next : undefined} />;

  if (walk && walking) return <div className="rdy">
    <p className="rdy-note">Checking everything · {walk.length} to go</p>
    {problem && <p className="rdy-error" role="alert">{problem}</p>}
    <ul className="rdy-list">{row(walking, true)}</ul>
    <div className="rdy-actions"><button type="button" onClick={next}>Skip</button><button type="button" onClick={() => setWalk(null)}>Stop</button></div>
  </div>;
  return <div className="rdy">
    {problem && <p className="rdy-error" role="alert">{problem}</p>}
    <div className="rdy-actions"><button type="button" className="rdy-primary" onClick={() => setWalk(data.items.map(i => i.key))}>Check everything</button></div>
    <ul className="rdy-list">{data.items.map(i => row(i))}</ul>
    <form className="rdy-actions" onSubmit={async e => { e.preventDefault(); if (await run(() => readinessApi.add(adding))) setAdding(''); }}>
      <input value={adding} maxLength={80} placeholder="Add your own, such as pet food" aria-label="Add your own item" onChange={e => setAdding(e.target.value)} />
      <button type="submit" disabled={busy || adding.trim().length < 2}>Add</button>
    </form>
    {data.hidden.length > 0 && <p className="rdy-note">Hidden: {data.hidden.map(h => <button key={h.key} type="button" className="rdy-link" disabled={busy} onClick={() => void run(() => readinessApi.settings(h.key, { hidden: false }))}>{h.name} (show)</button>)}</p>}
  </div>;
}

function ItemRow({ item: i, medicines, busy, run, open: startOpen, onDone }: {
  item: ReadyItem; medicines: ReadyMedicine[]; busy: boolean; run: (fn: () => Promise<ReadyBoard>) => Promise<boolean>; open: boolean; onDone?: () => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const [note, setNote] = useState(i.note || '');
  const [amount, setAmount] = useState(i.amount == null ? '' : String(i.amount));
  const [working, setWorking] = useState(i.working == null ? '' : String(i.working));
  const [goal, setGoal] = useState(i.target == null ? '' : String(i.target));
  const [grocery, setGrocery] = useState('');
  const answer = async (a: ReadyAnswer) => {
    if (await run(() => readinessApi.check(i.key, { ...a, ...(i.takesNote ? { note } : {}) })) && onDone) onDone();
  };
  const restock = async () => {
    setGrocery('Adding…');
    try { await actionsApi.perform('add_grocery_item', { item: i.name }); setGrocery('On the grocery list'); } catch (e) { setGrocery(said(e)); }
  };
  const short = i.tone === 'orange' || i.tone === 'yellow';
  return <li className={`rdy-item rdy-${i.tone}`}>
    <button type="button" className="rdy-head" aria-expanded={open} onClick={() => setOpen(o => !o)}>
      <i className="rdy-mark" aria-hidden="true">{MARK[i.tone]}</i>
      <span><strong>{i.name}</strong><small>{i.reason}{i.checkedAt ? ` · ${when(i.checkedAt)}${i.by ? ` by ${i.by}` : ''}` : ''}{i.note ? ` · ${i.note}` : ''}</small></span>
      <em>{WORD[i.tone]}</em>
    </button>
    {open && <div className="rdy-edit">
      {i.kind === 'medicine' ? <Medicines list={medicines} busy={busy} run={run} />
        : i.kind === 'level' ? <div className="rdy-actions">{LEVELS.map(l => <button key={l} type="button" disabled={busy} aria-pressed={i.level === l} onClick={() => void answer({ level: l })}>{i.words![l]}</button>)}</div>
          : <form className="rdy-actions" onSubmit={e => { e.preventDefault(); void answer({ amount: Number(amount), ...(i.asksWorking && working !== '' ? { working: Number(working) } : {}) }); }}>
            <label>How many {i.unit![1]}<input inputMode="numeric" pattern="[0-9]{1,3}" required value={amount} onChange={e => setAmount(e.target.value)} /></label>
            {i.asksWorking && <label>That work<input inputMode="numeric" pattern="[0-9]{1,3}" value={working} onChange={e => setWorking(e.target.value)} /></label>}
            <button type="submit" className="rdy-primary" disabled={busy}>Save count</button>
          </form>}
      {i.takesNote && <label className="rdy-wide">Note, saved with your answer<input value={note} maxLength={200} onChange={e => setNote(e.target.value)} /></label>}
      <div className="rdy-actions">
        {i.kind !== 'medicine' && (i.level || i.amount != null) && <button type="button" disabled={busy} onClick={() => void answer({ same: true })}>Still the same</button>}
        {(i.group === 'supply' || i.key === 'batteries') && short && (grocery ? <span className="rdy-note" role="status">{grocery}</span> : <button type="button" onClick={() => void restock()}>Add to grocery list</button>)}
        {i.photo && <ItemPhoto itemKey={i.key} name={i.name} />}
      </div>
      {!onDone && <div className="rdy-actions rdy-quiet">
        {i.kind === 'count' && <form onSubmit={e => { e.preventDefault(); void run(() => readinessApi.settings(i.key, { target: Number(goal) })); }}>
          <label>Goal<input inputMode="numeric" pattern="[0-9]{1,3}" required value={goal} onChange={e => setGoal(e.target.value)} /></label><button type="submit" disabled={busy || goal === String(i.target)}>Set goal</button></form>}
        {i.group === 'own' ? <button type="button" className="rdy-link" disabled={busy} onClick={() => void run(() => readinessApi.remove(i.key))}>Remove</button>
          : <button type="button" className="rdy-link" disabled={busy} onClick={() => void run(() => readinessApi.settings(i.key, { hidden: true }))}>Doesn’t apply to us</button>}
      </div>}
    </div>}
  </li>;
}

function ItemPhoto({ itemKey, name }: { itemKey: string; name: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (url) return <img className="rdy-photo" src={url} alt={`${name}, as counted`} />;
  return <><button type="button" onClick={() => readinessApi.photo(itemKey).then(b => setUrl(URL.createObjectURL(b)), e => setError(said(e)))}>See the photo</button>{error && <span className="rdy-error">{error}</span>}</>;
}

const BLANK = { label: '', runsOutOn: '', expiresOn: '' };
function Medicines({ list, busy, run }: { list: ReadyMedicine[]; busy: boolean; run: (fn: () => Promise<ReadyBoard>) => Promise<boolean> }) {
  const [editing, setEditing] = useState<string | undefined>();
  const [d, setD] = useState(BLANK);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => readinessApi.saveMedicine({ uuid: editing, label: d.label, runsOutOn: d.runsOutOn || null, expiresOn: d.expiresOn || null }))) { setD(BLANK); setEditing(undefined); }
  };
  const day = (v: string) => new Date(`${v}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return <>
    {list.length > 0 && <ul className="rdy-meds">{list.map(m => <li key={m.uuid}>
      <span><strong>{m.label}</strong><small>{[m.runsOutOn && `Runs out ${day(m.runsOutOn)}`, m.expiresOn && `Expires ${day(m.expiresOn)}`].filter(Boolean).join(' · ')}</small></span>
      <button type="button" className="rdy-link" onClick={() => { setEditing(m.uuid); setD({ label: m.label, runsOutOn: m.runsOutOn || '', expiresOn: m.expiresOn || '' }); }}>Edit</button>
      <button type="button" className="rdy-link" disabled={busy} onClick={() => void run(() => readinessApi.removeMedicine(m.uuid))}>Remove</button>
    </li>)}</ul>}
    <form className="rdy-actions" onSubmit={save}>
      <label>Label<input required maxLength={80} value={d.label} placeholder="Children’s fever medicine" onChange={e => setD({ ...d, label: e.target.value })} /></label>
      <label>Runs out<input type="date" value={d.runsOutOn} onChange={e => setD({ ...d, runsOutOn: e.target.value })} /></label>
      <label>Expires<input type="date" value={d.expiresOn} onChange={e => setD({ ...d, expiresOn: e.target.value })} /></label>
      <button type="submit" className="rdy-primary" disabled={busy}>{editing ? 'Save' : 'Add medicine'}</button>
    </form>
  </>;
}
