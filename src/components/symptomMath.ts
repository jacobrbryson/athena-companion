import type { SymptomEntry } from '../api/symptoms';

/** The symptom screen's arithmetic. Counts of what was logged; nothing here guesses at a cause. */

const DAY = 86400000;
const noon = (date: string) => Date.parse(`${date}T12:00:00Z`);
export const addDays = (date: string, n: number) => new Date(noon(date) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((noon(to) - noon(from)) / DAY);
const later = (a: string, b: string) => (a > b ? a : b);
const earlier = (a: string, b: string) => (a < b ? a : b);

/** The days it touched inside [from, to]. One still going runs to `to`, which the caller keeps at today or before. */
export function daysOf(e: Pick<SymptomEntry, 'started_on' | 'ended_on'>, from: string, to: string): string[] {
  const start = later(e.started_on, from);
  const end = earlier(e.ended_on ?? to, to);
  return end < start ? [] : Array.from({ length: daysBetween(start, end) + 1 }, (_, i) => addDays(start, i));
}

type DayOf = { entries: SymptomEntry[]; worst: number | null };
/** What was going on each day, and the worst rating among them (null when none was rated). */
export function byDay(entries: SymptomEntry[], from: string, to: string): Map<string, DayOf> {
  const days = new Map<string, DayOf>();
  for (const e of entries) for (const d of daysOf(e, from, to)) {
    const day = days.get(d) ?? { entries: [], worst: null };
    day.entries.push(e);
    if (e.severity != null) day.worst = Math.max(day.worst ?? 0, e.severity);
    days.set(d, day);
  }
  return days;
}

export interface SymptomTotal { name: string; times: number; days: number; average: number | null; last: string; ongoing: boolean }
/** Each symptom in [from, today], most days first. Two entries on one day are one day. */
export function totalsOf(entries: SymptomEntry[], from: string, today: string): SymptomTotal[] {
  const groups = new Map<string, SymptomEntry[]>();
  for (const e of entries) {
    if (!daysOf(e, from, today).length) continue;
    const key = e.name.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  return [...groups.values()].map(list => {
    const rated = list.filter(e => e.severity != null);
    return {
      name: list[0].name, times: list.length,
      days: new Set(list.flatMap(e => daysOf(e, from, today))).size,
      average: rated.length ? Math.round((rated.reduce((n, e) => n + e.severity!, 0) / rated.length) * 10) / 10 : null,
      last: list.reduce((d, e) => later(d, earlier(e.ended_on ?? today, today)), from),
      ongoing: list.some(e => e.ongoing),
    };
  }).sort((a, b) => b.days - a.days || b.times - a.times || a.name.localeCompare(b.name));
}

type Kind = { kind: string; name: string };
const COMMON = ['headache', 'sinus', 'constipation', 'stomach_pain', 'fatigue', 'back_pain'];
/** The quick buttons: the kinds they log most, then common ones. "Other" needs words, so it never gets one. */
export function quickKinds(entries: SymptomEntry[], kinds: Kind[], max = 6): Kind[] {
  const count = new Map<string, number>();
  for (const e of entries) if (e.kind !== 'other') count.set(e.kind, (count.get(e.kind) ?? 0) + 1);
  const mine = [...count].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return [...new Set([...mine, ...COMMON])].flatMap(k => kinds.find(x => x.kind === k) ?? []).slice(0, max);
}

/** The month's cells, Monday first, with nulls before the 1st. `month` is YYYY-MM. */
export function monthCells(month: string): (string | null)[] {
  const first = `${month}-01`;
  const lead = (new Date(noon(first)).getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  return [...Array<null>(lead).fill(null), ...Array.from({ length }, (_, i) => addDays(first, i))];
}
export const addMonths = (month: string, n: number) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);

/** "today", "yesterday", "12 days ago". */
export function agoWords(date: string, today: string): string {
  const n = daysBetween(date, today);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
}
