import { RATE } from './fbank.ts';

/**
 * Telling the voices in a room apart, without knowing whose they are.
 *
 * Each stretch of speech becomes a voiceprint. One that is clearly like a
 * voice already heard gets that voice's letter, one clearly unlike all of them
 * gets the next letter, and anything in between is "not sure": crediting
 * someone with words they didn't say is worse than not knowing. Tried on 40
 * recorded adults in made-up conversations of 2 to 4 people, these limits gave
 * the wrong person 0.3–1.4% of the time and "not sure" 6–25% (worst across a
 * room). Children's voices haven't been tried.
 *
 * Prints live in this object only: never stored, never sent, gone at forget().
 */
const SAME = 0.45;
/** The best match has to beat the next voice by this much. */
const CLEAR_BY = 0.1;
/** Less like every known voice than this, it's somebody new (a longer clip needs less distance). */
const NEW_2S = 0.25;
const NEW_3S = 0.35;
/** Two letters this alike were one person all along. */
const ONE_PERSON = 0.55;
const MAX_VOICES = 8;

type Print = Float32Array;

function cosine(a: Print, b: Print) {
  let dot = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return dot / (Math.sqrt(x * y) || 1);
}

export class VoiceBook {
  private voices: { letter: string; sum: Print }[] = [];
  private used = 0;

  /** The letter for this print, or null when it isn't clear. `seconds` is how much speech made it. */
  hear(print: Print, seconds: number): string | null {
    const near = this.voices.map((v) => ({ v, like: cosine(v.sum, print) })).sort((a, b) => b.like - a.like);
    const best = near[0]?.like ?? -1;
    if (best >= SAME && best - (near[1]?.like ?? -1) >= CLEAR_BY) return near[0].v.letter;
    if (((seconds >= 2 && best < NEW_2S) || (seconds >= 3 && best < NEW_3S)) && this.used < MAX_VOICES) {
      const letter = String.fromCharCode(65 + this.used++);
      this.voices.push({ letter, sum: scaled(print, seconds) });
      return letter;
    }
    return null;
  }

  /** A voice for someone who has just said who they are: the match if there is one, else a new letter. */
  enroll(print: Print, seconds: number): string | null {
    const known = this.voices.map((v) => ({ v, like: cosine(v.sum, print) })).sort((a, b) => b.like - a.like)[0];
    if (known && known.like >= SAME) return known.v.letter;
    if (this.used >= MAX_VOICES) return null;
    const letter = String.fromCharCode(65 + this.used++);
    this.voices.push({ letter, sum: scaled(print, seconds) });
    return letter;
  }

  /** Add a finished stretch to a voice, so it's known better next time. */
  learn(letter: string, print: Print, seconds: number) {
    const voice = this.voices.find((v) => v.letter === letter);
    if (!voice || seconds < 2) return;
    const more = scaled(print, seconds);
    for (let i = 0; i < voice.sum.length; i++) voice.sum[i] += more[i];
  }

  /** Letters that turned out to be one person: the later one goes. */
  merge(keep: ReadonlySet<string> = new Set()): { from: string; to: string }[] {
    const out: { from: string; to: string }[] = [];
    for (let a = 0; a < this.voices.length; a++) {
      for (let b = this.voices.length - 1; b > a; b--) {
        const to = this.voices[a], from = this.voices[b];
        // Never join two voices people have put names to.
        if (keep.has(from.letter) || cosine(to.sum, from.sum) < ONE_PERSON) continue;
        for (let i = 0; i < to.sum.length; i++) to.sum[i] += from.sum[i];
        this.voices.splice(b, 1);
        out.push({ from: from.letter, to: to.letter });
      }
    }
    return out;
  }

  forget() { this.voices = []; this.used = 0; }
}

function scaled(print: Print, by: number): Print {
  let n = 0;
  for (const x of print) n += x * x;
  return print.map((x) => (x / (Math.sqrt(n) || 1)) * by);
}

