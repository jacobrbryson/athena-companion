import { api } from './client';
import type { AthenaAction } from './companion';

/** The house's security stance, the safety check-in and heads-up alerts (core_api controllers/securityStance.js). */
export type StanceId = 'home' | 'elevated' | 'locked_up' | 'lock_down';
export type StanceOption = { id: StanceId; name: string; effects: string[]; allowed: boolean; why: string | null; needsSignIn: boolean };
export type StanceOverview = {
  stance: StanceId; setAt: string | null; setBy: string | null; reason: string | null; plannedEnd: string | null; owner: boolean; note: string;
  options: StanceOption[]; history: { from: StanceId; to: StanceId; reason: string | null; at: string; by: string | null }[];
};
export type CheckinStatus = 'safe' | 'help';
export type SafetyCheckin = { uuid: string; kind: string; openedAt: string; mine: CheckinStatus | null; people: { name: string; me: boolean; status: CheckinStatus | null; at: string | null }[] };
export type StanceOffer = { key: string; text: string; choices: { stance: StanceId; label: string }[] };
export type HouseHome = {
  stance: { id: StanceId; name: string; since: string | null; plannedEnd: string | null; note: string; canOpen: boolean } | null;
  offer: StanceOffer | null; checkin: SafetyCheckin | null;
};
export type HeadsUpSituation = {
  uuid: string; level: 'yellow' | 'orange'; text: string; reasons: string[]; links: { label: string; url: string }[]; unchecked: string[]; deadline: string | null;
  steps: { id: string; label: string; url: string }[]; gotIt: boolean; muted: boolean; feedback: string | null; openedAt: string; updatedAt: string;
};
/** notifications: false when this person's phone can't be reached; null when that couldn't be read. */
export type HeadsUpOverview = { enabled: boolean; notifications: boolean | null; situation: HeadsUpSituation | null; offer: { reasons: string[]; text: string } | null };

const STANCE = '/api/v1/projects/property/security/stance';
const HOME = '/api/v1/dashboard';
/** Nothing here changes anything by itself: a propose answers with the card to approve. */
export const houseWatchApi = {
  stance: () => api.get<StanceOverview>(STANCE),
  proposeStance: (stance: StanceId, until?: string) => api.post<{ action: AthenaAction }>(`${STANCE}/propose`, { stance, ...(until ? { until } : {}) }),
  stanceNotNow: (key: string) => api.post<void>(`${STANCE}/not-now`, { key }),
  home: () => api.get<HouseHome>(`${HOME}/security-stance`),
  reply: (uuid: string, status: CheckinStatus) => api.post<{ checkin: SafetyCheckin | null }>(`${HOME}/safety-checkins/${encodeURIComponent(uuid)}/reply`, { status }),
  headsUp: () => api.get<HeadsUpOverview>(`${HOME}/heads-up`),
  proposeHeadsUp: (on: boolean) => api.post<{ action: AthenaAction }>(`${HOME}/heads-up/propose`, { on }),
  headsUpNotNow: () => api.post<void>(`${HOME}/heads-up/not-now`),
  react: (uuid: string, reaction: 'got_it' | 'not_useful' | 'mute') => api.post<HeadsUpOverview>(`${HOME}/heads-up/${encodeURIComponent(uuid)}/react`, { reaction }),
};
