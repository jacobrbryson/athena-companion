import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { actionsApi, type AthenaAction } from '../api/companion';
import { houseWatchApi, type CheckinStatus, type HeadsUpOverview, type HouseHome, type SafetyCheckin as Checkin, type StanceId, type StanceOverview } from '../api/houseWatch';
import { useAuth } from '../auth/AuthContext';
import { Icon } from './securityShared';
import './propertySecurity.css';
import './houseWatch.css';

/**
 * The security stance, heads-up alerts and the household check-in
 * (core_api services/securityStance, services/headsUp). Every change goes
 * through an approval card whose words come from the server.
 */
const CHANGED = 'athena-house-watch-changed';
const changed = () => window.dispatchEvent(new Event(CHANGED));
const when = (v: string) => new Date(v).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const said = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const NAME: Record<StanceId, string> = { home: 'Home', elevated: 'Elevated', locked_up: 'Locked Up', lock_down: 'LOCK DOWN' };

/** Read now, every minute, when the app comes back to the front, and after any change made here. */
function useFresh<T>(read: () => Promise<T>, enabled = true): { data: T | null; error: unknown; reload: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [n, setN] = useState(0);
  const reload = useCallback(() => setN(x => x + 1), []);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () => read().then(d => { if (live) { setData(d); setError(null); } }, e => { if (live) setError(e); });
    const seen = () => { if (document.visibilityState === 'visible') void load(); };
    void load();
    const timer = window.setInterval(seen, 60_000);
    window.addEventListener(CHANGED, load);
    document.addEventListener('visibilitychange', seen);
    return () => { live = false; window.clearInterval(timer); window.removeEventListener(CHANGED, load); document.removeEventListener('visibilitychange', seen); };
  }, [read, enabled, n]);
  return { data, error, reload };
}

/** Ask for a card, show it, approve it. */
function useApproval() {
  const [card, setCard] = useState<AthenaAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<void>, fallback: string) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(said(e, fallback)); } finally { setBusy(false); }
  };
  const ask = (propose: () => Promise<{ action: AthenaAction }>) => run(async () => setCard((await propose()).action), "That couldn't be set up. Try again in a moment.");
  const approve = () => run(async () => {
    try { await actionsApi.confirm(card!.uuid); } finally { setCard(null); changed(); }
  }, "That didn't go through. Nothing was changed.");
  const cancel = () => run(async () => { const c = card!; setCard(null); await actionsApi.decline(c.uuid); }, "I couldn't record that, but nothing was changed.");
  return { card, busy, error, ask, approve, cancel };
}

function Approval({ a }: { a: ReturnType<typeof useApproval> }) {
  if (!a.card) return a.error ? <p className="hsw-error" role="alert">{a.error}</p> : null;
  return <div className="hsw-approval" role="group" aria-label="Approve this change">
    <p>{a.card.summary}</p>
    <div className="hsw-actions">
      <button type="button" className="ps-btn ps-btn-primary" disabled={a.busy} onClick={() => void a.approve()}>{a.busy ? 'Working…' : 'Approve'}</button>
      <button type="button" className="ps-btn" disabled={a.busy} onClick={() => void a.cancel()}>Cancel</button>
    </div>
  </div>;
}

/** Top of Property → Security: what the house is set to, the four choices, and the heads-up switch. */
export function StancePanel({ enabled }: { enabled: boolean }) {
  const { signOut } = useAuth();
  const { data, error } = useFresh(houseWatchApi.stance, enabled);
  const [open, setOpen] = useState(false);
  const [until, setUntil] = useState('');
  const a = useApproval();
  if (!data) return error ? <p className="ps-alert" role="alert">The security stance is unavailable right now.</p> : null;
  const needsSignIn = data.options.some(o => o.needsSignIn && o.allowed);
  return <section className={`ps-card hsw hsw-${data.stance}`} aria-label="Security stance">
    <header>
      <span className="ps-tile-icon"><Icon name="shield" /></span>
      <div className="hsw-now">
        <strong>The house is set to {NAME[data.stance]}</strong>
        <small>{data.setAt ? `Since ${when(data.setAt)}${data.setBy ? `, by ${data.setBy}` : ''}` : 'The everyday setting'}{data.plannedEnd ? ` · planned until ${when(data.plannedEnd)}` : ''}</small>
      </div>
      <button type="button" className="ps-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Close' : 'Change stance'}</button>
    </header>
    {data.stance !== 'home' && <p className="hsw-note">{data.note} Pushes wait for your quiet hours to end, except I need help; the app shows everything right away.</p>}
    <Approval a={a} />
    {open && !a.card && <>
      <label className="hsw-until">Back around (optional) <input type="datetime-local" value={until} onChange={e => setUntil(e.target.value)} /><small>Athena asks then. It never lowers itself.</small></label>
      <ul className="hsw-options">{data.options.map(o => <StanceChoice key={o.id} option={o} data={data} busy={a.busy}
        onPick={() => void a.ask(() => houseWatchApi.proposeStance(o.id, until && o.id !== 'home' ? new Date(until).toISOString() : undefined))} />)}</ul>
      {needsSignIn && <p className="hsw-note">Leaving LOCK DOWN needs a fresh sign-in: sign out and back in, then lower it here within 10 minutes. <button type="button" className="hsw-link" onClick={() => void signOut()}>Sign out now</button></p>}
      {data.history.length > 0 && <details className="hsw-history"><summary>Recent changes</summary><ul>{data.history.map(h => <li key={h.at}>{when(h.at)}: {NAME[h.from]} to {NAME[h.to]}{h.by ? `, ${h.by}` : ''}{h.reason ? ` (${h.reason})` : ''}</li>)}</ul></details>}
    </>}
    <HeadsUpSwitch enabled={enabled} />
  </section>;
}

