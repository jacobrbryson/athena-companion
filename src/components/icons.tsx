import type { ReactNode } from 'react';

/**
 * Every icon in the app, in one place.
 *
 * Two kinds, one look. Most come from the supplied sprite sheet, whose
 * artwork already includes a bordered, tinted, glowing tile. The ones the
 * sheet has no window for are drawn here, and carry the same tile in CSS
 * (`svg.dashboard-icon-drawn` in dashboard.css) — so a drawn icon matches its
 * neighbours wherever it appears: the left nav, a card heading, the phone's
 * bottom bar. The tile belongs to the icon, not to the place it sits in; that
 * is what used to drift (Mail framed in the nav, bare on its card).
 *
 * Adding an icon: a sprite window below, or a drawn entry with its tone.
 */

// Explicit sprite windows preserve the borders on this irregular sheet. Today
// uses the supplied calendar tile so it has the same framed treatment as the
// other navigation links; the page itself remains distinct from Calendar.
const SPRITE: Record<string, number> = { Dashboard: 24, Today: 130, Calendar: 130, Health: 235, Family: 339, Work: 444, Projects: 551, News: 658, 'Quick Actions': 761, Search: 862, Chat: 970, More: 1075, Settings: 1183 };

/** Tile colours for drawn icons; see the `dashboard-icon-tone-*` rules. */
type Tone = 'blue' | 'violet';

