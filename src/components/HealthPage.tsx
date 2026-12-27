import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { RecoveryDay, WeighIn } from '../api/dashboard';
import { useHealthPlanApi, localDay, type FoodNutrients, type FoodSearch, type HealthPlan, type NutrientSums, type UsdaFood, type EntrySource, type EntryDraft, type NutritionDay, type NutritionEntry, type NutritionFavorite, type ScanResult, type NutritionTargets, type ProgramDraft, type ProgramSession, type SessionKind, type TrainingProgram } from '../api/healthPlan';
import { workoutsApi, type Workout } from '../api/workouts';
import { PageHeader } from './PageHeader';
import { downscale } from './photoStore';
import { Ecg, useLiveHeartRate } from './Ecg';
import { createPortal } from 'react-dom';
import { FOOD_NUMBERS, scaleFood, type FoodNumber, NUTRIENTS, satFatLimit } from './nutritionMath';
import { SymptomsCard } from './SymptomParts';
import { BloodPressureCard } from './BloodPressure';
import { LabsCard } from './Labs';
import { PreventionCard } from './Prevention';
import './health.css';
// The Today's Food sidebar wears the Family editor's drawer shell (fme-*).
import './familyEditor.css';

/**
 * The Health & Performance page (redesigned 2026-10-14 from the owner's
 * concept): a hero with Athena's take on today, the five WHOOP numbers, the
 * day's plan, the training program's week, nutrition against targets, then
 * progress and wellness.
 *
 * Everything shown is read from something real: WHOOP (recovery, sleep,
 * strain), the scale, recorded workouts, or what the person set up here
 * (program, targets, food log). Where a source is missing the tile says so
 * rather than drawing a plausible number.
 */

export type HealthSleep = { date: string; hours_asleep: number; sleep_performance_percent: number | null; respiratory_rate?: number | null };
export type HealthStrain = { date: string; day_strain: number | null; average_heart_rate?: number | null };
export interface HealthReadiness { level: 'go' | 'rest' | 'warning'; label: string; headline: string; reason: string }

interface Props {
  /** Scored recoveries, newest first. */
  recovery: RecoveryDay[];
  /** Nights (no naps), newest first. */
  sleep: HealthSleep[];
  /** Cycles, newest first. */
  strain: HealthStrain[];
  /** One weigh-in per day, newest first. */
  weighIns: WeighIn[];
  readiness: HealthReadiness | null;
  /** Why WHOOP or the scale can't be read, with its fix button; null when it can. */
  whoopNote: ReactNode;
  /** Another wearable's version of the parts WHOOP fills (FitbitHealth.tsx). */
  wearable?: { take: string[]; heart: number | null; tiles: ReactNode; side: ReactNode } | null;
  bodyNote: ReactNode;
  /** A Health project's plan for today's weight, in lb. */
  weightPlan?: { value: number; title: string } | null;
  onAsk: (text: string) => void;
  /** Opens the Workouts page — every recorded workout. */
  onWorkouts: () => void;
  /** Opens the Symptoms page (/health/symptoms). */
  onSymptoms: () => void;
  /** Opens the Blood pressure page (/health/blood-pressure). */
  onBloodPressure: () => void;
  /** Opens the Labs page (/health/labs). */
  onLabs: () => void;
  onPrevention: () => void;
  /** Opens the Nutrition page (/health/nutrition). */
  onNutrition: () => void;
}

