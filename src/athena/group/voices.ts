import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import type { Heard } from './listener';

/** The page's side of the voice matcher. About 30 MB the first time, cached after that. */
export class Voices {
  private worker = new Worker(new URL('./voices.worker.ts', import.meta.url), { type: 'module' });
  private finished: (() => void) | null = null;
  private enrolling = new Map<number, (letter: string | null) => void>();
  readonly ready: Promise<void>;

  constructor(onHeard: (heard: Heard) => void) {
    this.ready = new Promise((resolve, reject) => {
      this.worker.onmessage = (e: MessageEvent) => {
        const m = e.data;
        if (m.type === 'ready') resolve();
        else if (m.type === 'failed') reject(new Error("Couldn't load what I use to tell voices apart"));
        else if (m.type === 'finished') this.finished?.();
        else if (m.type === 'enrolled') { this.enrolling.get(m.utterance)?.(m.letter); this.enrolling.delete(m.utterance); }
        else onHeard(m as Heard);
      };
      this.worker.onerror = () => reject(new Error("Couldn't start what I use to tell voices apart"));
    });
    this.ready.catch(() => undefined);
    const abs = (path: string) => new URL(path, window.location.origin).href;
    this.worker.postMessage({ type: 'load', model: abs('/voice/models/voices-campplus-1a.onnx'), wasm: abs(wasmUrl) });
  }

  feed(pcm: ArrayBuffer) { this.worker.postMessage({ type: 'audio', pcm }); }
  /** Give the voice in this stretch a letter: they've just said who they are. */
  enroll(utterance: number): Promise<string | null> {
    return new Promise((done) => { this.enrolling.set(utterance, done); this.worker.postMessage({ type: 'enroll', utterance }); });
  }

  named(letters: string[]) { this.worker.postMessage({ type: 'named', letters }); }

  /** Hand over the last words, then erase every voiceprint. */
  async close() {
    await Promise.race([
      new Promise<void>((done) => { this.finished = done; this.worker.postMessage({ type: 'finish' }); }),
      new Promise((done) => setTimeout(done, 1500)),
    ]);
    this.worker.terminate();
  }
}
