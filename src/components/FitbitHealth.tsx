import type { FitbitDay, FitbitNight, FitbitSummary } from '../api/dashboard';
import { localDay } from '../api/healthPlan';
import { Delta, Icon, Spark, avg, hm, noon, shortDate } from './HealthPage';

/**
 * The Health page for someone whose wearable is a Fitbit (or Pixel Watch).
 *
 * Google gives no readiness, recovery or strain score, so there is no ring and
 * no GO/REST verdict here: only what the watch measured, against the person's
 * own week. A missing number says so rather than showing a zero.
 */

const DAY = 86400000;
const UNREAD: Record<string, string> = {
  resting_heart_rate: 'resting heart rate', hrv_ms: 'HRV', spo2_percent: 'blood oxygen', respiratory_rate: 'breathing rate',
  steps: 'steps', active_zone_minutes: 'active zone minutes', sleep: 'sleep', workouts: 'workouts',
};

/** One night per date, newest first: naps left out, the longest stretch when there are two. */
export function fitbitNights(sleep: FitbitNight[]): FitbitNight[] {
  const byDate = new Map<string, FitbitNight>();
  for (const s of sleep) {
    if (s.nap) continue;
    const held = byDate.get(s.date);
    if (!held || s.hours_asleep > held.hours_asleep) byDate.set(s.date, s);
  }
  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** The newest day that has this number, and how it sits against the week before it. */
function latest(days: FitbitDay[], key: keyof Omit<FitbitDay, 'date'>) {
  const rows = days.filter(d => d[key] != null);
  const row = rows[0];
  const base = avg(rows.slice(1, 8).map(d => d[key]));
  return { value: row?.[key] ?? null, date: row?.date ?? null, delta: row && base != null && rows.length >= 4 ? row[key]! - base : null };
}

/** Athena's lines at the top: last night and resting heart rate against the week. */
export function fitbitTake(data: FitbitSummary | null): string[] {
  if (!data) return ['I can’t read your Fitbit right now, so I can’t say how your body is doing.'];
  // Every read answered and none had anything: the account, not the night.
  if (!data.days.length && !data.sleep.length && !data.workouts.length && !data.unavailable.length) return [
    'Your Fitbit is connected, but Google has no data for that account in the last two weeks.',
    'Check which Google account the Google Health app on your phone uses. If it’s a different one, disconnect Fitbit in Connected apps and connect that account. If it’s the same, open the app and let your watch sync.',
  ];
  const nights = fitbitNights(data.sleep);
  const night = nights[0];
  const usual = nights.length >= 4 ? avg(nights.slice(1, 8).map(n => n.hours_asleep)) : null;
  const rhr = latest(data.days, 'resting_heart_rate');
  const lines: string[] = [];
  if (night) {
    const off = usual == null ? null : night.hours_asleep - usual;
    const when = night.date === localDay() ? 'last night' : `on ${shortDate(night.date)}`;
    lines.push(`You slept ${hm(night.hours_asleep)} ${when}${off == null ? '' : Math.abs(off) < .25 ? ', right around your usual' : `, ${hm(Math.abs(off))} ${off > 0 ? 'more' : 'less'} than your recent average`}.`);
  }
  if (rhr.value != null && rhr.delta != null) {
    const off = Math.round(rhr.delta);
    lines.push(off === 0 ? `Your resting heart rate is ${rhr.value}, where it usually sits.` : `Your resting heart rate is ${rhr.value}, ${Math.abs(off)} bpm ${off > 0 ? 'above' : 'below'} your recent average.`);
  }
  return lines.length ? lines : ['Nothing from your Fitbit yet. Open the Google Health app on your phone and let the watch sync.'];
}

function WeekBars({ days, pick, unit }: { days: FitbitDay[]; pick: 'steps' | 'active_zone_minutes'; unit: string }) {
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = localDay(new Date(Date.now() - (6 - i) * DAY));
    return { date, value: days.find(d => d.date === date)?.[pick] ?? null };
  });
  const top = Math.max(1, ...week.map(d => d.value ?? 0));
  return <div className="hp-strain-bars">{week.map((d, i) => <span key={d.date} title={`${shortDate(d.date)}: ${d.value == null ? 'no data' : `${d.value.toLocaleString()} ${unit}`}`}>
    <i className={i === 6 ? 'hp-today' : ''} style={{ height: `${d.value == null ? 4 : Math.max(8, (d.value / top) * 100)}%` }} /><small>{noon(d.date).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'narrow' })}</small>
  </span>)}</div>;
}

