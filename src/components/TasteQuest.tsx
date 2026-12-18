import { useCallback, useEffect, useRef, useState } from 'react';
import { AthenaAvatar } from './AthenaAvatar';
import { kidSound, tasteApi as kidTasteApi, type TasteAnswer, type TasteFood, type TasteState } from '../api/kid';

/** Where the game's answers go: a kid's mission (default), or a grown-up's own from their Nutrition page (12-17). */
export type TasteApi = typeof kidTasteApi;
import './kid.css';

/**
 * The Great Taste Quest (owner, 12-17): one food at a time, with its painted
 * picture. 1-5 stars, "I want to try it!", or "never had it". Athena's lines
 * come from the server, authored and picked by code; this only shows them.
 * Locked with a countdown until the mission's start time.
 */

const GROUP_EMOJI: Record<string, string> = { fruit: '🍓', veg: '🥦', meal: '🍽️', breakfast: '🥞', protein: '🍗', dairy: '🧀', snack: '🥨', side: '🍟', grain: '🌾', treat: '🍫' };

// Pictures are painted once on the server; keep each blob URL for the whole visit.
const pictures = new Map<string, Promise<string>>();
let imageApi: TasteApi = kidTasteApi;
function picture(key: string) {
  if (!pictures.has(key)) pictures.set(key, imageApi.image(key).then(b => URL.createObjectURL(b)).catch(err => { pictures.delete(key); throw err; }));
  return pictures.get(key)!;
}

function FoodPicture({ food, small = false }: { food: TasteFood; small?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    picture(food.key).then(u => { if (live) setUrl(u); }).catch(() => null);
    return () => { live = false; };
  }, [food.key]);
  return (
    <div className={`taste-pic${small ? ' taste-pic-sm' : ''}${url ? ' has' : ''}`}>
      {url ? <img src={url} alt={food.name} /> : <span aria-hidden>{GROUP_EMOJI[food.group] || '🍽️'}</span>}
    </div>
  );
}

function Countdown({ opensAt }: { opensAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  const left = Math.max(0, new Date(opensAt).getTime() - now);
  const h = Math.floor(left / 3600000);
  const m = Math.floor((left % 3600000) / 60000);
  const s = Math.floor((left % 60000) / 1000);
  const when = new Date(opensAt).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' });
  return (
    <div className="taste-locked">
      <p className="taste-clock">{h > 0 ? `${h}h ` : ''}{String(m).padStart(2, '0')}m {String(s).padStart(2, '0')}s</p>
      <p>The Taste Quest opens <b>{when}</b>.</p>
    </div>
  );
}

/** Athena's lines, one after another, each on screen long enough to read. */
function useAthenaLines() {
  const [line, setLine] = useState<string | null>(null);
  const queue = useRef<string[]>([]);
  const timer = useRef<number | null>(null);
  const next = useCallback(() => {
    const l = queue.current.shift();
    setLine(l ?? null);
    timer.current = l ? window.setTimeout(next, Math.max(2600, l.length * 70)) : null;
  }, []);
  const say = useCallback((lines: string[] | null | undefined) => {
    if (!lines?.length) return;
    queue.current = [...lines];
    if (timer.current) window.clearTimeout(timer.current);
    next();
  }, [next]);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  return { line, say };
}

function Stars({ value, onPick, disabled }: { value?: number | null; onPick: (n: number) => void; disabled: boolean }) {
  const [hover, setHover] = useState(0);
  return (
    <div className="taste-stars" role="radiogroup" aria-label="How much do you like it?" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} disabled={disabled}
          className={n <= (hover || value || 0) ? 'on' : ''} onMouseEnter={() => setHover(n)} onClick={() => onPick(n)}>★</button>
      ))}
      <div className="taste-star-words" aria-hidden><span>Yuck</span><span>Love it!</span></div>
    </div>
  );
}

const answerBadge = (f: TasteFood) => (f.answer === 'rated' ? `${'★'.repeat(f.rating || 0)}` : f.answer === 'want_to_try' ? '🤔' : f.answer === 'never' ? '—' : '');

