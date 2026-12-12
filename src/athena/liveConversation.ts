import { api } from '../api/client';
import { fillerFor, loadFillers, nextFiller } from './liveFillers';
import { addUsage, emptyUsage } from './liveUsage';
import type { Heard } from './group/listener';
import type { Voices } from './group/voices';

/**
 * Live conversation: talk with Athena over Gemini Live.
 *
 * The page streams the microphone straight to Gemini and plays her voice as it
 * arrives. Gemini decides when you've finished, answers in Aoede, and stops the
 * moment you talk over her. The server (core_api services/live) only:
 *
 * - hands out a one-use token with her instructions, voice and tool locked in
 *   (POST /api/v1/live/session) — the page never sees the key and can't change
 *   who she is;
 * - runs her `look_up` tool against the person's own connected sources
 *   (POST /api/v1/live/tool);
 * - saves each finished exchange to the conversation (POST /api/v1/live/turn).
 *
 * A Live connection lasts about ten minutes. When Gemini says it's going away
 * we take a new token and reconnect; the new session's instructions include
 * the turns saved so far, so she picks up where she was.
 *
 * A group conversation (`group: true`) adds the voice matcher in ./group:
 * Live can't tell voices apart, so each time someone speaks she is sent a note
 * saying which voice it is, and every stretch of speech goes to the server on
 * its own to be written down (POST /live/group/heard), which keeps it only for
 * the owner and people who agreed. Live's own transcript is just the caption.
 */

const WS_BASE =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained';
const MIC_RATE = 16000;
const VOICE_RATE = 24000;
/** Mic level (RMS of a 0..1 signal) above which we count it as you talking — for the latency readout only. */
const VOICE_RMS = 0.02;
/** This long after your last word with no answer, "Hmm." Most answers start sooner. */
const HMM_AT_MS = 1800;
/** A lookup still out this long after she last made a sound: "Still looking." */
const STILL_AT_MS = 5000;
/** She's said something this recently: a filler on top would be one too many. */
const JUST_SPOKE_MS = 1200;

/** Someone in a group conversation. */
export interface GroupVoice { voice: string; name: string | null; owner: boolean; child: boolean; agreed: boolean }

export type LiveStatus = 'off' | 'connecting' | 'listening' | 'speaking' | 'error';

export interface LiveEvents {
  onStatus: (status: LiveStatus, detail?: string) => void;
  /** Running captions: what she heard you say, and what she's saying. */
  onCaptions: (heard: string, said: string) => void;
  /** End of your speech to her first sound, in ms. */
  onLatency: (ms: number) => void;
  /** A turn was saved to the conversation. */
  onSaved: () => void;
  /** Mic level 0..1, for the indicator. */
  onLevel?: (level: number) => void;
  /** Group conversation: who's here, and who is talking (null: not sure; undefined: nobody). */
  onVoices?: (voices: GroupVoice[], speaking: string | null | undefined) => void;
  /** She was asked for a group conversation: the owner of this one starts it. */
  onGroupAsked?: () => void;
  /** She put a card on the screen. */
  onCard?: () => void;
}

interface StartResponse { token: string; model: string; expiresAt: string; groupId?: string }
interface HeardResponse { words: string; saved: boolean; voices: GroupVoice[]; note?: string | null; agreedWithoutVoice?: boolean }

// The worklet posts ~100 ms of 16 kHz Int16 PCM at a time, plus its level.
const WORKLET = `
class MicChunks extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Int16Array(1600); this.n = 0; this.sum = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const s = Math.max(-1, Math.min(1, ch[i]));
      this.sum += s * s;
      this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.n === this.buf.length) {
        this.port.postMessage({ pcm: this.buf.buffer.slice(0), rms: Math.sqrt(this.sum / this.n) });
        this.n = 0; this.sum = 0;
      }
    }
    return true;
  }
}
registerProcessor('athena-mic-chunks', MicChunks);
`;

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64: string): Int16Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int16Array(bytes.buffer, 0, bytes.length >> 1);
}