export type Heard =
  /** Who is speaking, as soon as it's known (null: not sure). May come again if it changes. */
  | { type: 'voice'; utterance: number; letter: string | null }
  /** A finished stretch of speech, for writing down. */
  | { type: 'utterance'; utterance: number; letter: string | null; pcm: Int16Array; /** Seconds since listening began. */ from: number }
  | { type: 'merged'; from: string; to: string };

const CHUNK_S = 0.1;
/** First guess at who it is, once there's this much speech. */
const GUESS_AT = 1.3;
/** Quiet this long: that stretch is over. */
const OVER_AT = 0.4;
/** Less speech than this isn't worth writing down (a cough, a bump). */
const MIN_SPEECH = 0.35;
const MAX_STRETCH = 20;
/**
 * One person cutting in with no pause: the last 1.5 s is compared with the
 * 1.5 s before it. Within one sitting the same person is hardly ever under
 * this (1%), and two people nearly always are (96%).
 */
const SIDE = 15;
const CHANGED = 0.3;
const STEP = 3;

interface Stretch {
  id: number;
  /** The chunk it began at. */
  from: number;
  all: Int16Array[];
  /** Chunks of `all` up to the last one with speech in it. */
  spoken: number;
  /** Chunks with speech in them. */
  loud: number;
  quiet: number;
  letter: string | null;
  told: boolean;
  guessedAt: number;
  /** The most different the two sides have been, and where the line falls. */
  split: { like: number; at: number } | null;
}

/** Turns a stream of 100 ms chunks into stretches of speech, each with a voice. */
export class GroupListener {
  readonly book = new VoiceBook();
  named = new Set<string>();
  /** Prints of the last few stretches nobody was credited with, in case one of them says who they are. */
  private loose = new Map<number, { print: Print; seconds: number }>();
  private floor = 0.004;
  private before: Int16Array[] = [];
  private now: Stretch | null = null;
  private count = 0;
  private chunks = 0;
  private queue: Promise<void> = Promise.resolve();
  private embed: (pcm: Float32Array) => Promise<Print>;
  private emit: (heard: Heard) => void;

  constructor(embed: (pcm: Float32Array) => Promise<Print>, emit: (heard: Heard) => void) {
    this.embed = embed;
    this.emit = emit;
  }

  /** Chunks are handled one at a time, in order. */
  feed(pcm: Int16Array): Promise<void> {
    this.queue = this.queue.then(() => this.take(pcm)).catch((err) => console.warn('[group] chunk failed', err));
    return this.queue;
  }

  /** Finish whatever is being said (the conversation is ending). */
  finish(): Promise<void> {
    this.queue = this.queue.then(() => this.end()).catch(() => undefined);
    return this.queue;
  }

  /** The voice in this unclear stretch just named itself. Null if there's nothing to go on. */
  enroll(utterance: number): string | null {
    const l = this.loose.get(utterance);
    return l ? this.book.enroll(l.print, l.seconds) : null;
  }

  forget() { this.loose.clear(); this.book.forget(); this.before = []; this.now = null; }

  private open(chunks: Int16Array[], loud = 0): Stretch {
    return { id: ++this.count, from: this.chunks - chunks.length, all: chunks, spoken: chunks.length, loud, quiet: 0, letter: null, told: false, guessedAt: 0, split: null };
  }

  private async take(pcm: Int16Array) {
    this.chunks++;
    let sum = 0;
    for (const s of pcm) sum += s * s;
    const level = Math.sqrt(sum / pcm.length) / 32768;
    // The room's own noise: down at once, up slowly.
    this.floor = level < this.floor ? Math.max(level, 0.001) : Math.min(this.floor * 1.01, 0.03);
    const speech = level > Math.max(this.floor * 2.5, 0.006);

    if (!this.now) {
      if (!speech) { this.before = [...this.before, pcm].slice(-3); return; }
      this.now = this.open(this.before);
      this.now.from--; // this chunk isn't in it yet
      this.before = [];
    }
    const s = this.now;
    s.all.push(pcm);
    if (speech) { s.loud++; s.quiet = 0; s.spoken = s.all.length; } else s.quiet += CHUNK_S;

    if (speech && s.all.length >= SIDE * 2 && s.all.length % STEP === 0 && (await this.changed(s))) return;
    const seconds = s.loud * CHUNK_S;
    if (speech && !s.letter && seconds >= GUESS_AT && seconds - s.guessedAt >= 0.7) {
      s.guessedAt = seconds;
      await this.tell(s, false);
    }
    if (s.quiet >= OVER_AT - 0.01 || s.all.length * CHUNK_S >= MAX_STRETCH) await this.end();
  }

