import { api } from './client';
import { localDay } from './healthPlan';

/** The person's own blood pressure and lab results (core_api services/bloodPressure.js, labResults.js). Private to them. */

export interface BpReading { systolic: number; diastolic: number; pulse: number | null }
/** Readings taken together, with what they average to. */
export interface BpSitting extends BpReading {
  uuid: string; taken_on: string; taken_time: string | null; arm: 'left' | 'right' | null; notes: string | null; source: string;
  readings: BpReading[];
  /** The 7-day average as it stood that day; null until it covers three days. */
  average: { systolic: number; diastolic: number } | null;
}
export type BpCategory = 'normal' | 'elevated' | 'stage1' | 'stage2';
export interface BpHistory {
  today: string; from: string;
  week: { days: number; sittings: number; needed: number; systolic: number | null; diastolic: number | null; category: BpCategory | null };
  /** Newest first. */
  sittings: BpSitting[];
}
export type BpDraft = Pick<BpSitting, 'taken_on' | 'taken_time' | 'arm' | 'notes'> & { readings: BpReading[] };
/** `warning`: fixed words for a very high reading, to show at once. */
export type BpSaved = { sitting: BpSitting; warning: string | null };

const bp = '/api/v1/dashboard/health/blood-pressure';
/** "Measure for a week" (core_api services/pressureWeek.js): seven days, morning and evening. */
export type BpPart = 'morning' | 'evening';
export interface BpSlot { date: string; part: BpPart; at: string; status: 'done' | 'missed' | 'due' | 'upcoming'; systolic: number | null; diastolic: number | null }
export type BpMean = BpReading & { sittings: number };
export interface BpWeek {
  uuid: string; starts_on: string; ends_on: string; morning: string; evening: string; today: string; day: number;
  slots: BpSlot[]; done: number; finished: boolean; next: BpSlot | null;
  /** Once it's finished. `week.category` is null when it covers too few days. */
  report: { week: BpHistory['week']; overall: BpMean | null; morning: BpMean | null; evening: BpMean | null } | null;
}
/** `reminders`: whether a notification can reach them at all. */
export interface BpWeekState { week: BpWeek | null; reminders: boolean }
export const pressureWeekApi = {
  get: () => api.get<BpWeekState>(`${bp}/week`),
  /** Starts one, or changes the times of the one that's running. */
  start: (morning: string, evening: string) => api.post<BpWeekState>(`${bp}/week`, { morning, evening, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
  end: () => api.del<{ ok: true }>(`${bp}/week`),
};

export const bloodPressureApi = {
  list: () => api.get<BpHistory>(`${bp}?today=${localDay()}&days=366`),
  add: (draft: BpDraft) => api.post<BpSaved>(bp, draft),
  update: (uuid: string, draft: BpDraft) => api.patch<BpSaved>(`${bp}/${encodeURIComponent(uuid)}`, draft),
  remove: (uuid: string) => api.del<{ ok: true }>(`${bp}/${encodeURIComponent(uuid)}`),
};

export interface LabMarker { id: string; name: string; group: string; unit: string; units: string[] }
export type LabStatus = 'high' | 'low' | 'in' | null;
export interface LabResult {
  uuid: string; marker: string | null; name: string; printed_name: string;
  comparator: string | null; value: number; unit: string | null; ref_low: number | null; ref_high: number | null; flag: string | null;
  printed_value: string; printed_unit: string | null; printed_range: string | null;
  /** Against the range printed on that report; null when it can't be said. */
  status: LabStatus;
}
export interface LabReport {
  uuid: string; collected_on: string; lab_name: string | null; fasting: boolean | null; fasting_hours: number | null; notes: string | null; source: string;
  results: LabResult[];
}
export interface LabHistory { groups: { id: string; name: string }[]; markers: LabMarker[]; /** Newest first. */ reports: LabReport[]; /** The day they mean to test again by; null once newer results settle it. */ recheck_on?: string | null }
/** `must`: can't be saved until it's fixed. Anything else needs a yes. */
export interface LabProblem { field: string; reason: string; must: boolean }
export interface LabRowDraft { marker: string | null; name: string; value: string; unit: string; range: string; flag: string; confirmed?: boolean }
/** One page as Athena read it. Nothing has been saved. */
export interface LabPage {
  collected_on: string | null; lab_name: string | null; accession: string | null; fasting_hours: number | null; fasting: boolean | null; other_name: string | null;
  results: (LabRowDraft & { problems: LabProblem[] })[];
}
export interface LabReportDraft { collected_on: string; lab_name: string | null; fasting: boolean | null; fasting_hours: number | null; notes: string | null; source?: string; results: LabRowDraft[] }

const labs = '/api/v1/dashboard/health/labs';
const one = (uuid: string) => `${labs}/${encodeURIComponent(uuid)}`;
export const labsApi = {
  list: () => api.get<LabHistory>(labs),
  scan: (imageBase64: string) => api.post<LabPage>(`${labs}/scan`, { imageBase64, mimeType: 'image/jpeg' }),
  add: (draft: LabReportDraft) => api.post<{ uuid: string }>(labs, draft),
  update: (uuid: string, draft: LabReportDraft) => api.put<{ uuid: string }>(one(uuid), draft),
  recheck: (on: string | null) => api.put<{ recheck_on: string | null }>(`${labs}/recheck`, { recheck_on: on }),
  remove: (uuid: string) => api.del<{ ok: true }>(one(uuid)),
  restore: (uuid: string) => api.post<{ ok: true }>(`${one(uuid)}/restore`),
};

/** The prevention checklist (core_api services/prevention.js). Every call answers with the whole list. */
export type PreventionScreenings = 'men' | 'women' | 'both';
export type PreventionGroup = 'todo' | 'ask' | 'done' | 'later' | 'off';
export interface PreventionItem {
  id: string; kind: 'vaccine' | 'screening'; group: PreventionGroup; name: string; when: string; by: string; why: string;
  /** Having had it is enough; there's no next one. */
  once: boolean;
  /** Which test it was, when that sets the next date. */
  choices: { id: string; name: string }[] | null;
  had: boolean; done_on: string | null; due_on: string | null; overdue?: boolean;
  /** The date came from their own blood pressure readings or labs. */
  from_records: boolean;
  from_age?: number; from_year?: number;
}
export interface PreventionList {
  today: string; needs_setup: boolean; items: PreventionItem[];
  setup: { screenings: PreventionScreenings | null; birth_year: number | null; knows_birthday: boolean };
}
export type PreventionSave = { status: 'done'; done_on: string | null; choice?: string | null } | { status: 'not_for_me' };
const prevention = '/api/v1/dashboard/health/prevention';
const preventionItem = (id: string) => `${prevention}/items/${encodeURIComponent(id)}`;
export const preventionApi = {
  list: () => api.get<PreventionList>(`${prevention}?today=${localDay()}`),
  setup: (screenings: PreventionScreenings, birth_year: number | null) => api.put<PreventionList>(`${prevention}/setup`, { screenings, birth_year, today: localDay() }),
  save: (id: string, body: PreventionSave) => api.put<PreventionList>(preventionItem(id), { ...body, today: localDay() }),
  clear: (id: string) => api.del<PreventionList>(`${preventionItem(id)}?today=${localDay()}`),
};
