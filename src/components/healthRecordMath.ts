import type { BpMean, BpSitting, BpWeek, LabHistory, LabPage, LabProblem, LabResult, LabRowDraft } from '../api/healthRecords';

/** Arithmetic for the Blood pressure and Labs screens. Nothing here judges a number. */

const DAY = 86400000;
const noon = (date: string) => Date.parse(`${date}T12:00:00Z`);
export const addDays = (date: string, n: number) => new Date(noon(date) + n * DAY).toISOString().slice(0, 10);
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

export interface BpAverage { systolic: number; diastolic: number; sittings: number }
/** The average of whole sittings inside [from, to]; null when there are none. */
export function bpAverage(sittings: BpSitting[], from: string, to: string, keep: (s: BpSitting) => boolean = () => true): BpAverage | null {
  const inside = sittings.filter(s => s.taken_on >= from && s.taken_on <= to && keep(s));
  const each = (key: 'systolic' | 'diastolic') => Math.round(mean(inside.map(s => mean(s.readings.map(r => r[key])))));
  return inside.length ? { systolic: each('systolic'), diastolic: each('diastolic'), sittings: inside.length } : null;
}

// --- "Measure for a week" ----------------------------------------------------------

export const BP_CATEGORY = { normal: 'normal range', elevated: 'elevated range', stage1: 'stage 1 range', stage2: 'stage 2 range' } as const;
const dayWords = (date: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) => new Date(noon(date)).toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
export const clock12 = (hhmm: string) => `${Number(hhmm.slice(0, 2)) % 12 || 12}:${hhmm.slice(3, 5)} ${Number(hhmm.slice(0, 2)) < 12 ? 'AM' : 'PM'}`;

/** "This evening at 8:30 PM", "Tomorrow morning at 7:30 AM"; "now" for one that's open. */
export function nextWords(w: BpWeek): string {
  if (!w.next) return '';
  const { date, part, status } = w.next;
  const day = date === w.today ? `This ${part}` : date === addDays(w.today, 1) ? `Tomorrow ${part}` : `${dayWords(date, { weekday: 'long' })} ${part}`;
  return status === 'due' ? `${day}, now` : `${day} at ${clock12(w[part])}`;
}

/** The finished week as plain text, to paste to a doctor. Only what was measured. */
export function doctorText(w: BpWeek): string {
  const r = w.report;
  if (!r?.overall) return '';
  const line = (name: string, a: BpMean | null) => (a ? [`${name}: ${a.systolic}/${a.diastolic} mm Hg${a.pulse ? `, pulse ${a.pulse}` : ''} (${a.sittings} ${a.sittings === 1 ? 'session' : 'sessions'})`] : []);
  const cell = (date: string, part: string) => { const s = w.slots.find(x => x.date === date && x.part === part); return s?.systolic ? `${s.systolic}/${s.diastolic}` : '-'; };
  return [
    `Home blood pressure, ${dayWords(w.starts_on)} to ${dayWords(w.ends_on, { month: 'short', day: 'numeric', year: 'numeric' })}`,
    ...line('Average', r.overall), ...line('Mornings', r.morning), ...line('Evenings', r.evening),
    '', 'Day: morning, evening',
    ...weekDays(w).map(d => `${dayWords(d, { weekday: 'short', month: 'short', day: 'numeric' })}: ${cell(d, 'morning')}, ${cell(d, 'evening')}`),
  ].join('\n');
}
export const weekDays = (w: Pick<BpWeek, 'starts_on'>) => Array.from({ length: 7 }, (_, i) => addDays(w.starts_on, i));

export interface LabPoint extends LabResult { on: string; report: string; fasting: boolean | null }
export interface LabSeries { key: string; name: string; group: string; unit: string | null; /** Newest first. */ points: LabPoint[] }
const keyOf = (r: { marker: string | null; printed_name: string }) => r.marker || `name:${r.printed_name.trim().toLowerCase()}`;

/** Every test they have, in the catalog's order, tests it doesn't know last. */
export function seriesOf(data: LabHistory): LabSeries[] {
  const found = new Map<string, LabSeries>();
  for (const report of data.reports) for (const r of report.results) {
    const key = keyOf(r);
    const s = found.get(key) ?? { key, name: r.name, group: data.markers.find(m => m.id === r.marker)?.group ?? 'other', unit: r.unit, points: [] };
    s.points.push({ ...r, on: report.collected_on, report: report.uuid, fasting: report.fasting });
    found.set(key, s);
  }
  const at = (key: string) => { const i = data.markers.findIndex(m => m.id === key); return i < 0 ? Infinity : i; };
  return [...found.values()].sort((a, b) => (at(a.key) === at(b.key) ? a.name.localeCompare(b.name) : at(a.key) - at(b.key)));
}

