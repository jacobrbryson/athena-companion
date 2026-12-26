/**
 * The Nutrition page's arithmetic, kept apart from React so it can be tested
 * (scripts/nutrition.test.mjs).
 *
 * Only full days with food logged are scored: today isn't over, and a day with
 * nothing logged is unknown, not a miss.
 */
export type MacroKey = 'calories' | 'protein_g' | 'carbs_g' | 'fat_g';
export const MACRO_KEYS: MacroKey[] = ['calories', 'protein_g', 'carbs_g', 'fat_g'];
export interface Day { date: string; logged: boolean; totals: Record<MacroKey, number> & { water_oz: number }; nutrients?: Record<string, { total: number; known: number; foods: number; estimated?: number }> }

/** Every number on a food, in the order forms show them. */
export const FOOD_NUMBERS = ['calories', 'protein_g', 'carbs_g', 'fat_g', 'water_oz', 'sodium_mg', 'fiber_g', 'sugar_g', 'sat_fat_g', 'potassium_mg', 'caffeine_mg', 'alcohol_g'] as const;
export type FoodNumber = typeof FOOD_NUMBERS[number];
type Numbers = Partial<Record<FoodNumber, number | null>> & { micros?: Record<string, number> | null; estimated?: string[] | null };
/** A food's numbers times `k` (three servings, or 163 g of a per-100 g food). Unknown stays unknown. */
export function scaleFood(food: Numbers, k: number) {
  const one = (v: number) => Math.round(v * k * 10) / 10;
  return {
    ...Object.fromEntries(FOOD_NUMBERS.map(f => [f, food[f] == null ? null : f === 'calories' ? Math.round(food[f]! * k) : one(food[f]!)])) as Record<FoodNumber, number | null>,
    micros: food.micros ? Object.fromEntries(Object.entries(food.micros).map(([key, v]) => [key, one(v)])) as Record<string, number> : null,
    estimated: food.estimated?.length ? food.estimated : null,
  };
}

/** The nutrients shown beside the macros. `limit`: a target to stay under, not to reach. */
export const NUTRIENTS = [
  { key: 'fiber_g', name: 'Fiber', unit: 'g', limit: false },
  { key: 'sat_fat_g', name: 'Saturated fat', unit: 'g', limit: true },
  { key: 'sodium_mg', name: 'Sodium', unit: 'mg', limit: true },
] as const;
/** 6% of calories, at 9 kcal a gram: the American Heart Association's limit for lowering LDL. */
export const satFatLimit = (calories: number | null | undefined) => (calories ? Math.round((calories * 0.06) / 9) : null);

/** Most of a day's food must have a number before the day says anything about sodium, fiber or saturated fat. */
const KNOWN_SHARE = 0.75;
/** The average a day over the days (already full days) whose foods mostly had a number. */
export function nutrientAverage(days: Day[], key: string): { average: number | null; days: number; of: number; estimated: boolean } {
  const known = days.flatMap(d => { const n = d.nutrients?.[key]; return n && n.known >= n.foods * KNOWN_SHARE ? [n] : []; });
  return { average: known.length ? known.reduce((n, d) => n + d.total, 0) / known.length : null, days: known.length, of: days.length, estimated: known.some(d => !!d.estimated) };
}
export type Goals = Partial<Record<MacroKey | 'water_oz', number | null>> | null;

/** On target: calories within 10%, protein at least 90% of it, carbs and fat within 20%. */
export function onTarget(key: MacroKey, value: number, target: number): boolean {
  if (key === 'protein_g') return value >= target * 0.9;
  return Math.abs(value - target) <= target * (key === 'calories' ? 0.1 : 0.2);
}

export const fullDays = (days: Day[], today: string) => days.filter(d => d.logged && d.date < today);

export interface Score { percent: number | null; days: number; macros: { key: MacroKey; target: number | null; hits: number; average: number | null }[] }
/** How `days` (already full days) measure up. `percent` is the share of day-and-target pairs that were hit. */
export function scoreOf(days: Day[], goals: Goals): Score {
  const macros = MACRO_KEYS.map(key => {
    const target = goals?.[key] || null;
    return {
      key, target,
      hits: target ? days.filter(d => onTarget(key, d.totals[key], target)).length : 0,
      average: days.length ? days.reduce((n, d) => n + d.totals[key], 0) / days.length : null,
    };
  });
  const measured = macros.filter(m => m.target);
  const possible = measured.length * days.length;
  return { percent: possible ? Math.round((measured.reduce((n, m) => n + m.hits, 0) / possible) * 100) : null, days: days.length, macros };
}