// The trend chart shows the six weeks leading to today; the tiles show a week.
const PROGRESS_DAYS = 42;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY = 86400000;
const lbOf = (kg: number) => kg * 2.20462;
const kgOf = (lb: number) => lb / 2.20462;
export const noon = (date: string) => new Date(`${date}T12:00:00Z`);
export const shortDate = (date: string) => noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric' });
/** Rounded to whole minutes first, so 6.995 h reads 7h 00m, never 6h 60m. */
export const hm = (hours: number) => { const m = Math.round(hours * 60); return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
export function avg(values: (number | null | undefined)[]) {
  const v = values.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// ---------------------------------------------------------------------------
// Icons — stroke glyphs in the concept's style, coloured by their container.
// ---------------------------------------------------------------------------
const PATHS: Record<string, ReactNode> = {
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />,
  moon: <path d="M19 14.5A7.5 7.5 0 1 1 9.5 5a6 6 0 0 0 9.5 9.5Z" />,
  run: <><circle cx="14" cy="4.5" r="1.8" /><path d="M7 21l3-6 3 2v5M10 15l1.5-5L8 11l-2 3M11.5 10l3.5 1 2 3h3" /></>,
  pulse: <path d="M3 12h4l2-5 4 10 2-5h6" />,
  dumbbell: <path d="M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  leaf: <path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14M5 19l7-7" />,
  drop: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z" />,
  food: <path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 1.5-2.5 4-2.5 7H17V3Zm0 7v11" />,
  stretch: <><circle cx="12" cy="4.5" r="1.8" /><path d="M5 9l7 1 7-1M12 10v5l-4 6M12 15l4 6" /></>,
  ball: <><circle cx="12" cy="12" r="8.5" /><path d="M12 8l3 2.2-1.2 3.6h-3.6L9 10.2Z M12 8V3.5M15 10.2l4-1.5M13.8 13.8l2.5 3.7M10.2 13.8l-2.5 3.7M9 10.2l-4-1.5" /></>,
  bike: <><circle cx="6" cy="16" r="3.5" /><circle cx="18" cy="16" r="3.5" /><path d="M6 16l4-7h5l3 7M10 9l2.5 7H6M14 5h2" /></>,
  bolt: <path d="M13 2L5 13h6l-1 9 8-11h-6Z" />,
  shield: <><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6Z" /><path d="M12 8v7M8.5 11.5h7" /></>,
  brain: <path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3V4Zm6 0a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3V4ZM9 9h2M13 13h2M9 15h2" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></>,
  rest: <path d="M4 18h16M6 18v-5h12v5M8 13V9h3v4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  chevron: <path d="M9 6l6 6-6 6" />,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  up: <path d="M12 19V5M6 11l6-6 6 6" />,
  down: <path d="M12 5v14M6 13l6 6 6-6" />,
  minus: <path d="M6 12h12" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  // The Calendar page (CalendarPage.tsx) draws from the same set.
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2.5" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  people: <><circle cx="9" cy="8.5" r="3" /><circle cx="16.5" cy="9.5" r="2.4" /><path d="M3.5 19c.6-3.3 2.8-5 5.5-5s4.9 1.7 5.5 5M14.5 14.3c.6-.2 1.3-.3 2-.3 2.3 0 4 1.5 4.5 4.5" /></>,
  video: <><rect x="3" y="7" width="12.5" height="10" rx="2" /><path d="M15.5 10.5 21 7.5v9l-5.5-3" /></>,
  pin: <><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></>,
  plane: <path d="M21 15.5v-1.8l-7.5-4.6V4.3a1.5 1.5 0 0 0-3 0v4.8L3 13.7v1.8l7.5-2.3v4.6l-2 1.5V21l3.5-1 3.5 1v-1.7l-2-1.5v-4.6Z" />,
  dots: <><circle cx="12" cy="5.5" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="12" cy="18.5" r="1.2" /></>,
  chevronLeft: <path d="M15 6l-6 6 6 6" />,
  cake: <><path d="M4 20h16v-6.5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2V20ZM4 15.5c1.3 1 2.7 1 4 0s2.7-1 4 0 2.7 1 4 0 2.7-1 4 0M8 11.5v-3M12 11.5v-3M16 11.5v-3" /><path d="M8 6.5c-.6-.7-.6-1.5 0-2.5.6 1 .6 1.8 0 2.5ZM12 6.5c-.6-.7-.6-1.5 0-2.5.6 1 .6 1.8 0 2.5ZM16 6.5c-.6-.7-.6-1.5 0-2.5.6 1 .6 1.8 0 2.5Z" /></>,
  user: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-4 3.6-6 7-6s6.2 2 7 6" /></>,
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z" />,
  camera: <><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3l1.5-2h5.4l1.5 2h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z" /><circle cx="12" cy="13" r="3.3" /></>,
  pencil: <path d="M4 20l1-4.5L15.5 5a2 2 0 0 1 3 3L8 18.5Zm9.5-13l3 3" />,
  barcode: <path d="M4 6v12M7 6v12M10 6v12M14 6v12M16 6v12M20 6v12M4 6h1M19 6h1" />,
  // The Community page (CommunityPage.tsx).
  bell: <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15ZM10 20.5a2 2 0 0 0 4 0" />,
  home: <path d="M4 11.5 12 5l8 6.5M6.5 10v9.5h4.5v-5h2v5h4.5V10" />,
  // Provisions (2026-11-18): the pantry and its kinds, meals, restock.
  box: <><rect x="3.5" y="7" width="17" height="13" rx="2" /><path d="M3.5 11h17M10 14.5h4M5 7l1.5-3h11L19 7" /></>,
  meat: <><path d="M14.5 4.5c3.5 0 5.5 2.5 5 5.8-.5 3.4-4 6.2-7.6 6.2-1 0-1.7.4-2.3 1l-2.1 2.1a1.6 1.6 0 1 1-2.3-2.2 1.6 1.6 0 1 1-1.9-2.4l2.2-2.1c.6-.6 1-1.4 1-2.4 0-3.7 3.3-6 8-6Z" /><circle cx="14.5" cy="10" r="1.6" /></>,
  wheat: <path d="M12 21V9M12 9c-2.2 0-3.5-1.6-3.5-4 2.2 0 3.5 1.6 3.5 4Zm0 0c2.2 0 3.5-1.6 3.5-4-2.2 0-3.5 1.6-3.5 4Zm0 4c-2.2 0-3.5-1.6-3.5-4 2.2 0 3.5 1.6 3.5 4Zm0 0c2.2 0 3.5-1.6 3.5-4-2.2 0-3.5 1.6-3.5 4Zm0 4c-2.2 0-3.5-1.6-3.5-4 2.2 0 3.5 1.6 3.5 4Zm0 0c2.2 0 3.5-1.6 3.5-4-2.2 0-3.5 1.6-3.5 4Z" />,
  can: <><ellipse cx="12" cy="5.5" rx="6" ry="2" /><path d="M6 5.5v13c0 1.1 2.7 2 6 2s6-.9 6-2v-13M6 10c0 1.1 2.7 2 6 2s6-.9 6-2" /></>,
  apple: <><path d="M12 7.5c-1.5-1-5.5-1.2-6.5 2.5-.9 3.6 1.4 9.5 4 9.5 1 0 1.5-.5 2.5-.5s1.5.5 2.5.5c2.6 0 4.9-5.9 4-9.5-1-3.7-5-3.5-6.5-2.5Z" /><path d="M12 7.5c0-2 .8-3.5 2.5-4" /></>,
  milk: <><path d="M8.5 3.5h7M9 3.5v3L7 9.5v11h10v-11l-2-3v-3" /><path d="M7 13h10" /></>,
  cookie: <><circle cx="12" cy="12" r="8.5" /><circle cx="9" cy="9.5" r=".9" /><circle cx="14.5" cy="9" r=".9" /><circle cx="10" cy="14.5" r=".9" /><circle cx="15" cy="14" r=".9" /></>,
  cup: <><path d="M5 8h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V8Z" /><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16M9 3.5v2M12 3v2.5" /></>,
  chef: <><path d="M7 14.5a4 4 0 0 1-.7-7.9A5 5 0 0 1 15.9 6a4 4 0 0 1 1.1 8.5V20H7v-5.5Z" /><path d="M7 17h10" /></>,
  bowl: <><path d="M3.5 11h17a8.5 8.5 0 0 1-17 0Z" /><path d="M9 7.5c0-1.5 1.5-1.5 1.5-3M13.5 7.5c0-1.5 1.5-1.5 1.5-3" /></>,
  chart: <path d="M5 20v-6M9.5 20v-9M14 20v-4M18.5 20V6M3.5 20h17" />,
  refresh: <><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4.5v4h-4" /></>,
  cart: <><path d="M3 4h2.5l2.2 10.5h10.6L20.5 7.5H6.4" /><circle cx="9" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></>,
  sprout: <path d="M12 20v-8M12 12c0-3.5-2.5-6-6.5-6 0 3.5 2.5 6 6.5 6ZM12 12c0-3 2.2-5.5 6.5-5.5 0 3-2.2 5.5-6.5 5.5Z" />,
  paw: <><circle cx="7" cy="10" r="1.6" /><circle cx="10.5" cy="6.5" r="1.6" /><circle cx="14.5" cy="6.5" r="1.6" /><circle cx="17.5" cy="10.5" r="1.6" /><path d="M12 12c-2.5 0-5 3.3-5 5.5 0 1.6 1.4 2.3 2.7 2 1.3-.3 1.7-.7 2.3-.7s1 .4 2.3.7c1.3.3 2.7-.4 2.7-2 0-2.2-2.5-5.5-5-5.5Z" /></>,
  map: <path d="M3.5 6.5 9 4.5l6 2 5.5-2v13l-5.5 2-6-2-5.5 2ZM9 4.5v13M15 6.5v13" />,
  cloud: <path d="M7 18.5h10.5a4 4 0 0 0 .4-8A6 6 0 0 0 6.4 9.6 4.5 4.5 0 0 0 7 18.5Z" />,
  partly: <><path d="M9 6.2A4 4 0 0 1 14.6 9M9 2.5v1.5M3.5 8H5M4.9 3.9 6 5M13.1 3.9 12 5" /><path d="M8 20h9a3.5 3.5 0 0 0 .3-7A5 5 0 0 0 7.8 12 4 4 0 0 0 8 20Z" /></>,
  rain: <><path d="M7 15h10.5a4 4 0 0 0 .4-8A6 6 0 0 0 6.4 6.1 4.5 4.5 0 0 0 7 15Z" /><path d="M8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5" /></>,
  storm: <><path d="M7 14.5h10.5a4 4 0 0 0 .4-8A6 6 0 0 0 6.4 5.6 4.5 4.5 0 0 0 7 14.5Z" /><path d="M12.5 14.5 10 18.5h3.5L11 22" /></>,
  snow: <><path d="M7 14.5h10.5a4 4 0 0 0 .4-8A6 6 0 0 0 6.4 5.6 4.5 4.5 0 0 0 7 14.5Z" /><path d="M8.5 18.5h.01M12 20.5h.01M15.5 18.5h.01M12 17h.01" /></>,
  fog: <path d="M4 9h16M6 13h12M4 17h16" />,
  news: <><rect x="4" y="4.5" width="13" height="15" rx="1.5" /><path d="M17 8.5h2.5V18a1.5 1.5 0 0 1-3 0M7 8.5h7M7 12h7M7 15.5h4" /></>,
  expand: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  // The Work page (WorkPage.tsx).
  list: <><rect x="4" y="4" width="16" height="16" rx="2.5" /><path d="M8 9h8M8 12.5h8M8 16h5" /></>,
  chat: <><path d="M12 4.5c4.7 0 8.5 3 8.5 6.8s-3.8 6.8-8.5 6.8c-1 0-2-.1-2.9-.4L5 19.5l1.2-3.6C4.6 14.7 3.5 13.1 3.5 11.3c0-3.8 3.8-6.8 8.5-6.8Z" /><path d="M8.5 11.3h.01M12 11.3h.01M15.5 11.3h.01" /></>,
  folder: <path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4.5l2 2H19a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5Z" />,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.5 3.5 5.3 3.5 8.5s-1.1 6-3.5 8.5c-2.4-2.5-3.5-5.3-3.5-8.5s1.1-6 3.5-8.5Z" /></>,
  code: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M10 10l-2.5 2.5L10 15M14 10l2.5 2.5L14 15" /></>,
  bot: <><rect x="5" y="8" width="14" height="11" rx="2.5" /><path d="M12 8V5M9.5 13h.01M14.5 13h.01M9.5 16.5h5M3 12.5v2.5M21 12.5v2.5" /><circle cx="12" cy="4.2" r="1.2" /></>,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  book: <path d="M12 6.5c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5ZM12 6.5v13" />,
  task: <><rect x="4" y="4" width="16" height="16" rx="2.5" /><path d="M8.5 12.5l2.5 2.5 4.5-5" /></>,
  briefcase: <><rect x="3.5" y="7.5" width="17" height="12" rx="2" /><path d="M9 7.5V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5v2M3.5 12.5h17" /></>,
  layers: <><path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8 12 3.5Z" /><path d="m3.5 12 8.5 4.5 8.5-4.5M3.5 16l8.5 4.5 8.5-4.5" /></>,
  trash: <><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5" /><path d="M10 11v5M14 11v5" /></>,
  target: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.3" /></>,
  flame: <path d="M12 3c.6 3.2 5.5 5.6 5.5 10.6a5.5 5.5 0 0 1-11 0c0-2.4 1.2-3.9 2.3-5 .2 1.6.9 2.5 1.8 3C10.4 8.6 10.6 5.4 12 3Z" />,
  trend: <path d="M4 17l5.5-5.5 3.5 3.5L20 8M14.5 8H20v5.5" />,
  external: <><path d="M14 4.5h5.5V10M19.5 4.5 11 13" /><path d="M17.5 13.5v5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1h5" /></>,
  bulb: <><path d="M9 17.5h6M10 20.5h4" /><path d="M12 3.5a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2v1h5v-1c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3.5Z" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  speech: <path d="M5 5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 16h-8l-4.5 3.5V16H5a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 5 5Z" />,
};
export function Icon({ name, className }: { name: keyof typeof PATHS | string; className?: string }) {
  return <svg className={`hp-icon ${className || ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name] ?? PATHS.pulse}</svg>;
}
const KIND_ICON: Record<SessionKind, string> = { gym: 'dumbbell', run: 'run', ride: 'bike', sport: 'ball', recovery: 'run', rest: 'rest', other: 'pulse' };
const sessionIcon = (s: Pick<ProgramSession, 'kind' | 'title'>) => s.kind === 'sport' && !/soccer|football/i.test(s.title) ? 'run' : KIND_ICON[s.kind];

// ---------------------------------------------------------------------------
// Small drawings
// ---------------------------------------------------------------------------
export function Ring({ value, max, color, size = 104, stroke = 9, children }: { value: number | null; max: number; color: string; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const share = value == null || !max ? 0 : Math.max(0, Math.min(1, value / max));
  return <div className="hp-ring" style={{ width: size, height: size }}>
    <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} stroke="#1c3442" strokeWidth={stroke} fill="none" />
      <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round"
        strokeDasharray={`${share * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ filter: `drop-shadow(0 0 6px ${color}88)` }} />
    </svg>
    <div className="hp-ring-label">{children}</div>
  </div>;
}

/**
 * Ring order, outermost first: the largest total outside, the smallest in the
 * middle. The total is the target, or what's logged when there's no target, so
 * the order holds steady through the day instead of shuffling as food goes in.
 */
export const outsideIn = <T extends { total: number }>(rings: readonly T[]) => [...rings].sort((a, b) => b.total - a.total);

/**
 * Concentric rings, outermost first (see outsideIn): each one a share of its
 * target. A missing target leaves only the track. Children sit in the middle.
 * Shared by the Today's Food sidebar and the briefing's Nutrition tile. When a
 * share changes — a food just saved — the arc grows to it over 1.5 s.
 */
export function MacroRings({ rings, size = 64, stroke = 5, gap = 3, children }: { rings: { key?: string; color: string; share: number }[]; size?: number; stroke?: number; gap?: number; children?: ReactNode }) {
  const mid = size / 2;
  const svg = <svg className="dh-macro-rings" viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
    {rings.map((ring, i) => {
      const r = mid - stroke / 2 - i * (stroke + gap);
      const c = 2 * Math.PI * r;
      // The arc is always drawn (hidden at zero) so its first growth animates too.
      return <g key={ring.key ?? i}>
        <circle cx={mid} cy={mid} r={r} stroke="#1c3442" strokeWidth={stroke} fill="none" />
        <circle className="dh-macro-arc" cx={mid} cy={mid} r={r} stroke={ring.color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          transform={`rotate(-90 ${mid} ${mid})`}
          style={{ strokeDasharray: `${Math.max(0, Math.min(1, ring.share)) * c} ${c}`, opacity: ring.share > 0 ? 1 : 0, filter: `drop-shadow(0 0 4px ${ring.color}88)` }} />
      </g>;
    })}
  </svg>;
  return children ? <div className="hp-rings-stack" style={{ width: size, height: size }}>{svg}<div>{children}</div></div> : svg;
}

/** Dots joined by a line; nulls are gaps, not zeros. */
export function Spark({ values, color }: { values: (number | null)[]; color: string }) {
  const nums = values.filter((v): v is number => v != null);
  if (nums.length < 2) return <div className="hp-spark hp-spark-empty" />;
  const lo = Math.min(...nums), hi = Math.max(...nums);
  const w = 150, h = 34, pad = 4;
  const pts = values.map((v, i) => v == null ? null : [pad + (i * (w - 2 * pad)) / Math.max(1, values.length - 1), h - pad - ((v - lo) / (hi - lo || 1)) * (h - 2 * pad)] as const);
  const line = pts.filter(Boolean).map((p, i) => `${i ? 'L' : 'M'}${p![0].toFixed(1)},${p![1].toFixed(1)}`).join(' ');
  return <svg className="hp-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
    <path d={line} fill="none" stroke={color} strokeWidth="1.6" opacity=".85" />
    {pts.map((p, i) => p && <circle key={i} cx={p[0]} cy={p[1]} r="2.4" fill={color} />)}
  </svg>;
}

export function Delta({ value, unit, better, decimals = 0, suffix }: { value: number | null; unit: string; better: 'up' | 'down'; decimals?: number; suffix: string }) {
  if (value == null) return <p className="hp-delta hp-delta-none">{suffix}: not enough days yet</p>;
  const flat = Math.abs(value) < Math.pow(10, -decimals) / 2;
  const good = flat ? null : (value > 0) === (better === 'up');
  return <p className={`hp-delta ${good === null ? '' : good ? 'hp-good' : 'hp-bad'}`}>
    <span><Icon name={flat ? 'minus' : value > 0 ? 'up' : 'down'} />{Math.abs(value).toFixed(decimals)}{unit}</span>
    <small>{suffix}</small>
  </p>;
}

// ---------------------------------------------------------------------------
// Derivations
// ---------------------------------------------------------------------------
const recoveryZone = (score: number | null | undefined) => score == null ? null : score >= 67 ? { word: 'High', color: '#33e0a1' } : score >= 34 ? { word: 'Medium', color: '#f2c14e' } : { word: 'Low', color: '#ff4f5e' };
/** WHOOP's own strain bands. */
const strainBand = (s: number | null | undefined) => s == null ? null : s >= 18 ? 'All out' : s >= 14 ? 'High' : s >= 10 ? 'Moderate' : 'Light';

interface Wellness { label: string; icon: string; tone: 'good' | 'ok' | 'bad' | 'idle'; word: string; why: string; ask: string }
function wellnessOf(recovery: RecoveryDay[], sleep: HealthSleep[]): Wellness[] {
  const today = recovery[0];
  const prior = recovery.slice(1, 8);
  const scoreBase = avg(prior.map(r => r.recovery_score));
  const rhrBase = avg(prior.map(r => r.resting_heart_rate));
  const hrvBase = avg(prior.map(r => r.hrv_ms));
  const spo2Base = avg(prior.map(r => r.spo2_percent));
  const respBase = avg(sleep.slice(1, 8).map(s => s.respiratory_rate));
  const out: Wellness[] = [];

  // Energy: today's recovery against the week before it.
  if (today?.recovery_score != null && scoreBase != null) {
    const d = today.recovery_score - scoreBase;
    out.push({ label: 'Energy', icon: 'bolt', tone: d <= -10 ? 'bad' : d >= 10 ? 'good' : 'ok', word: d <= -10 ? 'Lower today' : d >= 10 ? 'Higher today' : 'Steady',
      why: `Recovery ${today.recovery_score}% against a ${Math.round(scoreBase)}% week.`, ask: 'Why is my energy where it is today?' });
  } else out.push({ label: 'Energy', icon: 'bolt', tone: 'idle', word: 'No data', why: 'Needs a scored WHOOP recovery and a week before it.', ask: 'How is my energy looking?' });

  // Immune readiness: resting HR up, HRV down, breathing or oxygen off — the shape a cold makes.
  if (today && rhrBase != null && hrvBase != null) {
    const signs: string[] = [];
    if (today.resting_heart_rate != null && today.resting_heart_rate - rhrBase >= 3) signs.push('resting HR up');
    if (today.hrv_ms != null && (today.hrv_ms - hrvBase) / hrvBase <= -0.15) signs.push('HRV down');
    if (sleep[0]?.respiratory_rate != null && respBase != null && sleep[0].respiratory_rate - respBase >= 1) signs.push('breathing faster asleep');
    if (today.spo2_percent != null && spo2Base != null && spo2Base - today.spo2_percent >= 2) signs.push('blood oxygen low');
    out.push({ label: 'Immune Readiness', icon: 'shield', tone: signs.length >= 2 ? 'bad' : signs.length ? 'ok' : 'good', word: signs.length >= 2 ? 'Watch' : signs.length ? 'Monitor' : 'Good',
      why: signs.length ? `${signs.join(', ')} against your week.` : 'Heart rate, HRV and breathing where they usually sit.', ask: 'Is my body fighting anything off right now?' });
  } else out.push({ label: 'Immune Readiness', icon: 'shield', tone: 'idle', word: 'No data', why: 'Needs a week of WHOOP recoveries.', ask: 'How does my immune readiness look?' });

  // Sleep quality: WHOOP's sleep performance (asleep against need).
  const perf = sleep[0]?.sleep_performance_percent;
  out.push(perf == null
    ? { label: 'Sleep Quality', icon: 'moon', tone: 'idle', word: 'No data', why: 'No scored sleep last night.', ask: 'How have I been sleeping?' }
    : { label: 'Sleep Quality', icon: 'moon', tone: perf >= 85 ? 'good' : perf >= 70 ? 'ok' : 'bad', word: perf >= 85 ? 'Good' : perf >= 70 ? 'Fair' : 'Poor', why: `${perf}% of the sleep your body asked for.`, ask: 'How can I sleep better?' });

  // Stress & recovery: HRV against the week — the nervous system's side of it.
  if (today?.hrv_ms != null && hrvBase != null) {
    const off = (today.hrv_ms - hrvBase) / hrvBase;
    out.push({ label: 'Stress & Recovery', icon: 'brain', tone: off <= -0.1 ? 'bad' : off >= 0.05 ? 'good' : 'ok', word: off <= -0.1 ? 'Needs focus' : off >= 0.05 ? 'Good' : 'Steady',
      why: `HRV ${Math.round(today.hrv_ms)} ms against a ${Math.round(hrvBase)} ms week.`, ask: 'My HRV is off — what would help with stress and recovery?' });
  } else out.push({ label: 'Stress & Recovery', icon: 'brain', tone: 'idle', word: 'No data', why: 'Needs a week of HRV.', ask: 'How is my stress and recovery?' });
  return out;
}

/** Athena's take: readiness, the week's consistency, and what she'd do. */
function takeOf(readiness: HealthReadiness | null, program: TrainingProgram | null, targets: NutritionTargets | null): string[] {
  if (!readiness) return ['No scored recovery yet today, so I can’t read how your body is doing. Check back once WHOOP has scored the night.'];
  const past = program?.sessions.filter(s => s.date <= localDay() && s.kind !== 'rest') || [];
  const done = past.filter(s => s.status === 'done').length;
  const consistent = past.length ? done >= past.length - 1 ? 'you’ve been training consistently' : `you’ve done ${done} of ${past.length} sessions so far this week` : null;
  const sleep = (targets?.sleep_hours ?? 8);
  if (readiness.level === 'warning') return [readiness.reason];
  if (readiness.level === 'rest') return [
    `Your recovery is low today${consistent ? `, but ${consistent} and making progress` : ''}.`,
    `I’d take a lighter day, focus on mobility, good nutrition, and ${sleep + 0.5}–${sleep + 1} hours of sleep tonight.`,
  ];
  const next = program?.sessions.find(s => s.date === localDay() && s.status !== 'done');
  return [
    `${readiness.reason}${consistent ? ` And ${consistent}.` : ''}`,
    next ? `${next.title}${next.focus ? ` (${next.focus})` : ''} is on for today — go get it.` : 'A good day to push if you have something planned.',
  ];
}

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------
export function HealthOverview({ recovery, sleep, strain, weighIns, readiness, whoopNote, wearable, bodyNote, weightPlan, onAsk, onWorkouts, onNutrition, onSymptoms, onBloodPressure, onLabs, onPrevention }: Props) {
  const healthPlanApi = useHealthPlanApi();
  const [plan, setPlan] = useState<HealthPlan | null>(null);
  const [planError, setPlanError] = useState('');
  const [editing, setEditing] = useState<null | 'program' | 'food' | 'targets' | 'body'>(null);
  const [foodOpen, setFoodOpen] = useState<FoodLogOpen>({ mode: 'list' });
  const [workouts, setWorkouts] = useState<Workout[] | null>(null);
  const load = useCallback(() => {
    healthPlanApi.overview().then(p => { setPlan(p); setPlanError(''); }).catch(e => setPlanError((e as Error).message || 'Your plan couldn’t load.'));
  }, []);
  useEffect(load, [load]);
  useEffect(() => { workoutsApi.list(400).then(r => setWorkouts(r.workouts)).catch(() => setWorkouts([])); }, []);

  const today = recovery[0];
  const night = sleep[0];
  // Today's cycle is listed before WHOOP has scored it, so the newest row is
  // often empty; show the latest day that has a strain, and say which day.
  const cycle = strain.find(s => s.day_strain != null) ?? strain[0];
  const cycleIsOlder = cycle != null && strain[0] != null && cycle !== strain[0];
  const zone = recoveryZone(today?.recovery_score);
  const prior = recovery.slice(1, 8);
  const scoreDelta = today?.recovery_score != null && avg(prior.map(r => r.recovery_score)) != null ? today.recovery_score - avg(prior.map(r => r.recovery_score))! : null;
  const rhrDelta = today?.resting_heart_rate != null && avg(prior.map(r => r.resting_heart_rate)) != null ? today.resting_heart_rate - avg(prior.map(r => r.resting_heart_rate))! : null;
  const hrvDelta = today?.hrv_ms != null && avg(prior.map(r => r.hrv_ms)) != null ? today.hrv_ms - avg(prior.map(r => r.hrv_ms))! : null;
  const sleepDelta = night && sleep[1] ? night.hours_asleep - sleep[1].hours_asleep : null;
  const sparkDays = 7;
  const series = <T,>(rows: T[], pick: (r: T) => number | null | undefined) => rows.slice(0, sparkDays).map(r => pick(r) ?? null).reverse();
  const strainWeek = Array.from({ length: 7 }, (_, i) => {
    const date = localDay(new Date(Date.now() - (6 - i) * DAY));
    return { date, value: strain.find(s => s.date === date)?.day_strain ?? null };
  });
  const program = plan?.program ?? null;
  const targets = plan?.targets ?? null;
  const food = plan?.nutrition ?? null;
  const take = wearable ? wearable.take : takeOf(readiness, program, targets);
  const wellness = wellnessOf(recovery, sleep);
  const whoopLinked = !whoopNote;
  // The phone's band, while it's being read, takes over from WHOOP's daily average.
  const live = useLiveHeartRate();
  const avgHr = cycle?.average_heart_rate != null ? Math.round(cycle.average_heart_rate) : null;
  const shownHr = live ?? (wearable ? wearable.heart : avgHr);

  return <div className="hp">
    <PageHeader eyebrow="HEALTH & PERFORMANCE" title={<>Stronger for<br />what matters</>}
      blurb="More energy for your family, the field, and the life you want to live."
      art="/assets/heart.webp"
      aside={<div className={`hp-avg-hr${live != null ? ' hp-live' : ''}`}>
        <Ecg bpm={shownHr} />
        <div><strong>{shownHr ?? '—'}<small> bpm</small></strong><span>{live != null ? <><i className="hp-live-dot" />Live Heart Rate</> : wearable ? 'Resting Heart Rate' : 'Avg Heart Rate'}</span></div>
      </div>}
      take={{ lines: take, ask: 'What do you make of how my body is doing today, and what should I do?', onAsk }} />

    {whoopNote && <div className="hp-source-note">{whoopNote}</div>}

    {wearable ? wearable.tiles : <section className="hp-tiles" aria-label="Today’s numbers">
      <button type="button" className="hp-tile" onClick={() => onAsk('Tell me about my recovery today.')}>
        <header><span className="hp-badge hp-green"><Icon name="heart" /></span>Recovery<Icon name="chevron" className="hp-chev" /></header>
        <Ring value={today?.recovery_score ?? null} max={100} color={zone?.color || '#35596b'} size={108} stroke={8}>
          <strong>{today?.recovery_score ?? '—'}</strong><small style={{ color: zone?.color }}>{zone?.word || (whoopLinked ? 'Not scored' : '')}</small>
        </Ring>
        <Delta value={scoreDelta === null ? null : Math.round((scoreDelta / Math.max(1, avg(prior.map(r => r.recovery_score)) || 1)) * 100)} unit="%" better="up" suffix="vs. 7-day avg" />
      </button>
      <button type="button" className="hp-tile" onClick={() => onAsk('How did I sleep last night?')}>
        <header><span className="hp-badge hp-violet"><Icon name="moon" /></span>Sleep<Icon name="chevron" className="hp-chev" /></header>
        <strong className="hp-big">{night ? hm(night.hours_asleep) : '—'}</strong>
        <p className="hp-sub">{night?.sleep_performance_percent != null ? `${night.sleep_performance_percent}% of need` : 'No sleep recorded'}</p>
        <div className="hp-bar"><i style={{ width: `${Math.min(100, night?.sleep_performance_percent ?? 0)}%` }} /></div>
        <Delta value={sleepDelta} unit="h" better="up" decimals={1} suffix="vs. last night" />
      </button>
      <button type="button" className="hp-tile" onClick={() => onAsk('How hard have I been pushing this week?')}>
        <header><span className="hp-badge hp-orange"><Icon name="run" /></span>Day Strain<Icon name="chevron" className="hp-chev" /></header>
        <strong className="hp-big">{cycle?.day_strain != null ? cycle.day_strain.toFixed(1) : '—'}</strong>
        <p className="hp-sub hp-strain-band">{strainBand(cycle?.day_strain) ? `${strainBand(cycle?.day_strain)}${cycleIsOlder ? ` · ${shortDate(cycle!.date)}` : ''}` : 'No strain recorded'}</p>
        <div className="hp-strain-bars">{strainWeek.map((d, i) => <span key={d.date} title={`${shortDate(d.date)}: ${d.value?.toFixed(1) ?? 'no data'}`}>
          <i className={i === 6 ? 'hp-today' : ''} style={{ height: `${d.value == null ? 4 : Math.max(8, (d.value / 21) * 100)}%` }} /><small>{noon(d.date).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'narrow' })}</small>
        </span>)}</div>
      </button>
      <button type="button" className="hp-tile" onClick={() => onAsk('What is my resting heart rate telling you?')}>
        <header><span className="hp-badge hp-red"><Icon name="heart" /></span>Resting HR<Icon name="chevron" className="hp-chev" /></header>
        <strong className="hp-big">{today?.resting_heart_rate != null ? Math.round(today.resting_heart_rate) : '—'}<small> bpm</small></strong>
        <Delta value={rhrDelta} unit=" bpm" better="down" suffix="vs. 7-day avg" />
        <Spark values={series(recovery, r => r.resting_heart_rate)} color="#3ec9ff" />
      </button>
      <button type="button" className="hp-tile" onClick={() => onAsk('What is my HRV telling you?')}>
        <header><span className="hp-badge hp-indigo"><Icon name="pulse" /></span>HRV<Icon name="chevron" className="hp-chev" /></header>
        <strong className="hp-big">{today?.hrv_ms != null ? Math.round(today.hrv_ms) : '—'}<small> ms</small></strong>
        <Delta value={hrvDelta} unit=" ms" better="up" suffix="vs. 7-day avg" />
        <Spark values={series(recovery, r => r.hrv_ms)} color="#a46bff" />
      </button>
    </section>}

    {planError && <p className="dashboard-notice" role="status">{planError}</p>}

    <div className="hp-grid hp-grid-bottom">
      <div className="hp-stack">
        <NutritionPanel food={food} targets={targets} loading={!plan && !planError} onOpen={o => { setFoodOpen(o); setEditing('food'); }} onManage={onNutrition} onChanged={n => setPlan(prev => prev && { ...prev, nutrition: n })} />
        <Progress weighIns={weighIns} workouts={workouts} days={PROGRESS_DAYS} targets={targets} weightPlan={weightPlan} bodyNote={bodyNote} onTargets={() => setEditing('body')} />
        <SymptomsCard onHistory={onSymptoms} />
        <PreventionCard onOpen={onPrevention} />
      </div>
      <div className="hp-stack">
        <ProgramWeek program={program} loading={!plan && !planError} onEdit={() => setEditing('program')} onMarked={p => setPlan(prev => prev && { ...prev, program: p })} onAsk={onAsk} onViewAll={onWorkouts} />
        {wearable ? wearable.side : <section className="hp-panel hp-wellness">
          <header><h2>Wellness</h2><button type="button" className="hp-link" onClick={() => onAsk('Give me a read on my overall wellness: energy, immune readiness, sleep and stress.')}>View details <Icon name="arrowRight" /></button></header>
          <ul>{wellness.map(w => <li key={w.label}><button type="button" onClick={() => onAsk(w.ask)} title={w.why}>
            <span className={`hp-badge hp-badge-lg hp-w-${w.icon}`}><Icon name={w.icon} /></span>
            <div><strong>{w.label}</strong><small>{w.why}</small></div>
            <em className={`hp-tone-${w.tone}`}>{w.word}</em>
            <span className={`hp-tone-dot hp-tone-${w.tone}`}><Icon name={w.tone === 'good' ? 'check' : w.tone === 'ok' ? 'minus' : w.tone === 'bad' ? 'down' : 'minus'} /></span>
          </button></li>)}</ul>
        </section>}
        <BloodPressureCard onHistory={onBloodPressure} />
        <LabsCard onHistory={onLabs} />
      </div>
    </div>

    {editing === 'program' && <ProgramEditor program={program} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    {editing === 'food' && <FoodLog food={food} targets={targets} open={foodOpen} onClose={() => setEditing(null)} onChanged={n => setPlan(prev => prev && { ...prev, nutrition: n })} />}
    {editing === 'body' && <BodyTargetsEditor targets={targets} weighIns={weighIns} onClose={() => setEditing(null)} onSaved={t => { setPlan(prev => prev && { ...prev, targets: t }); setEditing(null); }} />}
    {editing === 'targets' && <TargetsEditor targets={targets} onClose={() => setEditing(null)} onSaved={t => { setPlan(prev => prev && { ...prev, targets: t }); setEditing(null); }} />}
  </div>;
}

// ---------------------------------------------------------------------------
// Program week
// ---------------------------------------------------------------------------
export function ProgramWeek({ program, loading, onEdit, onMarked, onAsk, onViewAll }: { program: TrainingProgram | null; loading: boolean; onEdit: () => void; onMarked: (p: TrainingProgram) => void; onAsk: (t: string) => void; onViewAll: () => void }) {
  const healthPlanApi = useHealthPlanApi();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const viewAll = <button type="button" className="hp-link hp-view-all" onClick={onViewAll}>View all activities <Icon name="arrowRight" /></button>;
  if (!program) return <section className="hp-panel hp-program">
    <header><h2>Training Program</h2></header>
    {loading ? <p className="hp-empty">Loading your program…</p> : <div className="hp-empty">
      <p>No program set up. Lay out your week — gym days, runs, the soccer game — and Athena reads every day against it.</p>
      <button type="button" className="hp-link" onClick={onEdit}>Set up a program <Icon name="arrowRight" /></button>
    </div>}
    {viewAll}
  </section>;
  const today = localDay();
  const tomorrow = localDay(new Date(Date.now() + DAY));
  const next = program.sessions.find(s => s.date === tomorrow);
  // Monday on the far left, one column per day; a day with two sessions shows the first.
  const byDay = Array.from({ length: 7 }, (_, d) => program.sessions.filter(s => s.weekday === d));
  const mark = async (s: ProgramSession) => {
    if (s.date > today) return;
    setBusy(s.uuid);
    setError('');
    try {
      const status = s.status === 'done' ? (s.marked ? null : 'skipped') : s.status === 'skipped' ? null : 'done';
      onMarked((await healthPlanApi.mark(s.uuid, s.date, status)).program);
    } catch (e) {
      setError((e as Error).message || 'Couldn’t save that.');
    } finally { setBusy(null); }
  };
  return <section className="hp-panel hp-program">
    <header><h2>{program.name}</h2><button type="button" className="hp-link" onClick={onEdit}>{program.before_start ? `Starts ${shortDate(program.starts_on)}` : program.ended ? 'Program complete' : `Week ${program.week_number} of ${program.weeks}`} <Icon name="arrowRight" /></button></header>
    <div className="hp-week">{byDay.map((list, d) => {
      const s = list[0];
      const date = localDay(new Date(Date.parse(`${program.week_of}T12:00:00`) + d * DAY));
      if (!s) return <div key={d} className={`hp-day hp-day-empty${date === today ? ' hp-day-today' : ''}`}><small>{WEEKDAYS[d]}</small><small>{shortDate(date)}</small><span className="hp-day-icon"><Icon name="rest" /></span><strong>Rest</strong></div>;
      const done = s.status === 'done';
      return <button key={d} type="button" disabled={busy === s.uuid || s.date > today}
        className={`hp-day hp-day-${s.status}${s.date === today ? ' hp-day-today' : ''}`}
        title={s.date > today ? `${s.title}${s.exercises.length ? `: ${s.exercises.join(', ')}` : ''}` : done ? (s.marked ? 'Done — tap to mark skipped' : `Recorded by WHOOP (${s.recorded?.sport}) — tap to mark skipped`) : s.status === 'skipped' ? 'Skipped — tap to clear' : 'Tap to mark done'}
        onClick={() => void mark(s)}>
        <small>{WEEKDAYS[d]}</small><small>{shortDate(s.date)}</small>
        <span className="hp-day-icon">{done ? <Icon name="check" className="hp-done" /> : <Icon name={sessionIcon(s)} />}</span>
        <strong>{s.title}</strong><small>{s.focus || s.detail || ''}</small>
        {list.length > 1 && <em>+{list.length - 1}</em>}
      </button>;
    })}</div>
    {error && <p className="hp-error" role="status">{error}</p>}
    {next && <button type="button" className="hp-next" onClick={() => onAsk(`Walk me through tomorrow's ${next.title} session.`)}>
      <small>Next up tomorrow</small>
      <span className="hp-next-row"><Icon name={sessionIcon(next)} className="hp-next-icon" /><span><strong>{next.title}{next.focus ? ` (${next.focus})` : ''}</strong><small>{next.exercises.length ? next.exercises.join(' · ') : next.detail || ''}</small></span><Icon name="chevron" className="hp-chev" /></span>
    </button>}
    {viewAll}
  </section>;
}

// ---------------------------------------------------------------------------
// Nutrition
// ---------------------------------------------------------------------------
export const MACROS = [
  { key: 'calories', target: 'calories', label: 'Calories', unit: '', color: '#2fe0a0' },
  { key: 'protein_g', target: 'protein_g', label: 'Protein', unit: ' g', color: '#3aa6ff' },
  { key: 'carbs_g', target: 'carbs_g', label: 'Carbs', unit: ' g', color: '#ff6b4a' },
  { key: 'fat_g', target: 'fat_g', label: 'Fat', unit: ' g', color: '#f6c33a' },
] as const;
/** What the food log opens on: the list, the manual form, or a just-scanned entry to check. */
type FoodLogOpen = { mode: 'list' | 'manual' } | { mode: 'check'; uuid: string; note: string };

/**
 * A barcode in the photo, read on the phone where the browser can (Android's
 * BarcodeDetector). Null when it can't or there isn't one — the server's
 * vision model then looks at the photo instead.
 */
async function readBarcode(file: Blob): Promise<string | null> {
  const Detector = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (s: ImageBitmap) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
  if (!Detector) return null;
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const found = await new Detector({ formats: ['ean_13', 'ean_8', 'upc_a'] }).detect(bitmap);
      return found.find(b => /^\d{8,14}$/.test(b.rawValue))?.rawValue ?? null;
    } finally { bitmap.close?.(); }
  } catch { return null; }
}

