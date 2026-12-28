import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import type { CalendarEvent, Source, JiraIssue, RecoveryDay, WeighIn, DashboardSummary, GcpBilling, TimeSaved, TriageEmail, NearbyIncident, WeatherAlert, WorkplacesOverview, FamilyHealthStatus } from '../api/dashboard';
import { dashboardApi } from '../api/dashboard';
import { localDay } from '../api/healthPlan';
import { integrationsApi, type Fact, type LlmStatus } from '../api/companion';
import { androidCall, isAndroidCompanion } from '../native/android';
import type { ApiError } from '../api/client';
import { useDashboardData } from './useDashboardData';
import { NewsSourcesPanel } from './NewsSourcesPanel';
import { PlansPanel } from './PlansPanel';
import { EmergencyBanner } from './EmergencyBanner';
import { RightNowCard } from './RightNowCard';
import { buildFamilyRoster, type RosterRow } from './familyRoster';
import { FamilyPeopleList } from './FamilyPeople';
import { FamilyPersonEditor } from './FamilyPersonEditor';
import { Drawer } from './Drawer';
import { DoorToDoor, ModelsPage, InstallationsPage, EmergencyAlertSetup, Workplaces, WorkoutsPanel, NutritionPage, SymptomsPage, BloodPressurePage, LabsPage, PreventionPage, FamilyFinance, FamilyProvisions, FamilyTrading, ResearchPage, GuardiansPage, WorkspacePage, PropertySecurity } from '../lazyPages';
import { HealthWatchModal } from './HealthWatch';
import { HealthWatchPage } from './HealthWatchPage';
import { PersonPage } from './PersonPage';
import { CollectionCard, useCollections } from './Collections';
import { familyHealthSummary } from './familyHealthSummary';
import { TasksCardBody, TasksPanel, openJira } from './TasksCard';
import { AddTaskDrawer } from './AddTaskDrawer';
import { YourDayCard } from './YourDay';
import { WorkCard, ProjectsCard } from './WorkProjectsCards';
import { HealthCard, FamilyCard, type HealthTile } from './HealthFamilyCards';
import { PropertyCard, type PropertySecurity as SecuritySummary, type PropertyTile } from './PropertyCard';
import { communityEvents } from './communityCalendar.ts';
import { WorkBanner } from './WorkBanner';
import { isInProgress, isReadyToStart, safeHttpsUrl, untilLabel, workStatus } from './workStatus';
import { EmailPanel, CATEGORY_LABEL } from './EmailPanel';
import { MailBundles } from './MailBundles';
import { MailActivity } from './MailActivity';
import { MailHero } from './MailHero';
import { DashboardIcon } from './icons';
import { PointsOfInterest, Neighbors, LocalEvents, PlaceReminders, ContactAvatar, eventWhen, isPastEvent } from './Community';
import { Websites } from './Websites';
import { FitbitSide, FitbitTiles, fitbitNights, fitbitTake } from './FitbitHealth';
import { HealthOverview, Icon, MACROS, ProgramWeek, TodayFoodLog } from './HealthPage';
import { BloodPressureCard } from './BloodPressure';
import { GroceryCard, HomeModeHead, HomeModeMenu } from './HomeModeCards';
import { ReadinessPanel, ReadinessStrip, useReadiness } from './Readiness';
import { homeModeFrom, storedHomeMode, storeHomeMode, withHomeMode, type HomeMode } from './homeModes';
import { PageHeader } from './PageHeader';
import { CalendarOverview } from './CalendarPage';
import { FamilyOverview } from './FamilyPage';
import { CommunityOverview, degrees, skyIcon } from './CommunityPage';
import { WorkOverview } from './WorkPage';
import { WorkItems } from './WorkItems';
import { SPRINT_STATUS, SprintSummary, useSprint } from './SprintCard';
import { NavigationLink, DrawerButton } from './ActionControls';
import { plannedToday } from './ProjectData';
import { useProjects, openProjects, ProjectList, ProjectBoard, ProjectsDrawers, ConcernList, CharterView, StateChip, type ProjectsDrawer } from './Projects';
import type { Area } from '../api/projects';
import { useProperty, PropertyOverview, PropertyWeather, PropertyNavigation, propertyHealth, propertyTabFromPath, propertyTabPath, type PropertyTab } from './Property';
import { SectionTabs } from './PageTabs';
import { Stat } from './SectionMetric';
import { ProjectDashboard } from './ProjectDashboard';
import { PropertyProjects } from './PropertyProjects';
import { dashboardPath, healthWatchPath, healthWatchUuidFromPath, personKeyFromPath, personPath, projectUuidFromPath, workspaceUuidFromPath } from '../dashboardRoutes';
import { WeatherPanel } from './WeatherPanel';
import { usePropertyIssues, reportedWhen, ReportIssueDrawer, IssueDetailsDrawer, ActiveIssueBanner, IssueList, troubleshootPrompt, findProPrompt } from './PropertyIssues';
import type { PropertyIssue } from '../api/propertyIssues';
import { HouseWatchHome } from './HouseWatch';
import { useVehicles, VehicleList, VehicleDrawer, VehicleDetailsDrawer, vehiclePrompt, SmartcarPanel, VehicleDeadlineBanner } from './PropertyVehicles';
import { useTaxes, TaxList } from './PropertyTaxes';
import { BillScanDrawer } from './BillScan';
import { useThermostats, ThermostatList } from './PropertyThermostats';
import { SystemOverview, SystemTabs, SYSTEM_TAB_IDS, type SystemTab, type SystemTile } from './SystemPage';
import { HomeHero, HomeChanges, HomeSection, HomeStat, NutritionStat, ShareBar, Spark, useHomeExtras, type HeroNode, type Tone } from './DashboardHome';
import { freshness, homeUpdates, recoveryChange } from './livingHome';
import { GUARDIAN_STATUS } from '../api/propertyGuardian';

/** Enough for a household, so nobody sorted late in the alphabet is cut off the card. */
const FAMILY_CARD_ROWS = 5;

/** Open a console panel; `consentFor` opens Connected apps on that provider's consent prompt. */
export type OpenPanel = (panel: 'integrations' | 'memory' | 'actions' | 'notifications' | 'knows' | 'photo' | 'devices', options?: { consentFor?: string }) => void;
export type DashboardSection = 'Dashboard' | 'Property' | 'Today' | 'Calendar' | 'Health' | 'Family' | 'Community' | 'Mail' | 'Work' | 'Projects' | 'News' | 'System' | 'Finance' | 'Models' | 'Installations' | 'Workouts' | 'Nutrition' | 'Symptoms' | 'BloodPressure' | 'Labs' | 'Prevention' | 'FamilyProvisions' | 'FamilyFinance' | 'FamilyTrading' | 'CommunityPlaces' | 'Research' | 'Guardians';
// Icons live in ./icons — one registry, so a drawn icon looks the same in
// the nav, on its card and in the phone's bottom bar.
export { DashboardIcon } from './icons';
// Left-hand navigation. "Dashboard" is the briefing (it was keyed 'Home' until
// 2026-10-13, when Home became the house section); it also replaces the old
// Quick Actions entry, which now lives on as the bell in the
// top bar (the Notifications card was removed by the owner, 2026-09-27).
// Research (2026-10-27) holds the small read-only studies on the person's own
// data; it sits after Work, below the owner's fixed Health/Family/Community row.
// Today remains an internal page for now but is not a left-navigation entry.
// Calendar, Mail, Projects and News moved under System as its tabs
// (owner, 2026-10-16), beside Finance; their pages are unchanged. Dreams was
// a System tab too until the owner turned dreaming off (2026-12-10).
export const dashboardSections: DashboardSection[] = ['Dashboard', 'Health', 'Family', 'Community', 'Guardians', 'Property', 'Work', 'Research', 'System'];
/** The nav entry a page lights up: a System tab lights System, a workout lights Health. */
export const navSectionOf = (section: DashboardSection): DashboardSection =>
  section === 'Workouts' || section === 'Nutrition' || section === 'Symptoms' || section === 'BloodPressure' || section === 'Labs' || section === 'Prevention' ? 'Health' : section === 'CommunityPlaces' ? 'Community' : section === 'FamilyProvisions' || section === 'FamilyFinance' || section === 'FamilyTrading' ? 'Family' : SYSTEM_TAB_IDS.includes(section) ? 'System' : section;
/** Family's tabs (2026-10-20): the family itself, and the household's money (Webull, read-only). Not System's Finance, which is Athena's own costs. */
const FAMILY_TABS = [
  { id: 'Family', label: 'Family', icon: 'Family' },
  // Groceries, meals and supplies (2026-11-18): the Keep list moved here off the family page.
  { id: 'FamilyProvisions', label: 'Provisions', icon: 'Provisions' },
  { id: 'FamilyFinance', label: 'Finance', icon: 'Finance' },
  // Day-trading research desk (2026-10-23): analysis and records only; Athena places no orders.
  { id: 'FamilyTrading', label: 'Trading', icon: 'Finance' },
] as const;
type FamilyTab = typeof FAMILY_TABS[number]['id'];
// The card set, in the one order the dashboard uses. Fixed by the owner
// (2026-09-26): Health & Performance first, and Athena no longer re-sorts it.
// The first row is the owner's hierarchy (2026-09-27): take care of yourself,
// so you can take care of your family, so your family can take care of the
// community. Home (the house) follows them (2026-10-13; placement is the
// owner's call). Ids are shared with services/dashboardPriority.js in core_api —
// changing one means changing both.
const DEFAULT_CARD_ORDER = ['health', 'family', 'community', 'home', 'calendar', 'tasks', 'mail', 'work', 'news', 'projects'];
// The first row holds three cards; whatever ranks below them drops to the second.
const PRIMARY_SLOTS = 3;
const statusText = { not_connected: 'Not connected', needs_reauth: 'Reconnect to refresh', consent_required: 'Health consent required', error: 'Couldn’t load this source', ready: 'Connected' };
/**
 * The integration each summary source is re-linked through — the same ids the
 * Connected apps panel passes to `integrationsApi.connect`.
 */
const SOURCE_PROVIDER: Partial<Record<keyof DashboardSummary, string>> = {
  calendar: 'google_calendar', emailTriage: 'gmail',
  recovery: 'whoop', sleep: 'whoop', strain: 'whoop',
  fitbit: 'fitbit',
  jira: 'jira', slack: 'slack', familyChores: 'family_chores', tasks: 'google_tasks',
};
/** What a source that cannot be read offers to do about it, where it is read. */
interface SourceFix { reconnect?: () => void; panel: () => void; retry: () => void; busy?: boolean }
/**
 * The one button that fixes an unreadable source, right beside the line that
 * says so: a missing or expired link goes straight to the provider, consent
 * opens the panel that asks for it, and a provider error is worth one more try.
 */
function FixButton({ source, fix, className = 'source-fix' }: { source?: Source<unknown>; fix?: SourceFix; className?: string }) {
  if (!fix || !source) return null;
  const [label, run] = source.status === 'not_connected' ? ['Connect', fix.reconnect]
    : source.status === 'needs_reauth' ? ['Reconnect', fix.reconnect]
    : source.status === 'consent_required' ? ['Give consent', fix.panel]
      : source.status === 'error' ? ['Retry', fix.retry]
        : [null, null];
  if (!label || !run) return null;
  return <button type="button" className={className} disabled={fix.busy} onClick={run}>{fix.busy ? 'Opening…' : label} <span>↗</span></button>;
}
/**
 * Why a card is quiet about something, with the button that fixes it.
 *
 * A source nobody has linked is said out loud too, with Connect beside it:
 * the owner asked (2026-09-29) for every card missing data to carry its call
 * to action, rather than a briefing that stays silent about what it can't see.
 */
function SourceNote({ source, name, fix }: { source?: Source<unknown>; name: string; fix?: SourceFix }) {
  return <><p className="source-note">{name} · {source ? statusText[source.status] : 'Loading…'}</p>
    {source?.detail && <p className="source-note source-detail">{source.detail}</p>}
    <FixButton source={source} fix={fix} /></>;
}
/** A labelled run of card rows, or the note that says why they are missing. */
function SourceBlock({ source, label, name, fix, children }: { source?: Source<unknown>; label: string; name: string; fix?: SourceFix; children: ReactNode }) {
  // Not ready: the note names the source itself, so the label would say it twice.
  return source?.status === 'ready' ? <><p className="source-note">{label}</p>{children}</> : <SourceNote source={source} name={name} fix={fix} />;
}
/** An empty card row that says what would fill it, with the button that does. */
function EmptyCta({ text, action, onClick }: { text: ReactNode; action: string; onClick: () => void }) {
  return <><p className="dashboard-empty">{text}</p><button type="button" className="source-fix" onClick={onClick}>{action} <span>↗</span></button></>;
}
function safeHref(url?: string | null) { try { const parsed = new URL(url || ''); return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : undefined; } catch { return undefined; } }
function ExternalLink({ url, children }: { url?: string | null; children: ReactNode }) {
  const href = safeHref(url);
  return href ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <span>{children}</span>;
}
function dateLabel(value?: string | null, options: Intl.DateTimeFormatOptions = {}) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...options }) : 'Date unavailable';
}
/** How long ago, in the few words a card has room for. */
function agoLabel(value?: string | null) {
  const at = Date.parse(value || '');
  if (!Number.isFinite(at)) return null;
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return dateLabel(value);
}
/** A clock that re-renders its reader, so a countdown stays honest while the page is open. */
function useNow(everyMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(timer);
  }, [everyMs]);
  return now;
}
/** The soonest timed event that hasn't finished: what is on now, or what is next. */
function nextUp(events: CalendarEvent[], now: number) {
  for (const event of events) {
    if (event.allDay) continue;
    const start = Date.parse(event.start), end = Date.parse(event.end);
    if (!Number.isFinite(start)) continue;
    if (start <= now && Number.isFinite(end) && end > now) return { event, ongoing: true, ms: end - now };
    if (start > now) return { event, ongoing: false, ms: start - now };
  }
  return null;
}
// Which cards a person has folded away on a phone. Remembered per browser;
// unset means "use the default" (folded on a phone, always open on a desktop,
// where the setting has no effect).
const COLLAPSE_KEY = 'athena.dashboard.collapsed';
const isPhoneWidth = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 700px)').matches;
function loadCollapsed(): Record<string, boolean> {
  try { return JSON.parse(window.localStorage.getItem(COLLAPSE_KEY) || '{}') || {}; } catch { return {}; }
}
function incidentLine(c: NearbyIncident) {
  return <li key={c.id}><strong>{c.serious ? '● ' : ''}{c.what}</strong><small>{[c.where, `${c.miles} mi from ${c.place}`, agoLabel(c.receivedAt)].filter(Boolean).join(' · ')}</small></li>;
}
function weatherLine(w: WeatherAlert) {
  return <li key={w.id}><strong>{w.event}</strong><small>{[w.place, w.expires ? `until ${new Date(w.expires).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : null].filter(Boolean).join(' · ')}</small></li>;
}
function Facts({ facts }: { facts: Fact[] }) {
  return <ul className="dashboard-memory-list">{facts.map(fact => <li key={fact.uuid}><span className="memory-avatar">{fact.key.slice(0, 1).toUpperCase()}</span><div><strong>{fact.key}</strong><p>{fact.value || 'Saved in memory'}</p></div></li>)}</ul>;
}
function Issues({ issues, onOpen }: { issues: JiraIssue[]; onOpen?: (url: string) => void }) {
  return <ul className="dashboard-data-list">{issues.map(issue => <li key={`${issue.site}-${issue.key}`}>{onOpen ? <button type="button" onClick={() => onOpen(issue.url)}><strong>{issue.key} · {issue.title}</strong><small>{issue.project} · {issue.status}</small></button> : <ExternalLink url={issue.url}><strong>{issue.key} · {issue.title}</strong><small>{issue.project} · {issue.status}</small></ExternalLink>}</li>)}</ul>;
}

// --- Section-page building blocks -----------------------------------------
// A section page is one source read closely, so it gets a different vocabulary
// from the briefing: a headline row of numbers, then panels. Cards stay for
// Home, where the job is breadth rather than depth.

export function Panel({ title, note, children, wide, id, scroll }: { title: string; note?: ReactNode; children: ReactNode; wide?: boolean; id?: string; scroll?: boolean }) {
  return <section id={id} className={`section-panel${wide ? ' section-panel-wide' : ''}`}><header><h2>{title}</h2>{note && <span>{note}</span>}</header>{scroll ? <div className="section-panel-body">{children}</div> : children}</section>;
}
/**
 * A source that cannot be read is the whole answer for its panel, so it is
 * stated in the panel rather than whispered under it — and, where the person
 * can actually fix it, it comes with the button that does.
 */
function Unavailable({ source, name, fix }: { source?: Source<unknown>; name: string; fix?: SourceFix }) {
  return <div className="section-unavailable">
    <p className="dashboard-empty">{name} · {source ? statusText[source.status] : 'Loading…'}</p>
    {/* What the provider actually said. A card that cannot be read is only
        actionable if it says why — "reconnect" is the wrong advice for an API
        that was never enabled, and the person has no way to tell them apart. */}
    {source?.detail && <p className="dashboard-empty source-detail">{source.detail}</p>}
    <FixButton source={source} fix={fix} className="dashboard-chat-cta" />
  </div>;
}
/**
 * A week of one WHOOP metric, tall enough to read the shape of.
 *
 * `neutral` is for strain, where more is not better: colouring a hard day
 * green and a rest day red would be a judgement the data does not support.
 */
/**
 * Seven days of one number.
 *
 * `min` lifts the floor off zero, which a heart rate needs: every resting
 * value a living person records sits in the top third of a 0-90 scale, and
 * seven bars of the same height say nothing. Panels that do this name the
 * scale in their note, because a chart that does not start at zero has to say
 * so. `goal` draws the line the person is aiming at.
 */
function Trend({ rows, max, min = 0, goal, unit, format, neutral, label, span = 'days' }: { rows: { date: string; value: number | null }[]; max: number; min?: number; goal?: number; unit: string; format?: (value: number) => string; neutral?: boolean; label?: (date: string) => string; span?: string }) {
  if (!rows.some(row => row.value !== null)) return <p className="dashboard-empty">No scored days in this window.</p>;
  const place = (value: number) => Math.max(4, Math.min(100, ((value - min) / (max - min)) * 100));
  return <ul className="trend-bars" aria-label={`Last ${rows.length} ${span}, ${unit}`}>{rows.map(row => {
    const pct = row.value === null ? 0 : place(row.value);
    const share = row.value === null ? 0 : (row.value - min) / (max - min);
    const tone = row.value === null ? 'idle' : neutral ? 'plain' : share >= .66 ? 'good' : share >= .34 ? 'ok' : 'low';
    return <li key={row.date}>
      <b>{row.value === null ? '—' : format ? format(row.value) : Math.round(row.value)}</b>
      <span className="trend-track">{goal !== undefined && <span className="trend-goal" style={{ bottom: `${place(goal)}%` }} title={`Goal ${goal}`} />}<span className={`trend-bar trend-${tone}`} style={{ height: `${pct}%` }} /></span>
      <small>{label ? label(row.date) : new Date(`${row.date}T12:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', weekday: 'narrow' })}</small>
    </li>;
  })}</ul>;
}

/** What every section page needs from the console around it. */
export interface SectionContext {
  onAsk: (text: string) => void;
  onPanel: OpenPanel;
  onHome: () => void;
  error: string | null;
  sourcesOpen: boolean;
  setSourcesOpen: (open: boolean) => void;
  refresh: () => void;
}
/**
 * Every section page: the same head, the same footer, its own middle.
 *
 * Declared out here, not inside Dashboard, because a component defined during
 * render is a new type on every render — React would unmount and remount this
 * whole subtree each time, and the news-sources panel would lose what was
 * being typed into it.
 */
export function SectionPage({ eyebrow, title, blurb, stats, children, ask, ctx, headerAside, hero, tabs, tabsPlacement = 'before-header', backdrop }: {
  eyebrow: string; title: string; blurb: string; stats?: ReactNode; children: ReactNode; ask: string; ctx: SectionContext; headerAside?: ReactNode;
  /** A banner the head dissolves out of (PageHeader's backdrop) — Property's house. */
  backdrop?: string;
  /** The tab strip of the section this page belongs to (System's), above everything else on it. */
  tabs?: ReactNode;
  /** Property keeps its navigation below the header and above the metrics. */
  tabsPlacement?: 'before-header' | 'after-header';
  /** A page that draws its own head (Health) passes it here — built on PageHeader too — and it replaces the title, blurb and stat row. */
  hero?: ReactNode;
}) {
  return <main className="dashboard-content dashboard-section">
    <div id={headerAside ? 'property-overview' : undefined}>
    <div className="dashboard-toolbar"><time dateTime={new Date().toISOString()}>{new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</time><button onClick={() => ctx.onAsk('')} className="ask-athena">ϟ <span>Ask Athena…</span> ↗</button></div>
    {tabs && tabsPlacement === 'before-header' && <div className="section-page-tabs">{tabs}</div>}
    {hero ?? <PageHeader eyebrow={eyebrow} title={title} blurb={blurb} aside={headerAside} backdrop={backdrop} />}
    {tabs && tabsPlacement === 'after-header' && <div className="section-page-tabs">{tabs}</div>}
    {ctx.error && <p className="dashboard-notice" role="status">Connected data is unavailable. {ctx.error}</p>}
    {!hero && stats && <div className="stat-row">{stats}</div>}
    </div>
    <div className="section-panels">{children}</div>
    <section className="dashboard-bottom"><div><span className="dashboard-eyebrow">A MOMENT WITH ATHENA</span><h2>She has read all of this.<br />Ask her what she makes of it.</h2><button className="dashboard-chat-cta" onClick={() => ctx.onAsk(ask)}>Talk it through <span>↗</span></button></div><div className="dashboard-utilities"><button onClick={ctx.onHome}>Back to your briefing <span>↗</span></button><button onClick={() => ctx.onPanel('integrations')}>Connected apps <span>↗</span></button><button onClick={() => ctx.onPanel('memory')}>Explore memories <span>↗</span></button></div></section>
    <footer className="dashboard-footer"><span><i /> YOUR SPACE. YOUR PACE.</span><span>LIVE · UPDATES ARRIVE ON THEIR OWN</span></footer>
    {ctx.sourcesOpen && <NewsSourcesPanel onClose={() => ctx.setSourcesOpen(false)} onSaved={ctx.refresh} />}
  </main>;
}

/** One provider read for the System page. Each loads on its own, so one failing never blanks the others. */
export function useSystemRead<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: string | null }>({ data: null, loading: true, error: null });
  useEffect(() => {
    let alive = true;
    void load().then(data => {
      if (alive) setState({ data, loading: false, error: null });
    }).catch(err => {
      if (alive) setState({ data: null, loading: false, error: (err as Error).message || 'Unavailable' });
    });
    return () => { alive = false; };
  }, [load]);
  return state;
}

const money = (currency: string | null | undefined, value: number | null | undefined) =>
  value == null || !currency ? '—' : `${currency} ${value.toFixed(2)}`;

/** The last seven days of spend, oldest first, with empty days filled in as zero. */
function lastWeek(daily: { date: string; cost: number }[] | undefined, today = new Date()) {
  const byDate = new Map((daily || []).map(d => [d.date, d.cost]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today.getTime() - (6 - i) * 86400000).toISOString().slice(0, 10);
    return { date, value: byDate.get(date) ?? 0 };
  });
}

function CostTrend({ daily, currency }: { daily?: { date: string; cost: number }[]; currency: string }) {
  const rows = lastWeek(daily);
  const max = Math.max(...rows.map(r => r.value ?? 0));
  if (max <= 0) return <p className="dashboard-empty">No spend recorded in the last 7 days.</p>;
  return <Trend rows={rows} max={max} unit={currency} format={v => v.toFixed(2)} neutral />;
}

const GCP_SETUP: Record<NonNullable<GcpBilling['reason']>, string> = {
  no_project: 'No GCP project is configured on this Athena system.',
  no_dataset: 'The billing export dataset does not exist yet.',
  no_export: 'Cloud Billing export is not switched on yet, or has not delivered its first rows.',
};


/**
 * Several providers' figures as one amount. A provider that couldn't be read
 * is named rather than counted as zero, so a partial total never passes for
 * the whole one.
 */
