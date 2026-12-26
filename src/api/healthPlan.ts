import { createContext, useContext } from 'react';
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
  /** Sodium and saturated fat are limits, fiber a goal (migration 0136; absent before it). */
  sodium_mg?: number | null; fiber_g?: number | null; sat_fat_g?: number | null;
  /** Body goals under Progress, each with where it started from (migrations 0132–0133; absent before them). */
  target_weight_kg?: number | null; start_weight_kg?: number | null;
  target_body_fat_percent?: number | null; start_body_fat_percent?: number | null;
  target_lean_mass_kg?: number | null; start_lean_mass_kg?: number | null;
  /** Cardio minutes a week (migration 0145; absent before it). */
  cardio_minutes?: number | null;
}
/** What a food can carry beyond the macros. Null or absent is unknown, never zero. */
export interface FoodNutrients {
  fiber_g?: number | null; sugar_g?: number | null; sat_fat_g?: number | null; sodium_mg?: number | null;
  potassium_mg?: number | null; caffeine_mg?: number | null; alcohol_g?: number | null;
  /** Vitamins and minerals, unit in the key: `{ vitamin_d_mcg: 2 }`. */
  micros?: Record<string, number> | null;
  /** Which of these Athena estimated because no label gave them, like `['fiber_g']`. */
  estimated?: string[] | null;
}
/** A day's sums. `known` of the day's `foods` had a number, so the real total is higher when they differ; `estimated` of those are Athena's estimates. */
export type NutrientSums = Record<string, { total: number; known: number; foods: number; estimated?: number }>;
export interface NutritionTotals { calories: number; protein_g: number; carbs_g: number; fat_g: number; water_oz: number }
/** How an entry arrived: typed, estimated from a photo, a barcode lookup, a starred favorite, told to Athena in words, picked from USDA's database. */
export type EntrySource = 'manual' | 'photo' | 'barcode' | 'favorite' | 'described' | 'usda';
export interface NutritionEntry extends FoodNutrients {
  uuid: string; eaten_on: string; label: string;
  /** How many servings the numbers add up to. */
  portions?: number;
  calories: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; water_oz: number | null;
  source?: EntrySource; serving?: string | null; barcode?: string | null;
  /** The uuid of the favorite with this food's name — it's starred — else null. */
  favorite?: string | null;
  created_at: string;
}
export interface NutritionFavorite extends FoodNutrients {
  uuid: string; label: string;
  calories: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; water_oz: number | null;
  serving: string | null; barcode: string | null;
}
export interface NutritionDay {
  date: string; entries: NutritionEntry[]; totals: NutritionTotals; nutrients?: NutrientSums;
  /** Seven days ending today, oldest first. */
  days: { date: string; logged: boolean; totals: NutritionTotals; nutrients?: NutrientSums }[];
  favorites?: NutritionFavorite[];
  /** Foods they've marked as disliked; absent before migration 0139. */
  dislikes?: FoodDislike[];
  /** A child's Great Taste Quest answers (12-17), for their parent. Absent until they've answered one. */
  tasteTest?: TasteSummary;
  /** The last 25 distinct foods logged that aren't starred, newest first (uuid = the latest entry's). */
  recent?: NutritionFavorite[];
}
/** The Nutrition page's read: today, the targets, and the last three months of days and entries. */
export interface NutritionHistory {
  today: string; targets: NutritionTargets | null; nutrition: NutritionDay;
  /** The full days before today, then today; oldest first. `logged` means food, not only water. */
  days: { date: string; logged: boolean; totals: NutritionTotals; nutrients?: NutrientSums }[];
  /** Newest first. */
  entries: NutritionEntry[];
  /** Days in a row with food logged. */
  streak: number;
}
/** One USDA food: numbers per 100 g (or ml), and the portions people eat it in. */
export interface UsdaFood {
  id: number; label: string; brand: string | null; barcode: string | null; unit: 'g' | 'ml';
  portions: { name: string; amount: number }[];
  per100: FoodNutrients & { calories: number; protein_g: number | null; carbs_g: number | null; fat_g: number | null };
}
export interface FoodSearch {
  /** Foods they logged before, one serving each. `disliked`: the name holds one of their dislikes. */
  mine: (NutritionFavorite & { disliked?: boolean })[];
  /** `short`: keep typing; `off`: no USDA key on this server; `failed`: USDA didn't answer. */
  usda: { status: 'ok' | 'short' | 'off' | 'failed'; foods: (UsdaFood & { disliked?: boolean })[] };
}
/** A food they've marked as disliked (migration 0139). */
export interface FoodDislike { uuid: string; label: string }
/** A child whose food log this parent keeps. */
export interface FoodKid { uuid: string; name: string; first_name: string }
export interface ScanResult { entry: NutritionEntry; how: 'barcode' | 'photo' | 'described'; note: string; nutrition: NutritionDay }
export interface HealthPlan { program: TrainingProgram | null; targets: NutritionTargets | null; nutrition: NutritionDay | null }
export interface ProgramDraft {
  name: string; goal?: string | null; starts_on: string; weeks: number;
  sessions: { weekday: number; kind: SessionKind; title: string; focus?: string | null; detail?: string | null; exercises?: string[] }[];
}
export type EntryDraft = Partial<Omit<NutritionEntry, 'uuid' | 'created_at' | 'favorite'>> & { label?: string; /** Also star it. */ favorite?: boolean };