export const kcalOf = (f: { calories: number | null }) => (f.calories != null ? `${f.calories} kcal` : '');

/** Calories and macros as small chips in the same colors as the macro rings. */
const CHIP_TAG: Record<(typeof MACROS)[number]['key'], [string, string]> = { calories: ['', ' cal'], protein_g: ['P ', ' g'], carbs_g: ['C ', ' g'], fat_g: ['F ', ' g'] };
export function MacroChips({ values, round }: { values: Partial<Record<(typeof MACROS)[number]['key'], number | null>>; round?: boolean }) {
  return <span className="hp-macro-chips">{MACROS.map(m => {
    const v = values[m.key];
    if (v == null) return null;
    const [pre, post] = CHIP_TAG[m.key];
    return <span key={m.key} className="hp-macro-chip" style={{ '--chip': m.color } as CSSProperties} title={m.label}>{pre}{(round ? Math.round(v) : v).toLocaleString()}{post}</span>;
  })}</span>;
}

/** A food whose servings are being chosen. */
type Picked = { food: NutritionFavorite; favorite?: boolean; usda?: UsdaFood };

export const nutrientsOf = (f: FoodNutrients): FoodNutrients => ({ fiber_g: f.fiber_g, sugar_g: f.sugar_g, sat_fat_g: f.sat_fat_g, sodium_mg: f.sodium_mg, potassium_mg: f.potassium_mg, caffeine_mg: f.caffeine_mg, alcohol_g: f.alcohol_g, micros: f.micros, estimated: f.estimated });
const usdaName = (f: UsdaFood) => (f.brand && !f.label.toLowerCase().includes(f.brand.toLowerCase()) ? `${f.brand} ${f.label}` : f.label).slice(0, 120);
const portionName = (p: UsdaFood['portions'][number], unit: string) => (p.name === `${p.amount} ${unit}` ? p.name : `${p.name} (${p.amount} ${unit})`);
const hasWords = (label: string, words: string[]) => { const l = label.toLowerCase(); return words.every(w => l.includes(w)); };
const validServings = (v: string) => { const n = Number(v); return v.trim() && n >= 0.1 && n <= 100 ? n : null; };

