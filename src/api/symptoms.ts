import { api } from './client';
import { localDay } from './healthPlan';

/** The person's own symptom history (core_api services/symptomLog.js). Private to them, unlike the family's health watch. */
export interface SymptomEntry {
  uuid: string; kind: string;
  /** Their own words for it; always set when the kind is "other". */
  label: string | null;
  name: string;
  /** 1 (barely there) to 5 (the worst). */
  severity: number | null;
  started_on: string; started_time: string | null; ended_on: string | null; ended_time: string | null;
  ongoing: boolean; notes: string | null; source: 'manual' | 'chat';
}
export interface SymptomHistory {
  today: string; from: string;
  kinds: { kind: string; name: string }[];
  /** Newest first. */
  entries: SymptomEntry[];
}
export type SymptomDraft = Partial<Pick<SymptomEntry, 'kind' | 'label' | 'severity' | 'started_on' | 'started_time' | 'ended_on' | 'ended_time' | 'notes' | 'source'>> & { ongoing?: boolean };

const path = '/api/v1/dashboard/health/symptoms';
const one = (uuid: string) => `${path}/${encodeURIComponent(uuid)}`;
export const symptomsApi = {
  list: (days = 366) => api.get<SymptomHistory>(`${path}?today=${localDay()}&days=${days}`),
  add: (draft: SymptomDraft) => api.post<{ entry: SymptomEntry }>(path, { ...draft, today: localDay() }),
  update: (uuid: string, draft: SymptomDraft) => api.patch<{ entry: SymptomEntry }>(one(uuid), draft),
  remove: (uuid: string) => api.del<{ removed: boolean }>(one(uuid)),
};