const DRAWN: Record<string, { tone: Tone; art: ReactNode }> = {
  ProjectList: { tone: 'blue', art: <><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /><path d="M9 6h11M9 12h11M9 18h11" /></> },
  Completed: { tone: 'blue', art: <path d="m5 12 4.5 5L20 6" /> },
  PropertyProjects: { tone: 'blue', art: <><rect x="3" y="4" width="7" height="7" rx="1" /><rect x="14" y="4" width="7" height="7" rx="1" /><rect x="3" y="15" width="7" height="6" rx="1" /><path d="M14 16h7M14 20h7" /></> },
  Concerns: { tone: 'blue', art: <><path d="m12 3 10 18H2L12 3Z" /><path d="M12 9v5M12 17h.01" /></> },
  Issues: { tone: 'blue', art: <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3.6 17.4a1.9 1.9 0 0 0 2.7 2.7l5.7-5.7a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.3-.3-2.4 2.6-2.6Z" /> },
  Vehicles: { tone: 'blue', art: <><path d="M5 16H3.5v-3.5L6 8h12l2.5 4.5V16H19M5 12.5h14" /><circle cx="7.5" cy="16" r="1.8" /><circle cx="16.5" cy="16" r="1.8" /><path d="M9.3 16h5.4" /></> },
  Taxes: { tone: 'blue', art: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z" /><path d="m9 14 6-6M9.5 8.5h.01M14.5 13.5h.01" /></> },
  Utilities: { tone: 'blue', art: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z" /> },
  PropertyMap: { tone: 'blue', art: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.5" /></> },
  Seasonal: { tone: 'blue', art: <><path d="M20 3C10 3 4 7 4 13a7 7 0 0 0 7 7c6 0 9-7 9-17Z" /><path d="m3 21 12-12M8 16v-5M8 16h5" /></> },
  Notifications: { tone: 'blue', art: <><path d="M12 3.6a5.4 5.4 0 0 0-5.4 5.4c0 4.2-1.5 5.6-1.5 5.6h13.8s-1.5-1.4-1.5-5.6A5.4 5.4 0 0 0 12 3.6Z" /><path d="M10.4 18a1.8 1.8 0 0 0 3.2 0" /></> },
  Community: { tone: 'blue', art: <><path d="M3.6 11.4 12 4.8l8.4 6.6" /><path d="M5.8 9.8v9.4h12.4V9.8" /><circle cx="9.4" cy="13" r="1.5" /><circle cx="14.6" cy="13" r="1.5" /><path d="M7.2 19.2c0-1.9 1-3 2.2-3s2.2 1.1 2.2 3M12.4 19.2c0-1.9 1-3 2.2-3s2.2 1.1 2.2 3" /></> },
  // The house section (the briefing keeps the sprite's tile as Dashboard).
  Home: { tone: 'blue', art: <><path d="M3.6 11.2 12 4.6l8.4 6.6" /><path d="M5.8 9.6v9.6h12.4V9.6" /><path d="M10.2 19.2v-4.6h3.6v4.6" /><path d="M15.6 7.4V5.2h1.8v3.6" /></> },
  // Guardians: a shield with a star.
  Guardians: { tone: 'blue', art: <><path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6L12 3Z" /><path d="m12 8.2 1.2 2.5 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4L12 8.2Z" /></> },
  // Research: a flask.
  Research: { tone: 'blue', art: <><path d="M9.5 3.5h5M10.5 3.5v6L5 19a1.6 1.6 0 0 0 1.4 2.4h11.2A1.6 1.6 0 0 0 19 19l-5.5-9.5v-6" /><path d="M7.6 15h8.8" /></> },
  Mail: { tone: 'blue', art: <><rect x="3.6" y="6" width="16.8" height="12" rx="1.4" /><path d="m4.2 6.8 7.8 6 7.8-6" /></> },
  // The System page's tabs. Drawn so they sit in its tab strip like Property's;
  // the sprite's Calendar/Projects/News tiles stay in the nav and on cards.
  SystemOverview: { tone: 'blue', art: <><path d="M3.6 11.2 12 4.6l8.4 6.6" /><path d="M5.8 9.6v9.6h12.4V9.6" /><path d="M10.2 19.2v-4.6h3.6v4.6" /></> },
  SystemCalendar: { tone: 'blue', art: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8.5 3v4M15.5 3v4M10 15h4M12 13v4" /></> },
  SystemProjects: { tone: 'blue', art: <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="m8 12 3 3 5-6" /></> },
  SystemNews: { tone: 'blue', art: <><path d="M6 3.5h8.5L19 8v12.5H6Z" /><path d="M14 3.5V8h5M9 12h7M9 15.5h7M9 8.5h3" /></> },
  // Family → Provisions: a shopping cart.
  Provisions: { tone: 'blue', art: <><path d="M3 4h2.5l2.2 10.5h10.6L20.5 7.5H6.4" /><circle cx="9" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></> },
  // Provisions' metric tiles: the pantry (a storage box) and meal ideas (a chef's hat).
  Pantry: { tone: 'blue', art: <><rect x="3.5" y="7" width="17" height="13" rx="2" /><path d="M3.5 11h17M10 14.5h4M5 7l1.5-3h11L19 7" /></> },
  Chef: { tone: 'blue', art: <><path d="M7 14.5a4 4 0 0 1-.7-7.9A5 5 0 0 1 15.9 6a4 4 0 0 1 1.1 8.5V20H7v-5.5Z" /><path d="M7 17h10" /></> },
  // The Nutrition page's tabs (StatNutrition and Chef are its others).
  Favorites: { tone: 'blue', art: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z" /> },
  Targets: { tone: 'blue', art: <><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.3" /></> },
  Finance: { tone: 'blue', art: <path d="M5 20v-6M10 20V9M15 20v-4M20 20V5M3.5 20h17" /> },
  // System → Models: a chip with its pins.
  SystemModels: { tone: 'violet', art: <><rect x="7" y="7" width="10" height="10" rx="2" /><path d="M10 7V4M14 7V4M10 20v-3M14 20v-3M7 10H4M7 14H4M20 10h-3M20 14h-3" /><path className="icon-fill" d="M10.5 10.5h3v3h-3Z" /></> },
  SystemInstallations: { tone: 'blue', art: <><rect x="3.5" y="5" width="12" height="9" rx="1.5" /><path d="M7 18h5M9.5 14v4" /><rect x="15" y="10" width="5.5" height="9.5" rx="1.2" /></> },
  // The briefing's stat strip.
  Gym: { tone: 'blue', art: <path d="M3 12h18M6.5 7.5v9M4 9.5v5M17.5 7.5v9M20 9.5v5" /> },
  Weather: { tone: 'blue', art: <path d="M6.4 17.55h10.2a3.8 3.8 0 0 0 .5-7.6 5.5 5.5 0 0 0-10.6 1.4A3.1 3.1 0 0 0 6.4 17.55Z" /> },
  // Drawn so they centre in the stat circles like Tasks and Weather; the
  // sprite's Health/Calendar tiles stay in the nav and on cards.
  StatRecovery: { tone: 'blue', art: <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10ZM5.5 12.5h3l1.5-2.5 2.5 5 1.5-2.5h4.5" /> },
  StatSleep: { tone: 'blue', art: <><path d="M19.5 14.5A7.8 7.8 0 1 1 9.5 4.5a6.2 6.2 0 0 0 10 10Z" /><path d="M15 4h3l-3 3.5h3" /></> },
  StatCalendar: { tone: 'blue', art: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /><path d="M8 14h2M14 14h2M8 17h2" /></> },
  // A fork and knife, its box centred on 12 so it sits mid-circle.
  StatNutrition: { tone: 'blue', art: <><path d="M7.25 3v5M9.25 3v5M11.25 3v5M7.25 8a2 2 0 0 0 4 0M9.25 10v11" /><path d="M16.75 21V3c-1.8 1.2-2.8 3.6-2.8 6.6 0 1.9.9 3.2 2.8 3.4" /></> },
  StatNow: { tone: 'blue', art: <><circle cx="12" cy="12" r="8.4" /><path d="M12 7.5V12l3 2" /></> },
  // The Next event tile's kind of event: a meeting, a video call, somewhere to be, or a block of time.
  EventMeeting: { tone: 'violet', art: <><rect x="3.5" y="5" width="17" height="15" rx="2" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /><circle cx="9.5" cy="13.4" r="1.5" /><circle cx="14.5" cy="13.4" r="1.5" /><path d="M7 18.2c0-1.3 1.1-2.3 2.5-2.3s2.5 1 2.5 2.3M12 18.2c0-1.3 1.1-2.3 2.5-2.3s2.5 1 2.5 2.3" /></> },
  EventVideo: { tone: 'violet', art: <><rect x="3" y="7" width="12.5" height="10" rx="2" /><path d="m15.5 10.5 5.5-3v9l-5.5-3" /></> },
  EventPlace: { tone: 'violet', art: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.5" /></> },
  EventBlock: { tone: 'violet', art: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /><path d="M8 14h2M14 14h2M8 17h2" /></> },
  Tasks: { tone: 'blue', art: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8.5 12 2.5 2.5 4.5-5" /></> },
  Dreams: { tone: 'violet', art: <><path className="icon-fill" d="M15.6 4.4a7.6 7.6 0 1 0 4 10.6 6.2 6.2 0 0 1-4-10.6Z" /><path d="M18.4 4.2v2.4M17.2 5.4h2.4" /><path d="M20.6 9.4v1.2M20 10h1.2" /></> },
};

/**
 * `bare` drops the tile, for the one place an icon already sits inside a
 * bordered button of its own (the bell in the top bar).
 */
export function DashboardIcon({ name, bare = false }: { name: string; bare?: boolean }) {
  if (name === 'Property') name = 'Home';
  const drawn = DRAWN[name];
  if (drawn) {
    const cls = ['dashboard-icon', 'dashboard-icon-drawn', `dashboard-icon-tone-${drawn.tone}`, bare ? 'dashboard-icon-bare' : ''].filter(Boolean).join(' ');
    return <svg aria-hidden="true" className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">{drawn.art}</svg>;
  }
  return <span aria-hidden="true" className="dashboard-icon" style={{ backgroundPosition: `${-(SPRITE[name] ?? SPRITE.Dashboard) * .4}px -16px` }} />;
}
