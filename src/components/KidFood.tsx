import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { healthPlanApi, localDay, type FoodDislike, type NutritionDay, type NutritionEntry, type NutritionFavorite } from '../api/healthPlan';
import { photoBody } from './HealthPage';
import { kidSound, tasteApi } from '../api/kid';

/**
 * A kid's own food log, the Food tab of their Base (owner, 2026-12-17). The
 * same log their parent keeps for them on the parent's Nutrition page, on the
 * kid's own profile. The owner's choice: no numbers here. No calories,
 * macros or targets; the server sends a child none (familyFood.kidView).
 * Food goes in by telling Athena, a photo, a favorite or "had it before";
 * water by the cup. Their parent can see everything logged here.
 */

const CUP_OZ = 8;
const DISLIKE_PROMPT = 'Like mushrooms';

function when(e: NutritionEntry) {
  const at = new Date(e.created_at);
  if (Number.isNaN(at.getTime())) return '';
  const h = at.getHours();
  return h < 11 ? 'Morning' : h < 15 ? 'Midday' : h < 18 ? 'Afternoon' : 'Evening';
}
const yesterdayOf = (today: string) => new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

export function KidFood({ onTaste }: { onTaste?: () => void } = {}) {
  const today = localDay();
  const [day, setDay] = useState(today);
  // The Great Taste Quest (12-17): a way back in after its step is done, to change answers.
  const [taste, setTaste] = useState<{ done: number; total: number; locked: boolean } | null>(null);
  useEffect(() => { if (onTaste) tasteApi.state().then(r => setTaste(r.taste && { done: r.taste.done, total: r.taste.total, locked: r.taste.locked })).catch(() => null); }, [onTaste]);
  const [food, setFood] = useState<NutritionDay | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [told, setTold] = useState('');
  const [nope, setNope] = useState('');
  const [cheer, setCheer] = useState('');
  const photo = useRef<HTMLInputElement>(null);
  const isToday = day === today;

  const load = useCallback(() => {
    healthPlanApi.day(day).then(r => { setFood(r.nutrition); setError(''); }, e => setError((e as Error).message || 'Your food couldn’t load.'));
  }, [day]);
  useEffect(load, [load]);

  const run = async (what: string, fn: () => Promise<{ nutrition: NutritionDay }>, done = '') => {
    setBusy(what); setError(''); setCheer('');
    try {
      setFood((await fn()).nutrition);
      if (done) { setCheer(done); kidSound.chime(); }
      return true;
    } catch (e) {
      setError((e as Error).message || 'That didn’t work. Try again?');
      return false;
    } finally { setBusy(null); }
  };
  // A change answers with today's log; on yesterday's page read that day back.
  const after = (fn: () => Promise<{ nutrition: NutritionDay }>) => async () => {
    const r = await fn();
    return isToday ? r : healthPlanApi.day(day);
  };

  const tell = async (e: FormEvent) => {
    e.preventDefault();
    const text = told.trim();
    if (!text) return;
    if (await run('tell', after(() => healthPlanApi.describe(text, day)), `Got it: ${text}!`)) setTold('');
  };
  const snap = async (file: File | undefined) => {
    if (!file) return;
    await run('photo', after(async () => healthPlanApi.scan({ ...(await photoBody(file)), eaten_on: day })), 'Athena saw it and wrote it down!');
  };
  const again = (f: NutritionFavorite, starred: boolean) => run(f.uuid, after(() => (starred ? healthPlanApi.logFavorite(f.uuid, day) : healthPlanApi.repeatEntry(f.uuid, day))), `${f.label}, logged!`);
  const water = () => run('water', after(() => healthPlanApi.addEntry({ water_oz: CUP_OZ, eaten_on: day })), 'Splash! One more cup.');
  const remove = (e: NutritionEntry) => run(e.uuid, after(() => healthPlanApi.removeEntry(e.uuid)));
  const star = (e: NutritionEntry) => run(`star-${e.uuid}`, after(() => (e.favorite ? healthPlanApi.removeFavorite(e.favorite) : healthPlanApi.starEntry(e.uuid))), e.favorite ? '' : `${e.label} is a favorite now!`);
  const dislike = async (ev: FormEvent) => {
    ev.preventDefault();
    const label = nope.trim();
    if (label && await run('nope', after(() => healthPlanApi.addDislike(label)))) setNope('');
  };
  const undislike = (d: FoodDislike) => run(d.uuid, after(() => healthPlanApi.removeDislike(d.uuid)));

  if (!food) return <div className="kid-food kid-loading"><p>{error || 'Opening your food…'}</p></div>;
  const meals = food.entries.filter(e => !(e.water_oz && e.label === 'Water'));
  const cups = Math.round(((food.totals.water_oz || 0) / CUP_OZ) * 10) / 10;
  const favorites = food.favorites || [];
  // Water has its own cups.
  const recent = (food.recent || []).filter(f => f.label !== 'Water').slice(0, 8);

  return (
    <div className="kid-food">
      <div className="kid-food-days" role="group" aria-label="Which day">
        <button type="button" className={`kid-btn${isToday ? ' kid-btn-primary' : ''}`} aria-pressed={isToday} onClick={() => setDay(today)}>Today</button>
        <button type="button" className={`kid-btn${!isToday ? ' kid-btn-primary' : ''}`} aria-pressed={!isToday} onClick={() => setDay(yesterdayOf(today))}>Yesterday</button>
      </div>
      {cheer && <p className="kid-note kid-food-cheer" role="status">🎉 {cheer}</p>}
      {error && <p className="kid-note kid-note-warn" role="alert">{error}</p>}

      <div className="kid-two">
        <section className="kid-card kid-food-add">
          <header><span aria-hidden>🍽️</span><h2>What did you eat?</h2></header>
          <form onSubmit={e => void tell(e)}>
            <input value={told} onChange={e => setTold(e.target.value)} placeholder="Two pancakes and a banana" maxLength={200} enterKeyHint="send" aria-label="Tell Athena what you ate" disabled={!!busy} />
            <button type="submit" className="kid-btn kid-btn-primary" disabled={!!busy || !told.trim()}>{busy === 'tell' ? 'Looking…' : 'Tell Athena'}</button>
          </form>
          <button type="button" className="kid-btn kid-food-photo" disabled={!!busy} onClick={() => photo.current?.click()}>📷 {busy === 'photo' ? 'Athena is looking…' : 'Take a picture'}</button>
          <input ref={photo} type="file" accept="image/*" capture="environment" hidden onChange={e => { void snap(e.target.files?.[0]); e.target.value = ''; }} />
        </section>

        <section className="kid-card kid-food-water">
          <header><span aria-hidden>💧</span><h2>Water</h2></header>
          <p className="kid-food-cups" aria-label={`${cups} cups ${isToday ? 'today' : 'yesterday'}`}>
            {Array.from({ length: Math.max(6, Math.ceil(cups)) }, (_, i) => <span key={i} className={i < Math.floor(cups) ? 'on' : ''} aria-hidden>🥤</span>)}
          </p>
          <button type="button" className="kid-btn kid-btn-primary" disabled={!!busy} onClick={() => void water()}>+ 1 cup</button>
        </section>
      </div>

      <section className="kid-card">
        <header><span aria-hidden>📋</span><h2>{isToday ? 'Today' : 'Yesterday'}</h2><div className="kid-card-aside"><span className="kid-pill">{meals.length}</span></div></header>
        {meals.length ? <ul className="kid-food-list">{meals.map(e => (
          <li key={e.uuid}>
            <span className="kid-food-when">{when(e)}</span>
            <b>{e.portions && e.portions !== 1 ? `${e.portions} × ` : ''}{e.label}</b>
            {e.source === 'photo' || e.source === 'described' ? <small>Athena wrote this</small> : null}
            <button type="button" className={`kid-food-star${e.favorite ? ' on' : ''}`} disabled={!!busy} aria-pressed={!!e.favorite} aria-label={e.favorite ? `${e.label} is a favorite` : `Make ${e.label} a favorite`} onClick={() => void star(e)}>{e.favorite ? '⭐' : '☆'}</button>
            <button type="button" className="kid-food-x" disabled={!!busy} aria-label={`Take ${e.label} off`} onClick={() => void remove(e)}>✕</button>
          </li>
        ))}</ul> : <p className="kid-note">Nothing yet. Tell Athena what you ate!</p>}
      </section>

      <div className="kid-two">
        <section className="kid-card">
          <header><span aria-hidden>⭐</span><h2>My favorites</h2></header>
          {favorites.length ? <div className="kid-food-chips">{favorites.map(f => <button key={f.uuid} type="button" className="kid-food-chip" disabled={!!busy} onClick={() => void again(f, true)}>+ {f.label}</button>)}</div>
            : <p className="kid-note">Tap ☆ on something you ate to keep it here.</p>}
          {recent.length > 0 && <>
            <h3 className="kid-food-sub">Had it before</h3>
            <div className="kid-food-chips">{recent.map(f => <button key={f.uuid} type="button" className="kid-food-chip kid-food-chip-dim" disabled={!!busy} onClick={() => void again(f, false)}>+ {f.label}</button>)}</div>
          </>}
        </section>

        <section className="kid-card">
          <header><span aria-hidden>🙅</span><h2>I don’t like</h2></header>
          {food.dislikes?.length ? <div className="kid-food-chips">{food.dislikes.map(d => <span key={d.uuid} className="kid-food-chip kid-food-nope">{d.label}<button type="button" disabled={!!busy} aria-label={`I like ${d.label} now`} onClick={() => void undislike(d)}>✕</button></span>)}</div>
            : <p className="kid-note">Athena keeps these out of meal ideas.</p>}
          <form className="kid-food-nope-add" onSubmit={e => void dislike(e)}>
            <input value={nope} onChange={e => setNope(e.target.value)} placeholder={DISLIKE_PROMPT} maxLength={120} aria-label="A food you don't like" disabled={!!busy} />
            <button type="submit" className="kid-btn" disabled={!!busy || !nope.trim()}>Add</button>
          </form>
        </section>
      </div>
      {taste && onTaste && (
        <button type="button" className="kid-btn kid-food-taste" onClick={onTaste}>🍓 The Great Taste Quest <small>{taste.locked ? 'Opens soon!' : `${taste.done} / ${taste.total} foods`}</small></button>
      )}
      <p className="kid-note kid-food-fine">Your grown-up can see your food log too.</p>
    </div>
  );
}