function combined(parts: { name: string; currency?: string | null; value?: number | null }[]) {
  const read = parts.filter(p => p.value != null && p.currency);
  if (!read.length || new Set(read.map(p => p.currency)).size > 1) return { value: '—', missing: parts.map(p => p.name) };
  return { value: money(read[0].currency, read.reduce((sum, p) => sum + (p.value as number), 0)), missing: parts.filter(p => !read.includes(p)).map(p => p.name) };
}
const without = (missing: string[]) => missing.length ? ` · without ${missing.join(', ')}` : '';

/** A new export backfills oldest-first; until it reaches this month, this month reads as nothing. */
function exportBehind(cloud: GcpBilling | null) {
  if (!cloud?.dataThrough || !cloud.invoiceMonth) return null;
  return cloud.dataThrough.slice(0, 7).replace('-', '') < cloud.invoiceMonth ? dateLabel(cloud.dataThrough) : null;
}

/** Minutes as the unit a person would say: "40 min", "6.2 h". */
const duration = (minutes: number) => minutes < 60 ? `${Math.round(minutes)} min` : `${(minutes / 60).toFixed(1)} h`;
const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString(undefined, { month: 'long' });

/**
 * What Athena has saved, from approved actions only. Every figure traces to a
 * count and a per-action rate shown right beside it, so it can be argued with;
 * actions with no rate are shown as not counted rather than left out.
 */
function TimeSavedPanel({ saved }: { saved: { data: TimeSaved | null; loading: boolean; error: string | null } }) {
  const t = saved.data;
  return <Panel title="Time saved" note={t ? `${monthName(t.month)} · approved actions only` : 'approved actions only'} wide>
    {saved.loading ? <p className="dashboard-empty">Counting what Athena has done…</p>
      : !t ? <div className="section-unavailable"><p className="dashboard-empty">{saved.error || 'Time saved is unavailable.'}</p></div>
      : !t.actionsAllTime ? <p className="dashboard-empty">Nothing yet. This counts actions Athena carried out after you approved them — add an event, file or trash an email, save a memory — at a conservative number of minutes each.</p>
      : <>
        <div className="system-summary-grid"><div><span>This month · {t.actionsThisMonth} action{t.actionsThisMonth === 1 ? '' : 's'}</span><strong>{duration(t.minutesThisMonth)}</strong></div><div><span>Last month</span><strong>{duration(t.minutesLastMonth)}</strong></div><div><span>Lifetime{t.since ? ` · since ${dateLabel(`${t.since}T12:00:00`)}` : ''}</span><strong>{duration(t.minutesAllTime)}</strong></div></div>
        <div className="day-group"><h3>Last 7 days</h3>{t.daily.length ? <Trend rows={lastWeek(t.daily.map(d => ({ date: d.date, cost: d.minutes })))} max={Math.max(1, ...t.daily.map(d => d.minutes))} unit="minutes" format={v => `${Math.round(v)}m`} neutral /> : <p className="dashboard-empty">Nothing done in the last 7 days.</p>}</div>
        <div className="day-group"><h3>This month, by action</h3>{t.byAction.length ? <ul className="dashboard-data-list">{t.byAction.map(a => <li key={a.actionId}><strong>{a.minutesEach ? duration(a.minutes) : 'Not counted'} · {a.label}</strong><small>{a.count} × {a.minutesEach ? `${a.minutesEach} min` : 'no fair hand-done time to credit yet'}</small></li>)}</ul> : <p className="dashboard-empty">Nothing done yet this month.</p>}</div>
      </>}
  </Panel>;
}

/**
 * The System page's Finance tab: what Athena has saved and what she costs.
 * This was the whole System page until 2026-10-16; her health moved to the
 * System Overview, which reads the same check.
 */
function FinancePage({ ctx, tabs }: { ctx: SectionContext; tabs: ReactNode }) {
  const twilio = useSystemRead(dashboardApi.systemTwilio);
  const openai = useSystemRead(dashboardApi.systemOpenAI);
  const gcp = useSystemRead(dashboardApi.systemGcp);
  const saved = useSystemRead(dashboardApi.systemTimeSaved);
  const billing = twilio.data, loading = twilio.loading;
  const unavailable = twilio.error || (billing && !billing.configured ? 'Twilio is not configured on this Athena system.' : null);
  const balance = billing?.balance?.amount && billing.balance.currency ? `${billing.balance.currency} ${billing.balance.amount}` : '—';
  const ai = openai.data?.configured ? openai.data : null;
  const cloud = gcp.data?.configured ? gcp.data : null;
  const behind = exportBehind(cloud);
  const lifetime = combined([
    { name: 'Twilio', currency: billing?.balance?.currency, value: billing?.configured ? billing.costAllTime : null },
    { name: 'OpenAI', currency: ai?.currency, value: ai?.costAllTime },
    { name: 'Google Cloud', currency: cloud?.currency, value: cloud?.costAllTime },
  ]);
  const llmCost = combined([
    { name: 'OpenAI', currency: ai?.currency, value: ai?.costThisMonth },
    { name: 'Gemini', currency: cloud?.currency, value: cloud?.llmThisMonth },
  ]);
  return <SectionPage ctx={ctx} tabs={tabs}
    eyebrow="ATHENA SYSTEM" title="Finance" blurb="The time Athena has saved you, and what the services she runs on are costing."
    ask="How much is Athena costing me, and is it worth it for the time she saves?"
    stats={<>
      <Stat label="Time saved" value={saved.loading ? '…' : saved.data ? duration(saved.data.minutesThisMonth) : '—'}
        note={saved.data ? `This month · ${saved.data.actionsThisMonth} approved action${saved.data.actionsThisMonth === 1 ? '' : 's'}` : saved.error || 'Approved actions only'} tone={saved.data?.minutesThisMonth ? 'good' : 'idle'} />
      <Stat label="Total spend" value={twilio.loading || openai.loading || gcp.loading ? '…' : lifetime.value}
        note={`Lifetime · Twilio, OpenAI, Google Cloud${without(lifetime.missing)}`} tone={lifetime.missing.length === 3 ? 'idle' : undefined} />
      <Stat label="LLM cost" value={openai.loading || gcp.loading ? '…' : llmCost.value}
        note={`This month · OpenAI + Gemini${without(llmCost.missing)}${behind ? ` · Gemini through ${behind}` : ''}`} tone={llmCost.missing.length === 2 ? 'idle' : undefined} />
      <Stat label="Hosting cost" value={gcp.loading ? '…' : money(cloud?.currency, cloud?.hostingThisMonth)}
        note={!cloud ? 'Billing export not ready' : behind ? `Export catching up · data through ${behind}` : 'This month · Google Cloud, excluding Gemini'} tone={cloud && !behind ? undefined : 'idle'} />
    </>}
  >
    <TimeSavedPanel saved={saved} />
    <Panel title="OpenAI" note="organization costs · month to date" wide>
      {openai.loading ? <p className="dashboard-empty">Reading OpenAI costs…</p>
        : !ai ? <div className="section-unavailable"><p className="dashboard-empty">{openai.error || 'OpenAI billing is not configured on this Athena system.'}</p><p className="source-detail">The system owner needs an OpenAI admin key in OPENAI_API_ADMIN_KEY. OpenAI does not publish a prepaid credit balance through its API, so this shows spend.</p></div>
        : <>
          <div className="system-summary-grid"><div><span>This month</span><strong>{money(ai.currency, ai.costThisMonth)}</strong></div><div><span>Today (UTC)</span><strong>{money(ai.currency, ai.costToday)}</strong></div><div><span>Lifetime{ai.allTimeSince ? ` · since ${dateLabel(`${ai.allTimeSince}T12:00:00`)}` : ''}</span><strong>{money(ai.currency, ai.costAllTime)}</strong></div></div>
          <div className="day-group"><h3>Last 7 days</h3><CostTrend daily={ai.daily} currency={ai.currency || 'USD'} /></div>
          <div className="day-group"><h3>By model and usage</h3>{ai.lineItems?.length ? <ul className="dashboard-data-list">{ai.lineItems.slice(0, 10).map(item => <li key={item.name}><strong>{money(ai.currency, item.cost)}</strong><small>{item.name}</small></li>)}</ul> : <p className="dashboard-empty">No spend yet this month.</p>}</div>
        </>}
    </Panel>
    <Panel title="Google Cloud" note={cloud ? `${cloud.project} · ${cloud.lastExportAt ? `export as of ${dateLabel(cloud.lastExportAt)}` : 'billing export'}` : 'billing export'} wide>
      {gcp.loading ? <p className="dashboard-empty">Reading the billing export…</p>
        : !cloud ? <div className="section-unavailable"><p className="dashboard-empty">{gcp.error || (gcp.data?.reason ? GCP_SETUP[gcp.data.reason] : 'GCP billing is unavailable.')}</p><p className="source-detail">In the Cloud console: Billing → Billing export → Standard usage cost → export to {gcp.data?.dataset || 'the billing_export dataset'}. The first rows arrive within a few hours; earlier history is not included.</p></div>
        : <>
          {behind && <p className="dashboard-notice" role="status">The billing export is still catching up: it has reached {behind}, and this month's figures appear once it gets here. The connection itself is fine.</p>}
          <div className="system-summary-grid"><div><span>This month · after credits</span><strong>{money(cloud.currency, cloud.costThisMonth)}</strong></div><div><span>Before credits · credits</span><strong>{money(cloud.currency, cloud.grossThisMonth)} · {money(cloud.currency, cloud.creditsThisMonth)}</strong></div><div><span>Hosting · Gemini</span><strong>{money(cloud.currency, cloud.hostingThisMonth)} · {money(cloud.currency, cloud.llmThisMonth)}</strong></div><div><span>Lifetime{cloud.dataSince ? ` · since ${dateLabel(`${cloud.dataSince}T12:00:00`)}` : ''}</span><strong>{money(cloud.currency, cloud.costAllTime)}</strong></div></div>
          <div className="day-group"><h3>Last 7 days</h3><CostTrend daily={cloud.daily} currency={cloud.currency || 'USD'} /></div>
          <div className="day-group"><h3>By service</h3>{cloud.services?.length ? <ul className="dashboard-data-list">{cloud.services.map(s => <li key={s.name}><strong>{money(cloud.currency, s.cost)} · {s.name}</strong>{s.gross !== s.cost && <small>{money(cloud.currency, s.gross)} before credits</small>}</li>)}</ul> : <p className="dashboard-empty">No charges yet this month.</p>}</div>
          {!!cloud.topSkus?.length && <div className="day-group"><h3>Top line items</h3><ul className="dashboard-data-list">{cloud.topSkus.map(s => <li key={`${s.service}-${s.name}`}><strong>{money(cloud.currency, s.cost)} · {s.name}</strong><small>{s.service}</small></li>)}</ul></div>}
        </>}
    </Panel>
    <Panel title="Twilio" note="live account read" wide>
      {unavailable ? <div className="section-unavailable"><p className="dashboard-empty">{unavailable}</p><p className="source-detail">The system owner can check the Twilio credentials and account permissions.</p></div> : <div className="system-summary-grid"><div><span>Balance</span><strong>{balance}</strong></div><div><span>SMS messages sent · this month</span><strong>{loading ? '…' : billing?.smsMessagesSent ?? '—'}</strong></div><div><span>SMS cost · this month</span><strong>{loading ? '…' : billing?.smsCostThisMonth != null && billing?.balance?.currency ? `${billing.balance.currency} ${billing.smsCostThisMonth.toFixed(2)}` : '—'}</strong></div><div><span>Lifetime · all charges</span><strong>{loading ? '…' : money(billing?.balance?.currency, billing?.costAllTime)}</strong></div></div>}
    </Panel>
  </SectionPage>;
}

// --- Heart data -----------------------------------------------------------
// Whoop already sends resting heart rate, HRV and blood oxygen with every
// recovery, and a daily average heart rate with every cycle. None of it means
// much as a single number, so everything below reads today against the days
// behind it rather than against a population.

/** What these numbers are aiming at. Change them here and the card follows. */
const HEART_GOALS = { restingHeartRate: 55, hrvMs: 60 };
/** Days averaged as "recent", and the fewest older days worth comparing to. */
const RECENT_DAYS = 3, MIN_BASELINE_DAYS = 3;

/** Mean of the finite numbers `pick` finds, or null when it finds none. */
function average<T>(rows: T[], pick: (row: T) => number | null | undefined) {
  const values = rows.map(pick).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
interface Trending { direction: 'up' | 'down' | 'steady'; delta: number; recent: number; baseline: number; baselineDays: number }
/**
 * The last few days against the days before them. `rows` newest first.
 * `deadband` is the change small enough to call flat — day-to-day noise in
 * these numbers is a beat or two, and an arrow that flips every morning is
 * worse than no arrow.
 */
function trendOf<T>(rows: T[], pick: (row: T) => number | null | undefined, deadband: number): Trending | null {
  const recent = average(rows.slice(0, RECENT_DAYS), pick);
  const older = rows.slice(RECENT_DAYS);
  const baseline = older.length >= MIN_BASELINE_DAYS ? average(older, pick) : null;
  if (recent === null || baseline === null) return null;
  const delta = recent - baseline;
  return { direction: Math.abs(delta) < deadband ? 'steady' : delta > 0 ? 'up' : 'down', delta, recent, baseline, baselineDays: older.length };
}
type ReadinessLevel = 'go' | 'rest' | 'warning';
/** `headline` is the few words a stat tile has room for; `reason` is the whole
 *  argument, for the card that can afford it. */
interface Readiness { level: ReadinessLevel; label: string; headline: string; reason: string }
/**
 * GO, REST or WARNING, from today's recovery read against the fortnight behind
 * it.
 *
 * The rules are deliberately dull, and the card states the ones that fired, so
 * a verdict can always be argued with. Resting heart rate climbing while HRV
 * falls is the shape an infection tends to make, which is why the two of them
 * together outrank a merely poor recovery score — but this is a reason to pay
 * attention, not a diagnosis, and the card says so.
 *
 * Blood oxygen is read against your own nights, not a population line: WHOOP
 * measures it asleep, where 92–96% is ordinary for plenty of people, and a
 * fixed 95% cut-off flagged a normal night as a warning. It counts when it sits
 * well under your usual or genuinely low, and it is worded as one signal —
 * never folded into the "two signals" sentence it isn't part of.
 */
function readinessOf(today: RecoveryDay | undefined, prior: RecoveryDay[], sleepPercent: number | null): Readiness | null {
  if (!today || today.state !== 'SCORED') return null;
  const score = today.recovery_score;
  const baseRhr = average(prior, r => r.resting_heart_rate);
  const baseHrv = average(prior, r => r.hrv_ms);
  const baseSpo2 = average(prior, r => r.spo2_percent);
  const rhrUp = baseRhr !== null && today.resting_heart_rate != null ? today.resting_heart_rate - baseRhr : null;
  const hrvOff = baseHrv !== null && today.hrv_ms != null ? (today.hrv_ms - baseHrv) / baseHrv : null;
  const spo2 = today.spo2_percent ?? null;
  const spo2Drop = baseSpo2 !== null && spo2 !== null ? baseSpo2 - spo2 : null;
  const lowOxygen = spo2 !== null && (spo2 < 90 || (spo2Drop !== null && spo2Drop >= 3));
  const infectionShape = rhrUp !== null && rhrUp >= 4 && hrvOff !== null && hrvOff <= -.2;

  const notes: string[] = [];
  if (rhrUp !== null && rhrUp >= 3) notes.push(`resting HR ${rhrUp.toFixed(1)} bpm over baseline`);
  if (hrvOff !== null && hrvOff <= -.15) notes.push(`HRV ${Math.round(-hrvOff * 100)}% under baseline`);
  if (lowOxygen || (spo2Drop !== null && spo2Drop >= 2)) {
    notes.push(`blood oxygen ${spo2!.toFixed(1)}%${baseSpo2 !== null ? ` (usually ${baseSpo2.toFixed(1)}%)` : ''}`);
  }
  if (sleepPercent !== null && sleepPercent < 60) notes.push(`slept ${sleepPercent}% of need`);
  const said = notes.length ? `${notes.join(' · ')}.` : '';

  if (infectionShape) {
    // `said` has already listed the numbers (blood oxygen among them when it
    // counts), so this sentence only has to say what they add up to — plainly,
    // and as a pattern rather than a diagnosis.
    return { level: 'warning', label: 'WARNING', headline: 'Resting HR up while HRV is down', reason: `${said} Resting heart rate up and HRV down together often means your body is fighting something off. It’s a pattern, not a diagnosis — take it easy today and get to bed early.` };
  }
  if (lowOxygen) {
    return { level: 'warning', label: 'WARNING', headline: 'Blood oxygen is low', reason: `${said} Well under your usual overnight reading. One night can be a loose strap; if it stays low, or you feel short of breath, take it seriously.` };
  }
  if ((score != null && score < 34) || (rhrUp !== null && rhrUp >= 4) || (hrvOff !== null && hrvOff <= -.2) || (sleepPercent !== null && sleepPercent < 60)) {
    return { level: 'rest', label: 'REST', headline: notes[0] || `Recovery ${score}%`, reason: said || `Recovery is ${score}%. Keep today light and let it come back.` };
  }
  return { level: 'go', label: 'GO', headline: notes[0] || 'Nothing flagging', reason: said ? `${said} Nothing else is flagging — go, but keep an eye on it.` : `Recovery ${score}%, heart rate and HRV sitting where they usually do. Go.` };
}
/** A number and its unit, spaced the way that unit wants to be read. */
const withUnit = (value: string, unit: string) => (unit === '%' || !unit ? `${value}${unit}` : `${value} ${unit}`);
const lbOf = (kg: number) => kg * 2.20462;
/** The last weigh-in of each local day, newest first. */
function weighInDays(weighIns?: WeighIn[] | null) {
  const byDay = new Map<string, WeighIn>();
  for (const w of [...(weighIns || [])].sort((a, b) => b.at.localeCompare(a.at))) {
    const day = new Date(w.at).toLocaleDateString('en-CA');
    if (!byDay.has(day)) byDay.set(day, w);
  }
  return [...byDay.values()];
}
/**
 * Eight weeks, oldest first, each the average of that week's weigh-ins (null
 * for a week with none). `date` is the week's Monday, YYYY-MM-DD.
 */
function weeklyAverage(days: WeighIn[], pick: (w: WeighIn) => number | null) {
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: 8 }, (_, i) => {
    const start = new Date(monday);
    start.setDate(start.getDate() - (7 - i) * 7);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const values = days
      .filter(w => { const t = Date.parse(w.at); return t >= start.getTime() && t < end.getTime(); })
      .flatMap(w => { const v = pick(w); return v === null ? [] : [v]; });
    return { date: start.toLocaleDateString('en-CA'), value: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null };
  });
}
/** Which way is the good way for this number — or neither, for the ones that
 *  are only ever a fact about the day. */
type Better = 'lower' | 'higher' | 'flat';
/** An arrow that knows which direction is the good one for this number. */
function TrendArrow({ trend, better, unit, decimals = 0 }: { trend: Trending | null | undefined; better: Better; unit: string; decimals?: number }) {
  if (!trend) return null;
  const good = trend.direction === 'steady' || better === 'flat' ? 'steady'
    : (trend.direction === 'down') === (better === 'lower') ? 'good' : 'bad';
  const arrow = trend.direction === 'up' ? '↑' : trend.direction === 'down' ? '↓' : '→';
  return <span className={`heart-trend heart-trend-${good}`}>
    {arrow} {trend.direction === 'steady' ? 'steady' : withUnit(Math.abs(trend.delta).toFixed(decimals), unit)}
  </span>;
}
/**
 * One heart number and which way it is going.
 *
 * The tile carries the number and the arrow and nothing else. The goal it is
 * walking towards, the day it belongs to and the span the arrow compares are
 * all true and all worth having, but none of them are worth a row on a card
 * this size, so they wait behind the marker beside the label.
 */
function HeartMetric({ label, value, display, unit, goal, better, trend, decimals = 0, note, spark }: {
  label: string; value?: number | null; display?: ReactNode; unit: string;
  goal?: number; better: Better; trend?: Trending | null; decimals?: number; note?: string | null;
  /** The briefing draws the recent run of the number under it. */
  spark?: ReactNode;
}) {
  const has = typeof value === 'number' && Number.isFinite(value);
  const met = has && goal !== undefined && (better === 'lower' ? value! <= goal : value! >= goal);
  const away = has && goal !== undefined ? Math.abs(value! - goal) : null;
  const goalLine = goal === undefined ? null
    : !has ? `Goal ${withUnit(String(goal), unit)}.`
      : met ? `Goal ${withUnit(String(goal), unit)} — met.`
        : `Goal ${withUnit(String(goal), unit)} — ${withUnit(away!.toFixed(decimals), unit)} to go.`;
  const trendLine = trend && `Arrow: the last ${RECENT_DAYS} days averaged ${withUnit(trend.recent.toFixed(decimals), unit)} against ${withUnit(trend.baseline.toFixed(decimals), unit)} over the ${trend.baselineDays} days before.`;
  return <div className={met ? 'heart-metric heart-met' : 'heart-metric'}>
    <span>{label}<Hint label={`About ${label.toLowerCase()}`} title={label.toUpperCase()} lines={[note, goalLine, trendLine]} /></span>
    <strong>{display ?? (has ? value!.toFixed(decimals) : '—')}{display === undefined && <em className={unit === '%' ? 'heart-unit-tight' : undefined}>{unit}</em>}</strong>
    <TrendArrow trend={trend} better={better} unit={unit} decimals={decimals} />
    {spark}
  </div>;
}

/**
 * A marker that keeps something worth knowing out of the way until it is
 * asked for.
 *
 * A card has a handful of rows and every one of them is spoken for, so a goal,
 * a date or the span an arrow compares waits behind this rather than spending
 * one. The note floats over what follows instead of pushing it down, pinned to
 * the marker from a portal, since the card clips its own overflow.
 */
function Hint({ label, title, lines, glyph = '?', className = 'hint', noteClassName = 'hint-note' }: {
  label: string; title?: string; lines: (string | null | undefined | false)[];
  glyph?: string; className?: string; noteClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const badge = useRef<HTMLButtonElement>(null);
  const note = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event.type === 'pointerdown' && (wrap.current?.contains(event.target as Node) || note.current?.contains(event.target as Node))) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', dismiss);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', dismiss); };
  }, [open]);
  // Pin the note to the badge in viewport coordinates: below it when there is
  // room, above it when there is not, and never past a screen edge or under
  // the phone's bottom nav.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const at = badge.current?.getBoundingClientRect();
      const el = note.current;
      if (!at || !el) return;
      const gap = 8, edge = 12;
      const nav = document.querySelector('.mobile-navigation');
      const floor = nav && getComputedStyle(nav).display !== 'none' ? nav.getBoundingClientRect().top : window.innerHeight;
      const { width, height } = el.getBoundingClientRect();
      const left = Math.min(Math.max(at.left + at.width / 2 - width / 2, edge), window.innerWidth - width - edge);
      const below = at.bottom + gap;
      const above = below + height > floor - edge && at.top - gap - height >= edge;
      el.style.left = `${left}px`;
      el.style.top = `${above ? at.top - gap - height : below}px`;
      el.style.setProperty('--caret-x', `${at.left + at.width / 2 - left}px`);
      el.dataset.side = above ? 'above' : 'below';
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]);
  const said = lines.filter((line): line is string => typeof line === 'string' && line.length > 0);
  if (!said.length) return null;
  return <span className={className} ref={wrap}>
    <button ref={badge} type="button" className={`hint-badge${open ? ' open' : ''}`} aria-expanded={open}
      aria-label={label} onClick={() => setOpen(value => !value)}>{glyph}</button>
    {/* Portalled so the card's clipped overflow can't cut it off. */}
    {open && createPortal(<span ref={note} className={`hint-float ${noteClassName}`} role="status">{title && <span className="dashboard-eyebrow">{title}</span>}{said.map((line, i) => <span key={i}>{line}</span>)}</span>, document.body)}
  </span>;
}

/** The recovery dial. The arc is the score, not decoration: it sweeps from the
    top and is coloured by the same thresholds the Recovery stat tile uses. */
