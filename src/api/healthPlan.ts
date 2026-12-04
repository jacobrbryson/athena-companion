import { api } from './client';

/**
 * The Health page's plan (core_api services/healthPlan.js): a training
 * program, nutrition targets and the food log — the things no connected
 * device can see, so the person sets them here.
 */

export type SessionKind = 'gym' | 'run' | 'ride' | 'sport' | 'recovery' | 'rest' | 'other';
/** `done` — ticked, or a WHOOP workout of the same kind started that day. */
export type SessionStatus = 'done' | 'skipped' | 'missed' | 'today' | 'planned';
export interface ProgramSession {
  uuid: string;
  /** 0 = Monday … 6 = Sunday. */
  weekday: number;
  kind: SessionKind; title: string; focus: string | null; detail: string | null; exercises: string[];
  date: string; status: SessionStatus;
  /** The person's own mark, as opposed to one inferred from WHOOP. */
  marked: boolean;
  recorded: { sport: string; minutes: number; strain: number | null } | null;
}
export interface TrainingProgram {
  uuid: string; name: string; goal: string | null; starts_on: string; weeks: number;
  week_number: number; ended: boolean; before_start: boolean; week_of: string;
  sessions: ProgramSession[];
}
export interface NutritionTargets {
  calories: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null;
  water_oz: number | null; sleep_hours: number | null;
  /** Body goals under Progress, each with where it started from (migrations 0132–0133; absent before them). */
  target_weight_kg?: number | null; start_weight_kg?: number | null;
  target_body_fat_percent?: number | null; start_body_fat_percent?: number | null;
  target_lean_mass_kg?: number | null; start_lean_mass_kg?: number | null;
}
export interface NutritionTotals { calories: number; protein_g: number; carbs_g: number; fat_g: number; water_oz: number }
/** How an entry arrived: typed, estimated from a photo, a barcode lookup, a starred favorite, told to Athena in words. */
export type EntrySource = 'manual' | 'photo' | 'barcode' | 'favorite' | 'described';
export interface NutritionEntry {
  uuid: string; eaten_on: string; label: string;
  calories: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; water_oz: number | null;
  source?: EntrySource; serving?: string | null; barcode?: string | null;
  /** The uuid of the favorite with this food's name — it's starred — else null. */
  favorite?: string | null;
  created_at: string;
}
export interface NutritionFavorite {
  uuid: string; label: string;
  calories: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; water_oz: number | null;
  serving: string | null; barcode: string | null;
}
export interface NutritionDay {
  date: string; entries: NutritionEntry[]; totals: NutritionTotals;
  /** Seven days ending today, oldest first. */
  days: { date: string; logged: boolean; totals: NutritionTotals }[];
  favorites?: NutritionFavorite[];
  /** The last 25 distinct foods logged that aren't starred, newest first (uuid = the latest entry's). */
  recent?: NutritionFavorite[];
}
/** The Nutrition page's read: today, the targets, and the last three months of days and entries. */
export interface NutritionHistory {
  today: string; targets: NutritionTargets | null; nutrition: NutritionDay;
  /** The full days before today, then today; oldest first. `logged` means food, not only water. */
  days: { date: string; logged: boolean; totals: NutritionTotals }[];
  /** Newest first. */
  entries: NutritionEntry[];
  /** Days in a row with food logged. */
  streak: number;
}
export interface ScanResult { entry: NutritionEntry; how: 'barcode' | 'photo' | 'described'; note: string; nutrition: NutritionDay }
export interface HealthPlan { program: TrainingProgram | null; targets: NutritionTargets | null; nutrition: NutritionDay | null }
export interface ProgramDraft {
  name: string; goal?: string | null; starts_on: string; weeks: number;
  sessions: { weekday: number; kind: SessionKind; title: string; focus?: string | null; detail?: string | null; exercises?: string[] }[];
}
export type EntryDraft = Partial<Omit<NutritionEntry, 'uuid' | 'created_at' | 'favorite'>> & { label?: string; /** Also star it. */ favorite?: boolean };

