import { useEffect, useState } from 'react';
import { tasteApi, type TasteState } from '../api/kid';
import './kid.css';

/**
 * A kid's Food tab. Kids don't log food (owner, 12-18): a parent keeps a
 * child's log from their own Nutrition page. What's here is the Great Taste
 * Quest: how far they've got, a way in, and what they've said so far. It stays
 * after the quest's step is done, so they can go back and change answers.
 */
export function KidFood({ onTaste }: { onTaste?: () => void }) {
  const [taste, setTaste] = useState<TasteState | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    tasteApi.state()
      .then(r => setTaste(r.taste))
      .catch(() => setError("Athena can't reach the food list right now. Try again in a minute."))
      .finally(() => setLoaded(true));
  }, []);

  const when = taste?.opensAt ? new Date(taste.opensAt).toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' }) : '';
  const loves = taste?.foods.filter(f => f.rating === 5).map(f => f.name) || [];
  const tryList = taste?.foods.filter(f => f.answer === 'want_to_try').map(f => f.name) || [];
  const pct = taste ? Math.round((taste.done / taste.total) * 100) : 0;

  return (
    <div className="kid-food">
      <section className="kid-card kid-food-quest">
        <header><span aria-hidden>🍓</span><h2>The Great Taste Quest</h2></header>
        {!loaded && <p className="kid-note">Loading…</p>}
        {error && <p className="kid-note kid-note-warn">{error}</p>}
        {loaded && !error && !taste && <p className="kid-note">No food quest right now. When Athena has one, it shows up here.</p>}
        {taste?.locked && <p className="kid-food-lead">It opens <b>{when}</b>. Get your taste buds ready!</p>}
        {taste && !taste.locked && (
          <>
            <p className="kid-food-lead">{taste.finished ? `You rated all ${taste.total} foods!` : `Rate ${taste.total} foods for Athena: give each one stars, or say you want to try it.`}</p>
            <div className="kid-food-progress" aria-label={`${taste.done} of ${taste.total} foods`}><div><i style={{ width: `${pct}%` }} /></div><b>{taste.done} / {taste.total}</b></div>
            {onTaste && <button type="button" className="kid-btn kid-btn-primary" onClick={onTaste}>{taste.finished ? '✏️ Change my answers' : taste.done ? '🍓 Keep going' : '🍓 Start the Taste Quest'}</button>}
            {loves.length > 0 && <p className="kid-food-list-line"><b>⭐ Your five-star foods:</b> {loves.join(', ')}</p>}
            {tryList.length > 0 && <p className="kid-food-list-line"><b>🤔 Your try list:</b> {tryList.join(', ')}</p>}
          </>
        )}
      </section>
    </div>
  );
}
