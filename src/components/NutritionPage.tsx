import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { HealthPlanApiContext, foodKids, healthPlanApiFor, useHealthPlanApi, localDay, type FoodDislike, type TasteSummary, ownTasteApi, type FoodKid, type EntryDraft, type NutritionDay, type NutritionEntry, type NutritionFavorite, type NutritionHistory, type NutritionTargets } from '../api/healthPlan';
import { FOOD_BLANK, FoodFields, Icon, MACROS, Modal, Ring, DayNutrients, TargetsForm, TodayFoodLog, draftOf, foodOfDraft, kcalOf, nutrientsOf, recentEntry, type FoodDraft } from './HealthPage';
import { GroceryList, useGroceryList, useProvisions } from './GroceryList';
import { PageHeader } from './PageHeader';
import { TasteQuest } from './TasteQuest';
import { SectionTabs } from './PageTabs';
import { NUTRIENTS, axisOf, fullDays, insightsOf, nutrientAverage, onTarget, scoreOf, takeLines, type Day, type MacroKey, type Score } from './nutritionMath';
import './health.css';
import './calendar.css';
import './family.css';
import './property.css';
import './nutrition.css';

/**
 * /health/nutrition (2026-11-30, from the owner's concept): the food log over
 * time against the targets, the favorites with their own add / edit / remove,
 * and the shared grocery list. Every number is from what the person logged;
 * the scoring rules are in nutritionMath.ts.
 */

const TABS = [
  { id: 'overview', label: 'Overview', icon: 'Home' },
  { id: 'log', label: 'Log Food', icon: 'StatNutrition' },
  { id: 'favorites', label: 'Favorites', icon: 'Favorites' },
  { id: 'meals', label: 'Meals', icon: 'Chef' },
  { id: 'targets', label: 'Targets', icon: 'Targets' },
  { id: 'reports', label: 'Reports', icon: 'Finance' },
] as const;
type Tab = typeof TABS[number]['id'];
const RANGES = [7, 14, 30, 90] as const;
type Range = typeof RANGES[number];
const MACRO_ICON: Record<MacroKey, string> = { calories: 'flame', protein_g: 'dumbbell', carbs_g: 'wheat', fat_g: 'drop' };
const unitOf = (key: MacroKey) => (key === 'calories' ? 'kcal' : 'g');
const n0 = (v: number) => Math.round(v).toLocaleString();
const noon = (date: string) => new Date(`${date}T12:00:00Z`);
const fmt = (date: string, o: Intl.DateTimeFormatOptions) => noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', ...o });
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
type Food = Pick<NutritionFavorite, 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'water_oz'>;
const isFood = (f: Food) => f.calories != null || f.protein_g != null || f.carbs_g != null || f.fat_g != null;