function RecoveryRing({ score }: { score: number | null | undefined }) {
  const pct = score == null ? 0 : Math.min(100, Math.max(0, score));
  const circumference = 2 * Math.PI * 34;
  const tone = score == null ? '#2f5d6c' : score >= 67 ? '#33dfb5' : score >= 34 ? '#e8c35c' : '#ff8267';
  return <div className="recovery-ring" role="img" aria-label={score == null ? 'No recovery score' : `Recovery ${score} percent`}>
    <svg viewBox="0 0 76 76" aria-hidden="true">
      <circle className="recovery-ring-track" cx="38" cy="38" r="34" />
      <circle className="recovery-ring-fill" cx="38" cy="38" r="34" stroke={tone}
        strokeDasharray={`${(circumference * pct) / 100} ${circumference}`} />
    </svg>
    <span className="recovery-ring-label">{score ?? '—'}<small>%</small></span>
  </div>;
}

/** YYYY-MM-DD in a named zone, so "today" means the person's today. */
function zonedDay(value: Date | string, timeZone?: string) {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
/** The day an event belongs under. All-day starts are already calendar dates. */
const eventDay = (event: CalendarEvent, timeZone?: string) => (event.allDay ? event.start : zonedDay(event.start, timeZone));
function eventTime(event: CalendarEvent, timeZone?: string) {
  if (event.allDay) return 'All day';
  return new Date(event.start).toLocaleTimeString(undefined, { timeZone, hour: 'numeric', minute: '2-digit' });
}

/**
 * System's Models tile: who is answering, the share answered locally in the
 * router's recent calls, and the outage in a word when there is one.
 */
function modelsTile(brain: LlmStatus | null): SystemTile {
  const ok = (brain?.recentCalls || []).filter(c => c.outcome === 'ok' && !c.task.startsWith('smoke:') && c.task !== 'eval');
  const local = ok.filter(c => c.tier !== 'frontier').length;
  const level = brain?.outage?.level;
  const answering = brain?.outage?.answering;
  const name = answering ? (answering.tier === 'orcwood' ? 'Desktop' : answering.name) : brain?.serving.chat?.endpointId === 'gemini' ? 'Gemini' : brain?.serving.chat?.endpointId || null;
  return {
    id: 'Models', title: 'Models', icon: 'chip', tone: level && level !== 'ok' ? 'red' : 'violet', unit: 'local',
    value: brain ? (ok.length ? `${Math.round((local / ok.length) * 100)}%` : '—') : '—',
    sub: !brain ? 'Loading…' : level === 'down' ? 'Nothing can answer' : level === 'degraded' ? `On a backup: ${name || 'fallback'}` : name ? `Answering: ${name}` : 'No model answering',
    segments: ok.length ? [
      { key: 'local', value: local, tone: 'green', title: `Answered locally: ${local}` },
      { key: 'cloud', value: ok.length - local, tone: 'blue', title: `Answered in the cloud: ${ok.length - local}` },
    ] : undefined,
  };
}

export function Dashboard({ section = 'Dashboard', firstName, onAsk, onPanel, onPlaces, onNavigate, compact = false, onExpand, brain = null }: {
  section?: DashboardSection;
  firstName: string; onAsk: (text: string) => void;
  onPanel: OpenPanel;
  onPlaces?: () => void;
  onNavigate?: (section: DashboardSection) => void;
  compact?: boolean; onExpand?: () => void;
  /** The router status the header already polls — System's Models tile reads it. */
  brain?: LlmStatus | null;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const data = useDashboardData();
  // Lists Athena keeps (Collections, owner 2026-11-28). Each definition places
  // its own Home card: "top" above the fixed rows, "after" below them. That
  // supersedes the fixed-order rule for these cards (owner, 2026-11-28).
  const lists = useCollections();
  const failedSource = { status: 'error' as const, data: null, detail: data.summary.error, checkedAt: '' };
  // A failed summary is unavailable, not an endlessly pending source.
  const summary: DashboardSummary | null = data.summary.data || (data.summary.error ? {
    calendar: failedSource, recovery: failedSource, sleep: failedSource, strain: failedSource,
    familyChores: failedSource, jira: failedSource, slack: failedSource, emailTriage: failedSource,
    familyHealth: failedSource, body: failedSource, groceries: failedSource, tasks: failedSource,
  } : null);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [addingWorkplace, setAddingWorkplace] = useState(false);
  // What the Workplaces panel last loaded, so the Work overview above it stays in step.
  const [workOverview, setWorkOverview] = useState<WorkplacesOverview | null>(null);
  // The primary workplace's open sprint, for the Work card (404s quietly when there's no workplace).
  const workSprint = useSprint('primary');
  const [workIssueUrl, setWorkIssueUrl] = useState<string | null>(null);
  const [plansOpen, setPlansOpen] = useState(false);
  // The Today food log, opened from the briefing's Nutrition stat.
  const [foodOpen, setFoodOpen] = useState(false);
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  // Bumped after propose/confirm/decline/dismiss so MailPage's own list refetches —
  // it does not live in useDashboardData, same reasoning as places/projects below.
  const [mailRefresh, setMailRefresh] = useState(0);
  const [mailItems, setMailItems] = useState<TriageEmail[]>([]);
  const [mailLoading, setMailLoading] = useState(false);
  const [mailError, setMailError] = useState('');
  const [mailScanning, setMailScanning] = useState(false);
  const [mailScanNote, setMailScanNote] = useState('');
  const [healthError, setHealthError] = useState('');
  const [healthResolving, setHealthResolving] = useState<string | null>(null);
  const [familyEdit, setFamilyEdit] = useState<RosterRow | null>(null);
  const [familyMemoriesOpen, setFamilyMemoriesOpen] = useState(false);
  const [familyHealthEdit, setFamilyHealthEdit] = useState<{ name: string; watch?: FamilyHealthStatus } | null>(null);
  const [reconnecting, setReconnecting] = useState<string | null>(null);
  // Projects: one load shared by the cards, the pages and the editors.
  const proj = useProjects();
  const property = useProperty();
  const propertyIssues = usePropertyIssues();
  const vehicles = useVehicles();
  const taxes = useTaxes();
  // "Scan a bill" (Vehicles and Taxes tabs): a photo of a registration or tax bill becomes one approval card.
  const [scanningBill, setScanningBill] = useState(false);
  // Add, view or edit a vehicle at the property; the uuid names which.
  const [vehicleDrawer, setVehicleDrawer] = useState<{ kind: 'add' } | { kind: 'view' | 'edit'; uuid: string } | null>(null);
  // Report, view or edit a property issue; the uuid names which.
  const [issueDrawer, setIssueDrawer] = useState<{ kind: 'report' } | { kind: 'view' | 'edit'; uuid: string } | null>(null);
  const propertyTab = propertyTabFromPath(location.pathname);
  // Which Projects filter a Property metric opened; tab navigation clears it.
  const [projectFilter, setProjectFilter] = useState('all');
  const setPropertyTab = (tab: PropertyTab, filter = 'all') => { setProjectFilter(filter); navigate(propertyTabPath(property.property?.uuid, tab)); };
  // A registration, inspection or insurance deadline: Home shows it until the date moves (owner, 2026-10-25).
  // Unpaid tax installments that are close ride in the same banner (from a scanned bill).
  const vehicleDeadline = <VehicleDeadlineBanner vehicles={vehicles.vehicles} taxes={taxes.taxes} events={summary?.calendar.data?.events} onAsk={onAsk}
    onOpenTaxes={() => navigate(propertyTabPath(property.property?.uuid, 'property-taxes'))}
    onOpen={uuid => { navigate(propertyTabPath(property.property?.uuid, 'property-vehicles')); setVehicleDrawer({ kind: 'view', uuid }); }} />;
  // A project's own page: /properties/<id>/projects/<project> or /system/projects/<project>.
  const projectPageUuid = projectUuidFromPath(location.pathname);
  const workspacePageUuid = workspaceUuidFromPath(location.pathname);
  const healthWatchUuid = healthWatchUuidFromPath(location.pathname);
  const personKey = personKeyFromPath(location.pathname);
  // Leaving the People & pets drawer for someone's page closes it, so Back lands on the Family page itself.
  useEffect(() => { if (personKey || healthWatchUuid) setFamilyMemoriesOpen(false); }, [personKey, healthWatchUuid]);
  useEffect(() => {
    if (compact || section !== 'Property' || !property.property?.uuid || projectPageUuid) return;
    const canonical = propertyTabPath(property.property.uuid, propertyTab);
    if (location.pathname !== canonical) navigate(canonical, { replace: true });
  }, [compact, section, property.property?.uuid, propertyTab, location.pathname, navigate, projectPageUuid]);
  // Only while the Overview is on screen: a page load may cost a Google read.
  const thermostats = useThermostats(section === 'Property' && !compact && propertyTab === 'property-utilities');
  const [drawer, setDrawer] = useState<ProjectsDrawer>(null);
  // Opening a project goes to its own page — inside Property when that's where you are, else under System → Projects.
  // Editing it is still the drawer (the page's Edit project).
  const openProject = (uuid: string) => {
    setDrawer(null);
    navigate(section === 'Property' && property.property?.uuid
      ? `${propertyTabPath(property.property.uuid, 'property-projects')}/${encodeURIComponent(uuid)}`
      : `${dashboardPath('Projects')}/${encodeURIComponent(uuid)}`);
  };
  const editProject = (uuid: string) => setDrawer({ kind: 'project', uuid });
  const newProject = (area?: Area) => setDrawer({ kind: 'project', uuid: null, area: area ?? 'home' });
  // The folded Tasks card's Add task (owner, 2026-11-20); Home's Tasks card has its own.
  const [addingTask, setAddingTask] = useState(false);
  const drawers = <><ProjectsDrawers state={proj} drawer={drawer} setDrawer={setDrawer} />{addingTask && <AddTaskDrawer onClose={() => setAddingTask(false)} />}</>;
  // A Health project reading the scale draws its plan on the Weight panel (in lb, the panel's unit).
  const weightGoal = (() => {
    const p = openProjects(proj.snap, 'health', { anyArea: true }).find(x => x.bindings?.some(b => b.sourceType === 'health_metric') && x.metric?.target != null);
    const plan = p && plannedToday(p);
    if (!p || !plan) return null;
    return { project: p, value: plan.unit === 'kg' ? Math.round((plan.value / 0.45359237) * 10) / 10 : plan.value };
  })();
  /** A section page's own projects, primary or not — the overlap, made visible. */
  const areaStrip = (area: Area, label: string) => {
    const list = openProjects(proj.snap, area, { anyArea: true });
    if (!list.length) return null;
    return <Panel title="Projects" note={`${list.length} touching ${label}`} wide>
      <ProjectList projects={list.slice(0, 6)} snap={proj.snap} onOpen={openProject} compact />
      {list.length > 6 && <p className="source-note">+{list.length - 6} more on the Projects page</p>}
    </Panel>;
  };
  const now = useNow(30000);
  // The briefing's own reads and filters; nothing is fetched on the section pages.
  const home = useHomeExtras(section === 'Dashboard' && !compact);
  const readinessBoard = useReadiness(section === 'Dashboard' && !compact);
  // Home's mode (owner, 2026-12-27): the address, else the last one this browser used.
  const [lastMode, setLastMode] = useState(storedHomeMode);
  const homeMode = homeModeFrom(location.search, lastMode);
  const setHomeMode = (mode: HomeMode) => {
    storeHomeMode(mode);
    setLastMode(mode);
    navigate({ pathname: location.pathname, search: withHomeMode(location.search, mode) }, { replace: true });
  };
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>(loadCollapsed);
  const isCollapsed = (id: string) => collapsedMap[id] ?? isPhoneWidth();
  const toggleCollapsed = (id: string) => {
    const next = { ...collapsedMap, [id]: !isCollapsed(id) };
    setCollapsedMap(next);
    try { window.localStorage.setItem(COLLAPSE_KEY, JSON.stringify(next)); } catch { /* a per-browser nicety; the cards work without it */ }
  };

  /**
   * Straight back to the provider's consent screen, the same way the Connected
   * apps panel does it. Anything that can't be finished from a card — consent
   * to record, an unknown provider, the server refusing — opens that panel,
   * which knows how to say why.
   */
  const reconnect = async (provider?: string) => {
    if (!provider) return onPanel('integrations');
    setReconnecting(provider);
    try {
      const { authorize_url } = await integrationsApi.connect(provider, window.location.origin);
      // Google blocks embedded user agents; Android hands consent to the system browser.
      if (isAndroidCompanion()) await androidCall('openExternal', { url: authorize_url });
      else window.location.assign(authorize_url);
    } catch (e) {
      // Health providers need consent first; land on that prompt, not the list.
      onPanel('integrations', (e as ApiError).code === 'consent_required' ? { consentFor: provider } : undefined);
    } finally {
      setReconnecting(null);
    }
  };
  const fixFor = (key: keyof DashboardSummary): SourceFix => ({
    reconnect: () => void reconnect(SOURCE_PROVIDER[key]),
    panel: () => onPanel('integrations', { consentFor: SOURCE_PROVIDER[key] }),
    retry: () => void data.refresh(),
    busy: !!reconnecting && reconnecting === SOURCE_PROVIDER[key],
  });
  const unavailable = (key: keyof DashboardSummary, name: string) => <Unavailable source={summary?.[key] as Source<unknown> | undefined} name={name} fix={fixFor(key)} />;
  // Keep has no Connect button: the list is shared with Athena's own Google
  // account in Keep and the owner links it by script, so the fix is asking her
  // how (her capability file, google-keep.md, has the steps).
  const groceriesUnavailable = () => <Unavailable source={summary?.groceries} name="Grocery list (Google Keep)" fix={{
    reconnect: () => onAsk(summary?.groceries?.status === 'needs_reauth'
      ? 'The grocery list on the Family page says Google Keep needs reconnecting. What do I do?'
      : 'How do I share our Google Keep grocery list with you?'),
    panel: () => onPanel('integrations'),
    retry: retryData,
  }} />;
  const retryData = () => void data.refresh();

  // Only fetched while the Mail page is actually open — 2,000 emails do not
  // belong in the dashboard summary blob the way a week of calendar does.
  useEffect(() => {
    if (section !== 'Mail' || compact) return;
    let active = true;
    setMailLoading(true);
    setMailError('');
    dashboardApi.mailList({ status: 'new', limit: 200 })
      .then(res => { if (active) { setMailItems(res.items); setMailLoading(false); } })
      .catch(e => { if (active) { setMailError((e as Error).message); setMailLoading(false); } });
    return () => { active = false; };
  }, [section, compact, mailRefresh]);

  const scanMoreMail = async () => {
    setMailScanning(true);
    setMailError('');
    setMailScanNote('');
    try {
      const res = await dashboardApi.mailScan();
      setMailScanNote(`Scanned ${res.scanned}, ${res.newCount} new to review.`);
      setMailRefresh(n => n + 1);
      void data.refresh();
    } catch (e) {
      setMailError((e as Error).message);
    } finally {
      setMailScanning(false);
    }
  };
  const resolveHealthStatus = async (uuid: string) => {
    setHealthResolving(uuid);
    setHealthError('');
    try {
      await dashboardApi.resolveFamilyHealth(uuid);
      void data.refresh();
    } catch (e) {
      setHealthError((e as Error).message || 'Could not update that.');
    } finally {
      setHealthResolving(null);
    }
  };
  const facts = data.facts.data || [];
  const family = facts.filter(f => /^(person|family|pet)$/i.test(f.category));
  const projects = facts.filter(f => /^(goal|project)$/i.test(f.category));
  // Community: what is happening around the places this person watches (the
  // incident watcher's stored situation — calls and NWS alerts, whether or not
  // they rose to a banner), and the places they have told Athena about.
  const communityPlaces = facts.filter(f => /^place$/i.test(f.category));
  const community = data.community.data;
  const nextLocalEvent = (community?.events || []).find(e => !isPastEvent(e));
  const nearbyCalls = data.nearby.data?.incidents || [];
  const nearbyWeather = data.nearby.data?.weather || [];
  const issues = summary?.jira.data?.issues || [];
  // Already ordered by when Athena read them, which is the only timestamp that
  // is always there and always honest — half of `published` is missing and some
  // of the rest is the moment the page was rebuilt.
  const news = data.news.data?.items || [];
  const newsSources = data.news.data?.sources || [];
  const pending = (data.actions.data || []).filter(a => a.status === 'pending');
  const latest = <T extends { date: string }>(rows?: T[] | null) => [...(rows || [])].sort((a, b) => b.date.localeCompare(a.date))[0];
  const newestFirst = <T extends { date: string }>(rows?: T[] | null) => [...(rows || [])].sort((a, b) => b.date.localeCompare(a.date));
  const scoredDays = newestFirst(summary?.recovery.data?.filter(r => r.state === 'SCORED'));
  const strainDays = newestFirst(summary?.strain.data);
  const recovery = scoredDays[0];
  // Deadbands: a beat of resting heart rate, two milliseconds of HRV. Below
  // those an arrow is reporting the noise floor, not a direction.
  const rhrTrend = trendOf(scoredDays, r => r.resting_heart_rate, 1);
  const hrvTrend = trendOf(scoredDays, r => r.hrv_ms, 2);
  const avgHrTrend = trendOf(strainDays, s => s.average_heart_rate, 1);
  const spo2Trend = trendOf(scoredDays, r => r.spo2_percent, .3);
  const strainTrend = trendOf(strainDays, s => s.day_strain, .5);
  const sleepDays = newestFirst(summary?.sleep.data?.filter(s => !s.nap));
  const sleep = sleepDays[0];
  // A quarter of an hour: less than that between one stretch of nights and the
  // next is when you went to bed, not how you are sleeping.
  const sleepTrend = trendOf(sleepDays, s => s.hours_asleep, .25);
  // WHOOP lists today's cycle before scoring it; an unscored newest row would
  // blank the tile while yesterday's strain sits right behind it.
  const strain = strainDays.find(s => s.day_strain != null) ?? strainDays[0];
  const whoopDown = (['recovery', 'sleep', 'strain'] as const).every(key => summary?.[key]?.status === 'not_connected');
  // Fitbit fills the health surfaces only for someone without a WHOOP; with both
  // linked the pages stay WHOOP's and Athena can still read the Fitbit in chat.
  const fitbitWorn = whoopDown && !!summary?.fitbit && summary.fitbit.status !== 'not_connected';
  const fitbit = fitbitWorn ? summary?.fitbit?.data ?? null : null;
  const fitbitSleep = fitbitNights(fitbit?.sleep || []);
  const fitbitToday = fitbit?.days.find(d => d.date === localDay());
  const readiness = readinessOf(recovery, scoredDays.slice(1), sleep?.sleep_performance_percent ?? null);
  // The scale: one reading per day (the last of the day), newest first. A
  // second step-on is a correction, not a second data point.
  const weighDays = weighInDays(summary?.body?.data?.weighIns);
  const weighIn = weighDays[0];
  const lastMonth = weighDays.filter(w => Date.now() - Date.parse(w.at) < 30 * 86400000);
  // Half a pound either way is water and breakfast, not a direction.
  const weightTrend = trendOf(lastMonth, w => lbOf(w.weight_kg), .5);
  const fatTrend = trendOf(lastMonth, w => w.body_fat_percent, .3);
  const hour = new Date(now).getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const ready = (source?: Source<unknown>) => source?.status === 'ready';
  const go = (target: DashboardSection) => () => onNavigate?.(target);

  // Shared derivations the section pages read from.
  const timeZone = summary?.calendar.data?.timeZone;
  const events = summary?.calendar.data?.events || [];
  // The same test WorkBanner draws itself on.
  const working = !!workStatus(events, summary?.calendar.data?.workingLocations, now, timeZone);
  // What on the calendar mentions where they live: soccer practice, the games, the 5K.
  const today = zonedDay(new Date(now), timeZone);
  const todayEvents = events.filter(e => eventDay(e, timeZone) === today);
  const nextEvent = events.find(e => !e.allDay && new Date(e.start).getTime() > Date.now()) || todayEvents[0];
  const chores = summary?.familyChores.data?.chores || [];
  // What the family is out of, across their shared Keep food lists.
  const outOf = (summary?.groceries?.data?.lists || []).flatMap(l => l.toBuy);
  const sickFamily = summary?.familyHealth.data?.active || [];
  const choresDone = chores.filter(c => c.completed).length;
  const familyPeople = data.familyPeople.data;
  const roster = buildFamilyRoster({ facts: family, sick: sickFamily, events, now: new Date(now), children: familyPeople?.children, links: familyPeople?.links, photos: familyPeople?.photos });
  // Community: what mentions where they live, plus the games and recitals of the people in their corner.
  const communityCal = communityEvents(data.communityCalendar.data?.events ?? events, community?.places || [], new Date(now), roster.filter(r => !r.isPet && r.relation !== 'Pet').map(r => r.name));
  const hoursMinutes = (hours: number) => `${Math.floor(hours)}h ${Math.round((hours % 1) * 60)}m`;
  /** The last `days` calendar days, oldest first, so a gap reads as a gap. */
  function week<T extends { date: string }>(rows: T[] | null | undefined, value: (row: T) => number | null) {
    const byDate = new Map((rows || []).map(row => [row.date, row]));
    return Array.from({ length: 7 }, (_, i) => {
      const date = zonedDay(new Date(Date.now() - (6 - i) * 86400000), timeZone);
      const row = byDate.get(date);
      return { date, value: row ? value(row) : null };
    });
  }

  function calendarBody(limit: number) {
    const source = summary?.calendar;
    if (!ready(source)) return <SourceNote source={source} name="Google Calendar" fix={fixFor('calendar')} />;
    // The lead is whatever is on now or comes next, with a countdown; it is not
    // repeated in the list under it. Distance and drive time are not known here —
    // an event carries only its location text — so none is claimed.
    const lead = nextUp(events, now);
    const rest = lead ? events.filter(e => e !== lead.event) : events;
    return <>{lead && <div className="next-up"><small>{lead.ongoing ? 'ON NOW' : 'NEXT UP'}</small><strong>{lead.event.title}</strong><span>{lead.ongoing ? `ends in ${untilLabel(lead.ms)}` : lead.ms < 12 * 3600000 ? `in ${untilLabel(lead.ms)} · ${eventTime(lead.event, source?.data?.timeZone)}` : `${dateLabel(lead.event.start, { timeZone: source?.data?.timeZone, weekday: 'short' })} · ${eventTime(lead.event, source?.data?.timeZone)}`}{lead.event.location ? ` · ${lead.event.location}` : ''}</span></div>}
      <p className="source-note">Next 7 days · {source?.data?.timeZone}</p>{!events.length && <p className="dashboard-empty">No upcoming events in this window.</p>}<ul className="dashboard-data-list calendar-events">{rest.slice(0, lead ? limit - 1 : limit).map((event, index) => <li key={`${event.id}-${index}`}><span className="event-dot" /><div><small>{event.allDay ? `${dateLabel(`${event.start}T12:00:00Z`, { timeZone: 'UTC' })} · All day` : `${dateLabel(event.start, { timeZone })} · ${eventTime(event, timeZone)}`}</small><strong>{event.title}</strong>{event.location && <small>{event.location}</small>}{event.shared && <small>{event.calendar}</small>}</div></li>)}</ul></>;
  }
  /** The heart tiles, in the one place the card and the Health page agree on. */
  function heartMetrics(wide = false) {
    return <>
      <HeartMetric label="Resting HR" value={recovery?.resting_heart_rate} unit="bpm" goal={HEART_GOALS.restingHeartRate} better="lower" trend={rhrTrend}
        note={recovery ? `WHOOP's resting heart rate for ${dateLabel(`${recovery.date}T12:00:00Z`, { timeZone: 'UTC' })}.` : null} />
      <HeartMetric label="HRV" value={recovery?.hrv_ms} unit="ms" goal={HEART_GOALS.hrvMs} better="higher" trend={hrvTrend}
        note={recovery ? `Heart rate variability for ${dateLabel(`${recovery.date}T12:00:00Z`, { timeZone: 'UTC' })}. Higher is a body with more left in it.` : null} />
      <HeartMetric label="Avg HR" value={strain?.average_heart_rate} unit="bpm" better="lower" trend={avgHrTrend}
        note={strain ? `Your average over the whole of ${dateLabel(`${strain.date}T12:00:00Z`, { timeZone: 'UTC' })}, asleep and awake.` : null} />
      <HeartMetric label="Sleep" value={sleep?.hours_asleep} display={sleep ? hoursMinutes(sleep.hours_asleep) : undefined} unit="h" better="higher" trend={sleepTrend} decimals={1}
        note={sleep?.sleep_performance_percent != null ? `${sleep.sleep_performance_percent}% of the sleep your body asked for on ${dateLabel(`${sleep.date}T12:00:00Z`, { timeZone: 'UTC' })}.` : 'No sleep recorded.'} />
      <HeartMetric label="Day strain" value={strain?.day_strain} unit="" better="flat" trend={strainTrend} decimals={1}
        note={strain ? `WHOOP's 0–21 exertion score for ${dateLabel(`${strain.date}T12:00:00Z`, { timeZone: 'UTC' })}.` : 'No strain recorded.'} />
      {wide && <HeartMetric label="Blood oxygen" value={recovery?.spo2_percent} unit="%" better="higher" trend={spo2Trend} decimals={1}
        note="Overnight blood oxygen. Under 95% alongside a raised heart rate is worth noticing." />}
    </>;
  }
  /**
   * One WHOOP link feeds recovery, sleep and strain, so when all three are
   * down for the same reason they are one line and one Reconnect, not three.
   */
  function whoopNotes() {
    // A Fitbit wearer's one source is the Fitbit; with neither linked, offer both.
    if (fitbitWorn) return ready(summary?.fitbit) ? null : <SourceNote source={summary?.fitbit} name="Fitbit" fix={fixFor('fitbit')} />;
    if (whoopDown && summary?.fitbit) return <><SourceNote source={summary.recovery} name="WHOOP" fix={fixFor('recovery')} /><SourceNote source={summary.fitbit} name="Fitbit" fix={fixFor('fitbit')} /></>;
    const down = (['recovery', 'sleep', 'strain'] as const).filter(key => !ready(summary?.[key]));
    if (!down.length) return null;
    if (down.every(key => summary?.[key]?.status === summary?.[down[0]]?.status && !summary?.[key]?.detail)) return <SourceNote source={summary?.[down[0]]} name="WHOOP" fix={fixFor(down[0])} />;
    return down.map(key => <SourceNote key={key} source={summary?.[key]} name={`WHOOP ${key}`} fix={fixFor(key)} />);
  }
  function healthBody() {
    // With WHOOP never linked there is no ring or tile to draw — only the Connect.
    const whoopUnlinked = (['recovery', 'sleep', 'strain'] as const).every(key => summary?.[key]?.status === 'not_connected');
    return <>{!whoopUnlinked && <><div className="recovery-preview"><RecoveryRing score={recovery?.recovery_score} />
      <p>{readiness ? <span className={`readiness readiness-${readiness.level}`}>{readiness.label}</span> : 'Latest recovery'}<small>{recovery ? dateLabel(`${recovery.date}T12:00:00Z`, { timeZone: 'UTC' }) : 'No scored result'}</small></p></div>
      {readiness && <p className="readiness-reason">{readiness.reason}</p>}
      <div className="health-metrics">{heartMetrics()}</div></>}
      {whoopNotes()}
      {weighIn && <div className="health-metrics">{bodyMetrics(false)}</div>}
      </>;
  }
  /**
   * The scale's tiles. Weight and body fat carry no goal and no good/bad
   * colour: which way someone wants them to move is theirs to say, not ours.
   */
  function bodyMetrics(wide: boolean) {
    if (!weighIn) return null;
    const on = dateLabel(weighIn.at, { timeZone });
    // Where a number came from, said on the tile: the scale's own reading,
    // Athena's estimate from impedance, or either corrected to a lab result.
    const origin = (field: string) => weighIn.calibrated?.includes(field) ? ' · cal.' : weighIn.estimated?.includes(field) ? ' · est.' : '';
    const howCome = (field: string) => weighIn.calibrated?.includes(field) ? ' Corrected to your lab reference.'
      : weighIn.estimated?.includes(field) ? " Athena's estimate from the scale's impedance reading, using published equations — not the VeSync app's number." : '';
    const tiles: ReactNode[] = [
      <HeartMetric key="weight" label="Weight" value={lbOf(weighIn.weight_kg)} unit="lb" better="flat" trend={weightTrend} decimals={1}
        note={`${weighIn.weight_kg.toFixed(1)} kg, weighed ${on}${weighIn.manual ? ' (entered by hand)' : ''}.`} />,
      <HeartMetric key="fat" label={`Body fat${origin('body_fat_percent')}`} value={weighIn.body_fat_percent} unit="%" better="flat" trend={fatTrend} decimals={1}
        note={weighIn.body_fat_percent == null ? 'Not measured on the last weigh-in. Body fat needs bare feet on the scale.' : `From your scale, ${on}. Scales estimate this from a small current, so the trend is more trustworthy than any one reading.${howCome('body_fat_percent')}`} />,
    ];
    if (wide) {
      const lbOrNull = (kg: number | null) => (kg === null ? null : lbOf(kg));
      const extra: [string, number | null, string, number, string, string?][] = [
        ['Muscle mass', lbOrNull(weighIn.muscle_mass_kg), 'lb', 1, 'Everything that is muscle, including the heart and gut.'],
        ['Skeletal muscle', lbOrNull(weighIn.skeletal_muscle_kg ?? null), 'lb', 1, `The muscle you move with${weighIn.skeletal_muscle_percent != null ? `, ${weighIn.skeletal_muscle_percent}% of body weight` : ''}.`, 'skeletal_muscle_kg'],
        ['Fat-free mass', lbOrNull(weighIn.fat_free_mass_kg), 'lb', 1, 'Everything that is not fat.', 'fat_free_mass_kg'],
        ['BMI', weighIn.bmi, '', 1, 'Weight against height. It cannot tell muscle from fat.'],
        ['Body water', weighIn.body_water_percent, '%', 1, 'Swings with what you drank and when you weighed.', 'body_water_percent'],
        ['Visceral fat', weighIn.visceral_fat, '', 0, "The scale's index for fat around the organs."],
        ['Subcutaneous fat', weighIn.subcutaneous_fat_percent, '%', 1, 'Fat under the skin.'],
        ['Bone mass', lbOrNull(weighIn.bone_mass_kg), 'lb', 1, 'An estimate; it barely moves.'],
        ['Protein', weighIn.protein_percent, '%', 1, 'Estimated protein share of body weight.'],
        ['BMR', weighIn.bmr_kcal, 'kcal', 0, 'Calories your body burns at rest in a day.', 'bmr_kcal'],
        ['Metabolic age', weighIn.metabolic_age, 'yr', 0, "The scale's comparison of your BMR with typical ages."],
        ['Heart rate', weighIn.heart_rate ?? null, 'bpm', 0, 'Measured through your feet while you stood on the scale.'],
      ];
      for (const [label, value, unit, decimals, note, field] of extra) {
        if (value !== null) tiles.push(<HeartMetric key={label} label={`${label}${field ? origin(field) : ''}`} value={value} unit={unit} better="flat" decimals={decimals} note={`${note} From ${on}.${field ? howCome(field) : ''}`} />);
      }
    }
    return tiles;
  }
  function workBody(limit: number) {
    const sprint = workSprint.data && !workSprint.data.error ? workSprint.data : null;
    return <>
      {sprint && <SprintSummary data={sprint} onOpen={() => navigate(`${dashboardPath('Work')}/${encodeURIComponent(sprint.workplace.uuid)}`)} />}
      <SourceBlock source={summary?.jira} label="Jira · assigned open issues" name="Jira" fix={fixFor('jira')}>
        {!issues.length && <p className="dashboard-empty">No assigned open issues returned.</p>}<Issues issues={issues.slice(0, limit)} />{summary?.jira.data?.partial && <p className="source-note">Some sites could not be included.</p>}
      </SourceBlock>
      <SourceBlock source={summary?.slack} label="Slack · recent mentions" name="Slack" fix={fixFor('slack')}>
        <ul className="dashboard-data-list">{summary?.slack.data?.messages.slice(0, limit).map(m => <li key={m.timestamp}><ExternalLink url={m.url}><strong>#{m.channel}</strong><small>{m.text}</small></ExternalLink></li>)}</ul>{!summary?.slack.data?.messages.length && <p className="dashboard-empty">No mentions returned in the last 7 days.</p>}
      </SourceBlock></>;
  }
  function emailPreviewLine(email: TriageEmail) {
    const who = email.from_name || email.from_address || 'Unknown sender';
    return <li key={email.uuid}><button className="dashboard-link-row" onClick={() => setSelectedEmail(email.uuid)}><strong>{email.subject || '(no subject)'}</strong><small>{who} · {CATEGORY_LABEL[email.category]}</small></button></li>;
  }
  function mailBody(limit: number) {
    const source = summary?.emailTriage;
    if (!ready(source)) return <SourceNote source={source} name="Gmail" fix={fixFor('emailTriage')} />;
    const preview = source?.data?.preview || [];
    const pending = source?.data?.pendingCount || 0;
    const bundles = source?.data?.bundles;
    const open = source?.data?.newCount || 0;
    return <><p className="source-note">{open} open{pending ? ` · ${pending} new, sorting` : ''}</p>
      {!open && (mailScanning ? <p className="dashboard-empty">Scanning your inbox…</p>
        : mailScanNote ? <p className="dashboard-empty">{mailScanNote}</p>
          : <EmptyCta text="Nothing new to sort." action="Scan more" onClick={() => void scanMoreMail()} />)}
      {open > 0 && (bundles
        ? <MailBundles bundles={bundles} compact onOpenEmail={setSelectedEmail} onChanged={mailChanged} onReviewEvents={go('Mail')} />
        : <ul className="dashboard-data-list">{preview.slice(0, limit).map(emailPreviewLine)}</ul>)}</>;
  }
  /** After any mail action: refetch the page list and the card's summary. */
  function mailChanged() { setMailRefresh(n => n + 1); void data.refresh(); }
  function rosterRow(r: RosterRow) {
    const resolving = r.signal.healthUuid && healthResolving === r.signal.healthUuid;
    const press = () => r.signal.healthUuid ? void resolveHealthStatus(r.signal.healthUuid) : onAsk(r.signal.ask);
    return <li key={r.id} className={`roster-row roster-${r.signal.kind}`}>
      <ContactAvatar name={r.name} photoUrl={r.photoUrl} />
      <div><strong>{r.name}{r.relation && <em>{r.relation}</em>}</strong><small>{r.signal.label}</small></div>
      {r.signal.kind !== 'calendar' && <button type="button" className="roster-action" disabled={!!resolving} onClick={press}>{resolving ? 'Updating…' : r.signal.action}</button>}
    </li>;
  }
  /** One row per person, most pressing first; the card never goes quiet — thin or stale knowledge is itself the prompt. */
  function familyCardBody() {
    if (data.facts.error && !roster.length) return <EmptyCta text="Memories couldn’t load." action="Retry" onClick={retryData} />;
    if (data.facts.loading && !roster.length) return <p className="dashboard-empty">Loading…</p>;
    if (!roster.length) return <EmptyCta text="Athena doesn’t know your people yet." action="Tell her about your family" onClick={() => onAsk('Let me tell you about my family. Ask me about each person — who they are, birthdays, what is going on in their lives.')} />;
    return <>
      <ul className="dashboard-data-list roster-list">{roster.slice(0, FAMILY_CARD_ROWS).map(rosterRow)}</ul>
      {healthError && <p className="dashboard-notice" role="status">{healthError}</p>}
      {roster.length > FAMILY_CARD_ROWS && <p className="source-note">+{roster.length - FAMILY_CARD_ROWS} more on the Family page</p>}
      {outOf.length > 0 && <p className="source-note">Grocery list: {outOf.slice(0, 3).join(', ')}{outOf.length > 3 ? ` +${outOf.length - 3} more` : ''}</p>}
      <button type="button" className="source-fix" onClick={() => onAsk('I want to add someone to my family. Ask me who they are and what you should know.')}>Add someone <span>↗</span></button>
    </>;
  }
  function communityEventList(list: ReturnType<typeof communityEvents>) {
    return <ul className="dashboard-data-list calendar-events">{list.map((c, i) => <li key={`${c.event.id}-${i}`}><span className="event-dot" /><div><strong>{c.what}</strong><small>{c.when}{c.who ? ` · ${c.who}` : ''}</small></div></li>)}</ul>;
  }
  function newsBody(limit: number) {
    const failing = newsSources.filter(s => s.lastError);
    return <>{data.news.loading && <p className="source-note">Loading what I’ve read…</p>}{data.news.error && <><p className="source-note" role="status">News couldn’t load.</p><button type="button" className="source-fix" onClick={retryData}>Retry <span>↗</span></button></>}{data.news.data && !newsSources.length && <EmptyCta text="Paste a news page and I’ll start reading it for you." action="Add a news page" onClick={() => setSourcesOpen(true)} />}{failing.map(s => <p key={s.uuid} className="source-note">Couldn’t read {s.host} last time. {s.lastError}</p>)}{failing.length > 0 && <button type="button" className="source-fix" onClick={() => setSourcesOpen(true)}>Fix {failing.length === 1 ? 'this page' : 'these pages'} <span>↗</span></button>}<ul className="dashboard-data-list">{news.slice(0, limit).map((n, i) => <li key={`${n.url}-${i}`}><ExternalLink url={n.url}><strong>{n.title}</strong><small>{n.source} · {dateLabel(n.firstSeen)}</small></ExternalLink></li>)}</ul>{data.news.data && newsSources.length > 0 && !news.length && <p className="dashboard-empty">Nothing new on these pages yet — I’ll keep looking.</p>}</>;
  }
  // The fixed order. Every card stays, even one whose apps are all unlinked:
  // it carries the Connect buttons that would fill it.
  const ranked = DEFAULT_CARD_ORDER.map(id => ({ id }));
  /**
   * On a phone a card folds to its title and one headline — the single thing
   * worth knowing without opening it (GO for Health, the next event for
   * Calendar). The title toggles it; the headline opens the page. Wider than a
   * phone the fold has no effect and every card is open, as before.
   */
  function card(id: string, name: string, title: string, body: ReactNode, action: string, click: () => void, count?: number, headline?: ReactNode, arrow = '↗') {
    const folded = isCollapsed(id);
    return <article className={`dashboard-card card-${id}${folded ? ' is-collapsed' : ''}`} id={`dashboard-${name.toLowerCase()}`} key={id}>
      <div className="dashboard-card-head">
        <button className="dashboard-card-heading" aria-expanded={!folded} onClick={() => (isPhoneWidth() ? toggleCollapsed(id) : click())}><DashboardIcon name={name} /><h2>{title}</h2>{count !== undefined && <span className="card-count">{count}</span>}</button>
        <button className="dashboard-card-chevron" onClick={click} aria-label={`Open ${title}`}>›</button>
        <button className="dashboard-card-toggle" onClick={() => toggleCollapsed(id)} aria-label={`${folded ? 'Expand' : 'Collapse'} ${title}`} aria-expanded={!folded}>{folded ? '▾' : '▴'}</button>
      </div>
      {headline && <button className="dashboard-card-headline" onClick={click} aria-label={`Open ${title}`}>{headline}</button>}
      <div className="dashboard-card-body">{body}</div>
      <button className="dashboard-card-action" onClick={click}>{action}<span>{arrow}</span></button>
    </article>;
  }
  // The one datum each card leads with when it is folded. Never invented: a
  // source that can't be read says so, in its own status words.
  const say = (value: ReactNode, note?: ReactNode) => <><strong>{value}</strong>{note && <small>{note}</small>}</>;
  const sayStatus = (source: Source<unknown> | undefined, name: string) => say(source ? statusText[source.status] : 'Loading…', name);
  const lead = nextUp(events, now);
  const openMail = summary?.emailTriage.data?.newCount || 0;
  const needReply = summary?.emailTriage.data?.bundles?.replies.count || 0;
  const dashProjects = openProjects(proj.snap, undefined, { includeWork: false });
  const homeOpen = openProjects(proj.snap, 'home');
  // Concerns are long-running (some span years), so Home never lists or colors by them;
  // only open issues tint the Property card. They live on Property → Concerns (owner, 2026-11-14).
  const projectsCardBody = () => proj.error && !proj.snap.projects.length ? <EmptyCta text="Projects couldn’t load." action="Retry" onClick={proj.reload} />
    : dashProjects.length ? <ul className="dashboard-data-list">{dashProjects.slice(0, 3).map(p => <li key={p.uuid}><button type="button" className="w-full text-left" onClick={() => openProject(p.uuid)}><strong>{p.title}</strong><small>{[p.effectiveStatus, ...p.rankWhy].join(' · ')}</small></button></li>)}</ul>
      : <EmptyCta text="No projects yet." action="Start one" onClick={() => newProject()} />;
  const homeCardBody = () => proj.error && !proj.snap.projects.length ? <EmptyCta text="Projects couldn’t load." action="Retry" onClick={proj.reload} />
    : <>
      <p className="source-note">Up next</p>
      {homeOpen.length ? <ul className="dashboard-data-list">{homeOpen.filter(p => p.kind !== 'program').slice(0, 3).map(p => <li key={p.uuid}><button type="button" className="w-full text-left" onClick={() => openProject(p.uuid)}><strong>{p.title}</strong><small>{[p.effectiveStatus, ...p.rankWhy].join(' · ')}</small></button></li>)}</ul>
        : <EmptyCta text="No house projects yet." action="Add one" onClick={() => newProject('home')} />}
    </>;
  const openTasks = summary?.tasks?.data?.tasks || [];
  const taskToday = zonedDay(new Date(), timeZone);
  // Tasks are Google Tasks and your open Jira issues together (owner, 2026-11-17):
  // the Open tasks tile, the Tasks card and Your Day's count all read these.
  const jiraOpen = ready(summary?.jira) ? openJira(issues) : [];
  const jiraDay = (i: JiraIssue) => i.due ? i.due.slice(0, 10) : null;
  const tasksReadable = ready(summary?.tasks) || ready(summary?.jira);
  const googleOpenCount = ready(summary?.tasks) ? summary!.tasks!.data!.total : 0;
  const openTaskCount = googleOpenCount + jiraOpen.length;
  const overdueTasks = openTasks.filter(t => t.due && t.due < taskToday).length + jiraOpen.filter(i => { const d = jiraDay(i); return !!d && d < taskToday; }).length;
  const dueTodayTasks = openTasks.filter(t => t.due === taskToday).length + jiraOpen.filter(i => jiraDay(i) === taskToday).length;
  // The Open tasks tile goes to the Tasks card on this page, or Google Tasks where there's no card.
  // The Open tasks tile goes to the Tasks card on this page; nothing links out to Google Tasks (owner, 2026-11-20).
  const showTasks = () => document.getElementById('dashboard-tasks')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  /** What kind of thing the next event is, for the Next event tile's icon. */
  const eventKind = (e: CalendarEvent): { icon: string; label: string } => {
    if (/\bzoom\b|google meet|meet\.google|\bteams\b|webex|https?:\/\//i.test(e.location || '')) return { icon: 'EventVideo', label: 'Video call' };
    if ((e.attendees || 0) > 1) return { icon: 'EventMeeting', label: `Meeting · ${e.attendees} guests` };
    if (e.location) return { icon: 'EventPlace', label: e.location };
    return { icon: 'EventBlock', label: 'On your calendar' };
  };
  const tasksCardBody = () => !ready(summary?.tasks) ? unavailable('tasks', 'Google Tasks')
    : <>{(summary!.tasks!.data!.unreadableLists || []).length > 0 && <p className="source-note">Couldn’t read {summary!.tasks!.data!.unreadableLists!.join(', ')}</p>}<TasksCardBody tasks={openTasks} total={summary!.tasks!.data!.total} today={taskToday} /></>;
  const headlines: Record<string, ReactNode> = {
    health: fitbitWorn ? fitbitSleep[0] ? say(hoursMinutes(fitbitSleep[0].hours_asleep), 'asleep') : ready(summary?.fitbit) ? say('—', 'No sleep recorded yet') : sayStatus(summary?.fitbit, 'Fitbit')
      : whoopDown ? sayStatus(summary?.recovery, 'WHOOP')
      : readiness ? say(<span className={`readiness readiness-${readiness.level}`}>{readiness.label}</span>, `Recovery ${recovery?.recovery_score}% · ${readiness.headline}`)
        : recovery?.recovery_score != null ? say(`${recovery.recovery_score}%`, 'recovery') : say('—', ready(summary?.recovery) ? 'No scored recovery yet' : 'WHOOP unavailable'),
    family: data.facts.loading && !roster.length ? say('Loading…')
      : roster.length ? say(`${roster[0].name} · ${roster[0].signal.label}`, roster.length > 1 ? `and ${roster.length - 1} more in your corner` : 'in your corner')
        : say('Nobody here yet', 'tell her about your family'),
    community: nearbyWeather.length ? say(nearbyWeather[0].event, nearbyWeather[0].place)
      : nearbyCalls.length ? say(`${nearbyCalls.length} call${nearbyCalls.length === 1 ? '' : 's'} nearby`, nearbyCalls[0].what)
        : communityCal.length ? say(communityCal[0].what, communityCal[0].when)
          : data.nearby.loading ? say('Checking…') : data.nearby.error ? say('Couldn’t load') : say('Quiet', 'near your places'),
    calendar: lead ? say(lead.event.title, lead.ongoing ? `on now · ends in ${untilLabel(lead.ms)}` : `in ${untilLabel(lead.ms)}`)
      : ready(summary?.calendar) ? say('Clear', 'nothing timed coming up') : sayStatus(summary?.calendar, 'Google Calendar'),
    tasks: !ready(summary?.tasks) ? sayStatus(summary?.tasks, 'Google Tasks')
      : !openTasks.length ? say('All clear', 'nothing open')
        : openTasks.some(t => t.due && t.due < taskToday) ? say(`${openTasks.filter(t => t.due && t.due < taskToday).length} overdue`, openTasks[0].title) : say(openTasks[0].title, openTasks[0].due ? `due ${openTasks[0].due}` : `${openTasks.length} open`),
    mail: ready(summary?.emailTriage) ? say(openMail, needReply ? `open · ${needReply} need you` : 'open') : sayStatus(summary?.emailTriage, 'Gmail'),
    work: workSprint.data?.me && workSprint.data.target ? say(`${workSprint.data.me.done} / ${workSprint.data.target} SP`, `${SPRINT_STATUS[workSprint.data.me.status].label.toLowerCase()} · ${workSprint.data.team?.atRisk.length || 0} teammate${workSprint.data.team?.atRisk.length === 1 ? '' : 's'} at risk`)
      : ready(summary?.jira) ? say(issues.length, 'open issues assigned to you') : sayStatus(summary?.jira, 'Jira'),
    news: news[0] ? say(news[0].title, news[0].source) : data.news.loading ? say('Loading…') : say('No headlines yet', newsSources.length ? 'still reading' : 'add a news page'),
    projects: proj.loading && !proj.snap.projects.length ? say('Loading…')
      : dashProjects.length ? say(dashProjects[0].title, dashProjects[0].rankWhy[0] || `${dashProjects.length} open`) : say('Nothing open', 'start a project'),
    home: proj.loading && !proj.snap.projects.length ? say('Loading…')
      : homeOpen.length ? say(homeOpen[0].title, `${homeOpen.length} open`) : say('All quiet', 'no open house projects'),
  };
  const cards: Record<string, ReactNode> = {
    // Every card now opens its own page, including when its source is down:
    // the page says what is wrong and carries the button that fixes it, which
    // is more use than dropping someone straight into the settings panel.
    calendar: card('calendar', 'Calendar', 'Calendar', calendarBody(3), 'View schedule', go('Calendar'), summary?.calendar.data?.events.length, headlines.calendar),
    health: card('health', 'Health', 'Health & Performance', healthBody(), 'View health', go('Health'), undefined, headlines.health),
    family: card('family', 'Family', 'Family', familyCardBody(), 'View family', go('Family'), sickFamily.length || undefined, headlines.family),
    community: card('community', 'Community', 'Community', <>
      <p className="source-note">Around your points of interest</p>
      {data.nearby.loading ? <p className="dashboard-empty">Checking nearby…</p>
        : data.nearby.error ? <EmptyCta text="Nearby activity couldn’t load." action="Retry" onClick={retryData} />
          : nearbyCalls.length || nearbyWeather.length ? <ul className="dashboard-data-list">{nearbyWeather.slice(0, 1).map(weatherLine)}{nearbyCalls.slice(0, nearbyWeather.length ? 2 : 3).map(incidentLine)}</ul>
            : <p className="dashboard-empty">Quiet near your places.</p>}
      {communityCal.length > 0 && <><p className="source-note">On your calendar</p>{communityEventList(communityCal.slice(0, 5))}{communityCal.length > 5 && <p className="source-note">+{communityCal.length - 5} more on the Community page</p>}</>}
      {nextLocalEvent && <><p className="source-note">Coming up locally</p><ul className="dashboard-data-list calendar-events"><li><span className="event-dot" /><div><small>{eventWhen(nextLocalEvent)}</small><strong>{nextLocalEvent.title}</strong></div></li></ul></>}
      {community && !community.places.length && onPlaces && <button type="button" className="source-fix" onClick={onPlaces}>Add a point of interest <span>↗</span></button>}
    </>, 'View community', go('Community'), nearbyCalls.length + nearbyWeather.length || undefined, headlines.community),
    tasks: card('tasks', 'Tasks', 'Tasks', tasksCardBody(), 'Add task', () => setAddingTask(true), summary?.tasks?.data?.total || undefined, headlines.tasks, '＋'),
    mail: card('mail', 'Mail', 'Mail', mailBody(3), 'Review inbox', go('Mail'), summary?.emailTriage.data?.newCount, headlines.mail),
    work: card('work', 'Work', 'Work', workBody(1), 'View work', go('Work'), undefined, headlines.work),
    news: card('news', 'News', 'News & Updates', newsBody(3), 'View news', go('News'), news.length || undefined, headlines.news),
    // Work projects never appear here (owner, 2026-10-13) — they live on Work.
    projects: card('projects', 'Projects', 'Projects', projectsCardBody(), 'View projects', go('Projects'), dashProjects.length || undefined, headlines.projects),
    home: card('home', 'Home', 'Property', homeCardBody(), 'View property', go('Property'), homeOpen.length || undefined, headlines.home),
  };

  // --- The section pages ---------------------------------------------------
  // Invoked as plain functions below, not as <TodayPage />, for the same
  // reason SectionPage lives outside this component: a type created during
  // render remounts its subtree on every render.
  const ctx: SectionContext = {
    onAsk, onPanel, onHome: go('Dashboard'), error: data.summary.error,
    sourcesOpen, setSourcesOpen, refresh: () => void data.refresh(),
  };

  /** System's tab strip, on each page that is one of its tabs. */
  const systemTabs = (active: SystemTab) => <SystemTabs active={active} onChange={tab => onNavigate?.(tab)} />;
  const familyTabs = (active: FamilyTab) => <SectionTabs tabs={FAMILY_TABS} active={active} onChange={tab => onNavigate?.(tab)} label="Family sections" panelId="family-tab-panel" />;

  /**
   * System's Overview: a tile per tab, read from the same data each tab
   * shows. A source that can't be read leaves its tile at "—" and says why.
   */
  function SystemPage() {
    const DAY = 86_400_000;
    const calendarDays = summary?.calendar.data?.days ?? 7;
    const calendarBars = Array.from({ length: calendarDays }, (_, i) => {
      const day = zonedDay(new Date(Date.now() + i * DAY), timeZone);
      const count = events.filter(e => eventDay(e, timeZone) === day).length;
      return { key: day, value: count, title: `${dateLabel(`${day}T12:00:00`, { weekday: 'short' })}: ${count} event${count === 1 ? '' : 's'}` };
    });
    const triage = summary?.emailTriage.data;
    const openList = proj.snap.projects.filter(p => !['done', 'dropped'].includes(p.status));
    const projectCount = (states: string[]) => openList.filter(p => states.includes(p.effectiveStatus)).length;
    const newsBars = Array.from({ length: 7 }, (_, i) => {
      const day = localDay(new Date(Date.now() - (6 - i) * DAY));
      const count = news.filter(n => localDay(new Date(n.firstSeen)) === day).length;
      return { key: day, value: count, title: `${dateLabel(`${day}T12:00:00`, { weekday: 'short' })}: ${count} headline${count === 1 ? '' : 's'}` };
    });
    const notReady = (source?: Source<unknown>) => source ? statusText[source.status] : 'Loading…';
    const calendarOk = ready(summary?.calendar);
    const mailOk = ready(summary?.emailTriage) && !!triage;
    const tiles: SystemTile[] = [
      { id: 'Calendar', title: 'Calendar', icon: 'calendar', tone: 'blue', unit: 'events',
        value: calendarOk ? events.length : '—',
        sub: calendarOk ? `Next ${calendarDays} days` : notReady(summary?.calendar),
        bars: calendarOk ? calendarBars : undefined },
      { id: 'Mail', title: 'Mail', icon: 'mail', tone: 'red', unit: 'to review',
        value: mailOk ? triage!.newCount : '—',
        sub: !mailOk ? notReady(summary?.emailTriage) : triage!.pendingCount ? `${triage!.pendingCount} sorting` : 'all sorted',
        bars: mailOk ? [
          { key: 'receipts', value: triage!.receiptCount, title: `Receipts: ${triage!.receiptCount}` },
          { key: 'travel', value: triage!.travelCount, title: `Travel: ${triage!.travelCount}` },
          { key: 'school', value: triage!.schoolCount, title: `School: ${triage!.schoolCount}` },
          { key: 'other', value: triage!.otherCount, title: `Other: ${triage!.otherCount}` },
        ] : undefined },
      { id: 'Projects', title: 'Projects', icon: 'list', tone: 'green', unit: 'open',
        value: proj.loading && !proj.snap.projects.length ? '—' : openList.length,
        sub: proj.error ? 'Couldn’t load projects' : `${projectCount(['active'])} active · ${projectCount(['blocked'])} blocked`,
        segments: [
          { key: 'active', value: projectCount(['active']), tone: 'green', title: `Active: ${projectCount(['active'])}` },
          { key: 'ready', value: projectCount(['ready', 'planning', 'idea']), tone: 'blue', title: `Ready, planning or idea: ${projectCount(['ready', 'planning', 'idea'])}` },
          { key: 'waiting', value: projectCount(['waiting']), tone: 'idle', title: `Waiting: ${projectCount(['waiting'])}` },
          { key: 'blocked', value: projectCount(['blocked']), tone: 'amber', title: `Blocked: ${projectCount(['blocked'])}` },
        ] },
      { id: 'News', title: 'News', icon: 'news', tone: 'violet', unit: 'headlines',
        value: data.news.loading && !news.length ? '—' : news.length,
        sub: data.news.error ? 'News couldn’t load' : 'Read this week', bars: newsBars },
      modelsTile(brain),
    ];
    // One entry per provider (WHOOP feeds three sources), plus the scale.
    const providers = new Map<string, Source<unknown>[]>();
    for (const [key, provider] of Object.entries(SOURCE_PROVIDER)) {
      const source = summary?.[key as keyof DashboardSummary] as Source<unknown> | undefined;
      if (source && provider) providers.set(provider, [...(providers.get(provider) || []), source]);
    }
    if (summary?.body) providers.set('vesync', [summary.body]);
    if (summary?.groceries) providers.set('google_keep', [summary.groceries]);
    const linked = [...providers.entries()].filter(([, list]) => list.some(x => x.status !== 'not_connected'));
    const NAMES: Record<string, string> = { google_calendar: 'Google Calendar', gmail: 'Gmail', whoop: 'WHOOP', fitbit: 'Fitbit', jira: 'Jira', slack: 'Slack', family_chores: 'Family Chores', vesync: 'VeSync scale', google_keep: 'Google Keep', google_tasks: 'Google Tasks' };
    const attention = linked.filter(([, list]) => list.some(x => x.status !== 'ready' && x.status !== 'not_connected')).map(([p]) => NAMES[p] || p);
    return <main className="dashboard-content dashboard-section">
      <div className="dashboard-toolbar"><time dateTime={new Date().toISOString()}>{new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</time><button onClick={() => onAsk('')} className="ask-athena">ϟ <span>Ask Athena…</span> ↗</button></div>
      {data.summary.error && <p className="dashboard-notice" role="status">Connected data is unavailable. {data.summary.error}</p>}
      <SystemOverview tiles={tiles} integrations={{ connected: linked.length, attention }}
        onTab={tab => onNavigate?.(tab)} onAsk={onAsk} onPanel={onPanel} onNewTask={() => setDrawer({ kind: 'project', uuid: null, area: 'work' })} />
      <footer className="dashboard-footer"><span><i /> YOUR SPACE. YOUR PACE.</span><span>LIVE · UPDATES ARRIVE ON THEIR OWN</span></footer>
      {drawers}
    </main>;
  }

  function TodayPage() {
    const headlines = news.slice(0, 6);
    return <SectionPage ctx={ctx}
      eyebrow="WHAT TODAY ASKS OF YOU" title={`${greeting}, ${firstName}`}
      blurb="Only today. Everything further out is waiting for you in the other sections."
      ask="Walk me through today — what matters most, and what can wait?"
      stats={<>
        <Stat label="Next up" value={nextEvent ? eventTime(nextEvent, timeZone) : '—'} note={nextEvent?.title || (ready(summary?.calendar) ? 'Nothing left today' : 'Calendar unavailable')} />
        <Stat label="Recovery" value={readiness ? readiness.label : recovery?.recovery_score ?? '—'} note={readiness ? `${recovery?.recovery_score}% · ${readiness.headline}` : 'No scored result'} tone={readiness?.level === 'go' ? 'good' : readiness?.level === 'rest' ? 'ok' : readiness?.level === 'warning' ? 'low' : 'idle'} />
        <Stat label="Chores" value={chores.length ? `${choresDone}/${chores.length}` : '—'} note={chores.length ? (choresDone === chores.length ? 'All done' : `${chores.length - choresDone} still open`) : 'Nothing for today'} />
        <Stat label="Waiting on you" value={pending.length} note={pending.length ? 'Athena needs an answer' : 'Nothing to approve'} tone={pending.length ? 'ok' : 'idle'} />
      </>}
    >
      <Panel title="Today’s schedule" note={timeZone} wide>
        {!ready(summary?.calendar) ? unavailable('calendar', 'Google Calendar')
          : !todayEvents.length ? <p className="dashboard-empty">Nothing on the calendar for today.</p>
            : <ul className="dashboard-data-list calendar-events">{todayEvents.map((event, i) => <li key={`${event.id}-${i}`}><span className="event-dot" /><div><small>{eventTime(event, timeZone)}</small><strong>{event.title}</strong>{event.location && <small>{event.location}</small>}{event.shared && <small>{event.calendar}</small>}</div></li>)}</ul>}
      </Panel>
      <Panel title="Waiting on you" note={pending.length ? `${pending.length} open` : undefined}>
        {data.actions.loading ? <p className="dashboard-empty">Checking approvals…</p>
          : data.actions.error ? <EmptyCta text="Approvals couldn’t load." action="Retry" onClick={retryData} />
            : pending.length ? <><ul className="dashboard-data-list">{pending.map(a => <li key={a.uuid}><strong>{a.label}</strong><small>{a.summary}</small></li>)}</ul><button className="dashboard-chat-cta" onClick={() => onPanel('notifications')}>Review them <span>↗</span></button></>
              : <p className="dashboard-empty">Nothing waiting for your approval.</p>}
      </Panel>
      <Panel title="Chores today" note={summary?.familyChores.data?.name}>
        {!ready(summary?.familyChores) ? unavailable('familyChores', 'Family Chores')
          : !chores.length ? <p className="dashboard-empty">No chores returned for today.</p>
            : <ul className="dashboard-data-list chore-list">{chores.map((c, i) => <li key={i} className={c.completed ? 'chore-done' : ''}><strong>{c.completed ? '✓' : '○'} {c.title}</strong><small>{c.completed ? 'Completed' : c.status || 'Open'}</small></li>)}</ul>}
      </Panel>
      <Panel title="Worth a look" note="What I’ve read for you, newest first" wide>
        {headlines.length ? <ul className="dashboard-data-list">{headlines.map((n, i) => <li key={`${n.url}-${i}`}><ExternalLink url={n.url}><strong>{n.title}</strong><small>{n.source} · {dateLabel(n.firstSeen)}</small></ExternalLink></li>)}</ul> : newsBody(6)}
      </Panel>
    </SectionPage>;
  }

  function CalendarPage() {
    // The concept's page (CalendarPage.tsx): the week, the chosen day, the month and the calendars.
    return <SectionPage ctx={ctx} tabs={systemTabs('Calendar')}
      eyebrow="" title="Calendar" blurb=""
      ask="Help me review my calendar for the week ahead."
      hero={<CalendarOverview events={events} timeZone={timeZone} days={summary?.calendar.data?.days ?? 7} now={now}
        unavailable={ready(summary?.calendar) ? null : unavailable('calendar', 'Google Calendar')}
        familyNames={roster.filter(r => !r.isPet && r.relation !== 'Pet').map(r => r.name)}
        onAsk={onAsk} onManage={() => onPanel('integrations')} />}
    >
      {null}
    </SectionPage>;
  }

  function HealthPage() {
    const body = summary?.body;
    // VeSync has no Connect button in the app (the owner links it), so a
    // missing link is said, not offered.
    const bodyFix: SourceFix = { panel: () => onPanel('integrations'), retry: retryData };
    const bodyUnavailable = <Unavailable source={body ?? { status: 'not_connected', data: null, detail: null, checkedAt: '' }} name="VeSync scale" fix={bodyFix} />;
    // The concept's page (HealthPage.tsx) is the whole page; the full workout history has its own page.
    return <SectionPage ctx={ctx}
      eyebrow="" title="Health & Performance" blurb=""
      ask={fitbitWorn ? 'Help me review my Fitbit sleep, steps, heart rate, HRV, training and nutrition. Am I trending the right way?' : 'Help me review my WHOOP recovery, heart rate, HRV, sleep, training and nutrition. Am I trending the right way?'}
      hero={<HealthOverview recovery={scoredDays} sleep={sleepDays} strain={strainDays} weighIns={weighDays} readiness={readiness}
        whoopNote={whoopNotes()}
        wearable={fitbitWorn ? {
          take: fitbitTake(fitbit), heart: fitbit?.days.find(d => d.resting_heart_rate != null)?.resting_heart_rate ?? null,
          tiles: fitbit && <FitbitTiles data={fitbit} onAsk={onAsk} />, side: fitbit && <FitbitSide data={fitbit} onAsk={onAsk} />,
        } : null}
        bodyNote={ready(body) ? null : bodyUnavailable}
        weightPlan={weightGoal ? { value: weightGoal.value, title: weightGoal.project.title } : null} onAsk={onAsk} onWorkouts={go('Workouts')} onNutrition={go('Nutrition')} onSymptoms={go('Symptoms')} onBloodPressure={go('BloodPressure')} onLabs={go('Labs')} onPrevention={go('Prevention')} />}
    >
      {null}
    </SectionPage>;
  }

  /** /health/nutrition, reached from the Nutrition card's "Manage". */
  function NutritionSectionPage() {
    return <SectionPage ctx={ctx}
      eyebrow="" title="Nutrition" blurb=""
      ask="Look at my nutrition this week: calories, protein, carbs and fat against my targets. What should I change?"
      hero={<NutritionPage onAsk={onAsk} onHealth={go('Health')} onProvisions={go('FamilyProvisions')}
        groceriesNote={!summary || ready(summary?.groceries) ? null : groceriesUnavailable()} />}
    >
      {null}
    </SectionPage>;
  }

  /** /health/symptoms, reached from the Symptoms card's "History". */
  function SymptomsSectionPage() {
    return <SectionPage ctx={ctx}
      eyebrow="" title="Symptoms" blurb=""
      ask="Go over the symptoms I've logged in the last 30 days: what, how often, and how bad."
      hero={<SymptomsPage onAsk={onAsk} onHealth={go('Health')} />}
    >
      {null}
    </SectionPage>;
  }

  /** /health/blood-pressure, reached from the Blood Pressure card's "History". */
  function BloodPressureSectionPage() {
    return <SectionPage ctx={ctx}
      eyebrow="" title="Blood Pressure" blurb=""
      ask="Go over my blood pressure readings: the average, and how they've moved."
      hero={<BloodPressurePage onAsk={onAsk} onHealth={go('Health')} />}
    >
      {null}
    </SectionPage>;
  }

  /** /health/labs, reached from the Labs card's "All results". */
  function LabsSectionPage() {
    return <SectionPage ctx={ctx}
      eyebrow="" title="Labs" blurb=""
      ask="Go over my latest lab results: what's outside the range, what changed, and what to ask my doctor."
      hero={<LabsPage onAsk={onAsk} onHealth={go('Health')} />}
    >
      {null}
    </SectionPage>;
  }

  /** /health/prevention, reached from the Prevention card's "Checklist". */
  function PreventionSectionPage() {
    return <SectionPage ctx={ctx}
      eyebrow="" title="Prevention" blurb=""
      ask="Go over my prevention checklist: what should I do first, and what should I ask my doctor?"
      hero={<PreventionPage onAsk={onAsk} onHealth={go('Health')} />}
    >
      {null}
    </SectionPage>;
  }

  function WorkoutsPage() {
    // Every recorded workout, reached from the program card's "View all activities".
    return <SectionPage ctx={ctx}
      eyebrow="HEALTH & PERFORMANCE" title="Workouts" blurb="Every workout WHOOP has recorded, kept by Athena."
      ask="Look at my workouts. How consistent have I been, and what stands out?"
    >
      <button type="button" className="source-fix section-panel-wide" onClick={go('Health')}><span>←</span> Back to Health &amp; Performance</button>
      <WorkoutsPanel onAsk={onAsk} />
    </SectionPage>;
  }

  /** The person editor and the start-a-health-watch dialog, shared by the Family page and a person's page. */
  function familyEditors() {
    const selectedFact = familyEdit && family.find(f => f.uuid === familyEdit.id);
    const newFact: Fact | null = familyEdit && !selectedFact ? {
      uuid: '', category: familyEdit.relation === 'Pet' ? 'pet' : 'person', key: familyEdit.name, value: '', source: 'user', visibility: 'private', updated_at: new Date(now).toISOString(),
    } : null;
    return <>
      {familyEdit && (selectedFact || newFact) && <FamilyPersonEditor key={familyEdit.id} fact={(selectedFact || newFact)!} facts={family} name={familyEdit.name} relation={familyEdit.relation} links={familyPeople?.links || []} photoUrl={familyPeople?.photos?.[familyEdit.id]} isNew={!!newFact} onClose={() => setFamilyEdit(null)} onSaved={retryData} onChange={next => data.setFamilyPeople({ data: next, loading: false, error: null })} onConnect={() => onPanel('integrations')} onHealth={() => { setFamilyHealthEdit({ name: familyEdit.name, watch: sickFamily.find(w => w.uuid === familyEdit.signal.healthUuid) }); setFamilyEdit(null); }} onRemoved={gone => { data.dropFact(gone); retryData(); }} />}
      {familyHealthEdit && <HealthWatchModal personName={familyHealthEdit.name || undefined} selfName={firstName} people={roster.map(r => r.name)} watch={familyHealthEdit.watch} onClose={() => setFamilyHealthEdit(null)} onSaved={retryData} />}
    </>;
  }

  /** One person's own page (/family/people/<key>), opened from their row. */
  function PersonDetailPage(key: string) {
    // The drawer links by memory or child profile; the roster may show that person under another of their memories
    // ("dog's name: Dexter" beside "Dexter"), or a child under their memory rather than their profile.
    const viaFact = family.find(f => f.uuid === key);
    const row = roster.find(r => r.id === key)
      ?? (key.startsWith('child:') ? roster.find(r => r.childUuid === key.slice(6)) : undefined)
      ?? (viaFact ? roster.find(r => r.name.toLowerCase() === viaFact.key.trim().toLowerCase()) : undefined);
    const loading = !row && (data.facts.loading || data.familyPeople.loading);
    return <SectionPage ctx={ctx} eyebrow="" title={row?.name || 'Person'} blurb="" ask={row ? `Tell me how ${row.name} is doing.` : 'Help me think about my family.'}
      hero={row ? <PersonPage key={row.id} row={row} roster={roster} fact={family.find(f => f.uuid === row.id)} facts={family}
        link={familyPeople?.links.find(l => l.factUuid === row.id)} child={familyPeople?.children.find(c => c.uuid === row.childUuid)}
        events={events} timeZone={timeZone} now={now} watches={sickFamily} chores={chores}
        choresNote={ready(summary?.familyChores) ? null : unavailable('familyChores', 'Family Chores')}
        onAsk={onAsk} onBack={go('Family')} onCalendar={go('Calendar')} onOpenPerson={k => navigate(personPath(k))} onOpenWatch={uuid => navigate(healthWatchPath(uuid))}
        onFood={row.childUuid ? () => navigate(`/health/nutrition?kid=${encodeURIComponent(row.childUuid!)}`) : undefined}
        onStartWatch={() => setFamilyHealthEdit({ name: row.name })} onEditMemory={() => setFamilyEdit(row)} />
        : <div className="hp pp"><div className="pp-toolbar"><button type="button" className="hp-link" onClick={go('Family')}>← Family</button></div><p className="hp-empty">{loading ? 'Loading…' : 'That person isn’t in your family memories any more.'}</p></div>}
    >{familyEditors()}</SectionPage>;
  }

  function FamilyPage() {
    const health = familyHealthSummary(summary?.familyHealth);
    const toDetails = () => setFamilyMemoriesOpen(true);
    return <SectionPage ctx={ctx}
      eyebrow="" title="Family" blurb=""
      ask="Help me think about my family — what should I be paying attention to?"
      hero={<FamilyOverview tabs={familyTabs('Family')} onProvisions={go('FamilyProvisions')} roster={roster} children={familyPeople?.children || []} events={events} timeZone={timeZone} now={now}
        chores={chores} household={summary?.familyChores.data?.name} choresUrl={summary?.familyChores.data?.appUrl}
        canCompleteChores={!!summary?.familyChores.data?.canComplete} choresReconnectUrl={summary?.familyChores.data?.reconnectUrl}
        choresNote={ready(summary?.familyChores) ? null : unavailable('familyChores', 'Family Chores')}
        calendarNote={ready(summary?.calendar) ? null : unavailable('calendar', 'Google Calendar')}
        groceries={summary?.groceries?.data?.lists || []}
        groceriesNote={ready(summary?.groceries) ? null : groceriesUnavailable()}
        health={!summary && data.summary.loading ? { label: 'Loading…', tone: 'idle', note: 'Reading health reports' } : health}
        sick={sickFamily} onAsk={onAsk} onCalendar={go('Calendar')} onDetails={toDetails} onMember={r => navigate(personPath(r.id))} />}
    >
      {familyMemoriesOpen && <Drawer eyebrow="FROM YOUR MEMORIES" title="People & pets" onClose={() => { if (!document.querySelector('.health-modal')) setFamilyMemoriesOpen(false); }}>
        <div className="fp-memories-drawer">
        {data.facts.error ? <EmptyCta text="Memories couldn’t load." action="Retry" onClick={retryData} />
          : data.facts.loading ? <p className="dashboard-empty">Loading memories…</p>
            : family.length ? <><FamilyPeopleList facts={family} children={familyPeople?.children || []} links={familyPeople?.links || []} photos={familyPeople?.photos} names={new Map(roster.map(r => [r.id, r.name]))} relations={new Map(roster.map(r => [r.id, r.relation]))} selfName={firstName} watches={sickFamily} watchOf={new Map(roster.flatMap(r => { const w = sickFamily.find(h => h.uuid === r.signal.healthUuid); return w ? [[r.id, w] as const] : []; }))} onHealthChanged={retryData} onFactEdited={retryData} neighbors={community?.neighbors} onNeighbors={next => data.patchCommunity({ neighbors: next })} onChange={next => data.setFamilyPeople({ data: next, loading: false, error: null })} onConnect={() => { setFamilyMemoriesOpen(false); onPanel('integrations'); }} onFactsChanged={gone => { data.dropFact(gone); retryData(); }} /><button className="dashboard-chat-cta" onClick={() => { setFamilyMemoriesOpen(false); onPanel('memory'); }}>Explore memories <span>↗</span></button></>
              : <><p className="dashboard-empty">No family memories saved yet. Tell Athena about them and she will keep them.</p><button className="dashboard-chat-cta" onClick={() => { setFamilyMemoriesOpen(false); onAsk('Let me tell you about my family.'); }}>Tell her <span>↗</span></button></>}
        </div>
      </Drawer>}
      {familyEditors()}
      {areaStrip('family', 'Family')}
      {drawers}
    </SectionPage>;
  }

  function FamilyProvisionsPage() {
    return <SectionPage ctx={ctx}
      eyebrow="" title="Provisions" blurb=""
      ask="What can we make for dinner tonight with what we usually have? Keep it easy."
      hero={<FamilyProvisions tabs={familyTabs('FamilyProvisions')} onAsk={onAsk} roster={roster}
        note={!summary || ready(summary?.groceries) ? null : groceriesUnavailable()} />}
    >
      {drawers}
    </SectionPage>;
  }

  function FamilyFinancePage() {
    return <SectionPage ctx={ctx}
      eyebrow="" title="Finance" blurb=""
      ask="Look at my Webull portfolio with me. What changed recently and what stands out?"
      hero={<FamilyFinance onAsk={onAsk} tabs={familyTabs('FamilyFinance')} />}
    >
      {drawers}
    </SectionPage>;
  }

  // Guardians (2026-10-29): Athena's capabilities and the missions that test them. Parent view.
  function GuardiansSectionPage() {
    return <SectionPage ctx={ctx}
      eyebrow="" title="Guardians" blurb=""
      ask="What Guardians missions are running, and who are you waiting on?"
      hero={<GuardiansPage onAsk={onAsk} />}
    >
      {drawers}
    </SectionPage>;
  }

  function ResearchSectionPage() {
    return <SectionPage ctx={ctx}
      eyebrow="" title="Research" blurb=""
      ask="What are my research studies finding so far?"
      hero={<ResearchPage onAsk={onAsk} />}
    >
      {drawers}
    </SectionPage>;
  }

  function FamilyTradingPage() {
    return <SectionPage ctx={ctx}
      eyebrow="" title="Trading" blurb=""
      ask="What are we watching today, and is there a trade worth taking right now?"
      hero={<FamilyTrading onAsk={onAsk} tabs={familyTabs('FamilyTrading')} />}
    >
      {drawers}
    </SectionPage>;
  }

  function CommunityPage() {
    const serious = nearbyCalls.filter(c => c.serious).length;
    const updated = agoLabel(data.nearby.data?.updatedAt);
    const places = community?.places || [];
    const upcoming = (community?.events || []).filter(e => !isPastEvent(e));
    const localNews = community?.localNews;
    const patch = data.patchCommunity;
    // One list read feeds the three panels below; while it is missing they all
    // say the same thing, and the retry is the same button.
    const waiting = data.community.error ? <EmptyCta text="Your community list couldn’t load." action="Retry" onClick={retryData} />
      : !community ? <p className="dashboard-empty">Loading…</p> : null;
    const toSection = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // The concept's page up top (CommunityPage.tsx); the editable lists stay below it.
    return <SectionPage ctx={ctx}
      eyebrow="" title="Community" blurb=""
      ask="What’s going on around my community that I should know about?"
      hero={<CommunityOverview community={community ?? null} waiting={waiting} calls={nearbyCalls} weatherAlerts={nearbyWeather}
        nearbyReady={!!data.nearby.data} calendar={communityCal} onAsk={onAsk} onNeighbors={next => patch({ neighbors: next })}
        onSection={toSection} onPlaces={next => patch({ places: next })} onManagePlaces={go('CommunityPlaces')} onAddNews={() => setSourcesOpen(true)} />}
    >
      <h2 className="fp-details-head section-panel-wide">THE DETAIL</h2>
      <Panel title="On your calendar" note={communityCal.length ? 'events that mention your community' : undefined} wide>
        {waiting || (!ready(summary?.calendar) ? unavailable('calendar', 'Google Calendar')
          : communityCal.length ? <ul className="dashboard-data-list calendar-events">{communityCal.map((c, i) => <li key={`${c.event.id}-${i}`}><span className="event-dot" /><div><strong>{c.what}</strong><small>{c.when}{c.who ? ` · ${c.who}` : ''}{c.event.location ? ` · ${c.event.location}` : ''}</small></div></li>)}</ul>
            : <p className="dashboard-empty">{places.some(p => p.enabled) ? 'Nothing on your calendar in the next 7 days mentions your community.' : 'Add a point of interest and I’ll look for it on your calendar.'}</p>)}
      </Panel>
      <Panel id="community-nearby" title="Near your places" note={updated ? `updated ${updated}` : undefined} wide>
        {data.nearby.loading ? <p className="dashboard-empty">Checking nearby…</p>
          : data.nearby.error ? <EmptyCta text="Nearby activity couldn’t load." action="Retry" onClick={retryData} />
            : <>
              {nearbyWeather.length > 0 && <ul className="dashboard-data-list">{nearbyWeather.map(weatherLine)}</ul>}
              {nearbyCalls.length ? <ul className="dashboard-data-list">{nearbyCalls.map(incidentLine)}</ul> : <p className="dashboard-empty">Quiet near your places.</p>}
            </>}
      </Panel>
      <Panel id="community-weather" title="Weather" note="frost, 7 days, and your alerts" wide>
        <WeatherPanel onAsk={onAsk} />
      </Panel>
      <Panel id="community-door-to-door" title="Check on your street" note="door to door, in an emergency" wide>
        {waiting || <DoorToDoor places={places} />}
      </Panel>
      <Panel title="Reminders" note="at a place or a time" wide>
        <PlaceReminders onAsk={onAsk} />
      </Panel>
      <Panel id="community-events" title="Local events" note="church, school, town">
        {waiting || <LocalEvents events={community!.events} places={places} onEvents={next => patch({ events: next })} />}
      </Panel>
      <Panel id="community-neighbors" title="Neighbors" note="who lives around you">
        {waiting || <Neighbors neighbors={community!.neighbors} places={places} onNeighbors={next => patch({ neighbors: next })} onConnectContacts={() => onPanel('integrations')} />}
      </Panel>
      <Panel id="community-news" title="Local news" note="from the pages I read for you" wide>
        {waiting || (localNews === null ? <EmptyCta text="News couldn’t load." action="Retry" onClick={retryData} />
          : localNews?.length ? <ul className="dashboard-data-list">{localNews.map((n, i) => <li key={`${n.url}-${i}`}><ExternalLink url={n.url}><strong>{n.title}</strong><small>{n.via === 'source' ? n.source : `${n.source} · mentions ${n.matched}`} · {dateLabel(n.firstSeen)}</small></ExternalLink></li>)}</ul>
            : <EmptyCta text={newsSources.length ? 'Nothing this week mentions your towns or places. A local paper or your town’s page widens what I can catch.' : 'Give me a local paper or your town’s news page and I’ll pick out anything about your places.'} action="Add a local news page" onClick={() => setSourcesOpen(true)} />)}
      </Panel>
      <Panel title="Emergency alerts on this phone" note="911 calls · weather" wide>
        <EmergencyAlertSetup />
      </Panel>
      <Panel title="Places you’ve mentioned" note="from your memories" wide>
        {data.facts.error ? <EmptyCta text="Memories couldn’t load." action="Retry" onClick={retryData} />
          : data.facts.loading ? <p className="dashboard-empty">Loading memories…</p>
            : communityPlaces.length ? <Facts facts={communityPlaces} />
              : <><p className="dashboard-empty">Nothing yet — places you mention in conversation show up here.</p><button className="dashboard-chat-cta" onClick={() => onAsk('Let me tell you about the places in my community.')}>Tell her <span>↗</span></button></>}
      </Panel>
      {areaStrip('community', 'Community')}
      {drawers}
    </SectionPage>;
  }

  function CommunityPlacesPage() {
    // Every point of interest, reached from Watched Places' "Manage" on the Community page.
    const waiting = data.community.error ? <EmptyCta text="Your community list couldn’t load." action="Retry" onClick={retryData} />
      : !community ? <p className="dashboard-empty">Loading…</p> : null;
    return <SectionPage ctx={ctx}
      eyebrow="THE PLACE AROUND YOU" title="Points of interest" blurb="Every place I watch for you, day and night."
      ask="Look at the places you watch for me. Is there anywhere I should add?"
    >
      <button type="button" className="source-fix section-panel-wide" onClick={go('Community')}><span>←</span> Back to Community</button>
      <Panel id="community-places" title="Points of interest" note="watched day and night" wide>
        <p className="community-blurb">I keep watch around every place on this list, all the time. A 911 call or a severe-weather warning inside a ring reaches you straight away — here, on your phone, and by text — and I pick out news about these places from the pages I read for you. Home, your church, the kids’ school, the town square: the more you add, the more of your community I can look after.</p>
        {waiting || <PointsOfInterest places={community!.places} onPlaces={next => data.patchCommunity({ places: next })} />}
      </Panel>
    </SectionPage>;
  }

  function WorkPage() {
    const mentions = summary?.slack.data?.messages || [];
    const byStatus = [...new Set(issues.map(i => i.status))];
    const toSection = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // The concept's page up top (WorkPage.tsx); the editable lists stay below it.
    return <SectionPage ctx={ctx}
      eyebrow="" title="Work" blurb=""
      ask="Help me review my Jira issues and Slack mentions."
      hero={<WorkOverview issues={issues} jiraNote={ready(summary?.jira) ? null : unavailable('jira', 'Jira')}
        slack={ready(summary?.slack) ? summary?.slack.data ?? null : null} slackNote={ready(summary?.slack) ? null : unavailable('slack', 'Slack')}
        projects={proj.loading && !proj.snap.projects.length ? null : proj.snap.projects.filter(p => p.areas.some(a => a.area === 'work'))}
        events={events} timeZone={timeZone} now={now} workplaces={workOverview} onWorkplaces={setWorkOverview}
        onAsk={onAsk} onOpenProject={openProject} onNewProject={() => newProject('work')} onConnect={() => onPanel('integrations')}
        onMemory={() => onPanel('memory')} onSection={toSection} onOpenIssue={setWorkIssueUrl} onOpenWorkspace={uuid => navigate(`${dashboardPath('Work')}/${encodeURIComponent(uuid)}`)} />}
    >
      <WorkItems issueUrl={workIssueUrl} onCloseIssue={() => setWorkIssueUrl(null)} />
      <h2 className="fp-details-head section-panel-wide">THE DETAIL</h2>
      <Panel id="work-workplaces" title="Workspaces" wide note={<>where you work and your role <button type="button" className="workplace-add" onClick={() => setAddingWorkplace(true)} disabled={addingWorkplace}>＋ Add</button></>}>
        <Workplaces adding={addingWorkplace} onAdding={setAddingWorkplace} onChanged={setWorkOverview} health={{ jira: summary?.jira, slack: summary?.slack, gmail: summary?.emailTriage, google_calendar: summary?.calendar }} />
      </Panel>
      <Panel id="work-jira" title="Jira" note={summary?.jira.data?.partial ? 'Some sites could not be included' : 'assigned open issues'} wide>
        {!ready(summary?.jira) ? unavailable('jira', 'Jira')
          : !issues.length ? <p className="dashboard-empty">No assigned open issues returned.</p>
            : byStatus.map(status => <div className="day-group" key={status}>
              <h3>{status} <span className="card-count">{issues.filter(i => i.status === status).length}</span></h3>
              <Issues issues={issues.filter(i => i.status === status)} onOpen={setWorkIssueUrl} />
            </div>)}
      </Panel>
      <Panel id="work-slack" title="Slack" note={summary?.slack.data?.workspace}>
        {!ready(summary?.slack) ? unavailable('slack', 'Slack')
          : !mentions.length ? <p className="dashboard-empty">No mentions returned in the last 7 days.</p>
            : <ul className="dashboard-data-list">{mentions.map(m => <li key={m.timestamp}><ExternalLink url={m.url}><strong>#{m.channel}</strong><small>{m.text}</small></ExternalLink></li>)}</ul>}
      </Panel>
      <Panel title="Saved work context" note="what Athena remembers" wide>
        {facts.filter(f => f.category === 'work').length ? <Facts facts={facts.filter(f => f.category === 'work')} /> : <><p className="dashboard-empty">Nothing saved about your work yet.</p><button className="dashboard-chat-cta" onClick={() => onAsk('Let me tell you about my work.')}>Tell her <span>↗</span></button></>}
      </Panel>
      <Panel id="work-projects" title="Work projects" note="kept here, off the Dashboard" wide>
        <ProjectBoard state={proj} onOpen={openProject} onNew={newProject} area="work" />
      </Panel>
      <Panel id="work-sites" title="Sites" note="up, how fast, and their Google numbers" wide>
        <Websites onConnect={() => onPanel('integrations')} />
      </Panel>
      {drawers}
    </SectionPage>;
  }

  function HealthWatchDetailPage(uuid: string) {
    return <SectionPage ctx={ctx} eyebrow="" title="Health watch" blurb="" ask="Help me keep track of how they're doing."
      hero={<HealthWatchPage key={uuid} uuid={uuid} onAsk={onAsk} onChanged={retryData} onBack={go('Family')} />}
    >{null}</SectionPage>;
  }

  function WorkspaceDashboardPage(uuid: string) {
    return <SectionPage ctx={ctx} eyebrow="" title="Workspace" blurb="" ask="Help me see what needs my attention in this workspace."
      hero={<WorkspacePage workspaceUuid={uuid} issues={issues} jiraNote={ready(summary?.jira) ? null : unavailable('jira', 'Jira')}
        slack={ready(summary?.slack) ? summary?.slack.data ?? null : null} slackNote={ready(summary?.slack) ? null : unavailable('slack', 'Slack')}
        events={events} timeZone={timeZone} now={now} workplaces={workOverview} onWorkplaces={setWorkOverview}
        onAsk={onAsk} onConnect={() => onPanel('integrations')} onOpenIssue={url => window.open(url, '_blank', 'noopener,noreferrer')} onBack={go('Work')} />}
    >{null}</SectionPage>;
  }

  function MailPage() {
    const bundles = summary?.emailTriage.data?.bundles;
    const mailReady = ready(summary?.emailTriage);
    const suggestions = bundles
      ? bundles.archive.count + bundles.receipts.count + bundles.events.items.filter(i => i.start && !i.on_calendar && !i.past).length + (bundles.unsubscribe?.count ?? 0)
      : 0;
    return <>
    <SectionPage ctx={ctx} tabs={systemTabs('Mail')}
      eyebrow="SORTING YOUR INBOX" title="Mail"
      blurb="What Athena proposes for your inbox. Nothing in Gmail changes until you approve it."
      ask="Help me get through my mail triage list."
      hero={<MailHero suggestions={suggestions} pending={summary?.emailTriage.data?.pendingCount ?? 0} syncedAt={summary?.emailTriage.checkedAt}
        onScan={mailReady ? () => void scanMoreMail() : undefined} scanning={mailScanning} note={mailScanNote} error={mailError} />}
    >
      {!mailReady && <Panel title="Mail" wide>{unavailable('emailTriage', 'Gmail')}</Panel>}
      {bundles && mailReady && <div className="section-panel-wide mail-stage">
        <MailBundles bundles={bundles} onOpenEmail={setSelectedEmail} onChanged={mailChanged} />
      </div>}
      {bundles && mailReady && <MailActivity refreshKey={summary?.emailTriage.data?.newCount} onChanged={mailChanged} />}
    </SectionPage>
    {selectedEmail && <EmailPanel uuid={selectedEmail} onClose={() => setSelectedEmail(null)} onChanged={mailChanged} />}
    </>;
  }

  function ProjectsPage() {
    const all = proj.snap.projects;
    const open = all.filter(p => !['done', 'dropped'].includes(p.status));
    const deadlines = open.filter(p => p.hardDeadline).sort((x, y) => (x.hardDeadline! < y.hardDeadline! ? -1 : 1));
    const names = [...new Set(issues.map(i => i.project))];
    return <SectionPage ctx={ctx} tabs={systemTabs('Projects')}
      eyebrow="WHAT YOU ARE BUILDING" title="Projects"
      blurb="Everything you’re working on, across every part of your life — ordered by what matters most, editable here."
      ask="Look at my projects. What should I focus on next, and how can you help?"
      stats={<>
        <Stat label="Open" value={proj.loading && !all.length ? '—' : open.length} note={`${open.filter(p => p.effectiveStatus === 'active').length} active`} />
        <Stat label="Blocked" value={open.filter(p => p.effectiveStatus === 'blocked').length} note="waiting on other projects" tone={open.some(p => p.effectiveStatus === 'blocked') ? 'ok' : undefined} />
        <Stat label="Next deadline" value={<span className="stat-small">{deadlines[0]?.title || '—'}</span>} note={deadlines[0]?.hardDeadline || 'none set'} tone={deadlines[0] ? 'alert' : 'idle'} />
      </>}
    >
      <Panel title="Your projects" note="ordered by priority, open concerns, your charter and deadlines" wide>
        <ProjectBoard state={proj} onOpen={openProject} onNew={newProject} />
      </Panel>
      <Panel title="Goals" note="saved in memory" wide>
        {data.facts.error ? <EmptyCta text="Memories unavailable." action="Retry" onClick={retryData} />
          : projects.length ? <><Facts facts={projects} /><button className="dashboard-chat-cta" onClick={() => onAsk('Help me turn one of my saved goals into a project.')}>Make one a project <span>↗</span></button></>
            : <><p className="dashboard-empty">No saved goals yet. Tell Athena what you are working towards.</p><button className="dashboard-chat-cta" onClick={() => onAsk('Here is what I am working towards right now.')}>Tell her <span>↗</span></button></>}
      </Panel>
      <Panel title="Websites" note="Search Console and Analytics, last 7 days" wide id="websites">
        <Websites onConnect={() => onPanel('integrations')} />
      </Panel>
      <Panel title="Jira projects" note="your assigned issues" wide>
        {!ready(summary?.jira) ? unavailable('jira', 'Jira')
          : !names.length ? <p className="dashboard-empty">No assigned open issues returned.</p>
            : names.map(project => <div className="day-group" key={project}>
              <h3>{project} <span className="card-count">{issues.filter(i => i.project === project).length}</span></h3>
              <Issues issues={issues.filter(i => i.project === project)} />
            </div>)}
      </Panel>
      {drawers}
    </SectionPage>;
  }

  /** One project's own page, opened from any project list (ProjectDashboard). */
  function ProjectPage(uuid: string) {
    const p = proj.snap.projects.find(x => x.uuid === uuid);
    const inProperty = section === 'Property';
    const back = inProperty
      ? { label: `${property.property?.name || 'Property'} projects`, go: () => setPropertyTab('property-projects') }
      : { label: 'Projects', go: () => navigate(dashboardPath('Projects')) };
    if (!p) {
      return <SectionPage ctx={ctx} eyebrow="PROJECT" title={proj.loading ? 'Loading…' : 'Not found'}
        blurb={proj.loading ? '' : proj.error || 'That project is gone — it may have been deleted.'} ask="Help me with my projects.">
        <Panel title="Projects" wide><button type="button" className="dashboard-chat-cta" onClick={back.go}>‹ {back.label}</button></Panel>
      </SectionPage>;
    }
    return <SectionPage ctx={ctx} eyebrow="" title="" blurb="" tabs={inProperty ? undefined : systemTabs('Projects')}
      ask={`Let's work on "${p.title}". What's next, what's in the way, and how can you help?`}
      hero={<ProjectDashboard state={proj} project={p} backLabel={back.label} onBack={back.go}
        onEdit={() => editProject(p.uuid)} onOpen={openProject} onAsk={onAsk} />}>
      {drawers}
    </SectionPage>;
  }

  /** The house: its projects and programs, the concerns behind them, and the charter they are decided by. */
  function HomePage() {
    const home = proj.snap.projects.filter(p => p.primaryArea === 'home');
    const open = openProjects(proj.snap, 'home');
    const programs = open.filter(p => p.kind === 'program');
    const concerns = proj.snap.concerns.filter(c => c.area === 'home' && c.status === 'open');
    const critical = concerns.filter(c => c.severity >= 5).length;
    const doneRecently = home.filter(p => p.status === 'done' && p.completedAt && Date.now() - Date.parse(p.completedAt) < 30 * 86_400_000).length;
    const issueList = propertyIssues.issues;
    const openIssues = issueList.filter(i => i.status === 'open');
    const health = propertyHealth(issueList);
    const seriousIssues = openIssues.filter(i => i.severity === 'high' || i.severity === 'emergency').length;
    const troubleshoot = (i: PropertyIssue) => onAsk(troubleshootPrompt(i));
    const findPro = (i: PropertyIssue) => onAsk(findProPrompt(i, property.property?.address || ''));
    const shownIssue = issueDrawer && issueDrawer.kind !== 'report' ? issueList.find(i => i.uuid === issueDrawer.uuid) : null;
    const shownVehicle = vehicleDrawer && vehicleDrawer.kind !== 'add' ? vehicles.vehicles.find(v => v.uuid === vehicleDrawer.uuid) : null;
    // Recent activity: project updates beside issues reported and resolved, newest first.
    const activity = [
      ...home.map(p => ({ key: p.uuid, at: p.updatedAt, label: `${p.title} · ${p.status}`, open: () => openProject(p.uuid) })),
      ...issueList.flatMap(i => [
        { key: `${i.uuid}:r`, at: i.createdAt, label: `Issue reported · ${i.location}`, open: () => setIssueDrawer({ kind: 'view', uuid: i.uuid }) },
        ...(i.resolvedAt ? [{ key: `${i.uuid}:x`, at: i.resolvedAt, label: `Issue resolved · ${i.location}`, open: () => setIssueDrawer({ kind: 'view', uuid: i.uuid }) }] : []),
      ]),
    ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 5);
    const contributorsOf = (uuid: string) => proj.snap.links.filter(l => l.relation === 'contributes_to' && l.to === uuid)
      .map(l => proj.snap.projects.find(p => p.uuid === l.from)).filter((p): p is NonNullable<typeof p> => !!p && p.status !== 'dropped');
    return <SectionPage ctx={ctx}
      eyebrow="HOUSE & LAND" title={property.property?.name || 'Our Property'} backdrop="/assets/e9e9086f-a18a-43d4-8b99-789f10dcc7cf.webp"
      headerAside={<PropertyWeather address={property.property?.address || ''} />}
      tabs={<PropertyNavigation active={propertyTab} onChange={setPropertyTab} />} tabsPlacement="after-header"
      blurb={property.property?.description || 'The house and the land around it: what needs doing, what’s worrying you, and the rules you decide by.'}
      ask="Look at my home projects, concerns and open property issues. What should I do next, and how can you help?"
      stats={propertyTab === 'property-projects' ? undefined : <>
        <Stat label="Property health" icon="Home" value={propertyIssues.loading ? '—' : propertyIssues.error ? 'Unavailable' : health.label} note={propertyIssues.loading || propertyIssues.error ? 'from active issues' : health.note} tone={propertyIssues.loading || propertyIssues.error ? undefined : health.tone} onClick={() => setPropertyTab('property-issues')} />
        <Stat label="Active issues" icon="Issues" value={propertyIssues.loading ? '—' : propertyIssues.error ? 'Unavailable' : openIssues.length} note={seriousIssues ? `${seriousIssues} high or emergency` : openIssues.length ? 'none serious' : 'nothing reported'} tone={seriousIssues ? 'alert' : openIssues.length ? 'ok' : 'good'} onClick={() => setPropertyTab('property-issues')} />
        <Stat label="Open projects" icon="ProjectList" value={proj.loading && !home.length ? '—' : open.filter(p => p.kind !== 'program').length} note={`${open.filter(p => p.effectiveStatus === 'active').length} active`} onClick={() => setPropertyTab('property-projects')} />
        <Stat label="Open concerns" icon="Concerns" value={concerns.length} note={critical ? `${critical} critical` : 'none critical'} onClick={() => setPropertyTab('property-concerns')} />
        <Stat label="Done this month" icon="Completed" value={doneRecently} note="last 30 days" tone={doneRecently ? 'good' : 'idle'} onClick={() => setPropertyTab('property-projects', 'done')} />
      </>}
    >
      <div className="property-tab-content" role="tabpanel" id="property-tab-panel" aria-labelledby={`tab-${propertyTab}`} tabIndex={0}>
      {(propertyTab === 'property-overview' || propertyTab === 'property-issues') && <ActiveIssueBanner issues={issueList} onOpen={uuid => setIssueDrawer({ kind: 'view', uuid })} onTroubleshoot={troubleshoot} onFindPro={findPro} onShowAll={() => setPropertyTab('property-issues')} />}
      {(propertyTab === 'property-overview' || propertyTab === 'property-map') && <PropertyOverview state={property} snap={proj.snap} issues={issueList} projectsLoading={proj.loading || !!proj.error} mapOnly={propertyTab === 'property-map'}
        charter={close => <CharterView state={proj} area="home" onEdit={() => { close(); setDrawer({ kind: 'charter', area: 'home' }); }} />} />}
      {propertyTab === 'property-overview' && <Panel title="Issues" note="open, most serious first" id="property-issues-summary" scroll>
        <IssueList state={propertyIssues} limit={4} onOpen={uuid => setIssueDrawer({ kind: 'view', uuid })} onReport={() => setIssueDrawer({ kind: 'report' })} />
        {issueList.length > 0 && <NavigationLink href={propertyTabPath(property.property?.uuid, 'property-issues')} onNavigate={() => setPropertyTab('property-issues')}>See all issues ({issueList.length})</NavigationLink>}
      </Panel>}
      {propertyTab === 'property-utilities' && <Panel title="Thermostats" note="Google Nest" id="property-thermostats" wide>
        <ThermostatList state={thermostats} onConnect={() => void reconnect('nest')} connecting={reconnecting === 'nest'} />
      </Panel>}
      {propertyTab === 'property-security' && <section id="property-security" className="section-panel-wide" aria-label="Security"><PropertySecurity enabled={section === 'Property' && propertyTab === 'property-security'} /></section>}
      {propertyTab === 'property-issues' && <Panel title="Issues" note="everything reported, open first" wide>
        <IssueList state={propertyIssues} onOpen={uuid => setIssueDrawer({ kind: 'view', uuid })} onReport={() => setIssueDrawer({ kind: 'report' })} />
      </Panel>}
      {propertyTab === 'property-vehicles' && <Panel title="Vehicles" note={property.property?.name ? `kept at ${property.property.name}` : 'kept at this property'} wide>
        <VehicleList state={vehicles} propertyName={property.property?.name || ''} hasProperty={!!property.property} onOpen={uuid => setVehicleDrawer({ kind: 'view', uuid })} onAdd={() => setVehicleDrawer({ kind: 'add' })} onScan={() => setScanningBill(true)} />
      </Panel>}
      {propertyTab === 'property-taxes' && <Panel title="Taxes" note="property tax, and the tax billed with a registration" wide>
        <TaxList state={taxes} onScan={() => setScanningBill(true)} />
      </Panel>}
      {propertyTab === 'property-vehicles' && <Panel title="Connected cars" note="read from the car through Smartcar" wide>
        <SmartcarPanel vehicles={vehicles.vehicles} onConnect={() => void reconnect('smartcar')} connecting={reconnecting === 'smartcar'} />
      </Panel>}
      {propertyTab === 'property-overview' && <Panel title="Up next" note="highest first" id="property-projects">
        {proj.error && <p role="alert">{proj.error} <button onClick={proj.reload}>Retry</button></p>}
        {proj.loading ? <p>Loading projects…</p> : <ProjectList projects={open.slice(0, 3)} snap={proj.snap} onOpen={openProject} />}
        <div className="property-next-actions">
          <NavigationLink href={propertyTabPath(property.property?.uuid, 'property-projects')} onNavigate={() => setPropertyTab('property-projects')}>See all projects ({home.length})</NavigationLink>
          <DrawerButton primary onClick={() => newProject('home')}><span aria-hidden="true">＋</span>New project</DrawerButton>
        </div>
      </Panel>}
      {propertyTab === 'property-projects' && <PropertyProjects key={projectFilter} initialStatus={projectFilter} state={proj} onOpen={openProject} onNew={() => newProject('home')} onMap={() => setPropertyTab('property-map')} onSeason={() => setPropertyTab('property-season')} />}
      {propertyTab === 'property-concerns' && <Panel title="Concerns" note="the problems your projects answer" wide id="property-concerns">
        <ConcernList state={proj} area="home" onOpen={uuid => setDrawer({ kind: 'concern', uuid, area: 'home' })} onNew={() => setDrawer({ kind: 'concern', uuid: null, area: 'home' })} />
      </Panel>}
      {propertyTab === 'property-overview' && <Panel title="Recent activity" note="project updates and issues" id="property-activity" scroll>
        <div className="property-activity">{activity.map(a => <button key={a.key} onClick={a.open}><span>{a.label}</span><time>{new Date(a.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time></button>)}{!activity.length && <p>No property activity yet.</p>}</div>
      </Panel>}
      {(propertyTab === 'property-overview' || propertyTab === 'property-season') && <Panel title="Seasonal focus" note={new Date().toLocaleDateString(undefined, { month: 'long' })} id="property-season" wide={propertyTab === 'property-season'} scroll>
        <ProjectList snap={proj.snap} projects={open.filter(p => p.seasonMonths?.includes(new Date().getMonth() + 1))} onOpen={openProject} />
        {!open.some(p => p.seasonMonths?.includes(new Date().getMonth() + 1)) && <p>No open projects scheduled for this month. Set seasonal months in a project to include it here.</p>}
      </Panel>}
      {propertyTab === 'property-projects' && programs.length > 0 && <Panel title="Programs" note="the bigger efforts, and their parts" wide>
        <ul className="flex flex-col gap-3">{programs.map(pg => {
          const parts = contributorsOf(pg.uuid).sort((x, y) => (y.rank ?? -1e9) - (x.rank ?? -1e9));
          return <li key={pg.uuid} className="rounded-lg border border-slate-800 p-3">
            <button type="button" className="flex w-full items-center justify-between gap-2 text-left" onClick={() => openProject(pg.uuid)}>
              <strong className="text-sm text-slate-100">{pg.title}</strong>
              <span className="text-xs text-slate-400">{parts.filter(p => p.status === 'done').length}/{parts.length} done</span>
            </button>
            <ul className="mt-2 flex flex-wrap gap-1">{parts.map(p => <li key={p.uuid}>
              <button type="button" onClick={() => openProject(p.uuid)} className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${p.status === 'done' ? 'border-slate-800 text-slate-500 line-through' : 'border-slate-700 text-slate-300 hover:border-cyan-600'}`}>
                {p.title}{p.status !== 'done' && p.effectiveStatus !== 'ready' && <StateChip state={p.effectiveStatus} />}
              </button>
            </li>)}</ul>
          </li>;
        })}</ul>
      </Panel>}
      </div>
      {drawers}
      {issueDrawer?.kind === 'report' && <ReportIssueDrawer state={propertyIssues} areas={property.property?.areas.map(a => a.name) || []} onClose={() => setIssueDrawer(null)} />}
      {issueDrawer?.kind === 'edit' && shownIssue && <ReportIssueDrawer state={propertyIssues} issue={shownIssue} areas={property.property?.areas.map(a => a.name) || []} onClose={() => setIssueDrawer({ kind: 'view', uuid: shownIssue.uuid })} />}
      {scanningBill && <BillScanDrawer onClose={() => setScanningBill(false)} onChanged={() => { vehicles.retry(); taxes.retry(); }}
        hint={propertyTab === 'property-taxes' ? 'Take a photo of a property tax bill — or its receipt. I’ll read the due dates and amounts and ask before I add anything.' : 'Take a photo of a vehicle registration renewal — or its receipt. I’ll match it to one of your vehicles and ask before I add anything.'} />}
      {vehicleDrawer?.kind === 'add' && <VehicleDrawer state={vehicles} propertyUuid={property.property?.uuid || null} onClose={() => setVehicleDrawer(null)} />}
      {vehicleDrawer?.kind === 'edit' && shownVehicle && <VehicleDrawer state={vehicles} vehicle={shownVehicle} propertyUuid={shownVehicle.propertyUuid} onClose={() => setVehicleDrawer({ kind: 'view', uuid: shownVehicle.uuid })} />}
      {vehicleDrawer?.kind === 'view' && shownVehicle && <VehicleDetailsDrawer state={vehicles} vehicle={shownVehicle} propertyName={shownVehicle.propertyUuid === property.property?.uuid ? property.property?.name || '' : ''} onClose={() => setVehicleDrawer(null)} onEdit={() => setVehicleDrawer({ kind: 'edit', uuid: shownVehicle.uuid })} onAsk={v => onAsk(vehiclePrompt(v))} />}
      {issueDrawer?.kind === 'view' && shownIssue && <IssueDetailsDrawer state={propertyIssues} issue={shownIssue} onClose={() => setIssueDrawer(null)} onEdit={() => setIssueDrawer({ kind: 'edit', uuid: shownIssue.uuid })} onTroubleshoot={troubleshoot} onFindPro={findPro} />}
    </SectionPage>;
  }

  function NewsPage() {
    const broken = newsSources.filter(s => s.lastError);
    const watching = newsSources.filter(s => s.enabled);
    const publishers = [...new Set(news.map(n => n.source))];
    // The fastest rhythm on the list, which is the honest answer to "how close
    // to live is this page?" — and the one she raises herself when it matters.
    const fastest = watching.reduce<typeof watching[number] | null>((best, s) => (!best || s.everyMinutes < best.everyMinutes ? s : best), null);
    return <SectionPage ctx={ctx} tabs={systemTabs('News')}
      eyebrow="YOUR DAILY READING" title="News & Updates"
      blurb="Everything I’ve read on your pages, newest first. You choose the pages; I choose how often to go back."
      ask="Help me catch up on news relevant to my interests."
      stats={<>
        <Stat label="Headlines" value={news.length} note="read in the last 7 days" />
        <Stat label="Pages" value={watching.length || '—'} note={broken.length ? `${broken.length} not responding` : watching.length ? 'all responding' : 'none yet'} tone={broken.length ? 'low' : watching.length ? 'good' : 'idle'} />
        <Stat label="Checking" value={<span className="stat-small">{fastest ? fastest.rhythm : '—'}</span>} note={fastest ? `fastest: ${fastest.label}` : 'Nothing on the list'} tone={fastest && fastest.everyMinutes <= 60 ? 'ok' : 'idle'} />
      </>}
    >
      <Panel title="What I’m watching" note={`${newsSources.length} page${newsSources.length === 1 ? '' : 's'}`}>
        {data.news.loading ? <p className="dashboard-empty">Loading your list…</p>
          : data.news.error ? <EmptyCta text="News couldn’t load." action="Retry" onClick={retryData} />
            : <>
              <ul className="dashboard-data-list">{newsSources.map(s => <li key={s.uuid}>
                <strong>{s.label}{s.enabled ? '' : ' (paused)'}</strong>
                <small>{s.lastError ? `Couldn’t read it last time — ${s.lastError}` : `${s.rhythm}${s.setBy === 'athena' ? ' · my call' : ''} · ${s.headlines} headline${s.headlines === 1 ? '' : 's'} this week`}</small>
                {s.setBy === 'athena' && s.reason && !s.lastError && <small>“{s.reason}”</small>}
              </li>)}</ul>
              {!newsSources.length && <p className="dashboard-empty">Paste a news page and I’ll start reading it for you.</p>}
              <button className="dashboard-chat-cta" onClick={() => setSourcesOpen(true)}>Manage pages <span>↗</span></button>
            </>}
      </Panel>
      <Panel title="Headlines" note={news.length ? `${news.length} items` : undefined} wide>
        {!news.length ? newsBody(0) : publishers.map(source => <div className="day-group" key={source}>
          <h3>{source} <span className="card-count">{news.filter(n => n.source === source).length}</span></h3>
          <ul className="dashboard-data-list">{news.filter(n => n.source === source).slice(0, 25).map((n, i) => <li key={`${n.url}-${i}`}><ExternalLink url={n.url}><strong>{n.title}</strong><small>{dateLabel(n.firstSeen)}</small></ExternalLink></li>)}</ul>
        </div>)}
      </Panel>
    </SectionPage>;
  }

  /**
   * The briefing, full width: Athena at the centre of the areas of a life,
   * the six numbers people glance at, then a card per area. Every value is
   * read from the same derivations the section pages use; a source that is
   * down shows its own status and the button that fixes it, never a guess.
   */
  function homeBriefing() {
    const updates = homeUpdates(summary, now);
    const recoveryDelta = ready(summary?.recovery) ? recoveryChange(summary?.recovery.data ?? []) : null;
    const checked = (key: keyof DashboardSummary) => ready(summary?.[key]) ? `Checked ${freshness(summary?.[key]?.checkedAt, now)}` : undefined;
    // The metric tiles say when they were checked only once that's worth knowing: the
    // dashboard re-reads every five minutes, so a fresh "Checked just now" is noise.
    const staleFor = (at: string | null | undefined, minutes: number, prefix: string) => {
      const t = Date.parse(at || '');
      return Number.isFinite(t) && now - t > minutes * 60_000 ? `${prefix} ${freshness(at, now)}` : undefined;
    };
    const staleChecked = (key: keyof DashboardSummary) => ready(summary?.[key]) ? staleFor(summary?.[key]?.checkedAt, 30, 'Checked') : undefined;
    const calendarLead = ready(summary?.calendar) ? lead : null;
    const openIssues = propertyIssues.issues.filter(i => i.status === 'open');
    // The Property card answers two things: is the house secure (the Guardian sweep's
    // verdict) and is anything wrong (open issues). Concerns stay off Home (owner, 2026-11-14).
    const guard = home.guardian.data;
    const guardOpen = guard?.incidents.filter(i => i.state === 'open' || i.state === 'notified' || i.state === 'acknowledged') || [];
    const seriousIssues = openIssues.some(i => i.severity === 'high' || i.severity === 'emergency');
    const issuesWord = openIssues.length ? `${openIssues.length} issue${openIssues.length === 1 ? '' : 's'}` : 'no issues';
    const incidentText = (i: (typeof guardOpen)[number]) => `${i.subjectName} ${i.condition === 'open' ? 'appears open' : i.condition === 'up' ? 'appears up' : i.condition === 'offline' ? '— camera not responding' : "couldn't be verified"}`;
    const readinessTone: Tone = readiness?.level === 'warning' ? 'alert' : readiness?.level === 'rest' ? 'warn' : readiness ? 'good' : 'idle';
    const loadingWord = '…';

    // --- Hero -------------------------------------------------------------
    const nodes: HeroNode[] = [
      { id: 'health', label: 'Health', icon: 'Health', onOpen: go('Health'), tone: whoopDown ? 'idle' : readinessTone,
        status: fitbitWorn ? fitbitSleep[0] ? `Slept ${hoursMinutes(fitbitSleep[0].hours_asleep)}` : ready(summary?.fitbit) ? 'No sleep yet' : statusText[summary!.fitbit!.status]
          : whoopDown ? 'Connect a wearable' : recovery?.recovery_score != null ? `${readiness ? `${readiness.label} · ` : ''}${recovery.recovery_score}%` : data.summary.loading ? loadingWord : 'No score yet' },
      { id: 'family', label: 'Family', icon: 'Family', onOpen: go('Family'),
        tone: sickFamily.length ? 'alert' : roster[0]?.signal.kind === 'birthday' ? 'warn' : roster.length ? 'good' : 'idle',
        status: sickFamily.length ? `${sickFamily.length} unwell` : roster[0]?.signal.kind === 'birthday' ? `${roster[0].name} · ${roster[0].signal.label}` : roster.length ? `${roster.length} in your corner` : data.facts.loading ? loadingWord : 'Tell her' },
      { id: 'work', label: 'Work', icon: 'Work', onOpen: go('Work'),
        tone: !ready(summary?.jira) ? 'idle' : issues.length ? 'warn' : 'good',
        status: ready(summary?.jira) ? `${issues.length} open` : summary ? statusText[summary.jira.status] : loadingWord },
      { id: 'property', label: 'Property', icon: 'Home', onOpen: go('Property'),
        tone: seriousIssues || guard?.status === 'attention' ? 'alert' : openIssues.length || guard?.status === 'unverified' ? 'warn' : guard?.status === 'secure' ? 'good' : 'idle',
        status: propertyIssues.loading || home.guardian.loading ? loadingWord : propertyIssues.error ? 'Unavailable'
          : guard ? `${GUARDIAN_STATUS[guard.status].label} · ${issuesWord}` : openIssues.length ? issuesWord : 'No open issues' },
      { id: 'community', label: 'Community', icon: 'Community', onOpen: go('Community'),
        tone: nearbyWeather.length ? 'alert' : nearbyCalls.length ? 'warn' : 'good',
        status: nearbyWeather.length ? nearbyWeather[0].event : nearbyCalls.length ? `${nearbyCalls.length} call${nearbyCalls.length === 1 ? '' : 's'} nearby`
          : communityCal.length ? `${communityCal.length} coming up` : data.nearby.loading ? loadingWord : 'Quiet' },
    ];
    const blurb = 'Here’s what matters and what’s next.';

    // --- Stat strip -------------------------------------------------------
    const program = home.plan.data?.program;
    const activeProgram = program && !program.ended && !program.before_start ? program : null;
    const session = activeProgram?.sessions.find(s => s.date === localDay());
    const restDay = !session || session.kind === 'rest';
    const sky = home.weather.data?.weather;
    const temps = (sky?.hours || []).map(h => h.temperatureF).filter((t): t is number => t !== null);
    // The next three days after today from the 7-day outlook, for the Weather tile.
    const nextDays = (home.outlook.data?.outlook?.days || []).filter(d => d.date > localDay() && (d.highF != null || d.lowF != null)).slice(0, 3);

    const dayWord = (event: CalendarEvent) => {
      const day = eventDay(event, timeZone);
      const tomorrow = zonedDay(new Date(Date.now() + 86400000), timeZone);
      return day === today ? 'Today' : day === tomorrow ? 'Tomorrow' : dateLabel(`${day}T12:00:00Z`, { timeZone: 'UTC', weekday: 'short' });
    };
    // A week of recovery for the Recovery & sleep tile's chart (in its aside, like Nutrition's rings).
    const recoveryWeek = ready(summary?.recovery) ? week(scoredDays, r => r.recovery_score).map(d => d.value) : [];
    // Each tile on its own, so a mode can pick the ones that serve it.
    const rightNowTile = !working && <RightNowCard data={data.rightNow.data} loading={data.rightNow.loading} error={data.rightNow.error} onAsk={onAsk} onManage={() => setPlansOpen(true)} />;
    // Recovery and last night's sleep share one tile: both come from WHOOP and both open Health.
    // A Fitbit has no recovery score, so its wearer gets sleep and steps instead.
    const recoveryTile = fitbitWorn ? <HomeStat icon="StatSleep" className="dh-stat-recovery" label="Sleep & steps" onClick={go('Health')} tone="idle"
        value={fitbitSleep[0] ? hoursMinutes(fitbitSleep[0].hours_asleep) : '—'}
        note={!ready(summary?.fitbit) ? statusText[summary!.fitbit!.status] : fitbitSleep[0] ? 'asleep' : 'No sleep recorded'}
        detail={ready(summary?.fitbit) ? fitbitToday?.steps != null ? `${fitbitToday.steps.toLocaleString()} steps so far today` : 'No steps synced today' : undefined}
        freshness={fitbitSleep[0] && fitbitSleep[0].date < localDay() ? `Last night recorded ${dateLabel(`${fitbitSleep[0].date}T12:00:00Z`, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })}` : undefined}
        aside={week(fitbitSleep, n => n.hours_asleep).filter(d => d.value != null).length >= 2 ? <Spark tone="green" values={week(fitbitSleep, n => n.hours_asleep).map(d => d.value)} label="Hours asleep over the last seven calendar days" /> : undefined} />
        : <HomeStat icon="StatRecovery" className="dh-stat-recovery" label="Recovery & sleep" onClick={go('Health')} tone={whoopDown ? 'idle' : readinessTone}
        detail={<><DashboardIcon name="StatSleep" bare />{!ready(summary?.sleep) ? (summary ? statusText[summary.sleep.status] : 'Loading…')
          : sleep ? `Slept ${hoursMinutes(sleep.hours_asleep)}${sleep.sleep_performance_percent != null ? ` · ${sleep.sleep_performance_percent}% of need` : ''}` : 'No sleep recorded'}</>}
        value={recovery?.recovery_score != null && !whoopDown ? `${recovery.recovery_score}%` : '—'}
        chip={readiness && !whoopDown ? <span className={`readiness readiness-${readiness.level}`}>{readiness.label}</span> : undefined}
        note={!ready(summary?.recovery) ? (summary ? statusText[summary.recovery.status] : 'Loading…') : recoveryDelta ? `${recoveryDelta.delta > 0 ? '+' : ''}${recoveryDelta.delta} points vs ${recoveryDelta.previous.date}` : readiness?.headline || 'No scored result'}
        freshness={ready(summary?.recovery) && recovery && recovery.date < localDay() ? `Last reading ${recovery.date === localDay(new Date(Date.now() - 86_400_000)) ? 'yesterday' : dateLabel(`${recovery.date}T12:00:00Z`, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' })}` : undefined}
        aside={recoveryWeek.filter(v => v != null).length >= 2 ? <Spark tone="green" values={recoveryWeek} label="Recovery over the last seven calendar days" /> : undefined} />;
    const nutritionTile = <>
      <NutritionStat food={home.plan.data?.nutrition ?? null} targets={home.plan.data?.targets ?? null} macros={MACROS} loading={home.plan.loading} onClick={() => setFoodOpen(true)} />
      {foodOpen && <TodayFoodLog food={home.plan.data?.nutrition ?? null} targets={home.plan.data?.targets ?? null} onClose={() => setFoodOpen(false)} onChanged={home.setNutrition} />}
    </>;
    const eventTile = <HomeStat icon="StatCalendar" className="dh-stat-event" label={lead ? `Next event · ${lead.ongoing ? 'on now' : dayWord(lead.event)}` : 'Next event'} onClick={go('Calendar')} tone={lead?.ongoing ? 'warn' : 'idle'}
        value={lead ? eventTime(lead.event, timeZone) : ready(summary?.calendar) ? 'Clear' : '—'}
        note={lead ? lead.event.title : ready(summary?.calendar) ? 'Nothing timed coming up' : summary ? statusText[summary.calendar.status] : 'Loading…'}
        detail={lead ? (lead.ongoing ? 'On now' : `in ${untilLabel(lead.ms)}`) : undefined} freshness={staleChecked('calendar')}
        aside={lead ? <span className="dh-event-kind" title={eventKind(lead.event).label}><DashboardIcon name={eventKind(lead.event).icon} /></span> : undefined} />;
    // Open tasks is Google Tasks plus open Jira issues (owner, 2026-11-17): the same list as the Tasks card, which it scrolls to.
    const tasksTile = <HomeStat icon="Tasks" className="dh-stat-tasks" label="Open tasks" onClick={showTasks} tone={overdueTasks ? 'warn' : 'idle'}
        value={tasksReadable ? `${openTaskCount}` : '—'}
        note={!tasksReadable ? (summary?.tasks ? statusText[summary.tasks.status] : summary ? 'Google Tasks and Jira aren’t connected' : 'Loading…')
          : [overdueTasks && `${overdueTasks} overdue`, dueTodayTasks && `${dueTodayTasks} due today`].filter(Boolean).join(' · ') || (openTaskCount ? 'Nothing overdue' : 'All done')}
        detail={tasksReadable && jiraOpen.length && ready(summary?.tasks) ? `${googleOpenCount} Google Tasks · ${jiraOpen.length} Jira` : undefined}
        freshness={staleChecked('tasks') || staleChecked('jira')}
        aside={tasksReadable && openTasks.length + jiraOpen.length ? <ShareBar label={`${overdueTasks} overdue · ${dueTodayTasks} due today · ${openTasks.length + jiraOpen.length - overdueTasks - dueTodayTasks} later or undated`}
          parts={[{ value: overdueTasks, color: '#ff8267' }, { value: dueTodayTasks, color: '#e8c35c' }, { value: openTasks.length + jiraOpen.length - overdueTasks - dueTodayTasks, color: '#2f5468' }]} /> : undefined} />;
    const weatherTile = <HomeStat icon="Weather" className="dh-stat-weather" label={sky?.town || 'Weather'} onClick={go('Community')}
        value={sky?.now.temperatureF != null ? `${Math.round(sky.now.temperatureF)}°` : '—'}
        note={sky ? `${sky.now.shortForecast || ''}${temps.length ? ` · H ${Math.round(Math.max(...temps))}° L ${Math.round(Math.min(...temps))}°` : ''}`
          : home.weather.loading ? 'Loading…' : home.weather.data?.status === 'no_place' ? 'Add a home place' : 'Unavailable'} freshness={sky ? staleFor(sky.checkedAt, 120, 'Forecast checked') : undefined}
        aside={nextDays.length ? nextDays.map(d => {
          const icon = skyIcon({ shortForecast: d.shortForecast, isDaytime: true });
          return <span key={d.date} className="dh-forecast-day" title={[new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' }), d.shortForecast, `High ${degrees(d.highF)} · Low ${degrees(d.lowF)}`].filter(Boolean).join(' · ')}>
            <small>{new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</small>
            <Icon name={icon} className={`cmp-sky-${icon}`} />
            <span><b>{degrees(d.highF)}</b><i> / {degrees(d.lowF)}</i></span>
          </span>;
        }) : undefined} />;
    const statStrip = <div className="dh-stats">
      {rightNowTile}{recoveryTile}{nutritionTile}{eventTile}{tasksTile}{weatherTile}
    </div>;

    // --- Your Day and Tasks (owner mockup, 2026-11-17) ------------------------
    // The Tasks card is Google Tasks and your open Jira issues together (owner, 2026-11-17).
    const tasksDue = tasksReadable ? overdueTasks + dueTodayTasks : null;
    const schedule = <YourDayCard events={events} today={today} dayOf={e => eventDay(e, timeZone)} timeZone={timeZone} now={now}
      sourceNote={ready(summary?.calendar) ? undefined : <SourceNote source={summary?.calendar} name="Google Calendar" fix={fixFor('calendar')} />}
      caption={ready(summary?.calendar) ? `Google Calendar · ${checked('calendar')}` : undefined}
      tasksDue={tasksDue} weather={temps.length ? { high: Math.round(Math.max(...temps)), low: Math.round(Math.min(...temps)) } : null}
      onCalendar={go('Calendar')} onTasks={showTasks} onWeather={go('Community')}
      onRemind={e => onAsk(`Remind me 15 minutes before "${e.title}" (${dateLabel(e.start, { timeZone, weekday: 'short' })} at ${eventTime(e, timeZone)}).`)} />;
    const tasksCard = <TasksPanel tasks={ready(summary?.tasks) ? openTasks : []} total={ready(summary?.tasks) ? summary!.tasks!.data!.total : 0} jira={jiraOpen}
      today={taskToday} googleReady={ready(summary?.tasks)} all={homeMode === 'tasks'} limit={homeMode === 'tasks' ? 30 : undefined}
      notes={<>
        {!ready(summary?.tasks) && <SourceNote source={summary?.tasks} name="Google Tasks" fix={fixFor('tasks')} />}
        {ready(summary?.tasks) && (summary!.tasks!.data!.unreadableLists || []).length > 0 && <p className="source-note">Couldn’t read {summary!.tasks!.data!.unreadableLists!.join(', ')}</p>}
        {summary?.jira && !ready(summary.jira) && summary.jira.status !== 'not_connected' && <SourceNote source={summary.jira} name="Jira" fix={fixFor('jira')} />}
        {ready(summary?.jira) && summary!.jira.data?.partial && <p className="source-note">Some Jira sites couldn’t be included.</p>}
      </>} />;

    // --- Work ---------------------------------------------------------------
    const actionableIssues = issues.filter(i => isInProgress(i) || isReadyToStart(i));
    // Work and Projects (owner mockup, 2026-11-17): the sprint, then the Red team's epics by due date.
    const work = <WorkCard sprint={workSprint.data} sprintLoading={!workSprint.data && !workSprint.error} today={taskToday}
      issues={ready(summary?.jira) ? [...actionableIssues].sort((x, y) => Number(isInProgress(y)) - Number(isInProgress(x))) : []}
      jiraNote={!ready(summary?.jira) ? <SourceNote source={summary?.jira} name="Jira" fix={fixFor('jira')} /> : undefined}
      onOpen={go('Work')}
      onOpenSprint={() => workSprint.data && navigate(`${dashboardPath('Work')}/${encodeURIComponent(workSprint.data.workplace.uuid)}`)} />;
    const projects = <ProjectsCard projects={dashProjects} loading={proj.loading} error={!!proj.error} onOpen={go('Projects')}
      onOpenProject={openProject} onNew={() => newProject()} onRetry={proj.reload} />;

    // --- Health -------------------------------------------------------------
    const run = <T,>(rows: T[], pick: (row: T) => number | null | undefined) => rows.slice(0, 14).reverse().map(r => pick(r) ?? null);
    const whoopUnlinked = (['recovery', 'sleep', 'strain'] as const).every(key => summary?.[key]?.status === 'not_connected');
    // Health & Performance and Family (owner mockup, 2026-11-17).
    const shortDay = (d: string) => dateLabel(`${d.slice(0, 10)}T12:00:00Z`, { timeZone: 'UTC' });
    const fitbitHeart = (fitbit?.days || []).filter(d => d.resting_heart_rate != null);
    const fitbitHrv = (fitbit?.days || []).filter(d => d.hrv_ms != null);
    const heartTiles: HealthTile[] = [
      ...(!whoopUnlinked ? [
        { key: 'rhr' as const, label: 'Resting HR', value: recovery?.resting_heart_rate != null ? `${Math.round(recovery.resting_heart_rate)}` : null, unit: 'bpm', trend: rhrTrend, better: 'lower' as const, decimals: 0, deltaUnit: 'bpm', bars: run(scoredDays, r => r.resting_heart_rate) },
        { key: 'hrv' as const, label: 'HRV', value: recovery?.hrv_ms != null ? `${Math.round(recovery.hrv_ms)}` : null, unit: 'ms', trend: hrvTrend, better: 'higher' as const, decimals: 0, deltaUnit: 'ms', bars: run(scoredDays, r => r.hrv_ms) },
        { key: 'sleep' as const, label: 'Sleep', value: sleep ? hoursMinutes(sleep.hours_asleep) : null, unit: '', trend: sleepTrend, better: 'higher' as const, decimals: 1, deltaUnit: 'h', bars: run(sleepDays, d => d.hours_asleep) },
      ] : fitbit ? [
        { key: 'rhr' as const, label: 'Resting HR', value: fitbitHeart[0] ? `${fitbitHeart[0].resting_heart_rate}` : null, unit: 'bpm', trend: trendOf(fitbitHeart, d => d.resting_heart_rate, 1), better: 'lower' as const, decimals: 0, deltaUnit: 'bpm', bars: run(fitbitHeart, d => d.resting_heart_rate) },
        { key: 'hrv' as const, label: 'HRV', value: fitbitHrv[0] ? `${Math.round(fitbitHrv[0].hrv_ms!)}` : null, unit: 'ms', trend: trendOf(fitbitHrv, d => d.hrv_ms, 2), better: 'higher' as const, decimals: 0, deltaUnit: 'ms', bars: run(fitbitHrv, d => d.hrv_ms) },
        { key: 'sleep' as const, label: 'Sleep', value: fitbitSleep[0] ? hoursMinutes(fitbitSleep[0].hours_asleep) : null, unit: '', trend: trendOf(fitbitSleep, n => n.hours_asleep, .25), better: 'higher' as const, decimals: 1, deltaUnit: 'h', bars: run(fitbitSleep, n => n.hours_asleep) },
      ] : []),
      ...(weighIn ? [{ key: 'weight' as const, label: 'Weight', value: lbOf(weighIn.weight_kg).toFixed(1), unit: 'lb', trend: weightTrend, better: 'flat' as const, decimals: 1, deltaUnit: 'lb', bars: run(weighDays, w => lbOf(w.weight_kg)) }] : []),
    ];
    const health = <HealthCard unlinked={whoopUnlinked} notes={whoopNotes()} score={recovery?.recovery_score ?? null}
      date={recovery ? shortDay(recovery.date) : null} readiness={readiness}
      change={recoveryDelta ? { delta: recoveryDelta.delta, previous: shortDay(recoveryDelta.previous.date) } : null}
      recoveryBars={run(scoredDays, r => r.recovery_score)} sleepPercent={sleep?.sleep_performance_percent ?? null}
      hrv={hrvTrend} rhr={rhrTrend} tiles={heartTiles} onOpen={go('Health')} />;
    const familyCard = <FamilyCard roster={roster} limit={FAMILY_CARD_ROWS} loading={data.facts.loading} error={!!data.facts.error} groceries={outOf}
      resolving={healthResolving} notice={healthError || undefined} onOpen={go('Family')} onAsk={onAsk} onRetry={retryData}
      onRow={r => r.signal.healthUuid ? void resolveHealthStatus(r.signal.healthUuid) : onAsk(r.signal.ask)} />;

    // --- Property (owner mockup, 2026-11-17) -------------------------------------
    const quietCameras = (guard?.cameras || []).filter(c => c.watched && (!c.lastSeenAt || now - Date.parse(c.lastSeenAt) > 86_400_000)).length;
    const security: SecuritySummary | null = !guard ? null : {
      tone: guardOpen.length ? (guardOpen.some(i => i.severity === 'urgent') ? 'alert' : 'warn') : guard.status === 'secure' ? 'good' : guard.status === 'unverified' || guard.status === 'attention' ? 'warn' : 'idle',
      label: GUARDIAN_STATUS[guard.status].label,
      note: guardOpen.length ? `Security · since ${reportedWhen(guardOpen[0].firstDetectedAt)}` : guard.lastSweep?.finishedAt ? `Last checked ${reportedWhen(guard.lastSweep.finishedAt)}` : GUARDIAN_STATUS[guard.status].note,
      incidents: guardOpen.map(incidentText).map(t => t.charAt(0).toUpperCase() + t.slice(1)),
      cameras: { watched: (guard.cameras || []).filter(c => c.watched).length, quiet: quietCameras },
      checked: guard.lastSweep?.results.length ?? 0,
    };
    const houseProjects = homeOpen.filter(p => p.kind !== 'program');
    const soon = zonedDay(new Date(now + 7 * 86_400_000), timeZone);
    const dueBy = (p: (typeof homeOpen)[number]) => p.hardDeadline || p.endsOn;
    const dueSoon = houseProjects.filter(p => { const d = dueBy(p); return !!d && d <= soon; });
    const overdue = dueSoon.some(p => dueBy(p)! < today);
    const sweepTrouble = (guard?.health.failed || 0) + (guard?.health.missed || 0);
    const propertyTiles: PropertyTile[] = [
      { key: 'issues', label: 'Issues', value: `${openIssues.length} open`, tone: seriousIssues ? 'alert' : openIssues.length ? 'warn' : 'good', onClick: () => setPropertyTab('property-issues') },
      { key: 'due', label: 'Due this week', value: `${dueSoon.length} due`, tone: overdue ? 'alert' : dueSoon.length ? 'warn' : 'plain', onClick: () => setPropertyTab('property-projects') },
      { key: 'outdoor', label: 'Yard & outdoor', value: `${houseProjects.filter(p => p.indoor === false).length} active`, tone: 'plain', onClick: () => setPropertyTab('property-projects') },
      { key: 'systems', label: 'Systems', value: !guard ? '—' : sweepTrouble || quietCameras ? [sweepTrouble && `${sweepTrouble} sweep${sweepTrouble === 1 ? '' : 's'} missed`, quietCameras && `${quietCameras} camera${quietCameras === 1 ? '' : 's'} quiet`].filter(Boolean).join(' · ') : 'All good', tone: !guard ? 'plain' : sweepTrouble || quietCameras ? 'warn' : 'good', onClick: () => setPropertyTab('property-security') },
    ];
    const propertyCard = <PropertyCard name={property.property?.name || null} banner={property.property?.headerImage || null}
      security={security} securityLoading={home.guardian.loading} lead={houseProjects[0] || null} openCount={houseProjects.length} tiles={propertyTiles}
      notice={propertyIssues.error ? <EmptyCta text="Issues couldn’t load." action="Retry" onClick={propertyIssues.retry} /> : proj.error ? <EmptyCta text="Property projects couldn’t load." action="Retry" onClick={proj.reload} /> : undefined}
      onOpen={go('Property')} onSecurity={() => setPropertyTab('property-security')} onProjects={() => setPropertyTab('property-projects')} onProject={openProject} />;

    // Alerts are never a mode's to hide: these sit at the top of every one.
    const alerts = <>
      {data.summary.error && <p className="dashboard-notice" role="status">Connected data is unavailable. {data.summary.error}</p>}
      <EmergencyBanner onAsk={onAsk} onPlaces={onPlaces} inline />
      <HouseWatchHome onSecurity={() => setPropertyTab('property-security')} />
      {vehicleDeadline}
    </>;
    const workBanner = <WorkBanner events={events} workingLocations={summary?.calendar.data?.workingLocations} timeZone={timeZone} now={now} jira={summary?.jira.status === 'ready' ? summary.jira.data : null} onOpen={go('Calendar')} onOpenWork={go('Work')} />;

    if (homeMode !== 'optimized') {
      const row = (...kids: ReactNode[]) => <div className="dh-row dt-row dt-row-fit">{kids.map((k, i) => <Fragment key={i}>{k}</Fragment>)}</div>;
      const groceryCard = <GroceryCard onProvisions={go('FamilyProvisions')} note={!summary || ready(summary.groceries) ? null : groceriesUnavailable()} />;
      const body: Record<Exclude<HomeMode, 'optimized'>, { tiles: ReactNode; rows: ReactNode }> = {
        work: { tiles: <>{eventTile}{tasksTile}</>, rows: <>{row(work, schedule)}{row(tasksCard, cards.mail)}</> },
        tasks: { tiles: <>{tasksTile}{eventTile}</>, rows: <>{row(tasksCard, schedule)}{row(projects)}</> },
        fitness: { tiles: <>{recoveryTile}{nutritionTile}{weatherTile}</>, rows: <>
          <ProgramWeek program={home.plan.data?.program ?? null} loading={home.plan.loading} onEdit={go('Health')} onMarked={home.setProgram} onAsk={onAsk} onViewAll={go('Workouts')} />
          {row(health, <BloodPressureCard onHistory={go('BloodPressure')} />)}
        </> },
        nutrition: { tiles: null, rows: row(
          <section className="hp-panel">{home.plan.data ? <TodayFoodLog inline food={home.plan.data.nutrition} targets={home.plan.data.targets} onClose={() => {}} onChanged={home.setNutrition} />
            : <p className="hp-empty">{home.plan.loading ? 'Loading today’s food…' : 'Today’s food couldn’t load.'}</p>}</section>, groceryCard) },
        family: { tiles: <>{eventTile}{weatherTile}</>, rows: <>{row(familyCard, schedule)}{row(groceryCard)}</> },
        house: { tiles: <>{weatherTile}</>, rows: <>{row(propertyCard)}<ReadinessPanel store={readinessBoard} /></> },
      };
      const { tiles, rows } = body[homeMode];
      return <>
        <div className={`dh-mode hp dh-mode-${homeMode}`}>
          <HomeModeHead mode={homeMode} />
          {alerts}
          {homeMode === 'work' && workBanner}
          {tiles && <div className="dh-stats">{tiles}</div>}
          {rows}
        </div>
      </>;
    }

    return <>
      <HomeHero greeting={greeting} firstName={firstName} blurb={blurb} nodes={nodes} />
      {alerts}
      {workBanner}
      {listCards('top')}
      <HomeChanges updates={updates} now={now} onOpen={area => onNavigate?.(area)} compact />
      {statStrip}
      <ReadinessStrip store={readinessBoard} />

      {/* Tasks beside the day it is planned against (owner, 2026-11-13). */}
      {/* Your Day and Tasks get a row of their own so each has the width its summary needs. */}
      <div className="dh-row dt-row dt-row-fit">{schedule}{tasksCard}</div>
      <div className="dh-row dt-row dt-row-fit">{work}{projects}</div>
      {/* Health, then Family: the owner's order for the areas of a life. */}
      <div className="dh-row dt-row dt-row-fit">{health}{familyCard}</div>
      <div className="dh-row dt-row dt-row-fit">{propertyCard}</div>
      {listCards('after')}
    </>;
  }
  /** Collection cards for one Home position, two to a row like the rest of Home. */
  function listCards(where: 'top' | 'after') {
    const shown = lists.collections.filter(c => c.home === where);
    if (!shown.length) return null;
    const cardsHere = shown.map(c => <CollectionCard key={c.uuid} collection={c} onAsk={onAsk} onChanged={() => void lists.reload()}
      onOpenPerson={key => navigate(personPath(key))} />);
    const rows: ReactNode[] = [];
    for (let i = 0; i < cardsHere.length; i += 2) rows.push(<div key={i} className="dh-row dt-row dt-row-fit">{cardsHere.slice(i, i + 2)}</div>);
    return <>{rows}</>;
  }

  // The briefing is what Home and the drawer show; every other nav entry has
  // a page of its own.
  if (!compact && section !== 'Dashboard') {
    if (projectPageUuid && (section === 'Property' || section === 'Projects')) return ProjectPage(projectPageUuid);
    if (section === 'Today') return TodayPage();
    if (section === 'Calendar') return CalendarPage();
    if (section === 'Health') return HealthPage();
    if (section === 'Workouts') return WorkoutsPage();
    if (section === 'Nutrition') return NutritionSectionPage();
    if (section === 'Symptoms') return SymptomsSectionPage();
    if (section === 'BloodPressure') return BloodPressureSectionPage();
    if (section === 'Labs') return LabsSectionPage();
    if (section === 'Prevention') return PreventionSectionPage();
    if (section === 'Family') return healthWatchUuid ? HealthWatchDetailPage(healthWatchUuid) : personKey ? PersonDetailPage(personKey) : FamilyPage();
    if (section === 'FamilyProvisions') return FamilyProvisionsPage();
    if (section === 'FamilyFinance') return FamilyFinancePage();
    if (section === 'FamilyTrading') return FamilyTradingPage();
    if (section === 'Community') return CommunityPage();
    if (section === 'CommunityPlaces') return CommunityPlacesPage();
    if (section === 'Mail') return MailPage();
    if (section === 'Work') return workspacePageUuid ? WorkspaceDashboardPage(workspacePageUuid) : WorkPage();
    if (section === 'Research') return ResearchSectionPage();
    if (section === 'Guardians') return GuardiansSectionPage();
    if (section === 'Projects') return ProjectsPage();
    if (section === 'Property') return HomePage();
    if (section === 'News') return NewsPage();
    if (section === 'Finance') return <FinancePage ctx={ctx} tabs={systemTabs('Finance')} />;
    if (section === 'Models') return <ModelsPage ctx={ctx} tabs={systemTabs('Models')} />;
    if (section === 'Installations') return <InstallationsPage ctx={ctx} tabs={systemTabs('Installations')} />;
    if (section === 'System') return SystemPage();
  }

  if (!compact) return <main className="dashboard-content dashboard-home">
    <div className="dashboard-toolbar"><time dateTime={new Date().toISOString()}>{new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</time><button onClick={() => onAsk('')} className="ask-athena">ϟ <span>Ask Athena…</span> ↗</button><HomeModeMenu mode={homeMode} onChange={setHomeMode} /></div>
    {homeBriefing()}
    <section className="dashboard-bottom"><div><span className="dashboard-eyebrow">A MOMENT WITH ATHENA</span><h2>Whatever’s on your mind,<br />you don’t have to carry it alone.</h2><button className="dashboard-chat-cta" onClick={() => onAsk('')}>Let’s talk <span>↗</span></button></div><div className="dashboard-utilities"><button onClick={() => onPanel('memory')}>Explore memories <span>↗</span></button><button onClick={() => onPanel('photo')}>Share a moment <span>↗</span></button><button onClick={() => onPanel('integrations')}>Connected apps <span>↗</span></button><button onClick={() => setSourcesOpen(true)}>News sources <span>↗</span></button><button onClick={() => setPlansOpen(true)}>Places <span>↗</span></button></div></section>
    <footer className="dashboard-footer"><span><i /> YOUR SPACE. YOUR PACE.</span><span>LIVE · UPDATES ARRIVE ON THEIR OWN</span></footer>
    {sourcesOpen && <NewsSourcesPanel onClose={() => setSourcesOpen(false)} onSaved={() => void data.refresh()} />}
    {plansOpen && <PlansPanel onClose={() => setPlansOpen(false)} onSaved={() => void data.refresh()} />}
    {drawers}
    {selectedEmail && <EmailPanel uuid={selectedEmail} onClose={() => setSelectedEmail(null)} onChanged={() => { setMailRefresh(n => n + 1); void data.refresh(); }} />}
  </main>;

  // The compact drawer keeps the folded cards: one headline each, in the fixed order.
  return <main className={`dashboard-content ${compact ? 'dashboard-compact' : ''}`}>
    <div className="dashboard-toolbar"><time dateTime={new Date().toISOString()}>{new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</time><button onClick={() => onAsk('')} className="ask-athena">ϟ <span>Ask Athena…</span> ↗</button></div>
    <PageHeader eyebrow="YOUR DAILY BRIEFING" title={`${greeting}, ${firstName}`} blurb="Here’s what’s on your radar today." />
    {data.summary.error && <p className="dashboard-notice" role="status">Connected data is unavailable. {data.summary.error}</p>}
    {/* The emergency near home first, then the one thing on this page that
        answers a question rather than reporting a source — both above the
        cards because they are what people actually arrive with. The console
        leaves the banner out of its own header on this page so it shows once;
        the compact drawer skips it, the console's banner is already above it. */}
    {!compact && <EmergencyBanner onAsk={onAsk} onPlaces={onPlaces} inline />}
    {vehicleDeadline}
    <WorkBanner events={events} workingLocations={summary?.calendar.data?.workingLocations} timeZone={timeZone} now={now} jira={summary?.jira.status === 'ready' ? summary.jira.data : null} onOpen={go('Calendar')} onOpenWork={go('Work')} />
    {/* While the work banner is up it already answers "what now" — the next
        meeting, the ticket in progress — so Right Now stays out of its way. */}
    {!working && <RightNowCard
      data={data.rightNow.data} loading={data.rightNow.loading} error={data.rightNow.error}
      onAsk={onAsk} onManage={() => setPlansOpen(true)}
    />}
    <div className="dashboard-grid">{ranked.slice(0, PRIMARY_SLOTS).map(entry => cards[entry.id])}</div>
    <div className="dashboard-secondary">{ranked.slice(PRIMARY_SLOTS).map(entry => cards[entry.id])}</div>
    <section className="dashboard-bottom"><div><span className="dashboard-eyebrow">A MOMENT WITH ATHENA</span><h2>Whatever’s on your mind,<br />you don’t have to carry it alone.</h2><button className="dashboard-chat-cta" onClick={() => onAsk('')}>Let’s talk <span>↗</span></button></div><div className="dashboard-utilities"><button onClick={() => onPanel('memory')}>Explore memories <span>↗</span></button><button onClick={() => onPanel('photo')}>Share a moment <span>↗</span></button><button onClick={() => onPanel('integrations')}>Connected apps <span>↗</span></button><button onClick={() => setSourcesOpen(true)}>News sources <span>↗</span></button><button onClick={() => setPlansOpen(true)}>Places <span>↗</span></button></div></section>
    <footer className="dashboard-footer"><span><i /> YOUR SPACE. YOUR PACE.</span><span>LIVE · UPDATES ARRIVE ON THEIR OWN</span></footer>
    {compact && <button className="dashboard-chat-cta" onClick={onExpand}>Open full dashboard ↗</button>}
    {sourcesOpen && <NewsSourcesPanel onClose={() => setSourcesOpen(false)} onSaved={() => void data.refresh()} />}
    {plansOpen && <PlansPanel onClose={() => setPlansOpen(false)} onSaved={() => void data.refresh()} />}
    {drawers}
    {selectedEmail && <EmailPanel uuid={selectedEmail} onClose={() => setSelectedEmail(null)} onChanged={() => { setMailRefresh(n => n + 1); void data.refresh(); }} />}
  </main>;
}
