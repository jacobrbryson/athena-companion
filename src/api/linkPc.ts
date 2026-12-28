import { api } from './client';

/**
 * A Windows PC asking to be linked (docs/architecture/athena-windows-sync.md, section 3).
 * It opens /link with its request in the address fragment, which browsers never send to a
 * server. The request is a fingerprint, not a secret: the PC keeps what it was made from.
 * Google sign-in leaves this page, so the request waits in this tab until it's back.
 */
export interface PcRequest { request: string; name: string; forChild: boolean; at: number }

const KEY = 'athena.link-pc';
const GOOD_FOR_MS = 10 * 60_000;

export function pendingPc(): PcRequest | null {
  const from = new URLSearchParams(window.location.hash.slice(1));
  const request = from.get('request') || '';
  try {
    if (window.location.pathname === '/link' && /^[0-9a-f]{64}$/.test(request)) {
      const fresh = { request, name: (from.get('name') || 'Windows PC').slice(0, 80), forChild: from.get('for') !== 'adult', at: Date.now() };
      sessionStorage.setItem(KEY, JSON.stringify(fresh));
      window.history.replaceState(null, '', '/link');
      return fresh;
    }
    const kept = JSON.parse(sessionStorage.getItem(KEY) || 'null') as PcRequest | null;
    return kept && Date.now() - kept.at < GOOD_FOR_MS ? kept : null;
  } catch { return null; }
}

export function forgetPc() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}

export const linkPcApi = {
  people: () => api.get<{ children: { uuid: string; name: string }[] }>('/api/v1/devices/link/people'),
  approve: (body: { request: string; code: string; name: string; child: string | null }) => api.post<{ success: boolean }>('/api/v1/devices/link/approve', body),
};
