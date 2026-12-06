/**
 * Live's token use for one conversation, added up from the usageMetadata on
 * its server messages and reported at hang-up (POST /api/v1/live/report), so
 * the cost of a live conversation shows up next to every other model call
 * (2026-12-06). Counts only: never audio, never words. The Android app's
 * LiveSession.Usage does the same.
 */
export type LiveUsage = {
  promptAudio: number; promptText: number; promptOther: number;
  responseAudio: number; responseText: number;
  toolUse: number; thoughts: number;
  cachedAudio: number; cachedText: number;
  messages: number;
};

export function emptyUsage(): LiveUsage {
  return { promptAudio: 0, promptText: 0, promptOther: 0, responseAudio: 0, responseText: 0, toolUse: 0, thoughts: 0, cachedAudio: 0, cachedText: 0, messages: 0 };
}

type Detail = { modality?: string; tokenCount?: number };
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/** Sum one modality breakdown; tokens with no breakdown count as `fallback`'s. */
function byModality(details: unknown, total: unknown): { audio: number; text: number; other: number } {
  const out = { audio: 0, text: 0, other: 0 };
  if (Array.isArray(details) && details.length) {
    for (const d of details as Detail[]) {
      const m = String(d?.modality || '').toUpperCase();
      if (m === 'AUDIO') out.audio += n(d?.tokenCount);
      else if (m === 'TEXT') out.text += n(d?.tokenCount);
      else out.other += n(d?.tokenCount);
    }
  } else out.other += n(total);
  return out;
}

/** Add one message's usageMetadata to the running total. */
export function addUsage(total: LiveUsage, meta: unknown): void {
  if (!meta || typeof meta !== 'object') return;
  const u = meta as Record<string, unknown>;
  const prompt = byModality(u.promptTokensDetails, u.promptTokenCount);
  const response = byModality(u.responseTokensDetails ?? u.candidatesTokensDetails, u.responseTokenCount ?? u.candidatesTokenCount);
  const cached = byModality(u.cacheTokensDetails, u.cachedContentTokenCount);
  total.promptAudio += prompt.audio;
  total.promptText += prompt.text;
  total.promptOther += prompt.other;
  total.responseAudio += response.audio;
  // Live answers in audio; a response with no breakdown is counted as text.
  total.responseText += response.text + response.other;
  total.toolUse += n(u.toolUsePromptTokenCount);
  total.thoughts += n(u.thoughtsTokenCount);
  total.cachedAudio += cached.audio;
  total.cachedText += cached.text + cached.other;
  total.messages += 1;
}