/** At most two decimals more than it needs: 154.68, 5.2, 1.05, 93. */
export const tidy = (n: number) => String(Math.round(n * 100) / 100);
export const valueWords = (r: Pick<LabResult, 'comparator' | 'value'>) => `${r.comparator ?? ''}${tidy(r.value)}`;
export const rangeWords = (r: Pick<LabResult, 'ref_low' | 'ref_high'>) =>
  r.ref_low != null && r.ref_high != null ? `${tidy(r.ref_low)}–${tidy(r.ref_high)}` : r.ref_high != null ? `up to ${tidy(r.ref_high)}` : r.ref_low != null ? `${tidy(r.ref_low)} or more` : null;

/** Since the one before, in its unit; null with one result, or when either is only "less than" or "more than" something. */
export function changeOf(points: LabPoint[]): number | null {
  const [now, before] = points;
  return !now || !before || now.comparator || before.comparator || now.unit !== before.unit ? null : Math.round((now.value - before.value) * 100) / 100;
}

// --- The check sheet -------------------------------------------------------------

export interface SheetRow extends LabRowDraft { id: number; keep: boolean; problems: LabProblem[] }
let nextId = 1;
export const newRow = (over: Partial<SheetRow> = {}): SheetRow => ({ id: nextId++, marker: null, name: '', value: '', unit: '', range: '', flag: '', keep: true, confirmed: false, problems: [], ...over });

/** Still needs a person: a `must` until it's edited, anything else until it's confirmed. Rows left out don't. */
export const isOpen = (r: SheetRow) => r.keep && r.problems.some(p => p.must || !r.confirmed);

/** An edited row drops what was said about it; the server reads it again on Save. */
export const editRow = (r: SheetRow, change: Partial<LabRowDraft>): SheetRow => ({ ...r, ...change, confirmed: false, problems: [] });

const same = (a: LabRowDraft, b: LabRowDraft) => a.value.trim() === b.value.trim() && a.unit.trim().toLowerCase() === b.unit.trim().toLowerCase();
/** A page belongs to the sheet when it's dated the same, or carries the same accession number, or one of them says neither. */
export const samePage = (sheet: { collected_on: string; accession: string | null }, page: LabPage) =>
  !!(page.accession && page.accession === sheet.accession) || !page.collected_on || !sheet.collected_on || page.collected_on === sheet.collected_on;

/**
 * Add a page's rows to the sheet. A test already there with the same value is
 * the pages overlapping, and is dropped; a different value is kept and asked
 * about. Tests outside the catalog, and results already saved, start left out.
 */
export function mergePage(rows: SheetRow[], page: LabPage): SheetRow[] {
  const out = [...rows];
  for (const r of page.results) {
    const key = keyOf({ marker: r.marker, printed_name: r.name });
    const twin = out.find(o => keyOf({ marker: o.marker, printed_name: o.name }) === key);
    if (twin && same(twin, r)) continue;
    const clash: LabProblem[] = twin ? [{ field: 'name', reason: `Another page says ${twin.value} ${twin.unit}`.trim() + '. Keep the right one.', must: true }] : [];
    out.push(newRow({ ...r, confirmed: false, keep: !!r.marker && !r.problems.some(p => p.field === 'duplicate'), problems: [...clash, ...r.problems] }));
  }
  return out;
}
/** What needs a look first, then the rest, then what's left out; each in the order printed. */
export const sheetOrder = (rows: SheetRow[]) => {
  const rank = (r: SheetRow) => (!r.keep ? 2 : r.problems.length ? 0 : 1);
  return rows.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).map(x => x.r);
};

// --- The chart's axis --------------------------------------------------------------

/** Four or so round steps around the values: 5.2 and 5.5 get tenths, 120 and 180 get twenties. */
export function axisOf(values: number[]): { lo: number; hi: number; step: number; ticks: number[] } {
  let min = Math.min(...values), max = Math.max(...values);
  if (min === max) { const pad = Math.abs(min) * 0.1 || 1; min -= pad; max += pad; }
  const raw = (max - min) / 3;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(m => m * power).find(s => s >= raw)!;
  const first = Math.floor(min / step + 1e-9), last = Math.ceil(max / step - 1e-9);
  const ticks = Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(10)));
  return { lo: ticks[0], hi: ticks[ticks.length - 1], step, ticks };
}

/** A day some months on, kept inside a shorter month: Nov 30 + 3 is Feb 28. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