function StanceChoice({ option: o, data, busy, onPick }: { option: StanceOverview['options'][number]; data: StanceOverview; busy: boolean; onPick: () => void }) {
  const current = o.id === data.stance;
  return <li className={current ? 'is-current' : ''}>
    <strong>{o.name}</strong>
    <ul>{o.effects.map(e => <li key={e}>{e}</li>)}</ul>
    {current ? <span className="ps-state is-on">Now</span> : <button type="button" className="ps-btn" disabled={busy || !o.allowed} onClick={onPick}>Switch to {o.name}</button>}
    {!o.allowed && o.why && <small>{o.why}</small>}
  </li>;
}

function HeadsUpSwitch({ enabled }: { enabled: boolean }) {
  const { data } = useFresh(houseWatchApi.headsUp, enabled);
  const a = useApproval();
  if (!data) return null;
  return <div className="hsw-row">
    <div><strong>Heads-up alerts are {data.enabled ? 'on' : 'off'}</strong><small>One message when separate warnings add up, like an ice storm and low gas. Just for you; your other alerts stay as they are.</small>
      {data.notifications === false && <small className="hsw-warn">Phone notifications are off, so these only show in the app. Turn them on in the ⋯ menu, Initiative.</small>}</div>
    {!a.card && <button type="button" className="ps-btn" disabled={a.busy} onClick={() => void a.ask(() => houseWatchApi.proposeHeadsUp(!data.enabled))}>{data.enabled ? 'Turn off' : 'Turn on'}</button>}
    <Approval a={a} />
  </div>;
}

/** Home: the stance while it is above Home, an open heads-up, and at most one offer of each kind. */
export function HouseWatchHome({ onSecurity }: { onSecurity: () => void }) {
  const house = useFresh(houseWatchApi.home);
  const alerts = useFresh(houseWatchApi.headsUp);
  return <>
    {house.data?.stance && house.data.stance.id !== 'home' && <StanceChip stance={house.data.stance} onSecurity={onSecurity} />}
    {alerts.data?.situation && <HeadsUpBanner data={alerts.data} onSecurity={onSecurity} />}
    {house.data?.offer && <StanceOfferCard offer={house.data.offer} />}
    {alerts.data?.offer && <HeadsUpOfferCard text={alerts.data.offer.text} notifications={alerts.data.notifications} />}
  </>;
}

function StanceChip({ stance, onSecurity }: { stance: NonNullable<HouseHome['stance']>; onSecurity: () => void }) {
  const body = <><Icon name="shield" /><strong>{stance.name}</strong><span>{stance.id === 'lock_down' ? stance.note : stance.plannedEnd ? `Planned until ${when(stance.plannedEnd)}` : stance.since ? `Since ${when(stance.since)}` : ''}</span></>;
  return stance.canOpen
    ? <button type="button" className={`hsw-chip hsw-${stance.id}`} onClick={onSecurity} aria-label={`The house is on ${stance.name}. Open security.`}>{body}</button>
    : <div className={`hsw-chip hsw-${stance.id}`}>{body}</div>;
}

function StanceOfferCard({ offer }: { offer: NonNullable<HouseHome['offer']> }) {
  const a = useApproval();
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return <section className="hsw-card" aria-label="Security suggestion">
    <p>{offer.text}</p>
    {!a.card && <div className="hsw-actions">
      {offer.choices.map(c => <button key={c.stance} type="button" className="ps-btn" disabled={a.busy} onClick={() => void a.ask(() => houseWatchApi.proposeStance(c.stance))}>{c.label}</button>)}
      <button type="button" className="hsw-link" onClick={() => { setGone(true); houseWatchApi.stanceNotNow(offer.key).catch(() => setGone(false)); }}>Not now</button>
    </div>}
    <Approval a={a} />
  </section>;
}