  /** Say who this is, when that's known (or, at the end, that it isn't). */
  private async tell(s: Stretch, last: boolean): Promise<Print | null> {
    const said = s.all.slice(0, s.spoken).slice(-80);
    const print = await this.embed(joined(said));
    const one = await this.onePerson(said);
    const letter = one ? this.book.hear(print, said.length * CHUNK_S) : null;
    // Two people in it after all: it's neither's, whatever was said earlier.
    if (!one && last && s.letter) { s.letter = null; this.emit({ type: 'voice', utterance: s.id, letter: null }); }
    // A clear answer already given isn't taken back for an unclear one.
    if ((letter && letter !== s.letter) || (last && !s.told)) {
      s.letter = letter;
      s.told = true;
      this.emit({ type: 'voice', utterance: s.id, letter });
    }
    return one ? print : null;
  }

  /**
   * Is this one person from start to finish? A voice learned from two people
   * at once would go on to match them both, so nothing is learned or credited
   * from a stretch whose two halves don't sound alike.
   */
  private async onePerson(said: Int16Array[]): Promise<boolean> {
    if (said.length < 20) return true;
    const half = said.length >> 1;
    const like = cosine(await this.embed(joined(said.slice(0, half))), await this.embed(joined(said.slice(half))));
    return like >= (half >= 15 ? 0.4 : CHANGED);
  }

  /** Someone else took over: close the first one's stretch where the voice changed. */
  private async changed(s: Stretch): Promise<boolean> {
    const at = s.all.length - SIDE;
    const like = cosine(await this.embed(joined(s.all.slice(at - SIDE, at))), await this.embed(joined(s.all.slice(at))));
    if (like < CHANGED && (!s.split || like < s.split.like)) { s.split = { like, at }; return false; }
    if (!s.split) return false;
    // Past the biggest difference: that's where the line is.
    const cut = s.split.at;
    const theirs = s.all.slice(cut);
    s.all = s.all.slice(0, cut);
    s.spoken = cut;
    await this.end();
    this.now = this.open(theirs, theirs.length);
    this.now.guessedAt = theirs.length * CHUNK_S;
    await this.tell(this.now, false);
    return true;
  }

  private async end() {
    const s = this.now;
    this.now = null;
    if (!s || s.loud * CHUNK_S < MIN_SPEECH) return;
    const print = await this.tell(s, true);
    if (!s.letter && print) {
      this.loose.set(s.id, { print, seconds: s.spoken * CHUNK_S });
      for (const old of this.loose.keys()) if (old < s.id - 6) this.loose.delete(old);
    }
    if (s.letter && print) {
      this.book.learn(s.letter, print, Math.min(s.spoken, 80) * CHUNK_S);
      for (const m of this.book.merge(this.named)) {
        if (s.letter === m.from) s.letter = m.to;
        this.emit({ type: 'merged', ...m });
      }
    }
    this.emit({ type: 'utterance', utterance: s.id, letter: s.letter, pcm: flat(s.all), from: s.from * CHUNK_S });
  }
}

function flat(parts: Int16Array[]): Int16Array {
  const out = new Int16Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

function joined(parts: Int16Array[]): Float32Array {
  const out = Float32Array.from(flat(parts), (x) => x / 32768);
  // The model needs a little to work with; a very short clip is repeated.
  if (out.length >= RATE / 2 || !out.length) return out;
  const longer = new Float32Array(RATE / 2);
  for (let i = 0; i < longer.length; i++) longer[i] = out[i % out.length];
  return longer;
}
