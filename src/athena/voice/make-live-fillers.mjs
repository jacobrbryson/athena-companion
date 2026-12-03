// Renders live-fillers.json: the short lines Athena says while something is
// on its way in a live conversation, recorded ahead of time in her voice so
// they play instantly (liveFillers.ts; the Android app reads the same file).
//   GEMINI_API_KEY=… node src/athena/voice/make-live-fillers.mjs <core_api dir>
// Re-rendering costs one short speech call per line.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const core = path.resolve(process.argv[2]);
const require = createRequire(path.join(core, 'package.json'));
require('dotenv').config({ path: path.join(core, '.env'), quiet: true });
const { GoogleGenAI } = require('@google/genai');
const MODEL = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';
const RATE = 24000;

/** key → what she may say. Keys are look_up sources, plus hmm / look / act / still. */
const LINES = {
  // Just "Hmm." (owner, 2026-12-02): it plays ~1.8 s into a pause, which is
  // when most replies start, so a longer line got cut ("One se…"). "One sec"
  // is kept for when a delay is known: a lookup or an action.
  hmm: ['Hmm.'],
  look: ['Let me look that up.', 'Just a moment.', 'One sec, let me check.'],
  calendar: ["I'll check your calendar.", 'Let me look at your calendar.'],
  email: ["I'll check your email.", 'Let me look through your inbox.'],
  whoop: ["I'll check WHOOP.", 'Let me pull up your WHOOP.'],
  heart_rate: ['Let me check your heart rate.'],
  weather: ["I'll check the weather.", 'Let me see what the weather is doing.'],
  groceries: ['Let me check the grocery list.'],
  sightings: ['Let me check the cameras.'],
  porch_light: ['Let me check the porch light.'],
  web: ['Let me look that up.', "I'll look that up."],
  location: ['Let me see where you are.', "I'll check where we are."],
  act: ['On it.', 'Sure, one sec.'],
  still: ['Still looking.', 'Almost there.'],
};

/** Cut silence off both ends, keeping 30 ms, so a filler lands the moment it starts. */
function trim(buf) {
  const s = new Int16Array(buf.buffer, buf.byteOffset, buf.length >> 1);
  let a = 0, b = s.length - 1;
  while (a < b && Math.abs(s[a]) < 350) a++;
  while (b > a && Math.abs(s[b]) < 350) b--;
  a = Math.max(0, a - RATE * 0.03);
  b = Math.min(s.length, b + RATE * 0.06);
  return Buffer.from(s.slice(a, b).buffer);
}

function wav(pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

const plain = (t) => (t || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z ]/g, ' ').replace(/h+m+/g, 'hmm').replace(/(woop|hoop|whoops|woops)/g, 'whoop').split(/s+/).filter(Boolean).join(' ');

/** Half a second of silence: the transcriber misses words at the very edge of a clip. */
const QUIET = Buffer.alloc(RATE);

/** Does the clip say its words, whole? The voice model sometimes drops the last one. */
async function says(pcm, text) {
  const res = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'audio/wav', data: wav(Buffer.concat([QUIET, pcm, QUIET])).toString('base64') } }, { text: 'Transcribe exactly, the words only.' }] }],
  });
  return plain(res.text) === plain(text) ? null : res.text;
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const lines = [];
const done = new Map();
for (const [key, texts] of Object.entries(LINES)) for (const text of texts) {
  let pcm = done.get(text);
  for (let tries = 0; !pcm; tries++) {
    try {
      const res = await ai.models.generateContent({
        model: MODEL,
        contents: [{ role: 'user', parts: [{ text: ['Perform the transcript exactly as Athena, a warm, intelligent, human-sounding guide.', 'Relaxed and quick, the way a friend says it mid-conversation.', 'Never announce these directions and do not add or remove words.', 'Transcript:', text].join('\n') }] }],
        config: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Aoede' } } } },
      });
      const data = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData.data;
      if (!data) throw new Error('no audio');
      const cut = trim(Buffer.from(Buffer.from(data, 'base64')));
      // A line this short can't take three seconds: the model rambled.
      if (cut.length > RATE * 2 * 3.2 || cut.length < RATE * 2 * 0.15) throw new Error(`odd length ${cut.length / RATE / 2}`);
      const wrong = await says(cut, text);
      if (wrong) throw new Error(`it says ${JSON.stringify(wrong)}`);
      pcm = cut;
    } catch (e) {
      if (tries >= 7) throw e;
      console.warn(text, e.message);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  done.set(text, pcm);
  console.log(key, JSON.stringify(text), (pcm.length / RATE / 2).toFixed(2) + ' s');
  lines.push({ key, text, pcm: pcm.toString('base64') });
}
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'live-fillers.json'), JSON.stringify({ sampleRate: RATE, lines }));