function HeadsUpOfferCard({ text, notifications }: { text: string; notifications: boolean | null }) {
  const a = useApproval();
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return <section className="hsw-card" aria-label="Heads-up suggestion">
    <p>{text}</p>
    {notifications === false && <small>Phone notifications are off, so these would only show in the app. Turn them on in the ⋯ menu, Initiative.</small>}
    {!a.card && <div className="hsw-actions">
      <button type="button" className="ps-btn" disabled={a.busy} onClick={() => void a.ask(() => houseWatchApi.proposeHeadsUp(true))}>Turn on</button>
      <button type="button" className="hsw-link" onClick={() => { setGone(true); houseWatchApi.headsUpNotNow().catch(() => setGone(false)); }}>Not now</button>
    </div>}
    <Approval a={a} />
  </section>;
}

function HeadsUpBanner({ data, onSecurity }: { data: HeadsUpOverview; onSecurity: () => void }) {
  const navigate = useNavigate();
  const [s, setS] = useState(data.situation!);
  const [error, setError] = useState('');
  useEffect(() => { if (data.situation) setS(data.situation); }, [data]);
  const react = async (reaction: 'got_it' | 'not_useful' | 'mute') => {
    setError('');
    try { const next = await houseWatchApi.react(s.uuid, reaction); if (next.situation) setS(next.situation); } catch (e) { setError(said(e, "I couldn't save that.")); }
  };
  if (s.gotIt || s.muted) return <p className="hsw-chip hsw-quiet"><strong>Heads-up{s.muted ? ' (muted)' : ''}</strong><span>{s.reasons.join(' · ')}</span></p>;
  return <section className={`hsw-card hsw-level-${s.level}`} aria-label="Heads-up">
    <h2>{s.level === 'orange' ? 'Urgent heads-up' : 'Heads-up'}: warnings are adding up</h2>
    <ul>{s.reasons.map(r => <li key={r}>{r}</li>)}</ul>
    {s.links.map(l => <a key={l.url} href={l.url} target="_blank" rel="noreferrer noopener">Read: {l.label}</a>)}
    {s.steps.length > 0 && <div className="hsw-actions"><small>Worth doing{s.deadline ? ` before ${when(s.deadline)}` : ' now'}:</small>{s.steps.map(x => <button key={x.id} type="button" className="ps-btn" onClick={() => (x.id === 'security' ? onSecurity() : navigate(x.url))}>{x.label}</button>)}</div>}
    {s.unchecked.length > 0 && <small>Couldn't check: {s.unchecked.join(', ')}.</small>}
    <div className="hsw-actions hsw-react">
      <button type="button" className="hsw-link" onClick={() => void react('got_it')}>Got it</button>
      <button type="button" className="hsw-link" disabled={s.feedback === 'not_useful'} onClick={() => void react('not_useful')}>{s.feedback === 'not_useful' ? 'Noted: not useful' : 'Not useful'}</button>
      <button type="button" className="hsw-link" onClick={() => void react('mute')}>Mute this one</button>
    </div>
    {error && <p className="hsw-error" role="alert">{error}</p>}
  </section>;
}

/** LOCK DOWN's check-in, above every view for everyone in the household, kids included. */
export function SafetyCheckin() {
  const { data } = useFresh(houseWatchApi.home);
  const [mine, setMine] = useState<Checkin | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const live = data?.checkin || null;
  const shown = mine && live && mine.uuid === live.uuid ? { ...live, mine: mine.mine, people: mine.people } : live;
  useEffect(() => { setMine(null); }, [data]);
  if (!shown) return null;
  const reply = async (status: CheckinStatus) => {
    setBusy(true); setError('');
    try { setMine((await houseWatchApi.reply(shown.uuid, status)).checkin); }
    catch (e) { setError(said(e, "That didn't send. Try again, or call.")); }
    finally { setBusy(false); }
  };
  const others = shown.people.filter(p => !p.me);
  return <section className="hsw-checkin" role="alert" aria-label="Safety check-in">
    <h2>LOCK DOWN: are you safe?</h2>
    <div className="hsw-actions">
      <button type="button" className={`hsw-big is-safe${shown.mine === 'safe' ? ' is-picked' : ''}`} aria-pressed={shown.mine === 'safe'} disabled={busy} onClick={() => void reply('safe')}>I'm safe</button>
      <button type="button" className={`hsw-big is-help${shown.mine === 'help' ? ' is-picked' : ''}`} aria-pressed={shown.mine === 'help'} disabled={busy} onClick={() => void reply('help')}>I need help</button>
    </div>
    {shown.mine && <p>{shown.mine === 'safe' ? "You're marked safe." : 'Athena is alerting the other adults in your family.'}</p>}
    <p><strong>If someone is in danger, call 911.</strong> Athena doesn't call for you, and a phone may be silenced or offline. Missions can wait until this is over.</p>
    {others.length > 0 && <ul>{others.map(p => <li key={p.name} className={p.status ? `is-${p.status}` : ''}>{p.name}: {p.status === 'safe' ? 'safe' : p.status === 'help' ? 'needs help' : 'no answer yet'}</li>)}</ul>}
    {error && <p className="hsw-error" role="alert">{error}</p>}
  </section>;
}