const series = (days: FitbitDay[], key: keyof Omit<FitbitDay, 'date'>) => Array.from({ length: 7 }, (_, i) => {
  const date = localDay(new Date(Date.now() - (6 - i) * DAY));
  return days.find(d => d.date === date)?.[key] ?? null;
});

/** The five tiles that stand where WHOOP's do. */
export function FitbitTiles({ data, onAsk }: { data: FitbitSummary; onAsk: (text: string) => void }) {
  const nights = fitbitNights(data.sleep);
  const night = nights[0];
  const usual = nights.length >= 4 ? avg(nights.slice(1, 8).map(n => n.hours_asleep)) : null;
  const rhr = latest(data.days, 'resting_heart_rate');
  const hrv = latest(data.days, 'hrv_ms');
  const today = data.days.find(d => d.date === localDay());
  const dated = (date: string | null) => date && date !== localDay() ? shortDate(date) : 'Today';
  return <section className="hp-tiles" aria-label="Today’s numbers">
    <button type="button" className="hp-tile" onClick={() => onAsk('How did I sleep last night?')}>
      <header><span className="hp-badge hp-violet"><Icon name="moon" /></span>Sleep<Icon name="chevron" className="hp-chev" /></header>
      <strong className="hp-big">{night ? hm(night.hours_asleep) : '—'}</strong>
      <p className="hp-sub">{!night ? 'No sleep recorded' : night.date === localDay() ? 'Last night' : shortDate(night.date)}</p>
      <Delta value={night && usual != null ? night.hours_asleep - usual : null} unit="h" better="up" decimals={1} suffix="vs. 7-day avg" />
      <Spark values={Array.from({ length: 7 }, (_, i) => nights.find(n => n.date === localDay(new Date(Date.now() - (6 - i) * DAY)))?.hours_asleep ?? null)} color="#a77bff" />
    </button>
    <button type="button" className="hp-tile" onClick={() => onAsk('How many steps have I been getting this week?')}>
      <header><span className="hp-badge hp-orange"><Icon name="run" /></span>Steps<Icon name="chevron" className="hp-chev" /></header>
      <strong className="hp-big">{today?.steps != null ? today.steps.toLocaleString() : '—'}</strong>
      <p className="hp-sub">{today?.steps != null ? 'So far today' : 'None synced today'}</p>
      <WeekBars days={data.days} pick="steps" unit="steps" />
    </button>
    <button type="button" className="hp-tile" onClick={() => onAsk('How active have I been this week?')}>
      <header><span className="hp-badge hp-green"><Icon name="bolt" /></span>Zone Minutes<Icon name="chevron" className="hp-chev" /></header>
      <strong className="hp-big">{today?.active_zone_minutes ?? '—'}<small> min</small></strong>
      <p className="hp-sub">{today?.active_zone_minutes != null ? 'So far today' : 'None synced today'}</p>
      <WeekBars days={data.days} pick="active_zone_minutes" unit="min" />
    </button>
    <button type="button" className="hp-tile" onClick={() => onAsk('What is my resting heart rate telling you?')}>
      <header><span className="hp-badge hp-red"><Icon name="heart" /></span>Resting HR<Icon name="chevron" className="hp-chev" /></header>
      <strong className="hp-big">{rhr.value ?? '—'}<small> bpm</small></strong>
      <p className="hp-sub">{rhr.value == null ? 'No reading yet' : dated(rhr.date)}</p>
      <Delta value={rhr.delta} unit=" bpm" better="down" suffix="vs. 7-day avg" />
      <Spark values={series(data.days, 'resting_heart_rate')} color="#3ec9ff" />
    </button>
    <button type="button" className="hp-tile" onClick={() => onAsk('What is my HRV telling you?')}>
      <header><span className="hp-badge hp-indigo"><Icon name="pulse" /></span>HRV<Icon name="chevron" className="hp-chev" /></header>
      <strong className="hp-big">{hrv.value != null ? Math.round(hrv.value) : '—'}<small> ms</small></strong>
      <p className="hp-sub">{hrv.value == null ? 'No reading yet' : dated(hrv.date)}</p>
      <Delta value={hrv.delta} unit=" ms" better="up" suffix="vs. 7-day avg" />
      <Spark values={series(data.days, 'hrv_ms')} color="#a46bff" />
    </button>
  </section>;
}

