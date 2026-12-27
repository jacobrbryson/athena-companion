import { api } from './client';

/** The readiness board (core_api services/readiness). Adults only; a tap is the change. */
export type ReadyTone = 'orange' | 'yellow' | 'gray' | 'green';
export type ReadyLevel = 'good' | 'low' | 'out';
export interface ReadyItem {
  key: string; name: string; group: 'core' | 'supply' | 'own'; kind: 'level' | 'count' | 'medicine'; tone: ReadyTone; reason: string;
  words: Record<ReadyLevel, string> | null; unit: [string, string] | null; asksWorking: boolean; takesNote: boolean;
  level: ReadyLevel | null; amount: number | null; working: number | null; target: number | null; note: string | null;
  checkedAt: string | null; by: string | null; photo: boolean;
}
export interface ReadyMedicine { uuid: string; label: string; runsOutOn: string | null; expiresOn: string | null }
export interface ReadyBoard { tone: ReadyTone; attention: number; unchecked: number; items: ReadyItem[]; hidden: { key: string; name: string }[]; medicines: ReadyMedicine[] }
export interface ReadyAnswer { same?: boolean; level?: ReadyLevel; amount?: number; working?: number; note?: string }

const BASE = '/api/v1/dashboard/readiness';
const item = (key: string) => `${BASE}/items/${encodeURIComponent(key)}`;
export const readinessApi = {
  board: () => api.get<ReadyBoard>(BASE),
  check: (key: string, answer: ReadyAnswer) => api.post<ReadyBoard>(`${item(key)}/check`, answer),
  settings: (key: string, s: { hidden?: boolean; target?: number }) => api.patch<ReadyBoard>(item(key), s),
  add: (label: string) => api.post<ReadyBoard>(`${BASE}/items`, { label }),
  remove: (key: string) => api.del<ReadyBoard>(item(key)),
  photo: (key: string) => api.blob(`${item(key)}/photo`),
  saveMedicine: (m: Omit<ReadyMedicine, 'uuid'> & { uuid?: string }) => {
    const body = { label: m.label, runsOutOn: m.runsOutOn, expiresOn: m.expiresOn };
    return m.uuid ? api.put<ReadyBoard>(`${BASE}/medicines/${m.uuid}`, body) : api.post<ReadyBoard>(`${BASE}/medicines`, body);
  },
  removeMedicine: (uuid: string) => api.del<ReadyBoard>(`${BASE}/medicines/${uuid}`),
};