/** The person's local date, YYYY-MM-DD — the server can't know their day. */
export const localDay = (d = new Date()) => d.toLocaleDateString('en-CA');

export const healthPlanApi = {
  overview: (today = localDay()) => api.get<HealthPlan>(`/api/v1/dashboard/health/plan?today=${today}`),
  saveProgram: (draft: ProgramDraft) => api.put<{ program: TrainingProgram }>('/api/v1/dashboard/health/program', { ...draft, today: localDay() }),
  endProgram: () => api.del<{ ended: boolean }>('/api/v1/dashboard/health/program'),
  mark: (uuid: string, date: string, status: 'done' | 'skipped' | null) =>
    api.put<{ program: TrainingProgram }>(`/api/v1/dashboard/health/program/sessions/${encodeURIComponent(uuid)}/mark`, { date, status, today: localDay() }),
  saveTargets: (targets: Partial<NutritionTargets>) => api.put<{ targets: NutritionTargets }>('/api/v1/dashboard/health/targets', targets),
  addEntry: (entry: EntryDraft) => api.post<{ nutrition: NutritionDay }>('/api/v1/dashboard/health/nutrition', { eaten_on: localDay(), ...entry, today: localDay() }),
  removeEntry: (uuid: string) => api.del<{ nutrition: NutritionDay }>(`/api/v1/dashboard/health/nutrition/${encodeURIComponent(uuid)}?today=${localDay()}`),
  /** A past day's log (its entries, totals and favorites), for paging back in Today's food. */
  day: (date: string) => api.get<{ nutrition: NutritionDay }>(`/api/v1/dashboard/health/nutrition?date=${date}&today=${localDay()}`),
  updateEntry: (uuid: string, entry: EntryDraft) => api.patch<{ nutrition: NutritionDay }>(`/api/v1/dashboard/health/nutrition/${encodeURIComponent(uuid)}`, { ...entry, today: localDay() }),
  /** Log from the camera: a barcode the phone read, the photo, or both (the photo is the fallback). */
  scan: (body: { imageBase64?: string; mimeType?: string; barcode?: string | null; eaten_on?: string }) =>
    api.post<ScanResult>('/api/v1/dashboard/health/nutrition/scan', { eaten_on: localDay(), ...body, today: localDay() }),
  /** "Tell Athena": a few words ("Big Mac from McDonald's") she looks up and logs. */
  describe: (text: string, eatenOn = localDay()) =>
    api.post<ScanResult>('/api/v1/dashboard/health/nutrition/describe', { text, eaten_on: eatenOn, today: localDay() }),
  history: () => api.get<NutritionHistory>(`/api/v1/dashboard/health/nutrition/history?today=${localDay()}&days=92`),
  updateFavorite: (uuid: string, food: EntryDraft) => api.patch<{ nutrition: NutritionDay }>(`/api/v1/dashboard/health/favorites/${encodeURIComponent(uuid)}`, { ...food, today: localDay() }),
  /** A favorite's picture; the first view of a new food paints it, which takes a few seconds. */
  favoriteImage: (uuid: string) => api.blob(`/api/v1/dashboard/health/favorites/${encodeURIComponent(uuid)}/image`),
  saveFavorite: (food: EntryDraft) => api.post<{ nutrition: NutritionDay }>('/api/v1/dashboard/health/favorites', { ...food, today: localDay() }),
  removeFavorite: (uuid: string) => api.del<{ nutrition: NutritionDay }>(`/api/v1/dashboard/health/favorites/${encodeURIComponent(uuid)}?today=${localDay()}`),
  logFavorite: (uuid: string, eatenOn = localDay()) => api.post<{ nutrition: NutritionDay }>(`/api/v1/dashboard/health/favorites/${encodeURIComponent(uuid)}/log`, { eaten_on: eatenOn, today: localDay() }),
};
