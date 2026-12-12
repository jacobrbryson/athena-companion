import { api } from './client';

/**
 * Bedroom temperature against WHOOP or Fitbit sleep (core_api services/sleepClimate.js).
 * Arithmetic over the person's own nights; the sentence is the server's.
 */
export type NightMetric = 'avgRecovery' | 'avgPerformance' | 'avgHrv' | 'avgHours';

/** How each night metric reads. A Fitbit has no recovery score, so HRV and hours keep their own names. */
export const NIGHT_METRICS: Record<NightMetric, { name: string; unit: string }> = {
  avgRecovery: { name: 'Recovery', unit: '%' },
  avgPerformance: { name: 'Sleep performance', unit: '%' },
  avgHrv: { name: 'Overnight HRV', unit: ' ms' },
  avgHours: { name: 'Sleep', unit: ' h' },
};

export interface SleepBand {
  fromF: number;
  toF: number;
  nights: number;
  avgRecovery: number | null;
  avgPerformance: number | null;
  avgHrv?: number | null;
  avgHours?: number | null;
  avgHumidity: number | null;
}
export interface SleepClimate {
  status: 'not_linked' | 'no_device' | 'gathering' | 'flat' | 'ready';
  nights?: number;
  needed?: number;
  metric?: NightMetric;
  /** The wearable the nights came from. */
  source?: string;
  bands?: SleepBand[];
  best?: SleepBand & { delta: number; othersAvg: number };
  confidence?: 'low' | 'moderate';
  device?: { name: string; title: string };
  sentence?: string;
}

export const sleepClimateApi = {
  get: () => api.get<SleepClimate>('/api/v1/dashboard/health/sleep-climate'),
};