/** How many servings: − and + by whole ones (down to a half), or typed. */
function ServingsInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const n = Number(value) || 0;
  return <div className="hp-servings">
    <button type="button" aria-label="Fewer servings" disabled={n <= 0.5} onClick={() => onChange(String(n <= 1 ? 0.5 : Math.ceil(n) - 1))}><Icon name="minus" /></button>
    <input inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} aria-label="Servings" />
    <button type="button" aria-label="More servings" onClick={() => onChange(String(Math.min(100, Math.floor(n) + 1)))}><Icon name="plus" /></button>
  </div>;
}

/** Before a food is logged: how much of it, with the numbers as they'll be logged. */
function PortionStep({ pick, onBack, onLog }: { pick: Picked; onBack: () => void; onLog: (servings: number, draft: EntryDraft) => void }) {
  const [count, setCount] = useState('1');
  const [size, setSize] = useState(0);
  const { food, usda } = pick;
  const servings = validServings(count);
  const portion = usda?.portions[size];
  const numbers = usda && portion ? scaleFood(usda.per100, (portion.amount / 100) * (servings ?? 0)) : scaleFood(food, servings ?? 0);
  const serving = usda && portion ? portionName(portion, usda.unit) : food.serving;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (servings) onLog(servings, { label: food.label, serving, barcode: food.barcode, source: usda ? 'usda' : 'manual', portions: servings, ...numbers });
  };
  return <form className="hp-lf-portion" onSubmit={submit}>
    <strong>{food.label}</strong>
    <div className="hp-lf-size">
      {usda ? <label><small>Serving size</small><select value={size} onChange={e => setSize(Number(e.target.value))}>{usda.portions.map((p, i) => <option key={i} value={i}>{portionName(p, usda.unit)}</option>)}</select></label>
        : <div><small>Serving size</small><p>{serving || '1 serving'}</p></div>}
      <div><small>Servings</small><ServingsInput value={count} onChange={setCount} /></div>
    </div>
    <dl>{([['Calories', numbers.calories, ''], ['Protein', numbers.protein_g, ' g'], ['Carbs', numbers.carbs_g, ' g'], ['Fat', numbers.fat_g, ' g'], ['Fiber', numbers.fiber_g, ' g', 'fiber_g'], ['Saturated fat', numbers.sat_fat_g, ' g', 'sat_fat_g'], ['Sodium', numbers.sodium_mg, ' mg']] as const)
      .map(([name, v, unit, key]) => <div key={name}><dt>{name}</dt><dd>{v == null || !servings ? '—' : `${key && numbers.estimated?.includes(key) ? '≈ ' : ''}${v.toLocaleString()}${unit}`}</dd></div>)}</dl>
    <div className="hp-lf-go"><button type="button" className="hp-link" onClick={onBack}>Back</button><button type="submit" disabled={!servings}>Log it <span>↗</span></button></div>
  </form>;
}

/**
 * The Log food dialog (owner's 2026-11-18 mockup): a search bar over their own
 * foods and USDA's (2026-12-12), Favorites and Recent tabs, then Tell Athena, Take a picture and Manual entry as three tiles. Shared by
 * the Nutrition card and the food log's Add Food so the two can't drift apart;
 * what each choice does is the caller's. Portalled to <body> as a centred
 * dialog, so a glass panel's backdrop-filter can't trap or clip it.
 */
