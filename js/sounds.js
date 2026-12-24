// The sounds to try things on: music made here in code, a public-domain voice,
// and the reader's own.
//
// A sound is { rate, bits, samples, sides, exact }. `samples` is one channel of whole numbers,
// just as a file would hold them. If it's in stereo, `sides` holds [left, right].
// `exact` means that the reader's file was read number for number.

import { away } from "./away.js";
import { decode } from "./flac.js";

export const RATE = 44100;  // samples a second on a CD, and in the music made here
export const SECONDS = 8;
const LENGTH = RATE * SECONDS;

/** Random numbers that come out the same every time (mulberry32). */
export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHAKER = 0.75;

/** A filter that keeps the pitches around `centre` (in Hz). Low q is wide. */
function bandpass(centre, q) {
  const w = (2 * Math.PI * centre) / RATE, a = Math.sin(w) / (2 * q), k = 1 / (1 + a);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return x => {
    const y = k * (a * (x - x2) + 2 * Math.cos(w) * y1 - (1 - a) * y2);
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/**
 * Four bars of made-up music, as [left, right]: plucked notes, a bass, a drum and a shaker.
 * `alike` puts everything nearer the middle, as in most songs. The notes swap sides, each with an echo on the other, and the shaker is on the right.
 */
function music(alike = false) {
  const middle = new Float32Array(LENGTH), left = new Float32Array(LENGTH), right = new Float32Array(LENGTH);
  const shaker = new Float32Array(LENGTH), next = random(5);
  const add = (out, at, seconds, f) => {
    const start = Math.round(at * RATE), n = Math.round(seconds * RATE);
    for (let i = 0; i < n; i++) out[(start + i) % LENGTH] += f(i / RATE) * Math.min(1, (n - i) / 400);
  };
  const pluck = (out, step, at, loud, life, harmonics) => {
    const f = 220 * 2 ** (step / 12), start = Math.round(at * RATE);
    for (let h = 1; h <= harmonics && f * h < 16000; h++) {
      // A dying note is a point going round a shrinking circle: turn and shrink
      // it a little per sample. Higher harmonics die away sooner.
      const shrink = Math.exp(-h / (life * RATE)), turn = (2 * Math.PI * f * h) / RATE;
      const c = Math.cos(turn) * shrink, s = Math.sin(turn) * shrink;
      let x = loud / h ** 1.3, y = 0;
      const end = Math.min(3, (8 * life) / h) * RATE, attack = 0.002 * RATE;
      for (let i = 0, j = start; i < end; i++, j++) {
        if (j >= LENGTH) j -= LENGTH;  // tails run on into the loop's start
        out[j] += y * Math.min(1, i / attack, (end - i) / 400);
        const turned = x * c - y * s;
        y = x * s + y * c;
        x = turned;
      }
    }
  };
  const chords = [[0, 3, 7, 12], [-4, 0, 3, 8], [3, 7, 10, 15], [-2, 2, 5, 10]];
  const order = [0, 2, 3, 1, 2, 3, 1, 2];
  chords.forEach((chord, bar) => {
    order.forEach((n, i) => pluck(i % 2 ? right : left, chord[n] + (i > 4 ? 12 : 0), bar * 2 + i * 0.25, i % 4 ? 0.3 : 0.42, 0.4, 14));
    pluck(middle, chord[0] - 24, bar * 2, 0.6, 0.8, 6);
    pluck(middle, chord[0] - 24, bar * 2 + 1.25, 0.45, 0.6, 6);
    for (let beat = 0; beat < 4; beat += 2) {  // a soft drum, falling in pitch
      add(middle, bar * 2 + beat / 2, 0.25, t => 0.75 * Math.exp(-t / 0.06) * Math.sin(2 * Math.PI * (48 * t + 5 * (1 - Math.exp(-t / 0.03)))));
    }
    // A shaker: bursts of noise around 7,000 Hz. They fall between the notes,
    // where they're easy to hear, soft and strong by turns. More than this gets annoying.
    for (let i = 0; i < 8; i++) {
      const loud = i % 2 ? SHAKER : SHAKER * 0.4, hiss = bandpass(7000, 0.9);
      add(shaker, bar * 2 + i * 0.25 + 0.125, 0.12, t => loud * hiss(next() * 2 - 1) * Math.min(1, t / 0.012) * Math.exp(-t / 0.04));
    }
  });
  const late = Math.round(RATE * 0.375);
  const [close, across, echo] = alike ? [0.53, 0.47, 0.06] : [0.72, 0.28, 0.25];
  const mix = (near, far, shake) => near.map((v, i) =>
    middle[i] + close * v + across * far[i] + echo * far[(i - late + LENGTH) % LENGTH] + shake * shaker[i]);
  const sides = alike ? [mix(left, right, 0.48), mix(right, left, 0.52)] : [mix(left, right, 0.1), mix(right, left, 0.9)];
  let peak = 0;
  for (const side of sides) for (const v of side) peak = Math.max(peak, Math.abs(v));
  return sides.map(side => side.map(v => (v * 0.7) / peak));
}

/**
 * As 16-bit whole numbers, with a hiss too faint to hear (about -64 dB). Real recordings always have
 * some, and it's what FLAC spends most of its bits on. Without it this music would shrink too well.
 */
function recorded(side, seed, loud = 20) {
  const next = random(seed), hiss = () => loud * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return Int32Array.from(side, v => Math.round(v * 32767 + hiss()));
}
const both = (a, b) => a.map((v, i) => (v + b[i]) >> 1);

/** Some of the hiss is on both sides and some isn't, as when a singer's microphone is mixed into the middle. */
const close = () => music(true).map(side => recorded(side, 72)).map((side, i) => {
  const own = recorded(new Float32Array(side.length), 73 + i, 8);
  return side.map((v, j) => v + own[j]);
});

const made = {};
export const SOUNDS = {
  music: { label: "Music, made in code", compose: () => {
    const sides = music().map((side, i) => recorded(side, 70 + i));
    return { rate: RATE, bits: 16, samples: both(...sides), sides };
  } },
  close: { label: "Music, with sides alike", compose: () => {
    const sides = close();
    return { rate: RATE, bits: 16, samples: both(...sides), sides };
  } },
  voice: {
    label: "A voice",
    make: async () => {
      const file = await fetch("sounds/voice.flac");
      if (!file.ok) throw new Error(`voice.flac: ${file.status}`);
      return prepare(decode(new Uint8Array(await file.arrayBuffer())));
    },
  },
};

export const MENU = ["music", "voice"];

/** Up to 8 seconds of a decoded sound, starting where it does, with one channel made from both. */
export function prepare({ rate, bits, channels, exact = false }) {
  const quiet = 0.01 * 2 ** (bits - 1);
  const begins = channels.map(c => c.findIndex(v => Math.abs(v) > quiet)).filter(i => i >= 0);
  if (!begins.length) throw new Error("Silent");
  const start = Math.max(0, Math.min(...begins) - Math.round(rate * 0.05));
  const cut = channels.map(c => c.slice(start, start + rate * SECONDS)), n = cut[0].length;
  if (n < rate / 2) throw new Error("Too short");
  const samples = cut.length === 1 ? cut[0] : cut[0].map((_, i) => Math.floor(cut.reduce((sum, c) => sum + c[i], 0) / cut.length));
  return { rate, bits, samples, exact, sides: cut.length === 2 ? cut : undefined };
}

// The reader's own sound, shared by the sections that take one, until the page closes.
export const own = { count: 0, listeners: [] };
export function setOwnSound(sound) {
  made.own = sound;
  own.count++;
  own.listeners.forEach(f => f());
}

const making = {};
/** Make or fetch a sound. Once done, `soundNow` has it at once. */
export async function getSound(name) {
  return (made[name] ??= await (making[name] ??= SOUNDS[name].compose ? away({ make: name }, () => SOUNDS[name].compose()) : SOUNDS[name].make())
    .finally(() => delete making[name]));
}
export const soundNow = name => made[name];

/** A name for a sound's exact contents, for remembering results made from it. */
export const soundKey = name => (name === "own" ? `own${own.count}` : name);