function dayName(date: string, today: string) {
  if (date === today) return 'Today';
  const yesterday = new Date(noon(today).getTime() - 86400000).toISOString().slice(0, 10);
  return date === yesterday ? 'Yesterday' : fmt(date, { weekday: 'long', month: 'short', day: 'numeric' });
}
/** When it was logged, not what meal it was: an entry has no meal, and one added on a later day has no time worth showing. */
function whenLogged(e: NutritionEntry) {
  const at = new Date(e.created_at);
  if (Number.isNaN(at.getTime()) || localDay(at) !== e.eaten_on) return 'Added later';
  const h = at.getHours();
  return `${h < 11 ? 'Morning' : h < 15 ? 'Midday' : h < 18 ? 'Afternoon' : 'Evening'} · ${at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}
const macroLine = (f: Food) =>
  [kcalOf(f), f.protein_g != null && `P ${f.protein_g} g`, f.carbs_g != null && `C ${f.carbs_g} g`, f.fat_g != null && `F ${f.fat_g} g`, f.water_oz != null && `${f.water_oz} oz water`].filter(Boolean).join(' · ');
const favoriteBody = (f: NutritionFavorite): EntryDraft => ({ label: f.label, serving: f.serving, calories: f.calories, protein_g: f.protein_g, carbs_g: f.carbs_g, fat_g: f.fat_g, water_oz: f.water_oz, barcode: f.barcode, ...nutrientsOf(f) });

/** Average sodium and fiber a day. Only days whose foods mostly had a number count, and it says how many that is. */
function NutrientAverages({ days, targets }: { days: Day[]; targets: NutritionTargets | null }) {
  return <ul className="nut-averages">{NUTRIENTS.map(({ key, name, unit }) => {
    const a = nutrientAverage(days, key);
    const target = targets?.[key];
    return <li key={key}><span>{name}</span><strong>{a.average == null ? '—' : `${a.estimated ? '≈ ' : ''}${n0(a.average)}`}{target ? ` / ${n0(target)}` : ''} <i>{unit}</i></strong>
      <small>{a.average == null ? 'Not enough labels yet' : `avg. a day, from ${a.days} of ${a.of} logged day${a.of === 1 ? '' : 's'}`}</small></li>;
  })}</ul>;
}

// Pictures already fetched this session, by favorite and name (a rename is a new picture).
const pictures = new Map<string, Promise<string>>();
/** A favorite's picture, fetched with the client header once it scrolls into view. Anything else shows the plate icon. */
function FoodPic({ favorite, label, food }: { favorite?: string | null; label: string; food: boolean }) {
  const healthPlanApi = useHealthPlanApi();
  const [src, setSrc] = useState<string | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    setSrc(null);
    const el = ref.current;
    if (!favorite || !food || !el) return;
    let alive = true;
    const key = `${favorite}:${label}`;
    const io = new IntersectionObserver(([hit]) => {
      if (!hit.isIntersecting) return;
      io.disconnect();
      if (!pictures.has(key)) {
        const p = healthPlanApi.favoriteImage(favorite).then(b => URL.createObjectURL(b));
        p.catch(() => pictures.delete(key));
        pictures.set(key, p);
      }
      pictures.get(key)!.then(url => { if (alive) setSrc(url); }).catch(() => { /* the icon stays */ });
    });
    io.observe(el);
    return () => { alive = false; io.disconnect(); };
  }, [favorite, label, food]);
  return <span ref={ref} className="nut-pic" aria-hidden="true">{src ? <img src={src} alt="" /> : <Icon name={food ? 'bowl' : 'drop'} />}</span>;
}

function Panel({ icon, tone, title, action, className, children }: { icon: string; tone: string; title: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return <section className={`hp-panel${className ? ` ${className}` : ''}`}>
    <header><h2><Icon name={icon} className={tone} /> {title}</h2>{action}</header>
    {children}
  </section>;
}

/** Daily columns for one macro with the target as a dashed line. Hover or focus a column for its numbers; Reports has them as a table. */
function TrendChart({ days, macro, target, today }: { days: Day[]; macro: typeof MACROS[number]; target: number | null; today: string }) {
  const key: MacroKey = macro.key;
  const { top, ticks } = axisOf(Math.max(...days.map(d => d.totals[key]), (target || 0) * 1.05));
  const every = Math.max(1, Math.ceil(days.length / 10));
  const pct = (v: number) => `${(v / top) * 100}%`;
  return <figure className="nut-chart" style={{ '--nut-color': macro.color } as CSSProperties}>
    <div className="nut-axis" aria-hidden="true">{ticks.map(t => <span key={t} style={{ bottom: pct(t) }}>{t.toLocaleString()}</span>)}</div>
    <div className="nut-plot">
      {ticks.map(t => <i key={t} className="nut-gridline" style={{ bottom: pct(t) }} />)}
      <div className="nut-cols">{days.map((d, i) => {
        const value = d.logged ? `${n0(d.totals[key])} ${unitOf(key)}` : 'Nothing logged';
        const when = `${dayName(d.date, today)}${d.date === today ? ', so far' : ''}${d.logged && target ? ` · ${Math.round((d.totals[key] / target) * 100)}% of target` : ''}`;
        return <div key={d.date} className={`nut-col${d.date === today ? ' nut-col-today' : ''}`} tabIndex={0} role="img" aria-label={`${value}, ${when}`}>
          {d.logged && <b style={{ height: pct(d.totals[key]) }} />}
          <span className={`nut-tip${i > days.length * 0.7 ? ' nut-tip-left' : i < days.length * 0.3 ? ' nut-tip-right' : ''}`}><strong>{value}</strong>{when}</span>
          {(days.length - 1 - i) % every === 0 && <small>{d.date === today ? 'Today' : days.length <= 15 ? fmt(d.date, { weekday: 'short' }) : fmt(d.date, { month: 'numeric', day: 'numeric' })}</small>}
        </div>;
      })}</div>
      {target && <i className="nut-target" style={{ bottom: pct(target) }} />}
    </div>
    <figcaption><span><i className="nut-key" />{macro.label}</span>{target ? <span><i className="nut-key-line" />Target ({target.toLocaleString()} {unitOf(key)})</span> : null}</figcaption>
  </figure>;
}

/** Half-circle meter for one macro's intake today. */
function Gauge({ value, target, color, icon, label }: { value: number; target: number | null; color: string; icon: string; label: string }) {
  const arc = Math.PI * 40;
  const share = target ? Math.min(1, value / target) : 0;
  return <div className="nut-gauge" style={{ '--nut-color': color } as CSSProperties}>
    <Icon name={icon} />
    <div><svg viewBox="0 0 96 54" aria-hidden="true">
      <path d="M8 50a40 40 0 0 1 80 0" stroke="#1c3442" strokeWidth="7" fill="none" strokeLinecap="round" />
      {share > 0 && <path d="M8 50a40 40 0 0 1 80 0" stroke={color} strokeWidth="7" fill="none" strokeLinecap="round" strokeDasharray={`${share * arc} ${arc * 2}`} />}
    </svg><strong>{n0(value)} g</strong></div>
    <small>{target ? `/ ${target.toLocaleString()} g` : 'no target'}</small>
    <span>{label}</span>
  </div>;
}

/** Add a favorite, or edit one. Adding can start from a food logged lately. */
function FavoriteEditor({ favorite, favorites, recent, onClose, onSaved }: { favorite: NutritionFavorite | null; favorites: NutritionFavorite[]; recent: NutritionFavorite[]; onClose: () => void; onSaved: (n: NutritionDay, what: string) => void }) {
  const healthPlanApi = useHealthPlanApi();
  const [draft, setDraft] = useState<FoodDraft>(favorite ? draftOf(favorite) : FOOD_BLANK);
  const [from, setFrom] = useState<NutritionFavorite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const food = foodOfDraft(draft);
    if (favorites.some(f => f.uuid !== favorite?.uuid && same(f.label, food.label))) { setError('You already have a favorite with that name.'); return; }
    setBusy(true); setError('');
    try {
      const r = favorite ? await healthPlanApi.updateFavorite(favorite.uuid, food)
        : await healthPlanApi.saveFavorite({ ...food, barcode: from && same(from.label, food.label) ? from.barcode : null });
      onSaved(r.nutrition, favorite ? `Saved ${food.label}.` : `Added ${food.label || 'Water'} to favorites.`);
    } catch (err) { setError((err as Error).message || 'Couldn’t save that favorite.'); setBusy(false); }
  };
  return <Modal title={favorite ? 'Edit favorite' : 'Add favorite'} eyebrow="ONE TAP TO LOG IT AGAIN" onClose={onClose}>
    {!favorite && recent.length > 0 && <div className="nut-from"><small>Start from something you logged</small>
      <div>{recent.slice(0, 8).map(f => <button key={f.uuid} type="button" onClick={() => { setDraft(draftOf(f)); setFrom(f); setError(''); }}>{f.label}</button>)}</div></div>}
    <form className="hp-form" onSubmit={save}>
      <FoodFields draft={draft} setDraft={setDraft} />
      {favorite && <p className="health-modal-hint hp-span">Food you already logged keeps the numbers it was logged with.</p>}
      {error && <p className="hp-error hp-span" role="status">{error}</p>}
      <div className="hp-span hp-form-actions"><button type="button" className="hp-link" onClick={onClose}>Cancel</button><button type="submit" className="dashboard-chat-cta" disabled={busy}>{busy ? 'Saving…' : favorite ? 'Save favorite' : 'Add favorite'} <span>↗</span></button></div>
    </form>
  </Modal>;
}

function FavoriteRow({ f, busy, brief, onLog, onEdit, onRemove }: { f: NutritionFavorite; busy: boolean; /** Calories only, for the narrow card. */ brief: boolean; onLog: () => void; onEdit: () => void; onRemove: () => void }) {
  return <li className="nut-row">
    <FoodPic favorite={f.uuid} label={f.label} food={isFood(f)} />
    <div><strong>{f.label}</strong><small>{brief && f.calories != null ? kcalOf(f) : [f.serving, macroLine(f)].filter(Boolean).join(' · ')}</small></div>
    <span className="nut-acts">
      <button type="button" className="nut-act-log" disabled={busy} aria-label={`Log ${f.label}`} title="Log it today" onClick={onLog}><Icon name="plus" /></button>
      <button type="button" disabled={busy} aria-label={`Edit ${f.label}`} title="Edit" onClick={onEdit}><Icon name="pencil" /></button>
      <button type="button" disabled={busy} aria-label={`Remove ${f.label} from favorites`} title="Remove from favorites" onClick={onRemove}><Icon name="trash" /></button>
    </span>
  </li>;
}

function EntryRow({ e, onOpen }: { e: NutritionEntry; onOpen: () => void }) {
  return <li><button type="button" className="nut-row" onClick={onOpen} title="Open that day’s food log">
    <FoodPic favorite={e.favorite} label={e.label} food={isFood(e)} />
    <div><small>{whenLogged(e)}</small><strong>{e.label}</strong><small>{macroLine(e)}</small></div>
    <Icon name="chevron" className="hp-chev" />
  </button></li>;
}

function byDay(entries: NutritionEntry[]) {
  const out = new Map<string, NutritionEntry[]>();
  for (const e of entries) out.set(e.eaten_on, [...(out.get(e.eaten_on) || []), e]);
  return [...out.entries()];
}

/** The shared Keep list, the same one Family → Provisions shows. */
function Grocery({ note, onProvisions }: { note: ReactNode; onProvisions: () => void }) {
  const { data, loading, error, reload, patch } = useProvisions();
  const ready = data?.status === 'ready' ? data : null;
  const grocery = useGroceryList(ready, patch);
  const unshared = data?.status === 'not_connected';
  return <Panel icon="cart" tone="nut-green" title="Grocery List" className="nut-grocery"
    action={<button type="button" className="hp-link" onClick={onProvisions}>Provisions <Icon name="arrowRight" /></button>}>
    {note || (ready ? <GroceryList grocery={grocery} /> : loading ? <p className="hp-empty">Reading the grocery list…</p>
      : <p className="hp-empty">{unshared ? 'No grocery list shared yet. Share your Google Keep list with Athena from Provisions.' : error || 'The grocery list is unavailable.'} <button type="button" className="hp-link" onClick={() => (unshared ? onProvisions() : reload())}>{unshared ? 'Open Provisions' : 'Retry'}</button></p>)}
  </Panel>;
}

/** Each macro's average against its target, and how many days landed on it. */
function MacroSummary({ score }: { score: Score }) {
  if (!score.days) return <p className="hp-empty">No full days logged yet.</p>;
  return <ul className="nut-summary">{score.macros.map(m => {
    const meta = MACROS.find(x => x.key === m.key)!;
    return <li key={m.key}><Icon name={MACRO_ICON[m.key]} /><div><span><strong>{meta.label}</strong><b>{n0(m.average ?? 0)}{m.target ? ` / ${n0(m.target)}` : ''} {unitOf(m.key)}</b></span>
      <div className="nut-bar nut-bar-thin"><i style={{ width: `${m.target ? Math.min(100, ((m.average ?? 0) / m.target) * 100) : 0}%`, background: meta.color }} /></div>
      <small>{m.target ? `On target ${m.hits} of ${score.days} logged day${score.days === 1 ? '' : 's'}` : 'No target set'}</small></div></li>;
  })}</ul>;
}

export function NutritionPage({ groceriesNote, onAsk, onHealth, onProvisions }: {
  /** The dashboard's reason the Keep list can't be read, with its fix; null when it can. */
  groceriesNote: ReactNode;
  onAsk: (text: string) => void; onHealth: () => void; onProvisions: () => void;
}) {
  // Whose food: theirs, or one of their children's with ?kid=<uuid> (2026-12-17). The child's log
  // lives on the child's own profile; every call below and in the shared food screens carries it.
  const [params, setParams] = useSearchParams();
  const kidUuid = params.get('kid');
  const [kids, setKids] = useState<FoodKid[]>([]);
  useEffect(() => { foodKids().then(r => setKids(r.kids), () => setKids([])); }, []);
  const kid = kids.find(k => k.uuid === kidUuid) || null;
  const whose = kid ? `${kid.first_name}’s` : 'your';
  const healthPlanApi = useMemo(() => healthPlanApiFor(kidUuid), [kidUuid]);
  const pick = (uuid: string | null) => setParams(p => { const next = new URLSearchParams(p); if (uuid) next.set('kid', uuid); else next.delete('kid'); return next; }, { replace: true });
  const [data, setData] = useState<NutritionHistory | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('overview');
  const [range, setRange] = useState<Range>(7);
  const [macro, setMacro] = useState<MacroKey>('calories');
  const [logDay, setLogDay] = useState<string | null>(null);
  const [editing, setEditing] = useState<NutritionFavorite | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string; undo?: () => void } | null>(null);
  const [find, setFind] = useState('');
  const [tasting, setTasting] = useState(false);
  const asked = useRef(0);

  const load = useCallback(() => {
    const mine = ++asked.current;
    healthPlanApi.history().then(d => { if (mine === asked.current) { setData(d); setError(''); } })
      .catch(e => { if (mine === asked.current) setError((e as Error).message || 'Nutrition couldn’t load.'); });
  }, [healthPlanApi]);
  // Another person's page starts empty, never showing the last person's numbers.
  useEffect(() => { setData(null); setNote(null); setLogDay(null); setEditing(null); }, [kidUuid]);
  useEffect(load, [load]);
  // A change answers with today; the days, the streak and the starred entries are then re-read.
  const changed = useCallback((nutrition: NutritionDay) => { setData(d => d && { ...d, nutrition }); load(); }, [load]);
  const closeLog = useCallback(() => setLogDay(null), []);
  const closeEditor = useCallback(() => setEditing(null), []);

  const run = async (fn: () => Promise<{ nutrition: NutritionDay }>, done: string, fallback: string, undo?: () => void) => {
    setBusy(true); setNote(null);
    try { changed((await fn()).nutrition); setNote({ ok: true, text: done, undo }); } catch (e) { setNote({ ok: false, text: (e as Error).message || fallback }); } finally { setBusy(false); }
  };
  const logFavorite = (f: NutritionFavorite) => void run(() => healthPlanApi.logFavorite(f.uuid), `Logged ${f.label} today.`, 'Couldn’t log that.');
  const removeFavorite = (f: NutritionFavorite) => void run(() => healthPlanApi.removeFavorite(f.uuid), `Removed ${f.label} from favorites.`, 'Couldn’t remove that favorite.',
    () => void run(() => healthPlanApi.saveFavorite(favoriteBody(f)), `${f.label} is back in favorites.`, 'Couldn’t put that favorite back.'));

  const today = data?.today || localDay();
  const targets = data?.targets ?? null;
  const food = data?.nutrition ?? null;
  const favorites = food?.favorites || [];
  const recent = food?.recent || [];
  const label = `last ${range} days`;
  const days = useMemo(() => (data?.days || []).slice(-(range + 1)), [data, range]);
  const full = useMemo(() => fullDays(days, today), [days, today]);
  const score = useMemo(() => scoreOf(full, targets), [full, targets]);
  // Days before the person's first logged one aren't days they missed.
  const firstLogged = data?.days.find(d => d.logged)?.date;
  const missed = days.filter(d => !d.logged && d.date < today && firstLogged && d.date > firstLogged).length;
  const insights = insightsOf(score, missed, full, targets);
  const monthDays = useMemo(() => fullDays((data?.days || []).filter(d => d.date.startsWith(today.slice(0, 7))), today), [data, today]);
  const month = useMemo(() => scoreOf(monthDays, targets), [monthDays, targets]);
  // A server that doesn't keep sodium and fiber yet sends no sums at all.
  const hasNutrients = !!data?.nutrition.nutrients;
  const monthCalories = month.macros[0];
  const entries = (data?.entries || []).filter(e => e.eaten_on >= (days[0]?.date || today));
  const shownMacro = MACROS.find(m => m.key === macro)!;

  const kcal = food?.totals.calories ?? 0;
  const planMeals = () => {
    const so = MACROS.filter(m => targets?.[m.target]).map(m => `${n0(food?.totals[m.key] ?? 0)} of ${n0(targets![m.target]!)}${m.unit || ' kcal'} ${m.label.toLowerCase()}`);
    if (kid) {
      const likes = favorites.slice(0, 12).map(f => f.label);
      const nots = (food?.dislikes || []).slice(0, 12).map(d => d.label);
      onAsk(`Plan ${kid.first_name}'s next meals.${so.length ? ` So far today ${kid.first_name} has had ${so.join(', ')}.` : ''} Fit what's left of ${kid.first_name}'s targets${likes.length ? `, using foods ${kid.first_name} likes where they work (${likes.join(', ')})` : ''}${nots.length ? `, and nothing ${kid.first_name} dislikes (${nots.join(', ')})` : ''}.`);
      return;
    }
    onAsk(`Plan my next meals.${so.length ? ` So far today I've had ${so.join(', ')}.` : ''} Give me ideas that fit what's left of my nutrition targets${favorites.length ? ', using my favorite foods where they work' : ''}.`);
  };

  const favoriteRow = (f: NutritionFavorite) => <FavoriteRow key={f.uuid} f={f} busy={busy} brief={tab === 'overview'} onLog={() => logFavorite(f)} onEdit={() => setEditing(f)} onRemove={() => removeFavorite(f)} />;
  const addButton = <button type="button" className="nut-add" onClick={() => setEditing('new')}><Icon name="plus" /> Add favorite</button>;
  const more = (text: string, to: Tab) => <button type="button" className="hp-link" onClick={() => setTab(to)}>{text} <Icon name="arrowRight" /></button>;
  const noFavorites = 'No favorites yet. Add the foods you eat often and log them with one tap.';

  const trend = () => <Panel icon="chart" tone="nut-cyan" title="Nutrition Trend" className="nut-trend"
    action={<div className="hp-tabs nut-macros" role="group" aria-label="Which number">{MACROS.map(m => <button key={m.key} type="button" aria-pressed={macro === m.key} className={macro === m.key ? 'active' : ''} onClick={() => setMacro(m.key)}>{m.label}</button>)}</div>}>
    <TrendChart days={days} macro={shownMacro} target={targets?.[shownMacro.target] ?? null} today={today} />
  </Panel>;

  const overview = () => <>
    <div className="nut-grid nut-g1">
      <section className="hp-panel nut-score" aria-label={`Targets over the ${label}`}>
        <Ring value={score.percent} max={100} color="#2fe0a0" size={132} stroke={11}><strong>{score.percent ?? '—'}{score.percent != null && <i>%</i>}</strong><small>On target</small></Ring>
        <div><h2>{range === 7 ? 'This Week' : `Last ${range} Days`} <span className="nut-info" tabIndex={0} title="Full days with food logged, before today. Calories count within 10% of your target, protein from 90% of it up, carbs and fat within 20%.">ⓘ</span></h2>
          {!score.days ? <p className="hp-empty">No full days logged yet.</p>
            : <ul>{score.macros.map(m => {
              const good = !!m.target && m.hits * 2 >= score.days;
              return <li key={m.key}><span className={`nut-tick${good ? ' nut-tick-on' : ''}`}><Icon name={good ? 'check' : 'minus'} /></span>{MACROS.find(x => x.key === m.key)!.label}<b>{m.target ? `${m.hits} of ${score.days} day${score.days === 1 ? '' : 's'}` : 'No target'}</b></li>;
            })}</ul>}
        </div>
      </section>
      <button type="button" className="ph-take nut-take" onClick={() => onAsk(`How is my nutrition looking over the ${label}, and what should I change?`)}>
        <h2><Icon name="sun" /> Athena’s Take</h2>
        {takeLines(score, label).map((t, i) => <p key={i}>{t}</p>)}
        <span className="ph-take-go"><Icon name="arrowRight" /></span>
      </button>
      <section className="hp-panel nut-today">
        <header><h2><Icon name="food" className="nut-green" /> Today’s Intake</h2><span><b>{n0(kcal)}</b>{targets?.calories ? ` / ${targets.calories.toLocaleString()}` : ''} kcal</span></header>
        <div className="nut-bar" role="img" aria-label={targets?.calories ? `${Math.round((kcal / targets.calories) * 100)}% of today’s calories` : 'No calorie target'}><i style={{ width: `${targets?.calories ? Math.min(100, (kcal / targets.calories) * 100) : 0}%` }} /></div>
        <div className="nut-gauges">{MACROS.filter(m => m.key !== 'calories').map(m => <Gauge key={m.key} label={m.label} icon={MACRO_ICON[m.key]} color={m.color} value={food?.totals[m.key] ?? 0} target={targets?.[m.target] ?? null} />)}</div>
        {!!food?.entries.length && <DayNutrients sums={food.nutrients} targets={targets} />}
      </section>
    </div>
    <div className="nut-grid nut-g2">
      {trend()}
      <Panel icon="target" tone="nut-cyan" title="Targets" action={more(targets ? 'Edit targets' : 'Set targets', 'targets')}>
        <ul className="nut-targets">{MACROS.map(m => <li key={m.key}><button type="button" onClick={() => setTab('targets')}>
          <span style={{ color: m.color }}><Icon name={MACRO_ICON[m.key]} /></span>
          <div><strong>{m.label}</strong><small>{targets?.[m.target] ? <><b>{targets[m.target]!.toLocaleString()}</b> {unitOf(m.key)}/day</> : 'Not set'}</small></div>
          <Icon name="chevron" className="hp-chev" /></button></li>)}</ul>
        <ul className="nut-target-more">{NUTRIENTS.map(({ key, name, unit, limit }) => <li key={key}><span>{name}</span><b>{targets?.[key] ? `${limit ? 'under' : 'at least'} ${targets[key]!.toLocaleString()} ${unit}` : 'Not set'}</b></li>)}</ul>
      </Panel>
    </div>
    <div className="nut-grid nut-g3">
      <Panel icon="star" tone="hp-amber-text" title="Favorite Meals" action={more(favorites.length > 4 ? `View all (${favorites.length})` : 'View all', 'favorites')}>
        {favorites.length ? <ul className="nut-list">{favorites.slice(0, 4).map(favoriteRow)}</ul> : <p className="hp-empty">{noFavorites}</p>}
        {addButton}
      </Panel>
      <Panel icon="clock" tone="nut-cyan" title="Recent Meals" action={more('View all', 'meals')}>
        {!data?.entries.length ? <p className="hp-empty">Nothing logged yet.</p>
          : byDay(data.entries.slice(0, 4)).map(([date, list]) => <div key={date}><h3 className="nut-day">{dayName(date, today)}</h3><ul className="nut-list">{list.map(e => <EntryRow key={e.uuid} e={e} onOpen={() => setLogDay(date)} />)}</ul></div>)}
        <button type="button" className="nut-add" onClick={() => setTab('log')}><Icon name="plus" /> Log food</button>
      </Panel>
      <Grocery note={groceriesNote} onProvisions={onProvisions} />
    </div>
    <div className="nut-grid nut-g4">
      <Panel icon="bulb" tone="hp-amber-text" title="Insights">
        {insights.length ? <ul className="nut-insights">{insights.slice(0, 4).map(i => <li key={i.title}><button type="button" onClick={() => onAsk(`About ${kid ? `${kid.first_name}'s` : 'my'} nutrition over the ${label}: "${i.title}" (${i.detail}) What would you do?`)}>
          <span className={`nut-badge nut-badge-${i.tone}`}><Icon name={i.icon} /></span><div><strong>{i.title}</strong><small>{i.detail}</small></div><Icon name="chevron" className="hp-chev" /></button></li>)}</ul>
          : <p className="hp-empty">{targets ? 'Insights start after a full day of logged food.' : 'Set your targets and insights start here.'}</p>}
      </Panel>
      <div className="nut-stack">
        <Panel icon="calendar" tone="nut-green" title="Nutrition Streak"><div className="nut-streak"><Icon name="flame" /><div><strong>{data?.streak ?? 0} day{data?.streak === 1 ? '' : 's'}</strong><small>{data?.streak ? `Logged food${days[days.length - 1]?.logged ? '' : ' through yesterday'}` : 'Log food today to start one'}</small></div></div></Panel>
        <Panel icon="chart" tone="nut-cyan" title="This Month">{month.days && monthCalories.average != null
          ? <><div className="nut-month"><div><strong>{n0(monthCalories.average)} <i>kcal</i></strong><small>avg. per logged day</small></div>
            <div><strong>{monthCalories.target ? `${Math.round((monthCalories.hits / month.days) * 100)}%` : '—'}</strong><small>{monthCalories.target ? 'days on calorie target' : 'no calorie target'}</small></div></div>{hasNutrients && <NutrientAverages days={monthDays} targets={targets} />}</>
          : <p className="hp-empty">No full days logged this month yet.</p>}</Panel>
      </div>
      <section className="hp-panel nut-plan"><button type="button" onClick={planMeals}><Icon name="bowl" /><div><strong>{kid ? `Plan ${kid.first_name}’s Next Meals` : 'Plan Your Next Meals'}</strong><small>Get meal ideas that fit {whose} targets and favorites.</small></div><span><Icon name="chevron" /></span></button></section>
    </div>
  </>;

  const shownFavorites = favorites.filter(f => f.label.toLowerCase().includes(find.trim().toLowerCase()));
  const favoritesTab = () => <div className="nut-grid nut-g2">
    <Panel icon="star" tone="hp-amber-text" title={<>Favorites <em className="nut-count">{favorites.length}</em></>} action={addButton}>
      {favorites.length > 8 && <input className="nut-find" type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Find a favorite" aria-label="Find a favorite" />}
      {shownFavorites.length ? <ul className="nut-list">{shownFavorites.map(favoriteRow)}</ul>
        : <p className="hp-empty">{favorites.length ? `No favorite matches “${find.trim()}”.` : noFavorites}</p>}
    </Panel>
    <Panel icon="clock" tone="nut-cyan" title="Logged lately">
      {recent.length ? <ul className="nut-list">{recent.slice(0, 10).map(f => <li key={f.uuid} className="nut-row">
        <FoodPic label={f.label} food={isFood(f)} /><div><strong>{f.label}</strong><small>{macroLine(f)}</small></div>
        <span className="nut-acts"><button type="button" className="nut-act-log" disabled={busy} aria-label={`Log ${f.label}`} title="Log it today" onClick={() => void run(() => healthPlanApi.addEntry(recentEntry(f)), `Logged ${f.label} today.`, 'Couldn’t log that.')}><Icon name="plus" /></button>
          <button type="button" className="nut-act-star" disabled={busy} aria-label={`Add ${f.label} to favorites`} title="Add to favorites" onClick={() => void run(() => healthPlanApi.saveFavorite(favoriteBody(f)), `Added ${f.label} to favorites.`, 'Couldn’t add that favorite.')}><Icon name="star" /></button></span>
      </li>)}</ul> : <p className="hp-empty">Foods you log that aren’t favorites show up here.</p>}
    </Panel>
    {(food?.tasteTest || !kid) && <TastePanel taste={food?.tasteTest} whose={kid ? kid.first_name : null} onPlay={kid ? undefined : () => setTasting(true)} />}
    <Dislikes list={food?.dislikes} busy={busy} whose={whose}
      onAdd={label => run(() => healthPlanApi.addDislike(label), `Added ${label} to disliked foods.`, 'Couldn’t add that.')}
      onRemove={d => void run(() => healthPlanApi.removeDislike(d.uuid), `Took ${d.label} off disliked foods.`, 'Couldn’t remove that.')} />
  </div>;

  const mealsTab = () => <Panel icon="clock" tone="nut-cyan" title={`Meals, ${label}`}>
    {entries.length ? <div className="nut-days">{byDay(entries).map(([date, list]) => {
      const t = data?.days.find(d => d.date === date)?.totals;
      return <section key={date}><h3 className="nut-day">{dayName(date, today)}{t && <small>{n0(t.calories)} kcal · P {n0(t.protein_g)} g · C {n0(t.carbs_g)} g · F {n0(t.fat_g)} g</small>}</h3>
        <ul className="nut-list">{list.map(e => <EntryRow key={e.uuid} e={e} onOpen={() => setLogDay(date)} />)}</ul></section>;
    })}</div> : <p className="hp-empty">Nothing logged in the {label}.</p>}
  </Panel>;

  const targetsTab = () => <div className="nut-grid nut-g2 nut-g2-even">
    <Panel icon="target" tone="nut-cyan" title="Daily targets"><TargetsForm targets={targets} onSaved={(t: NutritionTargets) => { setData(d => d && { ...d, targets: t }); setNote({ ok: true, text: 'Targets saved.' }); }} /></Panel>
    <Panel icon="chart" tone="nut-cyan" title={`How you’ve done, ${label}`}><MacroSummary score={score} /></Panel>
  </div>;

  const reportsTab = () => {
    const counts = new Map<string, { label: string; n: number; kcal: number }>();
    for (const e of entries) {
      const k = e.label.trim().toLowerCase();
      const c = counts.get(k) || { label: e.label, n: 0, kcal: 0 };
      counts.set(k, { label: c.label, n: c.n + 1, kcal: c.kcal + (e.calories || 0) });
    }
    const top = [...counts.values()].sort((a, b) => b.n - a.n || b.kcal - a.kcal).slice(0, 8);
    const watered = full.filter(d => d.totals.water_oz > 0);
    return <>
      <div className="nut-grid nut-g2">{trend()}
        <Panel icon="target" tone="nut-cyan" title={`Averages, ${label}`}><MacroSummary score={score} />
          {hasNutrients && full.length > 0 && <NutrientAverages days={full} targets={targets} />}
          {watered.length > 0 && <p className="nut-fine">Water: {n0(watered.reduce((n, d) => n + d.totals.water_oz, 0) / watered.length)} oz on the {watered.length} day{watered.length === 1 ? '' : 's'} you logged it{targets?.water_oz ? `, target ${targets.water_oz} oz` : ''}.</p>}</Panel></div>
      <div className="nut-grid nut-g2">
        <Panel icon="list" tone="nut-cyan" title="Day by day"><div className="nut-table"><table><thead><tr><th scope="col">Day</th>{MACROS.map(m => <th key={m.key} scope="col">{m.label}</th>)}{hasNutrients && NUTRIENTS.map(({ key, name }) => <th key={key} scope="col">{name}</th>)}</tr></thead>
          <tbody>{[...days].reverse().map(d => <tr key={d.date}><th scope="row">{d.date === today ? 'Today so far' : fmt(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}</th>
            {d.logged ? <>{MACROS.map(m => {
              const t = targets?.[m.target];
              const hit = t && d.date < today && onTarget(m.key, d.totals[m.key], t);
              return <td key={m.key}>{n0(d.totals[m.key])}{m.unit}{hit ? <span className="nut-hit" role="img" aria-label="on target" title="On target"><Icon name="check" /></span> : null}</td>;
            })}{hasNutrients && NUTRIENTS.map(({ key, unit }) => {
              const n = d.nutrients?.[key];
              const part = n && n.known < n.foods;
              return <td key={key} title={part ? `Known for ${n.known} of ${n.foods} foods, so the real total is higher` : n?.estimated ? `Estimated for ${n.estimated} of ${n.foods} foods` : undefined}>{n ? `${n.estimated ? '≈ ' : ''}${n0(n.total)}${part ? '+' : ''} ${unit}` : '—'}</td>;
            })}</> : <td colSpan={hasNutrients ? 4 + NUTRIENTS.length : 4} className="nut-none">Nothing logged</td>}</tr>)}</tbody></table></div></Panel>
        <Panel icon="star" tone="hp-amber-text" title="Logged most">{top.length ? <ol className="nut-top">{top.map(t => <li key={t.label}><span>{t.label}</span><small>{t.kcal ? `${n0(t.kcal)} kcal` : ''}</small><b>{t.n}×</b></li>)}</ol> : <p className="hp-empty">Nothing logged in the {label}.</p>}</Panel>
      </div>
    </>;
  };

  const ranged = tab !== 'log' && tab !== 'favorites';
  return <HealthPlanApiContext.Provider value={healthPlanApi}><div className="hp cp fp nut">
    {tasting && !kid && <TasteQuest api={ownTasteApi} onClose={() => { setTasting(false); load(); }} />}
    <PageHeader eyebrow="HEALTH & PERFORMANCE" title={kid ? `${kid.first_name}’s Nutrition` : 'Nutrition'} blurb={kid ? `${kid.first_name}’s food, targets, favorites and dislikes. ${kid.first_name} can log from their own Base too.` : 'Food, goals, and healthy habits.'}
      controls={<div className="nut-controls"><button type="button" className="hp-link" onClick={onHealth}><Icon name="chevronLeft" /> Health</button>
        {kids.length > 0 && <div className="hp-tabs nut-whose" role="group" aria-label="Whose food">
          <button type="button" aria-pressed={!kid} className={!kid ? 'active' : ''} onClick={() => pick(null)}>Me</button>
          {kids.map(k => <button key={k.uuid} type="button" aria-pressed={kid?.uuid === k.uuid} className={kid?.uuid === k.uuid ? 'active' : ''} onClick={() => pick(k.uuid)}>{k.first_name}</button>)}
        </div>}
        {ranged && <label className="nut-range"><Icon name="calendar" /><select aria-label="Time range" value={range} onChange={e => setRange(Number(e.target.value) as Range)}>{RANGES.map(r => <option key={r} value={r}>Last {r} Days</option>)}</select></label>}</div>} />
    <SectionTabs tabs={TABS} active={tab} onChange={t => { setTab(t); setNote(null); }} label="Nutrition sections" panelId="nutrition-panel" />
    {note && <p className={`nut-note${note.ok ? '' : ' nut-note-bad'}`} role={note.ok ? 'status' : 'alert'}>{note.text}{note.undo && <button type="button" className="hp-link" disabled={busy} onClick={note.undo}>Undo</button>}</p>}
    {error && <p className="dashboard-notice" role="status">{error} <button type="button" className="hp-link" onClick={load}>Retry</button></p>}
    <div id="nutrition-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="nut-body">
      {!data ? (!error && <p className="hp-empty">Loading…</p>)
        : tab === 'overview' ? overview() : tab === 'log' ? <TodayFoodLog inline food={food} targets={targets} onClose={closeLog} onChanged={changed} />
          : tab === 'favorites' ? favoritesTab() : tab === 'meals' ? mealsTab() : tab === 'targets' ? targetsTab() : reportsTab()}
    </div>
    {/* Outside .nut-body: a size container would trap these fixed layers. */}
    {logDay && <TodayFoodLog food={food} targets={targets} date={logDay} onClose={closeLog} onChanged={changed} />}
    {editing && <FavoriteEditor favorite={editing === 'new' ? null : editing} favorites={favorites} recent={recent} onClose={closeEditor}
      onSaved={(n, text) => { changed(n); setEditing(null); setNote({ ok: true, text }); }} />}
  </div></HealthPlanApiContext.Provider>;
}

/** Disliked foods (2026-12-17): names only. Meal ideas steer around them and food search marks them. */
/**
 * The Great Taste Quest (12-17). A child's answers, their try list first, on
 * their parent's view; on your own page, the same plus a button to play it
 * yourself (no mission, no badge).
 */
function TastePanel({ taste, whose, onPlay }: { taste?: TasteSummary; whose: string | null; onPlay?: () => void }) {
  if (!taste) return <Panel icon="star" tone="nut-cyan" title="The Great Taste Quest">
    <p className="hp-empty">Rate 100 foods with pictures, 1 to 5 stars or “want to try”. 4–5 stars count as loves in meal ideas and a 1 goes on your disliked foods. The kids play it as a mission; yours is just for you.</p>
    {onPlay && <button type="button" className="nut-add" onClick={onPlay}><Icon name="star" /> Play the Taste Quest</button>}
  </Panel>;
  const stars = (n: number) => taste.ratings.filter(r => r.rating === n).map(r => r.name);
  const rows: [string, string[]][] = [['Wants to try', taste.wantToTry], ['★★★★★', stars(5)], ['★★★★', stars(4)], ['★★★', stars(3)], ['★★', stars(2)], ['★', stars(1)], ['Never had', taste.never]];
  return <Panel icon="star" tone="nut-cyan" title={<>{whose ? `${whose}’s ` : ''}Taste Quest <em className="nut-count">{taste.done} / {taste.total}</em></>}>
    <dl className="nut-taste">{rows.filter(([, list]) => list.length).map(([label, list]) => <div key={label}><dt>{label}</dt><dd>{list.join(', ')}</dd></div>)}</dl>
    <p className="hp-empty">4–5 stars count as loves in meal ideas; a 1 is on {whose ? 'their' : 'your'} disliked foods.</p>
    {onPlay && <button type="button" className="nut-add" onClick={onPlay}><Icon name="star" /> {taste.done >= taste.total ? 'Change my answers' : 'Keep going'}</button>}
  </Panel>;
}

function Dislikes({ list, busy, whose, onAdd, onRemove }: { list: FoodDislike[] | undefined; busy: boolean; whose: string; onAdd: (label: string) => Promise<void>; onRemove: (d: FoodDislike) => void }) {
  const [text, setText] = useState('');
  const add = async (e: FormEvent) => {
    e.preventDefault();
    const label = text.trim();
    if (!label) return;
    await onAdd(label);
    setText('');
  };
  return <Panel icon="close" tone="nut-red" title={<>Disliked foods <em className="nut-count">{list?.length ?? 0}</em></>}>
    {!list ? <p className="hp-empty">Disliked foods aren’t set up on this server yet.</p> : <>
      {list.length ? <ul className="nut-dislikes">{list.map(d => <li key={d.uuid}>{d.label}<button type="button" disabled={busy} aria-label={`Take ${d.label} off disliked foods`} title="Remove" onClick={() => onRemove(d)}><Icon name="close" /></button></li>)}</ul>
        : <p className="hp-empty">Nothing yet. Foods on this list stay out of {whose} meal ideas.</p>}
      <form className="nut-dislike-add" onSubmit={e => void add(e)}>
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Mushrooms" maxLength={120} aria-label="A food to add to disliked foods" />
        <button type="submit" className="nut-add" disabled={busy || !text.trim()}><Icon name="plus" /> Add</button>
      </form>
    </>}
  </Panel>;
}
