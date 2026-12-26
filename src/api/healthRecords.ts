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
export interface LabHistory { groups: { id: string; name: string }[]; markers: LabMarker[]; /** Newest first. */ reports: LabReport[] }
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
  remove: (uuid: string) => api.del<{ ok: true }>(one(uuid)),
  restore: (uuid: string) => api.post<{ ok: true }>(`${one(uuid)}/restore`),
};