function LogFoodMenu({ label, busy, disabled, down, buttonClass, favorites, recent, onFavorite, onEntry, onTell, onPhoto, onManual }: {
  label: ReactNode; busy: string | null; disabled?: boolean; down?: boolean; buttonClass?: string;
  favorites: NutritionFavorite[]; onFavorite: (uuid: string, servings: number) => void;
  /** The last distinct foods logged that aren't starred. */
  recent: NutritionFavorite[];
  /** Log a recent or a USDA food, its numbers already for the servings picked. */
  onEntry: (draft: EntryDraft) => void;
  /** Resolves true when it logged, so the box can clear. */
  onTell: (text: string) => Promise<boolean>; onPhoto: (file: File) => void; onManual: () => void;
}) {
  const healthPlanApi = useHealthPlanApi();
  const [menu, setMenu] = useState(false);
  const [tab, setTab] = useState<'favorites' | 'recent'>('favorites');
  // "Tell Athena" turns the dialog's body into a one-line box: what you ate, in your words.
  const [telling, setTelling] = useState(false);
  const [told, setTold] = useState('');
  const [find, setFind] = useState('');
  const [found, setFound] = useState<{ q: string; result: FoodSearch | null } | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const query = find.trim().replace(/\s+/g, ' ');
  // Favorites and recents match as they type; older foods and USDA's follow once they pause.
  useEffect(() => {
    if (query.length < 2) { setFound(null); return; }
    let alive = true;
    const timer = setTimeout(() => {
      healthPlanApi.searchFoods(query).then(result => { if (alive) setFound({ q: query, result }); }, () => { if (alive) setFound({ q: query, result: null }); });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [query]);
  useEffect(() => {
    if (!menu) { setTelling(false); setPicked(null); setFind(''); return; }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setMenu(false); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [menu]);
  const tell = async (said: string) => {
    const text = said.trim();
    if (!text) return;
    setMenu(false);
    if (await onTell(text)) setTold('');
  };
  const log = (p: Picked, servings: number, draft: EntryDraft) => {
    setMenu(false);
    if (p.favorite) onFavorite(p.food.uuid, servings); else onEntry(draft);
  };
  const words = query.toLowerCase().split(' ');
  const starred = new Set(favorites.map(f => f.uuid));
  const near = [...favorites, ...recent].filter(f => hasWords(f.label, words));
  const nearNames = new Set(near.map(f => f.label.trim().toLowerCase()));
  const mine = [...near, ...(found?.result?.mine || []).filter(f => hasWords(f.label, words) && !nearNames.has(f.label.trim().toLowerCase()))].slice(0, 12);
  const usda = found?.q === query ? found.result?.usda : undefined;
  const waiting = query.length >= 2 && found?.q !== query;
  const rows = tab === 'favorites' ? favorites : recent;
  // The name opens the servings step; + logs one serving straight away.
  // Search marks a food whose name holds one of their dislikes; it can still be logged.
  const disliked = <b className="hp-lf-disliked" title="Has a food on the disliked list">Disliked</b>;
  const row = (f: NutritionFavorite & { disliked?: boolean }) => {
    const p: Picked = { food: f, favorite: starred.has(f.uuid) };
    return <div key={f.uuid} className="hp-lf-row">
      <button type="button" className="hp-lf-pick" onClick={() => setPicked(p)} aria-label={`Choose servings of ${f.label}${f.calories != null ? `, ${f.calories} kcal each` : ''}${f.disliked ? ', on the disliked list' : ''}`}>
        <Icon name={p.favorite ? 'star' : 'clock'} className={p.favorite ? 'hp-lf-star' : 'hp-lf-clock'} />
        <span>{f.label}{f.disliked && disliked}{f.serving && <small>{f.serving}</small>}</span>
        <em>{kcalOf(f)}</em>
      </button>
      <button type="button" className="hp-lf-add" onClick={() => log(p, 1, recentEntry(f))} aria-label={`Log one serving of ${f.label}`} title="Log one serving"><Icon name="plus" /></button>
    </div>;
  };
  const usdaRow = (u: UsdaFood & { disliked?: boolean }) => {
    const p = u.portions[0];
    const food = { uuid: `usda-${u.id}`, label: usdaName(u), serving: portionName(p, u.unit), barcode: u.barcode, ...scaleFood(u.per100, p.amount / 100) };
    return <div key={food.uuid} className="hp-lf-row">
      <button type="button" className="hp-lf-pick" onClick={() => setPicked({ food, usda: u })} aria-label={`Choose servings of ${food.label}, ${food.calories} kcal each`}>
        <span>{food.label}{u.disliked && disliked}<small>{food.serving}</small></span><em>{kcalOf(food)}</em><Icon name="chevron" className="hp-lf-clock" />
      </button>
    </div>;
  };
  const results = () => <div className="hp-lf-list hp-lf-results" aria-busy={waiting}>
    {mine.length > 0 && <><h3>Yours</h3>{mine.map(row)}</>}
    {!!usda?.foods.length && <><h3>USDA</h3>{usda.foods.map(usdaRow)}</>}
    {waiting ? <p className="hp-lf-empty">Searching…</p>
      : query.length < 3 ? !mine.length && <p className="hp-lf-empty">Keep typing…</p>
        : !usda || usda.status === 'failed' ? <p className="hp-lf-empty">USDA’s foods couldn’t be searched just now.</p>
          : usda.status === 'off' ? <p className="hp-lf-empty">USDA search isn’t set up on this server yet.</p>
            : !mine.length && !usda.foods.length && <p className="hp-lf-empty">No match.</p>}
    {query.length >= 3 && <div className="hp-lf-row"><button type="button" className="hp-lf-pick" onClick={() => void tell(query)}><Icon name="speech" className="hp-lf-ask" /><span>Ask Athena to look up “{query}”</span></button></div>}
  </div>;
  return <div className="hp-menu-wrap">
    <button type="button" className={buttonClass ?? (down ? 'hp-new-record' : undefined)} aria-haspopup="dialog" aria-expanded={menu} disabled={!!busy || disabled} onClick={() => setMenu(m => !m)}><Icon name="plus" /> {busy || label} <Icon name="down" className="hp-caret" /></button>
    {menu && createPortal(<div className="hp-lf" role="dialog" aria-modal="true" aria-labelledby="hp-lf-title">
      <button type="button" className="hp-lf-scrim" aria-label="Close" onClick={() => setMenu(false)} />
      <div className="hp-lf-card">
        <header className="hp-lf-head">
          <span className="hp-lf-badge"><Icon name="food" /></span>
          <div><h2 id="hp-lf-title">Log Food</h2><small>Add a meal, snack, or drink</small></div>
          <button type="button" className="hp-lf-close" aria-label="Close" onClick={() => setMenu(false)}><Icon name="close" /></button>
          <svg className="fme-wave" viewBox="0 0 400 110" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 96 C90 92 160 70 230 62 S340 40 400 18" />
            <path d="M40 104 C130 98 200 80 270 72 S360 52 400 36" />
          </svg>
        </header>
        {telling ? <form className="hp-lf-tell" onSubmit={e => { e.preventDefault(); void tell(told); }}>
          <label htmlFor="hp-tell-input">Tell Athena what you ate</label>
          <input id="hp-tell-input" autoFocus value={told} onChange={e => setTold(e.target.value)} placeholder="Big Mac from McDonald’s" maxLength={200} enterKeyHint="send" />
          <div><button type="button" className="hp-link" onClick={() => setTelling(false)}>Back</button><button type="submit" className="dashboard-chat-cta" disabled={!told.trim()}>Log it <span>↗</span></button></div>
        </form> : picked ? <PortionStep pick={picked} onBack={() => setPicked(null)} onLog={(n, draft) => log(picked, n, draft)} /> : <>
          <label className="hp-lf-find"><Icon name="search" /><input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="Search your foods and USDA" aria-label="Search foods" maxLength={80} enterKeyHint="search" autoComplete="off" /></label>
          {query ? results() : <>
            <div className="hp-lf-tabs" role="tablist" aria-label="Foods">
              <button type="button" role="tab" aria-selected={tab === 'favorites'} onClick={() => setTab('favorites')}><Icon name="star" />Favorites</button>
              <button type="button" role="tab" aria-selected={tab === 'recent'} onClick={() => setTab('recent')}><Icon name="clock" />Recent</button>
            </div>
            {/* Only the list scrolls; the three ways to log below stay put. */}
            <div className="hp-lf-list" role="tabpanel">
              {rows.length ? rows.map(row) : <p className="hp-lf-empty">{tab === 'favorites' ? 'Star a food in Today’s list to keep it here.' : 'Foods you log show up here.'}</p>}
            </div>
          </>}
          <div className="hp-lf-ways">
            <button type="button" className="hp-lf-way hp-lf-tellway" onClick={() => setTelling(true)}><Icon name="speech" /><strong>Tell Athena</strong><small>“Big Mac from McDonald’s”</small></button>
            <button type="button" className="hp-lf-way hp-lf-photo" onClick={() => { setMenu(false); cameraRef.current?.click(); }}><Icon name="camera" /><strong>Take a picture</strong><small>The food or its barcode</small></button>
            <button type="button" className="hp-lf-way hp-lf-manual" onClick={() => { setMenu(false); onManual(); }}><Icon name="pencil" /><strong>Manual entry</strong><small>Enter food, calories, and nutrition</small></button>
          </div>
        </>}
      </div>
    </div>, document.body)}
    <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPhoto(f); }} />
  </div>;
}

/** One serving of a recent food, logged again as a plain entry. */
export const recentEntry = (f: NutritionFavorite): EntryDraft => ({
  label: f.label, serving: f.serving, calories: f.calories, protein_g: f.protein_g, carbs_g: f.carbs_g, fat_g: f.fat_g, water_oz: f.water_oz, barcode: f.barcode, source: 'manual', ...nutrientsOf(f),
});

/** Fiber, saturated fat and sodium for a day, and how much of the day's food they cover. "≈": some of it is estimated. Nothing on a server that doesn't keep them. */
export function DayNutrients({ sums, targets }: { sums: NutrientSums | undefined; targets: NutritionTargets | null }) {
  if (!sums) return null;
  return <ul className="hp-nutrients">{NUTRIENTS.map(({ key, name, unit, limit }) => {
    const n = sums[key];
    const target = targets?.[key];
    const over = limit && !!n && !!target && n.total > target;
    return <li key={key}><span>{name}</span><b className={over ? 'hp-over' : undefined}>{n ? `${n.estimated ? '≈ ' : ''}${Math.round(n.total).toLocaleString()}` : '—'}{target ? ` / ${Math.round(target).toLocaleString()}` : ''} {unit}</b>
      <small>{!n ? 'Not known yet' : n.known < n.foods ? `Known for ${n.known} of ${n.foods} foods` : over ? 'Over your limit' : n.estimated ? 'Includes estimates' : 'Known for every food'}</small></li>;
  })}</ul>;
}

/** Downscale a food photo and read any barcode on the phone first: what the scan endpoint takes. */
export async function photoBody(file: File) {
  const [barcode, { base64 }] = await Promise.all([readBarcode(file), downscale(file, 1280, 0.85)]);
  return { barcode, imageBase64: base64, mimeType: 'image/jpeg' };
}

function NutritionPanel({ food, targets, loading, onOpen, onManage, onChanged }: { food: NutritionDay | null; targets: NutritionTargets | null; loading: boolean; onOpen: (o: FoodLogOpen) => void; onManage: () => void; onChanged: (n: NutritionDay) => void }) {
  const healthPlanApi = useHealthPlanApi();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const logFavorite = async (uuid: string, servings: number) => {
    setBusy('Logging…'); setError('');
    try { onChanged((await healthPlanApi.logFavorite(uuid, localDay(), servings)).nutrition); } catch (e) { setError((e as Error).message || 'Couldn’t log that.'); } finally { setBusy(null); }
  };
  const logEntry = async (draft: EntryDraft) => {
    setBusy('Logging…'); setError('');
    try { onChanged((await healthPlanApi.addEntry(draft)).nutrition); } catch (e) { setError((e as Error).message || 'Couldn’t log that.'); } finally { setBusy(null); }
  };
  // A photo or a few words: logged by Athena, then the food log opens on the entry to check.
  const logged = async (how: string, fn: () => Promise<ScanResult>, fallback: string) => {
    setBusy(how); setError('');
    try {
      const r = await fn();
      onChanged(r.nutrition);
      onOpen({ mode: 'check', uuid: r.entry.uuid, note: r.note });
      return true;
    } catch (e) { setError((e as Error).message || fallback); return false; } finally { setBusy(null); }
  };
  return <section className="hp-panel hp-nutrition">
    <header><h2><Icon name="food" className="hp-amber-text" /> Nutrition</h2><button type="button" className="hp-link" onClick={() => onOpen({ mode: 'list' })}>Today <Icon name="arrowRight" /></button></header>
    {loading ? <p className="hp-empty">Loading…</p> : <>
      <div className="hp-rings">{MACROS.map(m => {
        const v = food?.totals[m.key] ?? 0;
        const t = targets?.[m.target] ?? null;
        return <div key={m.key} className="hp-macro">
          <Ring value={v} max={t ?? 0} color={m.color} size={96} stroke={7}>
            <strong>{Math.round(v).toLocaleString()}</strong><small>{t ? `/ ${t.toLocaleString()}${m.unit}` : m.unit.trim() || 'kcal'}</small>
          </Ring>
          <span>{m.label}</span>
        </div>;
      })}</div>
      {!!food?.entries.length && <DayNutrients sums={food.nutrients} targets={targets} />}
      <div className="hp-nutrition-actions">
        <LogFoodMenu label="Log food" busy={busy} favorites={food?.favorites || []} onFavorite={(uuid, n) => void logFavorite(uuid, n)}
          recent={food?.recent || []} onEntry={d => void logEntry(d)}
          onTell={text => logged('Athena is looking it up…', () => healthPlanApi.describe(text), 'Athena couldn’t look that up.')}
          onPhoto={file => void logged('Athena is looking…', async () => healthPlanApi.scan(await photoBody(file)), 'Athena couldn’t read that photo.')}
          onManual={() => onOpen({ mode: 'manual' })} />
        <button type="button" className="hp-push-right" onClick={onManage}>Manage <Icon name="arrowRight" /></button>
      </div>
      {error && <p className="hp-error" role="status">{error}</p>}
    </>}
  </section>;
}

/** `steady`: a tap outside doesn't close it, for one that's running a timer. */
export function Modal({ title, eyebrow, onClose, children, wide, steady }: { title: string; eyebrow: string; onClose: () => void; children: ReactNode; wide?: boolean; steady?: boolean }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return <div className="health-modal" role="dialog" aria-modal="true" aria-label={title}>
    <div className="health-modal-backdrop" onClick={steady ? undefined : onClose} />
    <div className={`health-modal-card hp-modal${wide ? ' hp-modal-wide' : ''}`}>
      <header><div><small>{eyebrow}</small><h2>{title}</h2></div><button type="button" className="health-modal-close" aria-label="Close" onClick={onClose}>✕</button></header>
      {children}
    </div>
  </div>;
}

const numOrNull = (s: string) => (s.trim() === '' ? null : Number(s));
/** A food form. Its numbers are for one serving, as on a label; `portions` is how many were eaten. */
export type FoodDraft = Record<'label' | 'serving' | 'portions' | FoodNumber, string> & { /** Athena’s estimates as the form first showed them: one still unchanged is still an estimate. */ estimates?: Partial<Record<FoodNumber, string>> };
const isEstimate = (d: FoodDraft, k: FoodNumber) => !!d[k] && d.estimates?.[k] === d[k];
export const FOOD_BLANK: FoodDraft = { label: '', serving: '', portions: '1', calories: '', protein_g: '', carbs_g: '', fat_g: '', water_oz: '', sodium_mg: '', fiber_g: '', sugar_g: '', sat_fat_g: '', potassium_mg: '', caffeine_mg: '', alcohol_g: '' };
export const draftOf = (e: NutritionFavorite | NutritionEntry): FoodDraft => {
  const portions = ('portions' in e && e.portions) || 1;
  // Two decimals, so a third of something still multiplies back to the whole.
  const each = (v: number | null | undefined) => (v == null ? '' : String(Math.round((v / portions) * 100) / 100));
  const numbers = Object.fromEntries(FOOD_NUMBERS.map(k => [k, each(e[k])])) as Record<FoodNumber, string>;
  return { label: e.label, serving: e.serving || '', portions: String(portions), ...numbers, estimates: Object.fromEntries(FOOD_NUMBERS.filter(k => e.estimated?.includes(k)).map(k => [k, numbers[k]])) };
};
export const foodOfDraft = (d: FoodDraft) => {
  const portions = validServings(d.portions) ?? 1;
  // The vitamins and minerals aren't on the form, so they're left out: the server keeps the ones it has.
  const { micros: _, ...numbers } = scaleFood({ ...Object.fromEntries(FOOD_NUMBERS.map(k => [k, numOrNull(d[k])])), estimated: FOOD_NUMBERS.filter(k => isEstimate(d, k)) }, portions);
  return { label: d.label, serving: d.serving.trim() || null, portions, ...numbers };
};
const SOURCE_TAG: Partial<Record<EntrySource, string>> = { photo: 'Photo estimate', barcode: 'Barcode', favorite: 'Favorite', described: 'Told Athena', usda: 'USDA' };

/** The food fields shared by the manual form, a favorite, and an entry being corrected. `servings` adds how many were eaten. */
export function FoodFields({ draft, setDraft, servings }: { draft: FoodDraft; setDraft: (f: (d: FoodDraft) => FoodDraft) => void; servings?: boolean }) {
  const count = validServings(draft.portions);
  const total = count && count !== 1 ? foodOfDraft(draft).calories : null;
  const set = (k: keyof FoodDraft) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft(d => ({ ...d, [k]: e.target.value }));
  const guess = (k: FoodNumber) => isEstimate(draft, k) && <em className="hp-guess" title="Athena’s estimate; type over it to correct it">est.</em>;
  return <>
    <label className="hp-span">What was it<input value={draft.label} onChange={set('label')} placeholder="Chicken rice bowl" maxLength={120} /></label>
    <label className={servings ? undefined : 'hp-span'}>Serving<input value={draft.serving} onChange={set('serving')} placeholder="1 bowl" maxLength={60} /></label>
    {servings && <div className="hp-servings-field"><span>Servings</span><ServingsInput value={draft.portions} onChange={v => setDraft(d => ({ ...d, portions: v }))} /></div>}
    {servings && <p className="hp-span hp-each">Numbers are for one serving.{total != null && <b> {count} servings: {total.toLocaleString()} kcal</b>}</p>}
    <label>Calories<input inputMode="numeric" value={draft.calories} onChange={set('calories')} /></label>
    <label>Protein g<input inputMode="decimal" value={draft.protein_g} onChange={set('protein_g')} /></label>
    <label>Carbs g<input inputMode="decimal" value={draft.carbs_g} onChange={set('carbs_g')} /></label>
    <label>Fat g<input inputMode="decimal" value={draft.fat_g} onChange={set('fat_g')} /></label>
    <label><span>Fiber g {guess('fiber_g')}</span><input inputMode="decimal" value={draft.fiber_g} onChange={set('fiber_g')} /></label>
    <label><span>Saturated fat g {guess('sat_fat_g')}</span><input inputMode="decimal" value={draft.sat_fat_g} onChange={set('sat_fat_g')} /></label>
    <label>Sodium mg<input inputMode="decimal" value={draft.sodium_mg} onChange={set('sodium_mg')} /></label>
    <label>Water oz<input inputMode="decimal" value={draft.water_oz} onChange={set('water_oz')} /></label>
    <details className="hp-span hp-more-nutrients"><summary>More nutrients</summary><div>
      <label>Sugar g<input inputMode="decimal" value={draft.sugar_g} onChange={set('sugar_g')} /></label>
      <label>Potassium mg<input inputMode="decimal" value={draft.potassium_mg} onChange={set('potassium_mg')} /></label>
      <label>Caffeine mg<input inputMode="decimal" value={draft.caffeine_mg} onChange={set('caffeine_mg')} /></label>
      <label>Alcohol g<input inputMode="decimal" value={draft.alcohol_g} onChange={set('alcohol_g')} /></label>
    </div></details>
  </>;
}

/** The Today food log, as the Health page's Nutrition card opens it; the briefing's Nutrition stat opens the same one. */
export function TodayFoodLog({ food, targets, date, inline, onClose, onChanged }: { food: NutritionDay | null; targets: NutritionTargets | null; date?: string; inline?: boolean; onClose: () => void; onChanged: (n: NutritionDay) => void }) {
  return <FoodLog food={food} targets={targets} open={{ mode: 'list' }} date={date} inline={inline} onClose={onClose} onChanged={onChanged} />;
}

/** The Today's Food sidebar: the day, its totals against targets, Add Food, and what was logged. */
function FoodLog({ food, targets, open, date: startOn, inline, onClose, onChanged }: { food: NutritionDay | null; targets: NutritionTargets | null; open: FoodLogOpen; /** The day to open on; today when left out. */ date?: string; /** On the page (the Nutrition page’s Log Food tab) instead of in the sidebar. */ inline?: boolean; onClose: () => void; onChanged: (n: NutritionDay) => void }) {
  const healthPlanApi = useHealthPlanApi();
  // Escape closes the sidebar — unless the Add Food menu is open, which Escape closes first.
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.hp-lf')) onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const [draft, setDraft] = useState(FOOD_BLANK);
  const [star, setStar] = useState(false);
  const [editing, setEditing] = useState<{ uuid: string; draft: FoodDraft } | null>(null);
  const [note, setNote] = useState(open.mode === 'check' ? open.note : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  // The manual form stays folded behind "New record" unless the menu's Manual entry opened it.
  const [adding, setAdding] = useState(open.mode === 'manual');
  const manualRef = useRef<HTMLFormElement>(null);
  // The day being looked at: today by default, paged back with the arrows, never past today.
  const today = localDay();
  const [date, setDate] = useState(startOn || food?.date || today);
  const [past, setPast] = useState<NutritionDay | null>(null);
  const [loadingDay, setLoadingDay] = useState(false);
  const isToday = date >= today;
  const shown = isToday ? food : past?.date === date ? past : null;
  const entries = shown?.entries || [];
  const loadDay = useCallback(async (d: string) => {
    setLoadingDay(true); setError('');
    try { setPast((await healthPlanApi.day(d)).nutrition); } catch (err) { setError((err as Error).message || 'Couldn’t load that day.'); } finally { setLoadingDay(false); }
  }, []);
  // Opened on a past day: its log isn't the one handed in.
  useEffect(() => { if (startOn && startOn < localDay()) void loadDay(startOn); }, [startOn, loadDay]);
  const go = (days: number) => {
    const next = localDay(new Date(Date.parse(`${date}T12:00:00`) + days * DAY));
    if (next > today) return;
    setDate(next); setEditing(null); setNote('');
    if (next < today) void loadDay(next);
  };
  // A just-scanned entry opens ready to correct; the manual option jumps to the form.
  useEffect(() => {
    if (open.mode === 'check') {
      const e = entries.find(x => x.uuid === open.uuid);
      if (e) setEditing({ uuid: e.uuid, draft: draftOf(e) });
    } else if (open.mode === 'manual') {
      manualRef.current?.scrollIntoView({ block: 'nearest' });
      manualRef.current?.querySelector('input')?.focus();
    }
    // Only on open: later list changes shouldn't re-open an editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Every change answers with today's log (the card's); a past day is then re-read for the list.
  const run = async (key: string, fn: () => Promise<{ nutrition: NutritionDay }>, fallback: string) => {
    setBusy(key); setError('');
    try {
      onChanged((await fn()).nutrition);
      if (!isToday) await loadDay(date);
      return true;
    } catch (err) { setError((err as Error).message || fallback); return false; } finally { setBusy(null); }
  };
  // Tell Athena or a photo from New record: logged to the day shown, then opened to check.
  const [logging, setLogging] = useState<string | null>(null);
  const logged = async (how: string, fn: () => Promise<ScanResult>, fallback: string) => {
    setLogging(how); setError(''); setNote('');
    try {
      const r = await fn();
      onChanged(r.nutrition);
      if (!isToday) await loadDay(date);
      setEditing({ uuid: r.entry.uuid, draft: draftOf(r.entry) });
      setNote(r.note);
      return true;
    } catch (err) { setError((err as Error).message || fallback); return false; } finally { setLogging(null); }
  };
  const openManual = () => {
    setAdding(true);
    requestAnimationFrame(() => { manualRef.current?.scrollIntoView({ block: 'nearest' }); manualRef.current?.querySelector('input')?.focus(); });
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await run('add', () => healthPlanApi.addEntry({ ...foodOfDraft(draft), eaten_on: date, source: 'manual', favorite: star }), 'Couldn’t log that.')) { setDraft(FOOD_BLANK); setStar(false); setAdding(false); }
  };
  const dayLabel = noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (await run(editing.uuid, () => healthPlanApi.updateEntry(editing.uuid, foodOfDraft(editing.draft)), 'Couldn’t save that.')) { setEditing(null); setNote(''); }
  };
  const toggleStar = (e: NutritionEntry) => run(`star-${e.uuid}`, () => (e.favorite
    ? healthPlanApi.removeFavorite(e.favorite)
    : healthPlanApi.saveFavorite({ label: e.label, serving: e.serving, calories: e.calories, protein_g: e.protein_g, carbs_g: e.carbs_g, fat_g: e.fat_g, water_oz: e.water_oz, barcode: e.barcode, portions: e.portions, ...nutrientsOf(e) })), 'Couldn’t change that favorite.');
  const remove = async (uuid: string) => {
    if (await run(uuid, () => healthPlanApi.removeEntry(uuid), 'Couldn’t remove that.') && editing?.uuid === uuid) { setEditing(null); setNote(''); }
  };
  const t = shown?.totals;
  const title = isToday ? 'Today’s Food' : 'Food Log';
  const shortDay = noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  const macros = outsideIn(MACROS.map(m => {
    const v = Math.round(t?.[m.key] ?? 0);
    const goal = targets?.[m.target] ?? null;
    const unit = m.unit || '';
    return { ...m, total: goal ?? v, share: goal ? v / goal : 0, text: goal ? `${v.toLocaleString()} / ${goal.toLocaleString()}${unit} (${Math.round((v / goal) * 100)}%)` : `${v.toLocaleString()}${unit || ' cal'}` };
  }));
  const body = <>
    <div className="hp-day-nav">
      <button type="button" aria-label="Previous day" disabled={!!busy || loadingDay} onClick={() => go(-1)}><Icon name="chevronLeft" /></button>
      <div><strong><Icon name="calendar" />{isToday ? 'Today' : noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'long' })}</strong><small>{shortDay}</small></div>
      <button type="button" aria-label="Next day" disabled={isToday || !!busy || loadingDay} onClick={() => go(1)}><Icon name="chevron" /></button>
    </div>
    <section className="hp-food-summary" aria-label="Totals against targets">
      <MacroRings rings={macros} size={124} stroke={7} gap={4}>
        <strong>{Math.round(t?.calories ?? 0).toLocaleString()}</strong><small>cal</small>
      </MacroRings>
      <ul>{macros.map(m => <li key={m.key}><i style={{ background: m.color }} /><span>{m.label}</span><b>{m.text}</b></li>)}</ul>
    </section>
    {entries.length > 0 && <DayNutrients sums={shown?.nutrients} targets={targets} />}
    {!editing && !adding && <LogFoodMenu down buttonClass="hp-add-food" label={isToday ? 'Add Food' : `Add Food for ${noon(date).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric' })}`} busy={busy === 'favorite' ? 'Logging…' : logging} disabled={loadingDay || !!busy}
      favorites={food?.favorites || []} onFavorite={(uuid, n) => void run('favorite', () => healthPlanApi.logFavorite(uuid, date, n), 'Couldn’t log that.')}
      recent={food?.recent || []} onEntry={d => void run('favorite', () => healthPlanApi.addEntry({ ...d, eaten_on: date }), 'Couldn’t log that.')}
      onTell={text => logged('Athena is looking it up…', () => healthPlanApi.describe(text, date), 'Athena couldn’t look that up.')}
      onPhoto={file => void logged('Athena is looking…', async () => healthPlanApi.scan({ ...(await photoBody(file)), eaten_on: date }), 'Athena couldn’t read that photo.')}
      onManual={openManual} />}
    <div className="hp-food-head">
      <h3>{isToday ? 'Today’s Food' : shortDay} ({entries.length})</h3>
      {t && <MacroChips values={t} round />}
    </div>
    {/* Only this part scrolls: the day, its totals and Add Food stay put above it. */}
    <div className="hp-food-body">
    {note &&<p className="hp-scan-note" role="status"><Icon name={/^Found/.test(note) ? 'barcode' : /^Logged/.test(note) ? 'speech' : 'camera'} />{note} Check it, fix anything that’s off, or remove it.</p>}
    {entries.length ? <ul className="hp-food-list">{entries.map(e => <li key={e.uuid} className={editing?.uuid === e.uuid ? 'hp-food-editing' : ''}>
      {editing?.uuid === e.uuid ? <form className="hp-form hp-food-edit" onSubmit={save}>
        <FoodFields servings draft={editing.draft} setDraft={f => setEditing(x => x && { ...x, draft: f(x.draft) })} />
        <div className="hp-span hp-form-actions">
          <button type="button" className="hp-link hp-danger" disabled={!!busy} onClick={() => void remove(e.uuid)}>Remove</button>
          <button type="button" className="hp-link" onClick={() => { setEditing(null); setNote(''); }}>Cancel</button>
          <button type="submit" className="dashboard-chat-cta" disabled={!!busy}>{busy === e.uuid ? 'Saving…' : 'Save'} <span>↗</span></button>
        </div>
      </form> : <>
        <button type="button" className={`hp-food-star${e.favorite ? ' hp-star-on' : ''}`} aria-pressed={!!e.favorite} disabled={!!busy} aria-label={e.favorite ? `Remove ${e.label} from favorites` : `Add ${e.label} to favorites`} title={e.favorite ? 'In favorites' : 'Add to favorites'} onClick={() => void toggleStar(e)}><Icon name="star" /></button>
        <div><strong>{e.label}{e.source && SOURCE_TAG[e.source] && <em className={`hp-food-tag hp-food-tag-${e.source}`}>{SOURCE_TAG[e.source]}</em>}</strong>
          {(e.serving || (e.portions && e.portions !== 1) || e.water_oz != null) && <small>{[e.portions && e.portions !== 1 ? `${e.portions} × ${e.serving || 'serving'}` : e.serving, e.water_oz != null && `${e.water_oz} oz water`].filter(Boolean).join(' · ')}</small>}
          <MacroChips values={e} /></div>
        <button type="button" aria-label={`Edit ${e.label}`} disabled={!!busy} onClick={() => setEditing({ uuid: e.uuid, draft: draftOf(e) })}><Icon name="pencil" /></button>
        <button type="button" aria-label={`Remove ${e.label}`} disabled={!!busy} onClick={() => void remove(e.uuid)}>✕</button>
      </>}
    </li>)}</ul> : <p className="hp-empty">{loadingDay ? 'Loading…' : isToday ? 'Nothing logged yet today.' : 'Nothing logged that day.'}</p>}
    {(editing || !adding) && error && <p className="hp-error" role="status">{error}</p>}
    <form ref={manualRef} className="hp-form hp-food-manual" hidden={!!editing || !adding} onSubmit={add}>
      <h3 className="hp-span hp-form-head">New record{isToday ? '' : ` · ${dayLabel}`}</h3>
      <FoodFields servings draft={draft} setDraft={setDraft} />
      <label className="hp-span hp-check"><input type="checkbox" checked={star} onChange={e => setStar(e.target.checked)} /> Save to favorites</label>
      {error && <p className="hp-error hp-span" role="status">{error}</p>}
      <div className="hp-span hp-form-actions">
        <button type="button" className="hp-link" onClick={() => { setAdding(false); setError(''); }}>Cancel</button>
        <button type="submit" className="dashboard-chat-cta" disabled={!!busy}>{busy === 'add' ? 'Logging…' : 'Log it'} <span>↗</span></button>
      </div>
    </form>
    </div>
  </>;
  if (inline) return <section className="hp-panel hp-food-drawer hp-food-inline" aria-label={title}>{body}</section>;
  return createPortal(<div className="fme hp-food-drawer" role="dialog" aria-modal="true" aria-labelledby="food-log-title">
    <button type="button" className="fme-scrim" aria-label="Close food log" onClick={onClose} />
    <aside className="fme-panel hp-food-panel">
      <header className="fme-head">
        <span className="fme-badge"><Icon name="food" /></span>
        <div><small>NUTRITION</small><h2 id="food-log-title">{title}</h2></div>
        <button type="button" className="fme-close" aria-label="Close food log" onClick={onClose}><Icon name="close" /></button>
        <svg className="fme-wave" viewBox="0 0 400 110" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 96 C90 92 160 70 230 62 S340 40 400 18" />
          <path d="M40 104 C130 98 200 80 270 72 S360 52 400 36" />
        </svg>
      </header>
      <div className="fme-scroll hp-food-scroll">
        {body}
      </div>
    </aside>
  </div>, document.body);
}

export function TargetsEditor({ targets, onClose, onSaved }: { targets: NutritionTargets | null; onClose: () => void; onSaved: (t: NutritionTargets) => void }) {
  return <Modal title="Daily targets" eyebrow="WHAT A GOOD DAY ADDS UP TO" onClose={onClose}><TargetsForm targets={targets} onSaved={onSaved} /></Modal>;
}

/** The targets form, in the dialog above and on the Nutrition page’s Targets tab. */
export function TargetsForm({ targets, onSaved }: { targets: NutritionTargets | null; onSaved: (t: NutritionTargets) => void }) {
  const healthPlanApi = useHealthPlanApi();
  const str = (v: number | null | undefined, f = (x: number) => String(x)) => (v == null ? '' : f(v));
  const [draft, setDraft] = useState({
    calories: str(targets?.calories), protein_g: str(targets?.protein_g), carbs_g: str(targets?.carbs_g), fat_g: str(targets?.fat_g),
    water_oz: str(targets?.water_oz), sleep_hours: str(targets?.sleep_hours), sodium_mg: str(targets?.sodium_mg), fiber_g: str(targets?.fiber_g), sat_fat_g: str(targets?.sat_fat_g),
  });
  const suggested = satFatLimit(numOrNull(draft.calories));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof draft) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft(d => ({ ...d, [k]: e.target.value }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      onSaved((await healthPlanApi.saveTargets({
        calories: numOrNull(draft.calories), protein_g: numOrNull(draft.protein_g), carbs_g: numOrNull(draft.carbs_g), fat_g: numOrNull(draft.fat_g),
        water_oz: numOrNull(draft.water_oz), sleep_hours: numOrNull(draft.sleep_hours),
        sodium_mg: numOrNull(draft.sodium_mg), fiber_g: numOrNull(draft.fiber_g), sat_fat_g: numOrNull(draft.sat_fat_g),
      })).targets);
      setBusy(false);
    } catch (err) { setError((err as Error).message || 'Couldn’t save those.'); setBusy(false); }
  };
  return (
    <form className="hp-form" onSubmit={save}>
      <label>Calories<input inputMode="numeric" value={draft.calories} onChange={set('calories')} /></label>
      <label>Protein g<input inputMode="numeric" value={draft.protein_g} onChange={set('protein_g')} /></label>
      <label>Carbs g<input inputMode="numeric" value={draft.carbs_g} onChange={set('carbs_g')} /></label>
      <label>Fat g<input inputMode="numeric" value={draft.fat_g} onChange={set('fat_g')} /></label>
      <label>Fiber g<input inputMode="numeric" value={draft.fiber_g} onChange={set('fiber_g')} /></label>
      <label>Saturated fat g (limit)<input inputMode="numeric" value={draft.sat_fat_g} onChange={set('sat_fat_g')} /></label>
      {!draft.sat_fat_g && suggested && <p className="hp-span hp-each">To lower LDL cholesterol, the American Heart Association suggests at most 6% of calories from saturated fat: about {suggested} g for you. <button type="button" className="hp-link" onClick={() => setDraft(d => ({ ...d, sat_fat_g: String(suggested) }))}>Use {suggested} g</button></p>}
      <label>Sodium mg (limit)<input inputMode="numeric" value={draft.sodium_mg} onChange={set('sodium_mg')} /></label>
      <label>Water oz<input inputMode="numeric" value={draft.water_oz} onChange={set('water_oz')} /></label>
      <label>Sleep hours<input inputMode="decimal" value={draft.sleep_hours} onChange={set('sleep_hours')} /></label>
      <p className="health-modal-hint hp-span">Leave any blank to have no target for it. Weight, body fat and lean mass goals are under Progress on the Health page → Edit targets.</p>
      {error && <p className="hp-error hp-span" role="status">{error}</p>}
      <div className="hp-span hp-form-actions"><button type="submit" className="dashboard-chat-cta" disabled={busy}>{busy ? 'Saving…' : 'Save targets'} <span>↗</span></button></div>
    </form>
  );
}

