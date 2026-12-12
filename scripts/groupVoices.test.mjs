import test from 'node:test';
import assert from 'node:assert/strict';
import { BANDS, fbank } from '../src/athena/group/fbank.ts';
import { GroupListener, VoiceBook } from '../src/athena/group/listener.ts';

// What kaldi-native-fbank gives for the same signal: frames 0, 20 and the last, every tenth band.
const KALDI = { frames: 50, rows: {"0": [2.838, 2.682, 7.51, 12.598, 5.199, 7.083, 11.463, 9.974], "20": [-0.637, -0.123, -0.403, -0.907, 8.687, -3.486, -0.557, -1.064], "49": [3.083, 2.893, 11.349, 10.284, 4.504, 15.299, 13.036, 10.816]} };

test('the features match the ones the model was trained on', () => {
  const pcm = Float32Array.from({ length: 8000 }, (_, i) => {
    const t = i / 16000;
    return Math.round(8000 * Math.sin(2 * Math.PI * 220 * t) + 4000 * Math.sin(2 * Math.PI * 1330 * t * (1 + t))) / 32768;
  });
  const { data, frames } = fbank(pcm);
  assert.equal(frames, KALDI.frames);
  for (const [f, row] of Object.entries(KALDI.rows)) row.forEach((v, i) => assert.ok(Math.abs(v - data[f * BANDS + i * 10]) < 0.02, `frame ${f} band ${i * 10}`));
});

// Made-up prints: each person is an axis, plus a little of something else.
const print = (who, other = 0.2) => { const v = new Float32Array(8); v[who] = 1; v[7] = other; return v; };

test('a voice keeps its letter, a new one gets the next, and in between is not sure', () => {
  const book = new VoiceBook();
  assert.equal(book.hear(print(0), 1), null, 'one second is too little for somebody new');
  assert.equal(book.hear(print(0), 3), 'A');
  assert.equal(book.hear(print(1), 3), 'B');
  assert.equal(book.hear(print(0, 0.4), 1), 'A');
  const both = new Float32Array(8); both[0] = 1; both[1] = 0.95;
  assert.equal(book.hear(both, 3), null);
  book.forget();
  assert.equal(book.hear(print(1), 3), 'A', 'nothing is left after forget()');
});

test('two letters that were one person are joined, unless the later one has a name', () => {
  const same = () => { const b = new VoiceBook(); b.hear(print(0), 3); b.enroll(print(1), 3); b.learn('B', print(0), 30); return b; };
  assert.deepEqual(same().merge(), [{ from: 'B', to: 'A' }]);
  assert.deepEqual(same().merge(new Set(['B'])), []);
});

/** 100 ms of "speech" by one person: the level says who it is. */
const chunk = (who) => new Int16Array(1600).fill(who ? who * 1000 : 0);
async function hear(script) {
  const out = [];
  const listener = new GroupListener(async (pcm) => {
    const v = new Float32Array(8);
    for (const x of pcm) { const who = Math.round((x * 32768) / 1000); if (who) v[who] += 1; }
    return v;
  }, (h) => out.push(h));
  for (const [who, tenths] of script) for (let i = 0; i < tenths; i++) await listener.feed(chunk(who));
  await listener.finish();
  return { out, listener, said: out.filter((h) => h.type === 'utterance').map((h) => h.letter) };
}

test('people taking turns', async () => {
  assert.deepEqual((await hear([[1, 30], [0, 8], [2, 30], [0, 8], [1, 15], [0, 8]])).said, ['A', 'B', 'A']);
});

test('one person cutting in with no pause is two stretches', async () => {
  const { said, out } = await hear([[1, 40], [2, 40], [0, 8]]);
  assert.deepEqual(said, ['A', 'B']);
  const [a] = out.filter((h) => h.type === 'utterance');
  assert.ok(Math.abs(a.pcm.length / 16000 - 4) < 0.5);
});

test('someone who names themselves in an unclear stretch gets a letter', async () => {
  const { listener, out } = await hear([[1, 12], [0, 8]]);
  const u = out.find((h) => h.type === 'utterance');
  assert.equal(u.letter, null);
  assert.equal(listener.enroll(u.utterance), 'A');
});

test('a cough is not somebody talking', async () => {
  assert.deepEqual((await hear([[0, 5], [1, 2], [0, 8]])).said, []);
});
