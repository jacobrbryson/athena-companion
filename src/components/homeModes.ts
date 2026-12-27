/**
 * Home's modes (owner, 2026-12-27): the same readings, arranged for what you're
 * doing. 'optimized' is the briefing as it always was. A mode only chooses what
 * is on the page; it never mutes an alert — the emergency, house and vehicle
 * banners show in every one.
 */
export const HOME_MODES = [
  { id: 'optimized', label: 'Optimized', icon: 'Dashboard', title: 'Your day at a glance' },
  { id: 'work', label: 'Work', icon: 'Work', title: 'The sprint, your meetings and your inbox' },
  { id: 'tasks', label: 'Tasks', icon: 'Tasks', title: 'Everything open, worst first' },
  { id: 'fitness', label: 'Fitness', icon: 'Gym', title: 'Training, recovery and your numbers' },
  { id: 'nutrition', label: 'Nutrition', icon: 'StatNutrition', title: 'Today’s food and the grocery list' },
  { id: 'family', label: 'Family', icon: 'Family', title: 'Everyone, the day and what you’re out of' },
  { id: 'house', label: 'House', icon: 'Home', title: 'Security, issues, projects and readiness' },
] as const;
export type HomeMode = typeof HOME_MODES[number]['id'];

const KEY = 'home_mode';
export const isHomeMode = (v: unknown): v is HomeMode => HOME_MODES.some(m => m.id === v);

/** The address wins (/?mode=fitness, so a mode can be bookmarked), then what this browser last used. */
export function homeModeFrom(search: string, stored: string | null): HomeMode {
  const asked = new URLSearchParams(search).get('mode');
  return isHomeMode(asked) ? asked : isHomeMode(stored) ? stored : 'optimized';
}

/** The same address with the mode in it; Optimized is the plain one. Other parameters stay. */
export function withHomeMode(search: string, mode: HomeMode): string {
  const p = new URLSearchParams(search);
  if (mode === 'optimized') p.delete('mode'); else p.set('mode', mode);
  const s = p.toString();
  return s ? `?${s}` : '';
}

export const storedHomeMode = () => { try { return window.localStorage.getItem(KEY); } catch { return null; } };
export const storeHomeMode = (mode: HomeMode) => { try { window.localStorage.setItem(KEY, mode); } catch { /* it just won't be remembered */ } };