/** The person's local date, YYYY-MM-DD — the server can't know their day. */
export const localDay = (d = new Date()) => d.toLocaleDateString('en-CA');

/**
 * The food routes for one person: the signed-in adult, or (with `kid`, a
 * child_profiles uuid) one of their children, whose log lives on the child's
 * own profile (2026-12-17). Every URL carries `for=` then; the server checks
 * the child is theirs.
 */
export function healthPlanApiFor(kid?: string | null) {
  const f = kid ? `for=${encodeURIComponent(kid)}` : '';
  const u = (path: string) => (f ? `${path}${path.includes('?') ? '&' : '?'}${f}` : path);
  return {
    overview: (today = localDay()) => api.get<HealthPlan>(u(`/api/v1/dashboard/health/plan?today=${today}`)),
    saveProgram: (draft: ProgramDraft) => api.put<{ program: TrainingProgram }>(u('/api/v1/dashboard/health/program'), { ...draft, today: localDay() }),
    endProgram: () => api.del<{ ended: boolean }>(u('/api/v1/dashboard/health/program')),
    mark: (uuid: string, date: string, status: 'done' | 'skipped' | null) =>
      api.put<{ program: TrainingProgram }>(u(`/api/v1/dashboard/health/program/sessions/${encodeURIComponent(uuid)}/mark`), { date, status, today: localDay() }),
    saveTargets: (targets: Partial<NutritionTargets>) => api.put<{ targets: NutritionTargets }>(u('/api/v1/dashboard/health/targets'), targets),
    addEntry: (entry: EntryDraft) => api.post<{ nutrition: NutritionDay }>(u('/api/v1/dashboard/health/nutrition'), { eaten_on: localDay(), ...entry, today: localDay() }),
    removeEntry: (uuid: string) => api.del<{ nutrition: NutritionDay }>(u(`/api/v1/dashboard/health/nutrition/${encodeURIComponent(uuid)}?today=${localDay()}`)),
    /** A past day's log (its entries, totals and favorites), for paging back in Today's food. */
    day: (date: string) => api.get<{ nutrition: NutritionDay }>(u(`/api/v1/dashboard/health/nutrition?date=${date}&today=${localDay()}`)),
    updateEntry: (uuid: string, entry: EntryDraft) => api.patch<{ nutrition: NutritionDay }>(u(`/api/v1/dashboard/health/nutrition/${encodeURIComponent(uuid)}`), { ...entry, today: localDay() }),
    /** Log from the camera: a barcode the phone read, the photo, or both (the photo is the fallback). */
    scan: (body: { imageBase64?: string; mimeType?: string; barcode?: string | null; eaten_on?: string }) =>
      api.post<ScanResult>(u('/api/v1/dashboard/health/nutrition/scan'), { eaten_on: localDay(), ...body, today: localDay() }),
    /** "Tell Athena": a few words ("Big Mac from McDonald's") she looks up and logs. */
    describe: (text: string, eatenOn = localDay()) =>
      api.post<ScanResult>(u('/api/v1/dashboard/health/nutrition/describe'), { text, eaten_on: eatenOn, today: localDay() }),
    searchFoods: (q: string) => api.get<FoodSearch>(u(`/api/v1/dashboard/health/foods/search?q=${encodeURIComponent(q)}`)),
    history: () => api.get<NutritionHistory>(u(`/api/v1/dashboard/health/nutrition/history?today=${localDay()}&days=92`)),
    updateFavorite: (uuid: string, food: EntryDraft) => api.patch<{ nutrition: NutritionDay }>(u(`/api/v1/dashboard/health/favorites/${encodeURIComponent(uuid)}`), { ...food, today: localDay() }),
    /** A favorite's picture; the first view of a new food paints it, which takes a few seconds. */
    favoriteImage: (uuid: string) => api.blob(u(`/api/v1/dashboard/health/favorites/${encodeURIComponent(uuid)}/image`)),
    saveFavorite: (food: EntryDraft) => api.post<{ nutrition: NutritionDay }>(u('/api/v1/dashboard/health/favorites'), { ...food, today: localDay() }),
    removeFavorite: (uuid: string) => api.del<{ nutrition: NutritionDay }>(u(`/api/v1/dashboard/health/favorites/${encodeURIComponent(uuid)}?today=${localDay()}`)),
    logFavorite: (uuid: string, eatenOn = localDay(), portions = 1) => api.post<{ nutrition: NutritionDay }>(u(`/api/v1/dashboard/health/favorites/${encodeURIComponent(uuid)}/log`), { eaten_on: eatenOn, portions, today: localDay() }),
    /** Log one of their entries again. */
    repeatEntry: (uuid: string, eatenOn = localDay(), portions = 1) => api.post<{ nutrition: NutritionDay }>(u(`/api/v1/dashboard/health/nutrition/${encodeURIComponent(uuid)}/repeat`), { eaten_on: eatenOn, portions, today: localDay() }),
    /** Star a logged food as it was logged. */
    starEntry: (uuid: string) => api.post<{ nutrition: NutritionDay }>(u('/api/v1/dashboard/health/favorites'), { entry: uuid, today: localDay() }),
    addDislike: (label: string) => api.post<{ nutrition: NutritionDay }>(u('/api/v1/dashboard/health/dislikes'), { label, today: localDay() }),
    removeDislike: (uuid: string) => api.del<{ nutrition: NutritionDay }>(u(`/api/v1/dashboard/health/dislikes/${encodeURIComponent(uuid)}?today=${localDay()}`)),
  };
}
export type HealthPlanApi = ReturnType<typeof healthPlanApiFor>;
export const healthPlanApi = healthPlanApiFor();
/** The children whose food logs the signed-in adult keeps. */
export const foodKids = () => api.get<{ kids: FoodKid[] }>('/api/v1/dashboard/health/kids');

/** Whose food the screens below are about: the provider on a child's Nutrition page swaps in theirs. */
export const HealthPlanApiContext = createContext<HealthPlanApi>(healthPlanApi);
export const useHealthPlanApi = () => useContext(HealthPlanApiContext);

export interface TasteSummary {
  done: number; total: number; loves: string[]; dislikes: string[]; wantToTry: string[]; never: string[];
  ratings: { key: string; name: string; rating: number | null; answer: 'rated' | 'want_to_try' | 'never' }[];
}

/** A grown-up's own Great Taste Quest (12-17): the kids' game on their own profile, no mission or badge. */
export const ownTasteApi = {
  state: () => api.get<{ taste: import('./kid').TasteState | null }>('/api/v1/dashboard/health/taste'),
  rate: (key: string, answer: import('./kid').TasteAnswer, rating?: number) => api.post<{ taste: import('./kid').TasteState }>(`/api/v1/dashboard/health/taste/foods/${encodeURIComponent(key)}`, { answer, rating }),
  image: (key: string) => api.blob(`/api/v1/dashboard/health/taste/foods/${encodeURIComponent(key)}/image`),
};
