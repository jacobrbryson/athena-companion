import type { DashboardSection } from './components/Dashboard';

const SECTION_PATHS: Record<DashboardSection, string> = {
  Dashboard: '/', Today: '/today', Health: '/health', Workouts: '/health/workouts', Nutrition: '/health/nutrition', Symptoms: '/health/symptoms', BloodPressure: '/health/blood-pressure', Labs: '/health/labs', Prevention: '/health/prevention',
  Family: '/family', FamilyProvisions: '/family/provisions', FamilyFinance: '/family/finance', FamilyTrading: '/family/trading', Community: '/community', CommunityPlaces: '/community/points-of-interest', Property: '/properties', Work: '/work', Research: '/research', Guardians: '/guardians',
  System: '/system', Calendar: '/system/calendar', Mail: '/system/mail',
  Projects: '/system/projects', News: '/system/news',
  Finance: '/system/finance', Models: '/system/models', Installations: '/system/installations',
};

export function dashboardPath(section: DashboardSection): string {
  return SECTION_PATHS[section];
}

export const dashboardRoutePaths = [...new Set(Object.values(SECTION_PATHS))];

/** A project's own page: /properties/<id>/projects/<uuid> or /system/projects/<uuid>. Null on every other path. */
export function projectUuidFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/(?:properties\/[^/]+|system)\/projects\/([^/]+)\/?$/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** A workspace's own dashboard: /work/<uuid>. Null on every other path. */
export function workspaceUuidFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/work\/([^/]+)\/?$/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** One health watch's own page: /family/health/<uuid>. */
export function healthWatchPath(uuid: string): string {
  return `/family/health/${encodeURIComponent(uuid)}`;
}

/** The watch a /family/health/<uuid> path is for. Null on every other path. */
export function healthWatchUuidFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/family\/health\/([^/]+)\/?$/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** A person's own page: /family/people/<memory uuid or child:<uuid>>. */
export function personPath(key: string): string {
  return `/family/people/${encodeURIComponent(key)}`;
}

/** The person a /family/people/<key> path is for. Null on every other path. */
export function personKeyFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/family\/people\/([^/]+)\/?$/);
  return m ? decodeURIComponent(m[1]) : null;
}

export function sectionFromPath(pathname: string): DashboardSection {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/dashboard') return 'Dashboard';
  if (path.startsWith(`${SECTION_PATHS.Projects}/`)) return 'Projects';
  if (path.startsWith(`${SECTION_PATHS.Work}/`)) return 'Work';
  if (path.startsWith('/family/health/') || path.startsWith('/family/people/')) return 'Family';
  if (path === '/properties' || path.startsWith('/properties/')) return 'Property';
  return (Object.entries(SECTION_PATHS).find(([, entry]) => entry === path)?.[0] as DashboardSection | undefined) ?? 'Dashboard';
}