/** Last night in detail, and recent workouts: what stands where Wellness does. */
export function FitbitSide({ data, onAsk }: { data: FitbitSummary; onAsk: (text: string) => void }) {
  const night = fitbitNights(data.sleep)[0];
  const oxygen = latest(data.days, 'spo2_percent');
  const breathing = latest(data.days, 'respiratory_rate');
  const mins = (m: number | null) => m == null ? '—' : hm(m / 60);
  const rows = [
    { icon: 'moon', label: 'Deep sleep', value: mins(night?.deep_minutes ?? null) },
    { icon: 'brain', label: 'REM sleep', value: mins(night?.rem_minutes ?? null) },
    { icon: 'moon', label: 'Light sleep', value: mins(night?.light_minutes ?? null) },
    { icon: 'bolt', label: 'Awake', value: mins(night?.awake_minutes ?? null) },
    { icon: 'shield', label: 'Blood oxygen', value: oxygen.value == null ? '—' : `${oxygen.value}%` },
    { icon: 'bolt', label: 'Breathing rate', value: breathing.value == null ? '—' : `${breathing.value} /min` },
  ];
  return <>
    {data.unavailable.length > 0 && <p className="dashboard-notice" role="status">Fitbit didn’t share {data.unavailable.map(k => UNREAD[k] || k).join(', ')}. If that keeps happening, reconnect it and leave every box ticked on Google’s screen.</p>}
    <section className="hp-panel hp-wellness">
      <header><h2>{!night || night.date === localDay() ? 'Last night' : `Night of ${shortDate(night.date)}`}</h2><button type="button" className="hp-link" onClick={() => onAsk('Walk me through last night’s sleep: stages, breathing and blood oxygen.')}>View details <Icon name="arrowRight" /></button></header>
      <ul>{rows.map(r => <li key={r.label}><button type="button" onClick={() => onAsk(`Tell me about my ${r.label.toLowerCase()} lately.`)}>
        <span className={`hp-badge hp-badge-lg hp-w-${r.icon}`}><Icon name={r.icon} /></span>
        <div><strong>{r.label}</strong></div><em>{r.value}</em>
      </button></li>)}</ul>
    </section>
    <section className="hp-panel hp-wellness">
      <header><h2>Recent workouts</h2></header>
      {data.workouts.length ? <ul>{data.workouts.slice(0, 5).map(w => <li key={`${w.start}-${w.name}`}><button type="button" onClick={() => onAsk(`How was my ${w.name.toLowerCase()} on ${shortDate(w.date)}?`)}>
        <span className="hp-badge hp-badge-lg hp-w-bolt"><Icon name="run" /></span>
        <div><strong>{w.name}</strong><small>{[shortDate(w.date), w.average_heart_rate != null && `${w.average_heart_rate} bpm avg`, w.calories != null && `${w.calories} kcal`].filter(Boolean).join(' · ')}</small></div>
        <em>{w.minutes != null ? `${w.minutes} min` : ''}</em>
      </button></li>)}</ul> : <p className="hp-empty">No workouts recorded in the last two weeks.</p>}
    </section>
  </>;
}
