/**
 * The voice matcher, off the page's main thread. Audio comes in, letters and
 * finished stretches go out; voiceprints never leave this worker, and closing
 * it is what erases them.
 */
import * as ort from 'onnxruntime-web/wasm';
import { BANDS, fbank } from './fbank';
import { GroupListener } from './listener';

let listener: GroupListener | null = null;

async function load(model: string, wasm: string) {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { wasm };
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  const embed = async (pcm: Float32Array) => {
    const { data, frames } = fbank(pcm);
    const out = await session.run({ feats: new ort.Tensor('float32', data, [1, frames, BANDS]) });
    return out.embs.data as Float32Array;
  };
  await embed(new Float32Array(16000)); // the first run is the slow one
  listener = new GroupListener(embed, (heard) => {
    if (heard.type === 'utterance') postMessage(heard, { transfer: [heard.pcm.buffer] });
    else postMessage(heard);
  });
}

onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.type === 'load') {
    load(m.model, m.wasm).then(() => postMessage({ type: 'ready' }), (err) => postMessage({ type: 'failed', why: String(err?.message || err) }));
  } else if (m.type === 'audio') void listener?.feed(new Int16Array(m.pcm));
  else if (m.type === 'named') { if (listener) listener.named = new Set(m.letters); }
  else if (m.type === 'enroll') postMessage({ type: 'enrolled', utterance: m.utterance, letter: listener?.enroll(m.utterance) ?? null });
  else if (m.type === 'finish') void (listener?.finish() ?? Promise.resolve()).then(() => postMessage({ type: 'finished' }));
};