export interface Insight { icon: string; tone: 'green' | 'violet' | 'amber' | 'blue'; title: string; detail: string }
const NAME: Record<MacroKey, string> = { calories: 'Calories', protein_g: 'Protein', carbs_g: 'Carbs', fat_g: 'Fat' };
const IDEAS: Partial<Record<MacroKey, string>> = {
  protein_g: 'Ideas: Greek yogurt, eggs, chicken.', carbs_g: 'Ideas: oats, rice, fruit.', fat_g: 'Ideas: nuts, avocado, olive oil.',
};
/** Fiber and saturated fat against their targets: the two foods can do most about for LDL. */
function heartInsights(days: Day[], goals: { fiber_g?: number | null; sat_fat_g?: number | null } | null) {
  const gaps: Insight[] = [], good: Insight[] = [];
  const fiber = nutrientAverage(days, 'fiber_g'), sat = nutrientAverage(days, 'sat_fat_g');
  const about = (a: { average: number | null; estimated: boolean }) => `${a.estimated ? 'about ' : ''}${Math.round(a.average!)} g`;
  if (goals?.fiber_g && fiber.average != null) (fiber.average >= goals.fiber_g * 0.9 ? good : gaps).push(fiber.average >= goals.fiber_g * 0.9
    ? { icon: 'check', tone: 'green', title: 'Fiber on track', detail: `You average ${about(fiber)} a day, against a goal of ${goals.fiber_g} g.` }
    : { icon: 'bowl', tone: 'amber', title: 'More fiber', detail: `You average ${about(fiber)} a day; your goal is ${goals.fiber_g} g. Ideas: oats, beans, berries.` });
  if (goals?.sat_fat_g && sat.average != null) (sat.average <= goals.sat_fat_g ? good : gaps).push(sat.average <= goals.sat_fat_g
    ? { icon: 'check', tone: 'green', title: 'Saturated fat under your limit', detail: `You average ${about(sat)} a day, under your ${goals.sat_fat_g} g limit.` }
    : { icon: 'up', tone: 'amber', title: 'Saturated fat over your limit', detail: `You average ${about(sat)} a day; your limit is ${goals.sat_fat_g} g. Swaps: olive oil for butter, chicken or fish for sausage and ribs.` });
  return { gaps, good };
}
/** Counts over the same full days, the ones worth acting on first. `days` and `goals` add fiber and saturated fat. */
export function insightsOf(score: Score, missed: number, days: Day[] = [], goals: Parameters<typeof heartInsights>[1] = null): Insight[] {
  if (!score.days) return [];
  const { gaps, good } = heartInsights(days, goals);
  for (const m of score.macros) {
    if (!m.target || m.average == null) continue;
    const name = NAME[m.key];
    const what = m.key === 'calories' ? 'calorie' : name.toLowerCase();
    const gap = `${Math.round(Math.abs(m.average - m.target)).toLocaleString('en-US')}${m.key === 'calories' ? ' kcal' : ' g'}`;
    const hit = `${m.hits} of ${score.days} day${score.days === 1 ? '' : 's'}`;
    if (onTarget(m.key, m.average, m.target)) good.push(m.key === 'calories'
      ? { icon: 'bolt', tone: 'violet', title: 'Energy is steady', detail: `Your average is within 10% of your calorie target; ${hit} landed there.` }
      : { icon: m.key === 'protein_g' ? 'trend' : 'check', tone: 'green', title: `${name} on track`, detail: `Your average is on target; ${hit} landed there.` });
    else gaps.push(m.average < m.target
      ? { icon: 'bowl', tone: 'amber', title: m.key === 'calories' ? 'Eating under target' : `More ${what}`, detail: `You average ${gap} under your ${what} target.${IDEAS[m.key] ? ` ${IDEAS[m.key]}` : ''}` }
      : { icon: 'up', tone: 'amber', title: `${name} over target`, detail: `You average ${gap} over your ${what} target.` });
  }
  if (missed > 0) gaps.push({ icon: 'calendar', tone: 'blue', title: 'Days without food logged', detail: `${missed} day${missed === 1 ? ' has' : 's have'} nothing logged, so ${missed === 1 ? 'it isn’t' : 'they aren’t'} counted here.` });
  return [...gaps, ...good];
}

/** Athena's Take: what's going well, then the one thing to change. */
export function takeLines(score: Score, label: string): string[] {
  if (!score.macros.some(m => m.target)) return ['Set your daily targets and I can tell you how your days measure up.'];
  if (!score.days) return ['No full days logged yet. Log today’s food and I’ll have something to say tomorrow.'];
  const set = score.macros.filter(m => m.target && m.average != null);
  const good = set.filter(m => onTarget(m.key, m.average!, m.target!)).map(m => (m.key === 'calories' ? 'energy' : NAME[m.key].toLowerCase()));
  const off = (m: Score['macros'][number]) => m.average! / m.target! - 1;
  const worst = set.filter(m => !onTarget(m.key, m.average!, m.target!)).sort((a, b) => Math.abs(off(b)) - Math.abs(off(a)))[0];
  const list = good.length > 1 ? `${good.slice(0, -1).join(', ')} and ${good[good.length - 1]}` : good[0];
  const lines = [list ? `Over the ${label}, your ${list} ${good.length > 1 || good[0] === 'carbs' ? 'are' : 'is'} right on target.` : `Over the ${label}, none of your averages are on target yet.`];
  if (worst) {
    const like = worst.key === 'fat_g' ? ', like nuts or avocado' : worst.key === 'protein_g' ? ', like Greek yogurt or eggs' : worst.key === 'carbs_g' ? ', like oats or fruit' : '';
    lines.push(off(worst) < 0
      ? worst.key === 'calories' ? `You’re averaging ${Math.round(-off(worst) * 100)}% under your calories.` : `You might add a bit more ${NAME[worst.key].toLowerCase()}${like}.`
      : `${NAME[worst.key]} ${worst.key === 'calories' || worst.key === 'carbs_g' ? 'are' : 'is'} running ${Math.round(off(worst) * 100)}% over.`);
  }
  return lines;
}

/** A round axis that fits `max`: its top and its ticks. */
export function axisOf(max: number): { top: number; ticks: number[] } {
  const raw = Math.max(max, 1) / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(n => n * mag).find(n => n >= raw * 0.9999)!;
  const count = Math.ceil(Math.max(max, 1) / step - 1e-9);
  return { top: step * count, ticks: Array.from({ length: count + 1 }, (_, i) => Math.round(i * step * 100) / 100) };
}
