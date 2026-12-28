import { api } from './client';

export interface Installation {
  id: string;
  kind: 'phone' | 'car' | 'pc' | 'home' | 'server';
  name: string;
  mine: boolean;
  /** Whose it is, when it isn't yours. */
  person: string | null;
  version: string | null;
  versionStatus: 'current' | 'behind' | 'unknown';
  health: { status: 'ok' | 'attention' | 'quiet'; detail: string };
  /** Exact only for your own installs and Athena's own; the rest carry days. */
  lastCheckInAt: string | null;
  lastCheckInDays: number | null;
  /** A Windows PC of yours or your child's. */
  canUnlink?: boolean;
}

export interface Installations {
  owner: boolean;
  latestAndroid: { versionName: string; builtAt: string | null } | null;
  installs: Installation[];
  /** Sources the server couldn't read. */
  unavailable: string[];
  checkedAt: string;
}

/** A reply without a list is an error the page can show, not a crash. */
async function list() {
  const data = await api.get<Installations>('/api/v1/system/installations');
  if (!Array.isArray(data?.installs)) throw new Error('Installations are unavailable. Please retry.');
  return { ...data, unavailable: data.unavailable ?? [] };
}

export type WindowsRelease =
  | { available: false }
  | { available: true; versionName: string; size: number | null; builtAt: string | null; notes: string | null };

/** How long a download link works (core_api services/appRelease). Counted from when it
 * arrives: a device whose clock is wrong would see `expiresAt` as already past. */
export const LINK_LASTS_MS = 15 * 60_000;

export const installationsApi = {
  list,
  windows: () => api.get<WindowsRelease>('/api/v1/windows/release'),
  /** A 15-minute signed download link for the setup file. */
  windowsLink: () => api.post<{ url: string; expiresAt: string; versionName: string }>('/api/v1/windows/release/link', {}),
};
