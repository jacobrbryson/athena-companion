/**
 * The sound features the voice model was trained on: 80 log-mel bands every
 * 10 ms, Kaldi's way (25 ms povey window, 0.97 pre-emphasis, 20 Hz to
 * 7.6 kHz), with the clip's own average taken out. Checked against Kaldi's
 * output in scripts/groupVoices.test.mjs.
 */
export const RATE = 16000;
export const BANDS = 80;
const FRAME = 400;
const SHIFT = 160;
const FFT = 512;

const mel = (hz: number) => 1127 * Math.log(1 + hz / 700);

const WINDOW = Float64Array.from({ length: FRAME }, (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1))) ** 0.85);

/** One triangular filter per band: its first FFT bin and the weights from there. */
const FILTERS = (() => {
  const low = mel(20);
  const step = (mel(RATE / 2 - 400) - low) / (BANDS + 1);
  return Array.from({ length: BANDS }, (_, b) => {
    const left = low + b * step, mid = left + step, right = mid + step;
    let first = -1;
    const weights: number[] = [];
    for (let k = 0; k < FFT / 2; k++) {
      const m = mel((k * RATE) / FFT);
      if (m <= left || m >= right) continue;
      if (first < 0) first = k;
      weights.push(m <= mid ? (m - left) / step : (right - m) / step);
    }
    return { first: Math.max(first, 0), weights };
  });
})();

const COS = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT));
const SIN = Float64Array.from({ length: FFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / FFT));

function fft(re: Float64Array, im: Float64Array) {
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; }
  }
  for (let size = 2; size <= FFT; size *= 2) {
    const half = size / 2, stride = FFT / size;
    for (let at = 0; at < FFT; at += size) {
      for (let k = 0; k < half; k++) {
        const c = COS[k * stride], s = SIN[k * stride], a = at + k, b = a + half;
        const r = re[b] * c - im[b] * s, q = re[b] * s + im[b] * c;
        re[b] = re[a] - r; im[b] = im[a] - q;
        re[a] += r; im[a] += q;
      }
    }
  }
}

/** `pcm` is -1..1 at 16 kHz. Returns frames × 80, row by row. */
export function fbank(pcm: Float32Array): { data: Float32Array; frames: number } {
  const frames = Math.floor((pcm.length + SHIFT / 2) / SHIFT);
  const data = new Float32Array(frames * BANDS);
  const re = new Float64Array(FFT), im = new Float64Array(FFT), x = new Float64Array(FRAME);
  const n = pcm.length;
  for (let f = 0; f < frames; f++) {
    const start = f * SHIFT + SHIFT / 2 - FRAME / 2;
    let mean = 0;
    for (let i = 0; i < FRAME; i++) {
      // The ends are mirrored, as Kaldi does.
      let at = start + i;
      while (at < 0 || at >= n) at = at < 0 ? -at - 1 : 2 * n - 1 - at;
      x[i] = pcm[at] * 32768;
      mean += x[i];
    }
    mean /= FRAME;
    for (let i = 0; i < FRAME; i++) x[i] -= mean;
    re.fill(0); im.fill(0);
    for (let i = FRAME - 1; i > 0; i--) re[i] = (x[i] - 0.97 * x[i - 1]) * WINDOW[i];
    re[0] = x[0] * 0.03 * WINDOW[0];
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      const { first, weights } = FILTERS[b];
      let e = 0;
      for (let k = 0; k < weights.length; k++) e += weights[k] * (re[first + k] ** 2 + im[first + k] ** 2);
      data[f * BANDS + b] = Math.log(Math.max(e, 1.1920929e-7));
    }
  }
  for (let b = 0; b < BANDS; b++) {
    let sum = 0;
    for (let f = 0; f < frames; f++) sum += data[f * BANDS + b];
    for (let f = 0; f < frames; f++) data[f * BANDS + b] -= sum / frames;
  }
  return { data, frames };
}