/**
 * Target weight, body fat and lean mass: the Progress card's Edit targets.
 * Each is a start and a goal, so progress has a direction; a start left blank
 * is today's reading. Saves only these, so the daily targets stay as they are.
 */
function BodyTargetsEditor({ targets, weighIns, onClose, onSaved }: { targets: NutritionTargets | null; weighIns: WeighIn[]; onClose: () => void; onSaved: (t: NutritionTargets) => void }) {
  const healthPlanApi = useHealthPlanApi();
  const lbStr = (kg: number | null | undefined) => (kg == null ? '' : String(Math.round(lbOf(kg) * 10) / 10));
  const pctStr = (v: number | null | undefined) => (v == null ? '' : String(v));
  const [draft, setDraft] = useState({
    weight: lbStr(targets?.target_weight_kg), weight_start: lbStr(targets?.start_weight_kg),
    fat: pctStr(targets?.target_body_fat_percent), fat_start: pctStr(targets?.start_body_fat_percent),
    lean: lbStr(targets?.target_lean_mass_kg), lean_start: lbStr(targets?.start_lean_mass_kg),
    cardio: pctStr(targets?.cardio_minutes),
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof draft) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft(d => ({ ...d, [k]: e.target.value }));
  const latest = weighIns[0];
  const nowLb = (kg: number | null | undefined) => (kg == null ? null : Math.round(lbOf(kg) * 10) / 10);
  const now = { weight: nowLb(latest?.weight_kg), fat: latest?.body_fat_percent ?? null, lean: nowLb(latest?.fat_free_mass_kg) };
  const hint = (v: number | null, unit: string) => (v == null ? 'Optional' : `Now ${v.toFixed(1)} ${unit}`);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const kg = (n: number | null) => (n == null ? null : Math.round(kgOf(n) * 100) / 100);
    // No goal, no start; a goal with a blank start starts from today's reading.
    const pair = (goal: string, start: string, today: number | null) => { const g = numOrNull(goal); return g == null ? [null, null] : [g, numOrNull(start) ?? today]; };
    const [w, ws] = pair(draft.weight, draft.weight_start, now.weight);
    const [f, fs] = pair(draft.fat, draft.fat_start, now.fat);
    const [l, ls] = pair(draft.lean, draft.lean_start, now.lean);
    try {
      onSaved((await healthPlanApi.saveTargets({
        target_weight_kg: kg(w), start_weight_kg: kg(ws),
        target_body_fat_percent: f, start_body_fat_percent: fs == null ? null : Math.round(fs * 10) / 10,
        target_lean_mass_kg: kg(l), start_lean_mass_kg: kg(ls),
        // Only when it changed, so an older server still takes the body goals.
        ...(draft.cardio.trim() !== pctStr(targets?.cardio_minutes) ? { cardio_minutes: numOrNull(draft.cardio) } : {}),
      })).targets);
    } catch (err) { setError((err as Error).message || 'Couldn’t save those.'); setBusy(false); }
  };
  return <Modal title="Progress targets" eyebrow="PROGRESS · WHERE YOU’RE HEADING" onClose={onClose}>
    <form className="hp-form" onSubmit={save}>
      <label>Weight goal (lb)<input inputMode="decimal" value={draft.weight} onChange={set('weight')} placeholder="Optional" /></label>
      <label>Starting from (lb)<input inputMode="decimal" value={draft.weight_start} onChange={set('weight_start')} placeholder={hint(now.weight, 'lb')} /></label>
      <label>Body fat goal (%)<input inputMode="decimal" value={draft.fat} onChange={set('fat')} placeholder="Optional" /></label>
      <label>Starting from (%)<input inputMode="decimal" value={draft.fat_start} onChange={set('fat_start')} placeholder={hint(now.fat, '%')} /></label>
      <label>Lean mass goal (lb)<input inputMode="decimal" value={draft.lean} onChange={set('lean')} placeholder="Optional" /></label>
      <label>Starting from (lb)<input inputMode="decimal" value={draft.lean_start} onChange={set('lean_start')} placeholder={hint(now.lean, 'lb')} /></label>
      <label className="hp-span">Cardio a week (minutes)<input inputMode="numeric" value={draft.cardio} onChange={set('cardio')} placeholder="Optional" /></label>
      <p className="health-modal-hint hp-span">The usual guideline is 150 moderate minutes a week, or 75 hard ones. Hard minutes count double here, so 150 covers both.</p>
      <p className="health-modal-hint hp-span">Body goals run from where you started to the goal, up or down. Leave a start blank to begin from today’s reading; leave a goal blank to have no target for it.</p>
      {error && <p className="hp-error hp-span" role="status">{error}</p>}
      <div className="hp-span hp-form-actions"><button type="submit" className="dashboard-chat-cta" disabled={busy}>{busy ? 'Saving…' : 'Save targets'} <span>↗</span></button></div>
    </form>
  </Modal>;
}