export function TasteQuest({ onClose, api = kidTasteApi }: { onClose: () => void; api?: TasteApi }) {
  imageApi = api;
  const tasteApi = api;
  const [state, setState] = useState<TasteState | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [pop, setPop] = useState(0);
  const { line, say } = useAthenaLines();

  const load = useCallback(async () => {
    try {
      const r = await tasteApi.state();
      setState(r.taste);
      say(r.taste?.say);
    } catch {
      setNote("Athena can't reach the food list right now. Try again in a minute.");
    } finally {
      setLoaded(true);
    }
  }, [say, tasteApi]);
  useEffect(() => { void load(); }, [load]);

  // When the countdown ends, open without a reload.
  useEffect(() => {
    if (!state?.locked || !state.opensAt) return;
    const ms = new Date(state.opensAt).getTime() - Date.now();
    const t = window.setTimeout(() => void load(), Math.max(1000, ms + 1500));
    return () => window.clearTimeout(t);
  }, [state?.locked, state?.opensAt, load]);

  const foods = state?.foods || [];
  const current = picked ? foods.find(f => f.key === picked) : foods.find(f => !f.answer);
  const upcoming = foods.filter(f => !f.answer && f.key !== current?.key).slice(0, 2);
  // Paint ahead: start the next two pictures loading.
  useEffect(() => { upcoming.forEach(f => void picture(f.key).catch(() => null)); }, [upcoming.map(f => f.key).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const answer = async (food: TasteFood, a: TasteAnswer, rating?: number) => {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      const r = await tasteApi.rate(food.key, a, rating);
      const wasDone = state?.finished;
      setState(r.taste);
      setPicked(null);
      setPop(p => p + 1);
      say(r.taste.say);
      if (r.taste.finished && !wasDone) kidSound.chime();
    } catch (err) {
      setNote(err instanceof Error && err.message ? err.message : "That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const pct = state ? Math.round((state.done / state.total) * 100) : 0;
  const tryList = foods.filter(f => f.answer === 'want_to_try');
  const loves = foods.filter(f => f.rating === 5);

  return (
    <div className="taste" role="dialog" aria-label="The Great Taste Quest">
      <header className="taste-head">
        <span aria-hidden>🍓</span>
        <h2>The Great Taste Quest</h2>
        <button type="button" className="kid-btn" onClick={onClose} aria-label="Close">✕</button>
      </header>

      {state && !state.locked && (
        <div className="taste-progress" aria-label={`${state.done} of ${state.total} foods`}>
          <div className="taste-bar"><i style={{ width: `${pct}%` }} /></div>
          <b>{state.done} / {state.total}</b>
        </div>
      )}

      <div className={`taste-athena${line ? ' talking' : ''}`} aria-live="polite">
        <AthenaAvatar className="taste-face" />
        {line ? <p key={line} className="taste-bubble">{line}</p> : <p className="taste-bubble taste-bubble-quiet">…</p>}
      </div>

      {!loaded && <p className="taste-note">Loading the menu…</p>}
      {loaded && !state && !note && <p className="taste-note">There's no Taste Quest going right now.</p>}

      {state?.locked && state.opensAt && <Countdown opensAt={state.opensAt} />}

      {state && !state.locked && current && (
        <section key={`${current.key}:${pop}`} className="taste-card">
          {picked && <p className="taste-changing">Changing your answer</p>}
          <FoodPicture food={current} />
          <h3>{current.name}</h3>
          <Stars value={current.answer === 'rated' ? current.rating : null} disabled={busy} onPick={n => void answer(current, 'rated', n)} />
          <div className="taste-other">
            <button type="button" className={`kid-btn taste-try${current.answer === 'want_to_try' ? ' on' : ''}`} disabled={busy} onClick={() => void answer(current, 'want_to_try')}>🤔 I want to try it!</button>
            <button type="button" className={`kid-btn taste-never${current.answer === 'never' ? ' on' : ''}`} disabled={busy} onClick={() => void answer(current, 'never')}>🙅 Never had it</button>
          </div>
          {picked && <button type="button" className="kid-btn taste-cancel" onClick={() => setPicked(null)}>Keep it the same</button>}
        </section>
      )}

      {state && !state.locked && !current && (
        <section className="taste-card taste-done">
          <p className="taste-trophy" aria-hidden>🏆</p>
          <h3>All {state.total} foods!</h3>
          {loves.length > 0 && <p><b>Your five-star foods:</b> {loves.map(f => f.name).join(', ')}</p>}
          {tryList.length > 0 && <p><b>Your try list:</b> {tryList.map(f => f.name).join(', ')}</p>}
          <p className="taste-note">You can change any answer below.</p>
        </section>
      )}

      {note && <p className="taste-note taste-warn">{note}</p>}

      {state && !state.locked && state.done > 0 && (
        <section className="taste-answers">
          <button type="button" className="kid-btn taste-answers-toggle" onClick={() => setShowAll(v => !v)} aria-expanded={showAll}>
            {showAll ? 'Hide my answers' : `See my answers (${state.done})`}
          </button>
          {showAll && (
            <ul>
              {foods.filter(f => f.answer).map(f => (
                <li key={f.key}>
                  <button type="button" onClick={() => { setPicked(f.key); setShowAll(false); window.scrollTo({ top: 0 }); }}>
                    <FoodPicture food={f} small />
                    <span>{f.name}</span>
                    <em>{answerBadge(f)}</em>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