export function liveSupported(): boolean {
  return typeof window !== 'undefined' && typeof WebSocket !== 'undefined' &&
    typeof AudioWorkletNode !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

export class LiveConversation {
  private ws: WebSocket | null = null;
  private mic: MediaStream | null = null;
  private micCtx: AudioContext | null = null;
  private voiceCtx: AudioContext | null = null;
  private playing: AudioBufferSourceNode[] = [];
  private playAt = 0;
  private heard = '';
  private said = '';
  private cutOff = false;
  private lastVoiceAt = 0;
  private awaitingFirstSound = true;
  private stopped = false;
  private reconnecting = false;
  /** What they said in the last saved exchange, for an `act` that lands after the save. */
  private lastHeard = '';
  /** Tool calls still out; quiet while one runs isn't silence. */
  private toolsOut = 0;
  /** She called end_conversation: stop once she's finished her goodbye. */
  private ending = false;
  private lastActivity = 0;
  private idleTimer: ReturnType<typeof setInterval> | null = null;
  private fillers: Awaited<ReturnType<typeof loadFillers>> = null;
  private fillTimer: ReturnType<typeof setInterval> | null = null;
  /** When her own (not a filler's) voice last arrived and will have finished, and your words last did. */
  private herAudioAt = 0;
  private herUntil = 0;
  private heardAt = 0;
  /** When any sound of hers, filler or not, will have finished. */
  private soundUntil = 0;
  private hmmFor = 0;
  private stillFrom = 0;
  private stillSaid = 0;
  /** Live's token counts for this conversation, reported once at stop(). */
  private usage = emptyUsage();
  private startedAt = 0;
  private turns = 0;
  private reported = false;
  private matcher: Voices | null = null;
  private groupId: string | null = null;
  private voices: GroupVoice[] = [];
  private speakingNow: string | null | undefined;
  /** She has told the room what she does; nobody's voice is looked at before that. */
  private announced = false;
  private asked = 0;
  private lastSaid = '';
  /** Whose words she is answering; undefined until someone has spoken. */
  private answering: string | null | undefined;
  /** Stretches go up one at a time, so the transcript keeps its order. */
  private sending: Promise<void> = Promise.resolve();

  /**
   * `idleMs`: stop after this long with nobody talking — neither you, nor her,
   * nor a lookup under way. Ten seconds when the wake word started it.
   */
  constructor(private sessionId: string, private events: LiveEvents, private options: { idleMs?: number; group?: boolean } = {}) {}

  async start(): Promise<void> {
    this.stopped = false;
    this.ending = false;
    this.usage = emptyUsage();
    this.startedAt = performance.now();
    this.turns = 0;
    this.reported = false;
    this.lastActivity = performance.now();
    if (this.options.idleMs) {
      const idleMs = this.options.idleMs;
      this.idleTimer = setInterval(() => {
        if (this.isSpeaking() || this.toolsOut > 0) this.lastActivity = performance.now();
        else if (performance.now() - this.lastActivity > idleMs) this.stop();
      }, 500);
    }
    this.events.onStatus('connecting');
    this.fillTimer = setInterval(() => this.fillSilence(), 100);
    try {
      if (this.options.group) {
        const { Voices } = await import('./group/voices');
        if (this.stopped) return;
        this.matcher = new Voices((h) => this.onVoice(h));
      }
      [this.fillers] = await Promise.all([loadFillers(), this.openAudio(), this.matcher?.ready]);
      if (this.stopped) return;
      await this.connect();
      if (this.options.group) this.askForOpening();
    } catch (err) {
      this.events.onStatus('error', err instanceof Error ? err.message : 'Could not start');
      this.stop();
    }
  }

  stop(): void {
    if (this.idleTimer) clearInterval(this.idleTimer);
    this.idleTimer = null;
    if (this.fillTimer) clearInterval(this.fillTimer);
    this.fillTimer = null;
    this.stopped = true;
    void this.endGroup();
    void this.flush();
    void this.report();
    this.ws?.close();
    this.ws = null;
    this.silence();
    this.mic?.getTracks().forEach((t) => t.stop());
    this.mic = null;
    void this.micCtx?.close();
    void this.voiceCtx?.close();
    this.micCtx = null;
    this.voiceCtx = null;
    this.events.onStatus('off');
  }

  /** Token counts and a few numbers, once per conversation; never fails it. */
  private async report() {
    if (this.reported || !this.startedAt || !this.usage.messages) return;
    this.reported = true;
    try {
      await api.post('/api/v1/live/report', {
        sessionId: this.sessionId,
        stats: { durationMs: Math.round(performance.now() - this.startedAt), turns: this.turns, endedBy: this.ending ? 'goodbye' : 'stopped' },
        usage: this.usage,
      });
    } catch {
      // a lost report costs a number in the logs, nothing more
    }
  }

  private timeZone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; }
  }

  private async openAudio() {
    this.mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    // Chrome resamples the mic into a 16 kHz context, which is what Live wants.
    this.micCtx = new AudioContext({ sampleRate: MIC_RATE });
    this.voiceCtx = new AudioContext({ sampleRate: VOICE_RATE });
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
    try { await this.micCtx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
    const node = new AudioWorkletNode(this.micCtx, 'athena-mic-chunks');
    node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; rms: number }>) => {
      const { pcm, rms } = e.data;
      this.events.onLevel?.(Math.min(1, rms * 8));
      if (rms > VOICE_RMS && !this.isSpeaking()) {
        this.lastVoiceAt = performance.now();
        this.lastActivity = this.lastVoiceAt;
        this.awaitingFirstSound = true;
      }
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ realtimeInput: { audio: { data: toBase64(pcm), mimeType: `audio/pcm;rate=${MIC_RATE}` } } }));
      }
      // While she talks, only someone clearly talking over her: her own voice leaks into the mic.
      if (this.matcher && this.announced && (!this.isSpeaking() || rms > VOICE_RMS * 2.5)) this.matcher.feed(pcm);
    };
    this.micCtx.createMediaStreamSource(this.mic).connect(node);
  }

  private async connect() {
    const { token, model, groupId } = await api.post<StartResponse>('/api/v1/live/session', {
      sessionId: this.sessionId,
      timeZone: this.timeZone(),
      // The fillers are ours to play, so she doesn't announce a lookup herself as well.
      fillers: !!this.fillers,
      canGroup: !!this.events.onGroupAsked,
      ...(this.options.group ? { group: true, groupId: this.groupId } : {}),
    });
    if (groupId) this.groupId = groupId;
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${WS_BASE}?access_token=${encodeURIComponent(token)}`);
      this.ws = ws;
      let ready = false;
      ws.onopen = () => ws.send(JSON.stringify({ setup: { model: `models/${model}` } }));
      ws.onmessage = async (ev) => {
        const raw = typeof ev.data === 'string' ? ev.data : await (ev.data as Blob).text();
        let msg: Record<string, any>;
        try { msg = JSON.parse(raw); } catch { return; }
        if (msg.setupComplete && !ready) {
          ready = true;
          this.events.onStatus('listening');
          resolve();
          return;
        }
        this.onServer(msg);
      };
      ws.onerror = () => { if (!ready) reject(new Error('Could not reach Gemini Live')); };
      ws.onclose = (e) => {
        if (!ready) { reject(new Error(e.reason || 'Gemini Live closed the connection')); return; }
        if (this.ws === ws) this.ws = null;
        if (!this.stopped && !this.reconnecting) void this.reconnect(e.reason);
      };
    });
  }

  /** A connection ends after ~10 minutes: save, take a new token, carry on. */
  private async reconnect(reason?: string) {
    if (this.stopped || this.reconnecting) return;
    this.reconnecting = true;
    try {
      await this.flush();
      this.events.onStatus('connecting', reason);
      const old = this.ws;
      this.ws = null;
      old?.close();
      await this.connect();
    } catch (err) {
      this.events.onStatus('error', err instanceof Error ? err.message : 'Lost the connection');
      this.stop();
    } finally {
      this.reconnecting = false;
    }
  }

  private isSpeaking() {
    return !!this.voiceCtx && this.playAt > this.voiceCtx.currentTime + 0.05;
  }

  private onServer(msg: Record<string, any>) {
    if (msg.usageMetadata) addUsage(this.usage, msg.usageMetadata);
    if (msg.goAway) { void this.reconnect('Refreshing the connection'); return; }
    if (msg.toolCall?.functionCalls) { void this.runTools(msg.toolCall.functionCalls); return; }
    const sc = msg.serverContent;
    if (!sc) return;
    if (sc.interrupted) {
      // You talked over her: stop now. What she got through is saved, marked
      // as cut off, when your next words arrive (or at turnComplete).
      this.silence();
      this.cutOff = true;
      this.events.onStatus('listening');
    }
    if (sc.inputTranscription?.text) {
      // Your words after anything she said start a new exchange: save the last one.
      if (this.said) void this.flush();
      this.heard += sc.inputTranscription.text;
      this.heardAt = performance.now();
      this.events.onCaptions(this.heard, this.said);
    }
    for (const part of sc.modelTurn?.parts || []) {
      if (!part.inlineData?.data) continue;
      if (this.awaitingFirstSound && this.lastVoiceAt) {
        this.events.onLatency(Math.round(performance.now() - this.lastVoiceAt));
        this.awaitingFirstSound = false;
      }
      this.play(fromBase64(part.inlineData.data));
      this.herAudioAt = performance.now();
      this.herUntil = this.soundUntil;
    }
    if (sc.outputTranscription?.text) {
      if (!this.said) this.answering = this.speakingNow;
      // Live marks silence ("<no speech>", "<no speech detected>") and pauses ("{pause}").
      this.said += String(sc.outputTranscription.text).replace(/<no speech[^>]*>|\{pause\}/gi, '');
      this.events.onCaptions(this.heard, this.said);
    }
    if (sc.turnComplete) {
      this.turns++;
      if (this.options.group && !this.announced && this.said.trim()) {
        if (/voice/i.test(this.said)) this.announced = true;
        else this.askForOpening();
      }
      void this.flush();
    }
  }

  private play(pcm: Int16Array) {
    const ctx = this.voiceCtx;
    if (!ctx || !pcm.length) return;
    const buf = ctx.createBuffer(1, pcm.length, VOICE_RATE);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 0x8000;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    this.playAt = Math.max(this.playAt, ctx.currentTime + 0.02);
    src.start(this.playAt);
    this.playAt += buf.duration;
    this.soundUntil = performance.now() + (this.playAt - ctx.currentTime) * 1000;
    this.playing.push(src);
    src.onended = () => {
      this.playing = this.playing.filter((s) => s !== src);
      this.lastActivity = performance.now();
      if (this.isSpeaking() || this.stopped) return;
      if (this.ending) this.stop();
      else this.events.onStatus('listening');
    };
    this.events.onStatus('speaking');
  }

  /** Stop her voice now (you talked over her). */
  private silence() {
    for (const s of this.playing) { try { s.stop(); } catch { /* already ended */ } }
    this.playing = [];
    this.playAt = 0;
    this.soundUntil = Math.min(this.soundUntil, performance.now());
    this.herUntil = Math.min(this.herUntil, performance.now());
  }

  /** Play a recorded line through her own voice queue, so it can't overlap her and is cut off like her. */
  private fill(key: string) {
    const pcm = nextFiller(this.fillers, key);
    if (pcm && !this.ending && !this.stopped) this.play(pcm);
  }

  /** "Hmm." when an answer is slow, "Still looking." when a lookup is. */
  private fillSilence() {
    const now = performance.now();
    if (this.isSpeaking() || this.ending || this.stopped || !this.ws) return;
    if (this.toolsOut > 0) {
      if (this.stillSaid < 2 && now - Math.max(this.soundUntil, this.stillFrom) > STILL_AT_MS) {
        this.stillSaid++;
        this.fill('still');
      }
      return;
    }
    // You said something (words, not just noise), stopped, and she hasn't made a sound since.
    // Not in a group: they may be talking to each other.
    const last = this.options.group ? 0 : this.lastVoiceAt;
    if (this.heard.trim() && last && this.hmmFor !== last && this.herAudioAt < last && this.heardAt > last - 6000 &&
      this.soundUntil < last && now - last > HMM_AT_MS && now - last < HMM_AT_MS + 2500) {
      this.hmmFor = last;
      this.fill('hmm');
    }
  }

  /**
   * Her tool calls. Lookups and actions are non-blocking: she keeps talking
   * while they run, and each result is handed to her once she's finished her
   * sentence (WHEN_IDLE). end_conversation stops us after her goodbye.
   */
  private async runTools(calls: Array<{ id: string; name: string; args?: unknown }>) {
    const heard = (this.heard.trim() || this.lastHeard).slice(0, 2000);
    const asking = this.speakingNow ?? null;
    if (this.toolsOut === 0) {
      this.stillFrom = performance.now();
      this.stillSaid = 0;
    }
    this.toolsOut += calls.length;
    // Say what's happening, unless she is saying it herself or has just spoken.
    const filler = fillerFor(calls);
    if (filler && performance.now() > this.herUntil + JUST_SPOKE_MS) this.fill(this.fillers?.has(filler) ? filler : 'look');
    const goodbyeSaid = !!this.said.trim() || this.herAudioAt > this.heardAt;
    const functionResponses = (await Promise.all(calls.map(async (c) => {
      try {
        if (c.name === 'end_conversation') {
          this.ending = true;
          // Already quiet (no goodbye queued): stop once the reply lands.
          if (!this.isSpeaking()) setTimeout(() => { if (this.ending && !this.isSpeaking()) this.stop(); }, goodbyeSaid ? 1500 : 4000);
          // Answering it makes her speak again: she said goodbye twice (2026-11-28).
          // Only when she ended without a goodbye does it get an answer, so she says one.
          if (goodbyeSaid) return null;
          return { id: c.id, name: c.name, response: { result: 'Say a short goodbye.' } };
        }
        if (c.name === 'stay_quiet') return null; // people talking to each other; an answer would make her speak
        if (c.name === 'start_group') {
          // This conversation ends and a group one starts in its place.
          setTimeout(() => this.events.onGroupAsked?.(), 0);
          return null;
        }
        const out = await api.post<{ result: string; card?: boolean }>('/api/v1/live/tool', {
          sessionId: this.sessionId, name: c.name, args: c.args, heard, timeZone: this.timeZone(),
          ...(this.groupId ? { groupId: this.groupId, voice: asking } : {}),
        });
        if (out.card) this.events.onCard?.();
        return { id: c.id, name: c.name, response: { result: out.result, scheduling: 'WHEN_IDLE' } };
      } catch {
        return { id: c.id, name: c.name, response: { result: "That failed just now. Say so plainly; don't guess or claim it worked.", scheduling: 'WHEN_IDLE' } };
      } finally {
        this.toolsOut--;
        this.lastActivity = performance.now();
      }
    }))).filter((r) => r !== null);
    if (functionResponses.length && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ toolResponse: { functionResponses } }));
  }

  /** Save what's been said since the last save. */
  private async flush() {
    // In a group, what people say is written down stretch by stretch instead (onVoice).
    const heard = this.options.group ? '' : this.heard.trim();
    if (this.options.group && this.heard.trim()) this.lastHeard = this.heard.trim();
    const said = this.said.trim();
    if (said) this.lastSaid = said;
    const interrupted = this.cutOff;
    if (heard) this.lastHeard = heard;
    this.heard = '';
    this.said = '';
    this.cutOff = false;
    if (!heard && !said) return;
    try {
      await api.post('/api/v1/live/turn', {
        sessionId: this.sessionId, heard, said, interrupted,
        ...(this.groupId ? { groupId: this.groupId, voice: this.answering } : {}),
      });
      this.events.onSaved();
    } catch {
      /* a lost turn shouldn't end the conversation */
    }
  }

  // --- Group conversation -------------------------------------------------

  private note(text: string) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ realtimeInput: { text: `[${text}]` } }));
  }

  /** She opens by saying what she does with voices. Without that, there's no group conversation. */
  private askForOpening() {
    if (this.announced) return;
    if (this.asked++ < 2) { this.note('start'); return; }
    this.events.onStatus('error', "I couldn't explain how group conversations work, so I didn't start one. Try again.");
    this.stop();
  }

  private voiceNote(letter: string | null) {
    const v = this.voices.find((x) => x.voice === letter);
    const who = v?.owner ? `: ${v.name || 'the account owner'}, whose account this is` : v?.name ? `: ${v.name}` : '';
    return letter ? `voice ${letter}${who}${v?.child ? ', a child' : ''}` : 'voice unsure';
  }

  private setVoices(voices: GroupVoice[]) {
    this.voices = voices;
    this.matcher?.named(voices.filter((v) => v.owner || v.name || v.child).map((v) => v.voice));
    this.showVoices();
  }

  /** Everyone heard so far, named or not. */
  private showVoices() {
    const known = new Map(this.voices.map((v) => [v.voice, v]));
    for (const letter of this.letters) if (!known.has(letter)) known.set(letter, { voice: letter, name: null, owner: false, child: false, agreed: false });
    this.events.onVoices?.([...known.values()].sort((a, b) => a.voice.localeCompare(b.voice)), this.speakingNow);
  }
  private letters = new Set<string>();

  private onVoice(h: Heard) {
    if (h.type === 'voice') {
      this.speakingNow = h.letter;
      if (h.letter) this.letters.add(h.letter);
      this.note(this.voiceNote(h.letter));
      this.showVoices();
    } else if (h.type === 'merged') {
      this.letters.delete(h.from);
      this.letters.add(h.to);
      if (this.speakingNow === h.from) this.speakingNow = h.to;
      this.note(`voice ${h.from} was voice ${h.to} all along`);
      void this.groupPost('merged', { from: h.from, to: h.to });
      this.showVoices();
    } else {
      const audio = toBase64(h.pcm.buffer as ArrayBuffer);
      this.sending = this.sending.then(() => this.send(h.utterance, h.letter, audio)).catch(() => undefined);
    }
  }

  private async send(utterance: number, letter: string | null, audio: string) {
    const post = (voice: string | null) => api.post<HeardResponse>('/api/v1/live/group/heard', {
      sessionId: this.sessionId, groupId: this.groupId, voice, audio, said: this.said || this.lastSaid,
    });
    let out = await post(letter);
    if (out.agreedWithoutVoice && this.matcher) {
      // They said the sentence in a voice that wasn't clear yet. Now it's theirs.
      letter = await this.matcher.enroll(utterance);
      if (!letter) {
        this.note("someone agreed, but it wasn't clear whose voice it was, so it doesn't count yet: ask them to say the whole sentence again, with their name");
        return;
      }
      this.letters.add(letter);
      out = await post(letter);
    }
    this.setVoices(out.voices);
    if (out.note) this.note(`${this.voiceNote(letter)}; they ${out.note}`);
    if (out.saved) this.events.onSaved();
  }

  private async groupPost(path: string, body: object = {}) {
    if (!this.groupId) return;
    try {
      const out = await api.post<{ voices?: GroupVoice[] }>(`/api/v1/live/group/${path}`, { sessionId: this.sessionId, groupId: this.groupId, ...body });
      if (out.voices) this.setVoices(out.voices);
    } catch {
      /* the strip keeps what it had */
    }
  }

  /** The owner's tap on a voice. */
  async tapVoice(voice: string, change: { owner: true } | { child: boolean }) {
    await this.groupPost('voice', { voice, ...change });
    this.note(this.voiceNote(voice));
  }

  /** The last words go up, every voiceprint is erased, and what agreed people said is learned. */
  private async endGroup() {
    const matcher = this.matcher;
    if (!matcher) return;
    this.matcher = null;
    await matcher.close();
    await this.sending;
    await this.groupPost('end');
  }
}
