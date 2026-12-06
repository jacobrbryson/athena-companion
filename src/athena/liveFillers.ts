import fillersUrl from './voice/live-fillers.json?url';

/**
 * The short lines she says while something is on its way in a live
 * conversation ("I'll check your calendar.", "Hmm."), recorded ahead of time
 * in her voice and shipped with the app (owner, 2026-11-28), so one plays the
 * instant it's needed. Made by voice/make-live-fillers.mjs; the Android app's
 * native live conversation reads the same file (LiveFillers.java).
 *
 * Keys: a look_up source ("calendar", "web", …), or "hmm" (a slow answer),
 * "look" (several lookups, or one with no line of its own), "act", "still".
 */
type Clips = Map<string, Int16Array[]>;
let clips: Promise<Clips> | null = null;
const turn = new Map<string, number>();

async function read(): Promise<Clips> {
  const res = await fetch(fillersUrl);
  if (!res.ok) throw new Error(`fillers ${res.status}`);
  const { lines } = (await res.json()) as { lines: Array<{ key: string; pcm: string }> };
  const out: Clips = new Map();
  for (const { key, pcm } of lines) {
    const bin = atob(pcm);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    out.set(key, [...(out.get(key) || []), new Int16Array(bytes.buffer, 0, bytes.length >> 1)]);
  }
  return out;
}

/** Null when they couldn't be loaded: no fillers, nothing worse. */
export function loadFillers(): Promise<Clips | null> {
  clips ??= read();
  return clips.catch(() => { clips = null; return null; });
}

/** The next recording for `key`, taking turns. */
export function nextFiller(from: Clips | null, key: string): Int16Array | null {
  const options = from?.get(key);
  if (!options?.length) return null;
  const at = turn.has(key) ? turn.get(key)! + 1 : Math.floor(Math.random() * options.length);
  turn.set(key, at);
  return options[at % options.length];
}

/** Which line goes with her tool calls; null for none (an ending, say). */
export function fillerFor(calls: Array<{ name: string; args?: unknown }>): string | null {
  const sources = new Set<string>();
  let act = false;
  for (const c of calls) {
    // params_json "?" only asks how an action works: nothing is done, so no "On it".
    if (c.name === 'act' && String((c.args as { params_json?: unknown } | undefined)?.params_json ?? '').trim() !== '?') act = true;
    if (c.name !== 'look_up') continue;
    const needs = (c.args as { needs?: Array<{ source?: string }> } | undefined)?.needs;
    if (!Array.isArray(needs) || !needs.length) sources.add('look');
    else for (const n of needs) sources.add(n?.source || 'look');
  }
  if (sources.size > 1) return 'look';
  if (sources.size === 1) return [...sources][0];
  return act ? 'act' : null;
}
