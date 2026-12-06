import { api } from './client';

export type SecurityDevice = {
  serial: string; name: string; model: string | null; bound: boolean; stationSerial: string | null; lastSeenAt: string | null;
  capabilities: string[]; batteryPercent: number | null; charging: boolean | null;
  freshSnapshotAvailable: boolean; storedThumbnailAvailable: boolean; clipAvailable?: boolean;
};
export type SecurityEvent = { id: string; kind: 'motion' | 'doorbell' | 'person'; deviceSn: string; at: string };
export type SecurityStatus = {
  status: 'ready' | 'connecting' | 'reconnecting' | 'authorization_required' | 'not_connected' | 'unavailable';
  updatedAt: string | null; devices: SecurityDevice[]; events: SecurityEvent[];
};
/** An image or clip kept in the household's private security bucket. */
export type SecurityMedia = {
  id: string; deviceSerial: string; deviceName: string | null; type: 'image' | 'clip'; contentType: string;
  bytes: number; durationSeconds: number | null; important: boolean; capturedBy: number; capturedAt: string;
};
export type SubjectKind = 'person' | 'animal' | 'vehicle';
/** Someone or something the cameras can recognise by name. */
export type SightingSubject = {
  id: string; name: string; kind: SubjectKind; description: string | null; photos: string[];
  personFactUuid?: string | null; profilePhotoUrl?: string | null;
  lastSeen: { at: string; camera: string | null; where: string | null } | null;
};
/** What a sighting can be: a subject kind, or a package left at the door (never named). */
export type SightingKind = SubjectKind | 'package';
export type Sighting = {
  id: string; label: string; kind: SightingKind; subjectId: string | null; camera: string | null; deviceSerial: string;
  zone: string | null; where: string | null; confidence: number | null; eventKind: 'motion' | 'doorbell' | 'person'; seenAt: string; hasFrame: boolean;
};
export type CameraZone = { deviceSerial: string; name: string; description: string | null };
export type SightingRule = { id: string; subjectId: string | null; subjectName: string | null; label: string | null; deviceSerial: string | null; zone: string | null; enabled: boolean };
/** What "This is…" did: the name it took, and whether the frame became a reference photo. */
export type TeachResult = { subjectId: string; name: string; created: boolean; photoAdded: boolean; photoNote: string | null; renamed: number };
export type TeachBody = { subjectId?: string; newSubject?: { name: string; kind?: SubjectKind; description?: string }; alsoIds?: string[] };
export type SightingsOverview = { subjects: SightingSubject[]; people: { id: string; name: string; hasPhoto: boolean }[]; zones: CameraZone[]; rules: SightingRule[]; sightings: Sighting[]; page: number; pages: number; total: number; retentionDays: number };
/** One frame offered for labelling, with what today's model logged for it. */
export type EvalFrame = { id: string; camera: string | null; seenAt: string; stratum: 'unknown' | 'named' | 'no-person'; rows: { label: string; kind: SightingKind; subjectId: string | null; confidence: number | null; where: string | null }[] };
export type EvalProgress = { labelled: number; target: number };
type KindScore = { present: number; named: number; correct: number; wrong: number; recall: number | null; wrongNameRate: number | null };
/** How right a recognizer was on the owner's labelled frames (core_api services/sightingsEval.js). */
export type EvalScore = {
  frames: number;
  byKind: Record<SubjectKind, KindScore>;
  people: { strangers: number; falseStrangers: number; falseStrangerRate: number | null; unsure: number; outsiders: number; outsidersFlagged: number; outsiderFlagRate: number | null; unclear: number; missedPeople: number; phantomPeople: number };
};
export type EvalTruth = { subjects: string[]; outsiders: number; unclear: number };
const base = '/api/v1/projects/property/security';
export const propertySecurityApi = {
  status: () => api.get<SecurityStatus>(base),
  snapshot: (serial: string, kind: 'fresh' | 'stored') => api.blob(`${base}/devices/${encodeURIComponent(serial)}/snapshot?kind=${kind}`),
  recordClip: (serial: string, seconds = 15) => api.post<{ media: SecurityMedia }>(`${base}/devices/${encodeURIComponent(serial)}/clip`, { seconds }),
  media: () => api.get<{ media: SecurityMedia[] }>(`${base}/media`),
  mediaBlob: (id: string) => api.blob(`${base}/media/${encodeURIComponent(id)}`),
  setImportant: (id: string, important: boolean) => api.patch<{ media: SecurityMedia }>(`${base}/media/${encodeURIComponent(id)}`, { important }),
  removeMedia: (id: string) => api.del<void>(`${base}/media/${encodeURIComponent(id)}`),
  sightings: (page = 1, filter = 'all') => api.get<SightingsOverview>(`${base}/sightings?page=${page}&filter=${encodeURIComponent(filter)}`),
  sightingFrame: (id: string) => api.blob(`${base}/sightings/${encodeURIComponent(id)}/frame`),
  teachSighting: (id: string, body: TeachBody) => api.post<TeachResult>(`${base}/sightings/${encodeURIComponent(id)}/teach`, body),
  addSightingEntity: (id: string, subjectId: string) => api.post<{ id: string; name: string }>(`${base}/sightings/${encodeURIComponent(id)}/entities`, { subjectId }),
  createSubject: (body: { name: string; kind: SubjectKind; description?: string }) => api.post<{ id: string }>(`${base}/subjects`, body),
  updateSubject: (id: string, body: { name?: string; kind?: SubjectKind; description?: string }) => api.patch<void>(`${base}/subjects/${encodeURIComponent(id)}`, body),
  linkSubjectPerson: (id: string, factUuid: string | null) => api.put<void>(`${base}/subjects/${encodeURIComponent(id)}/person`, { factUuid }),
  removeSubject: (id: string) => api.del<void>(`${base}/subjects/${encodeURIComponent(id)}`),
  addSubjectPhoto: (id: string, mediaId: string) => api.post<void>(`${base}/subjects/${encodeURIComponent(id)}/photos`, { mediaId }),
  removeSubjectPhoto: (id: string, mediaId: string) => api.del<void>(`${base}/subjects/${encodeURIComponent(id)}/photos/${encodeURIComponent(mediaId)}`),
  setZones: (serial: string, zones: { name: string; description?: string }[]) => api.put<void>(`${base}/zones/${encodeURIComponent(serial)}`, { zones }),
  createRule: (body: { subjectId?: string; label?: 'stranger' | 'strange car' | 'package'; deviceSerial?: string; zone?: string }) => api.post<{ id: string }>(`${base}/rules`, body),
  setRuleEnabled: (id: string, enabled: boolean) => api.patch<void>(`${base}/rules/${encodeURIComponent(id)}`, { enabled }),
  removeRule: (id: string) => api.del<void>(`${base}/rules/${encodeURIComponent(id)}`),
  evalScore: () => api.get<{ baseline: EvalScore; progress: EvalProgress }>(`${base}/sightings/eval`),
  evalNext: (skip: string[] = []) => api.get<{ frame: EvalFrame | null; progress: EvalProgress }>(`${base}/sightings/eval/next?skip=${encodeURIComponent(skip.join(','))}`),
  evalLabel: (sightingId: string, truth: EvalTruth) => api.post<{ id: string; progress: EvalProgress }>(`${base}/sightings/eval`, { sightingId, ...truth }),
  evalRemove: (id: string) => api.del<{ progress: EvalProgress }>(`${base}/sightings/eval/${encodeURIComponent(id)}`),
  evalClear: () => api.del<{ deleted: number }>(`${base}/sightings/eval`),
};