/**
 * How far from the start to the goal, whichever way the goal lies: reached
 * once a reading gets to the goal from the start's side. Going the wrong way
 * shows an empty bar.
 */
function towardGoal(start: number | null, now: number | null, goal: number | null): { share: number; left: number; reached: boolean } | null {
  if (now == null || goal == null) return null;
  if (start == null || Math.abs(goal - start) < 0.05) {
    const reached = Math.abs(now - goal) < 0.05;
    return { share: reached ? 1 : 0, left: reached ? 0 : Math.abs(goal - now), reached };
  }
  const share = (now - start) / (goal - start);
  if (share >= 1) return { share: 1, left: 0, reached: true };
  return { share: Math.max(0, share), left: Math.abs(goal - now), reached: false };
}

function GoalRow({ label, now, unit, goal, progress, violet, whole }: { label: string; now: number | null; unit: string; goal: string | null; progress: ReturnType<typeof towardGoal>; violet?: boolean; /** No decimals. */ whole?: boolean }) {
  return <div className="hp-goal">
    <small>{label}</small>
    <strong>{now != null ? `${now.toFixed(whole ? 0 : 1)} ${unit}` : '—'}</strong>
    {goal != null ? <>
      <div className={`hp-bar hp-bar-thin${violet ? ' hp-bar-violet' : ''}`} role="progressbar" aria-label={`${label} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((progress?.share ?? 0) * 100)}><i style={{ width: `${(progress?.share ?? 0) * 100}%` }} /></div>
      <span className="hp-goal-note">Goal {goal}{progress && <> · {progress.reached ? <b className="hp-good">reached</b> : `${progress.left.toFixed(whole ? 0 : 1)} ${unit} to go`}</>}</span>
    </> : <span className="hp-goal-note">No target set</span>}
  </div>;
}

const KINDS: { id: SessionKind; label: string }[] = [
  { id: 'gym', label: 'Gym' }, { id: 'run', label: 'Run' }, { id: 'ride', label: 'Ride' }, { id: 'sport', label: 'Sport' },
  { id: 'recovery', label: 'Recovery' }, { id: 'rest', label: 'Rest' }, { id: 'other', label: 'Other' },
];
type DraftSession = { weekday: number; kind: SessionKind; title: string; focus: string; detail: string; exercises: string };
function ProgramEditor({ program, onClose, onSaved }: { program: TrainingProgram | null; onClose: () => void; onSaved: () => void }) {
  const healthPlanApi = useHealthPlanApi();
  const [name, setName] = useState(program?.name || '');
  const [goal, setGoal] = useState(program?.goal || '');
  const [weeks, setWeeks] = useState(String(program?.weeks || 12));
  const [startsOn, setStartsOn] = useState(program?.starts_on || localDay());
  const [sessions, setSessions] = useState<DraftSession[]>(() => Array.from({ length: 7 }, (_, d) => {
    const s = program?.sessions.find(x => x.weekday === d);
    return s ? { weekday: d, kind: s.kind, title: s.title, focus: s.focus || '', detail: s.detail || '', exercises: s.exercises.join(', ') } : { weekday: d, kind: 'rest', title: '', focus: '', detail: '', exercises: '' };
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const setAt = (d: number, patch: Partial<DraftSession>) => setSessions(list => list.map(s => (s.weekday === d ? { ...s, ...patch } : s)));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    const draft: ProgramDraft = {
      name, goal: goal || null, starts_on: startsOn, weeks: Number(weeks),
      sessions: sessions.filter(s => s.kind !== 'rest' || s.title.trim()).map(s => ({
        weekday: s.weekday, kind: s.kind, title: s.title.trim() || KINDS.find(k => k.id === s.kind)!.label,
        focus: s.focus.trim() || null, detail: s.detail.trim() || null, exercises: s.exercises.split(',').map(x => x.trim()).filter(Boolean),
      })),
    };
    try { await healthPlanApi.saveProgram(draft); onSaved(); } catch (err) { setError((err as Error).message || 'Couldn’t save that program.'); setBusy(false); }
  };
  const end = async () => {
    setBusy(true);
    try { await healthPlanApi.endProgram(); onSaved(); } catch (err) { setError((err as Error).message || 'Couldn’t end it.'); setBusy(false); }
  };
  return <Modal title={program ? 'Edit program' : 'New program'} eyebrow="TRAINING · YOUR WEEKLY PATTERN" onClose={onClose} wide>
    <form className="hp-form" onSubmit={save}>
      <label className="hp-span">Name<input value={name} onChange={e => setName(e.target.value)} placeholder="Hypertrophy Program" maxLength={80} required /></label>
      <label className="hp-span">Goal<input value={goal} onChange={e => setGoal(e.target.value)} placeholder="Add lean mass, keep the legs for soccer" maxLength={255} /></label>
      <label>Starts<input type="date" value={startsOn} onChange={e => setStartsOn(e.target.value)} required /></label>
      <label>Weeks<input inputMode="numeric" value={weeks} onChange={e => setWeeks(e.target.value)} required /></label>
      <div className="hp-span hp-week-editor">{sessions.map(s => <fieldset key={s.weekday}>
        <legend>{WEEKDAYS[s.weekday]}</legend>
        <select aria-label={`${WEEKDAYS[s.weekday]} kind`} value={s.kind} onChange={e => setAt(s.weekday, { kind: e.target.value as SessionKind })}>{KINDS.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
        <input aria-label={`${WEEKDAYS[s.weekday]} title`} value={s.title} onChange={e => setAt(s.weekday, { title: e.target.value })} placeholder={s.kind === 'rest' ? 'Rest' : 'Gym A'} maxLength={60} />
        <input aria-label={`${WEEKDAYS[s.weekday]} focus`} value={s.focus} onChange={e => setAt(s.weekday, { focus: e.target.value })} placeholder="Upper" maxLength={60} />
        <input aria-label={`${WEEKDAYS[s.weekday]} detail`} value={s.detail} onChange={e => setAt(s.weekday, { detail: e.target.value })} placeholder="3–5 miles" maxLength={255} />
        <input className="hp-exercises" aria-label={`${WEEKDAYS[s.weekday]} exercises`} value={s.exercises} onChange={e => setAt(s.weekday, { exercises: e.target.value })} placeholder="Exercises, comma separated" />
      </fieldset>)}</div>
      <p className="health-modal-hint hp-span">A session ticks itself when WHOOP records a matching workout that day (lifting for gym, running for a run, cycling for a ride). Tap a day on the page to mark it yourself.</p>
      {error && <p className="hp-error hp-span" role="status">{error}</p>}
      <div className="hp-span hp-form-actions">
        {program && <button type="button" className="hp-link hp-danger" disabled={busy} onClick={() => void end()}>End this program</button>}
        <button type="submit" className="dashboard-chat-cta" disabled={busy}>{busy ? 'Saving…' : program ? 'Save as a new block' : 'Start program'} <span>↗</span></button>
      </div>
    </form>
  </Modal>;
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------
type ProgressTab = 'weight' | 'fat' | 'strength' | 'cardio';
/** Monday of the week a day falls in. */
const mondayOf = (date: string) => { const d = noon(date); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
function Progress({ weighIns, workouts, days, targets, weightPlan, bodyNote, onTargets }: { weighIns: WeighIn[]; workouts: Workout[] | null; days: number; targets: NutritionTargets | null; weightPlan?: { value: number; title: string } | null; bodyNote: ReactNode; onTargets: () => void }) {
  const [tab, setTab] = useState<ProgressTab>('weight');
  const since = Date.now() - days * DAY;
  const points = useMemo(() => {
    if (tab === 'weight' || tab === 'fat') {
      return [...weighIns].filter(w => Date.parse(w.at) >= since).reverse()
        .map(w => ({ date: new Date(w.at).toLocaleDateString('en-CA'), value: tab === 'weight' ? lbOf(w.weight_kg) : w.body_fat_percent }))
        .filter((p): p is { date: string; value: number } => p.value != null);
    }
    // Strength and cardio: minutes a week, Monday to Sunday, this week last.
    const minutes = (w: Workout) => (tab === 'cardio' ? w.cardio_minutes ?? 0 : /lifting|strength|functional|crossfit/.test(w.sport || '') ? w.minutes : 0);
    const n = Math.ceil(days / 7), thisWeek = noon(mondayOf(localDay())).getTime();
    return Array.from({ length: n }, (_, i) => {
      const date = new Date(thisWeek - (n - 1 - i) * 7 * DAY).toISOString().slice(0, 10);
      return { date, value: (workouts || []).filter(w => mondayOf(w.date) === date).reduce((a, w) => a + minutes(w), 0) };
    });
  }, [tab, weighIns, workouts, since, days]);
  // Unknown, not zero, with no workouts on record or a server that doesn't count them yet.
  const cardioNow = useMemo(() => (workouts?.some(w => w.cardio_minutes != null) ? workouts.filter(w => mondayOf(w.date) === mondayOf(localDay())).reduce((a, w) => a + (w.cardio_minutes ?? 0), 0) : null), [workouts]);
  const cardioGoal = targets?.cardio_minutes ?? null;
  const latest = weighIns[0];
  const weekAgo = weighIns.find(w => Date.parse(w.at) <= Date.now() - 6.5 * DAY);
  const headline = tab === 'weight' ? (latest ? `${lbOf(latest.weight_kg).toFixed(1)} lb` : '—')
    : tab === 'fat' ? (latest?.body_fat_percent != null ? `${latest.body_fat_percent.toFixed(1)} %` : '—')
      : tab === 'cardio' ? `${cardioNow ?? 0} min` : `${Math.round(points.reduce((a, p) => a + p.value, 0))} min`;
  const change = tab === 'weight' && latest && weekAgo ? { v: lbOf(latest.weight_kg) - lbOf(weekAgo.weight_kg), unit: ' lb', span: '7d' }
    : tab === 'fat' && latest?.body_fat_percent != null && weekAgo?.body_fat_percent != null ? { v: latest.body_fat_percent - weekAgo.body_fat_percent, unit: ' %', span: '7d' }
      : null;
  const unitNote = tab === 'strength' ? 'lifting, minutes per week' : tab === 'cardio' ? `this week${cardioGoal != null ? `, goal ${cardioGoal}` : ''}` : null;
  const lean = latest?.fat_free_mass_kg != null ? lbOf(latest.fat_free_mass_kg) : null;
  const weightGoal = targets?.target_weight_kg != null ? lbOf(targets.target_weight_kg) : null;
  const weightNow = latest ? lbOf(latest.weight_kg) : null;
  const fatNow = latest?.body_fat_percent ?? null;
  const fatGoal = targets?.target_body_fat_percent ?? null;
  const leanGoal = targets?.target_lean_mass_kg != null ? lbOf(targets.target_lean_mass_kg) : null;
  // Each goal counts from the start saved with it (today's reading when it was set).
  const startLb = targets?.start_weight_kg != null ? lbOf(targets.start_weight_kg) : null;
  const startFat = targets?.start_body_fat_percent ?? null;
  const startLean = targets?.start_lean_mass_kg != null ? lbOf(targets.start_lean_mass_kg) : null;
  const round = (n: number) => (Math.round(n * 10) / 10).toString();
  const oldestOnRecord = weighIns.length ? Math.round((Date.now() - Date.parse(weighIns[weighIns.length - 1].at)) / DAY) : 0;

  return <section className="hp-panel hp-progress" id="health-progress">
    <header><h2>Progress</h2><button type="button" className="hp-link" onClick={onTargets}><Icon name="pencil" /> Edit targets</button></header>
    <div className="hp-tabs" role="tablist">
      {([['weight', 'Weight'], ['fat', 'Body Fat'], ['strength', 'Strength'], ['cardio', 'Cardio']] as const).map(([id, label]) =>
        <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}
    </div>
    <div className="hp-progress-body">
      <div className="hp-progress-chart">
        <p className="hp-progress-head"><strong>{headline}</strong>{change && <span className={Math.abs(change.v) < .05 ? '' : 'hp-good'}>{change.v >= 0 ? '+' : '−'}{Math.abs(change.v).toFixed(1)}{change.unit} ({change.span})</span>}{unitNote && <small>{unitNote}</small>}</p>
        {(tab === 'weight' || tab === 'fat') && bodyNote ? bodyNote
          : (tab === 'strength' || tab === 'cardio') && workouts === null ? <p className="hp-empty">Loading workouts…</p>
            : points.length < 2 ? <p className="hp-empty">Not enough {tab === 'weight' || tab === 'fat' ? 'weigh-ins' : 'workouts'} in this window yet.</p>
              : <LineChart points={points} goal={tab === 'weight' ? weightPlan?.value ?? null : tab === 'fat' ? fatGoal : tab === 'cardio' ? cardioGoal : null} bars={tab === 'strength' || tab === 'cardio'} />}
        {(tab === 'weight' || tab === 'fat') && days > oldestOnRecord + 7 && weighIns.length > 0 && <p className="hp-footnote">Scale history on record reaches back {oldestOnRecord} days.</p>}
        {tab === 'cardio' && <p className="hp-footnote">Weeks start on Monday. Minutes in heart-rate zones 2 and 3 count once, zones 4 and 5 double. Easier minutes and lifting don’t count.</p>}
      </div>
      <aside className="hp-progress-side">
        <GoalRow label="Weight" now={weightNow} unit="lb" violet goal={weightGoal != null ? `${round(weightGoal)} lb` : null} progress={towardGoal(startLb, weightNow, weightGoal)} />
        <GoalRow label="Body Fat" now={fatNow} unit="%" goal={fatGoal != null ? `${round(fatGoal)} %` : null} progress={towardGoal(startFat, fatNow, fatGoal)} />
        <GoalRow label="Lean Mass" now={lean} unit="lb" goal={leanGoal != null ? `${round(leanGoal)} lb` : null} progress={towardGoal(startLean, lean, leanGoal)} />
        {(cardioNow != null || cardioGoal != null) && <GoalRow label="Cardio This Week" now={cardioNow} unit="min" whole goal={cardioGoal != null ? `${cardioGoal} min` : null}
          progress={cardioNow != null && cardioGoal != null ? { share: Math.min(1, cardioNow / cardioGoal), left: Math.max(0, cardioGoal - cardioNow), reached: cardioNow >= cardioGoal } : null} />}
      </aside>
    </div>
  </section>;
}

function LineChart({ points, goal, bars }: { points: { date: string; value: number }[]; goal: number | null; bars?: boolean }) {
  const w = 460, h = 220, left = 44, bottom = 28, top = 10;
  const values = points.map(p => p.value).concat(goal != null ? [goal] : []);
  let lo = bars ? 0 : Math.floor(Math.min(...values) - 1);
  let hi = Math.ceil(Math.max(...values) + (bars ? 0 : 1));
  if (hi === lo) hi = lo + 1;
  // Round the axis to steps a person reads at a glance.
  const step = (hi - lo) / 3 > 10 ? Math.ceil((hi - lo) / 30) * 10 : Math.max(1, Math.ceil((hi - lo) / 3));
  lo = bars ? 0 : Math.floor(lo / step) * step;
  hi = lo + step * 3;
  const barW = Math.max(3, Math.min(22, (w - left) / points.length - 4));
  // Bars stand clear of the axis numbers and the edge.
  const inset = bars ? barW / 2 + 4 : 0;
  const x = (i: number) => left + inset + (i * (w - left - 8 - 2 * inset)) / Math.max(1, points.length - 1);
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (h - top - bottom);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const ticks = [0, 1, 2, 3].map(i => lo + step * i);
  const labelAt = [0, Math.round((points.length - 1) / 3), Math.round((2 * (points.length - 1)) / 3), points.length - 1];
  return <svg className="hp-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Progress chart">
    <defs><linearGradient id="hpFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2a8cff" stopOpacity=".35" /><stop offset="1" stopColor="#2a8cff" stopOpacity="0" /></linearGradient></defs>
    {ticks.map(t => <g key={t}><line x1={left} x2={w - 4} y1={y(t)} y2={y(t)} stroke="#1d3443" /><text x={left - 8} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
    {bars ? points.map((p, i) => <rect key={p.date} x={x(i) - barW / 2} y={y(p.value)} width={barW} height={Math.max(0, y(lo) - y(p.value))} rx="2" fill="#3aa6ff" opacity={p.value ? .9 : .25}><title>{`${shortDate(p.date)}: ${Math.round(p.value)} min`}</title></rect>)
      : <>
        <path d={`${path} L${x(points.length - 1)},${y(lo)} L${x(0)},${y(lo)} Z`} fill="url(#hpFill)" />
        <path d={path} fill="none" stroke="#3aa6ff" strokeWidth="2" />
        {points.map((p, i) => <circle key={`${p.date}-${i}`} cx={x(i)} cy={y(p.value)} r="3" fill="#7cc8ff"><title>{`${shortDate(p.date)}: ${p.value.toFixed(1)}`}</title></circle>)}
      </>}
    {goal != null && <line x1={left} x2={w - 4} y1={y(goal)} y2={y(goal)} stroke="#a46bff" strokeDasharray="5 4" />}
    {[...new Set(labelAt)].map(i => <text key={i} x={x(i)} y={h - 4} textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}>{shortDate(points[i].date)}</text>)}
  </svg>;
}
