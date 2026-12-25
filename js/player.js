// Playing and capturing sound. Only one sound plays at a time across the page,
// nothing plays until the reader asks, and it never gets louder than CEILING.
// Follows Sound, Squeezed's player.js, but each sound has its own rate.

import { decode } from "./flac.js";
import { prepare, random, RATE } from "./sounds.js";
import { readWav } from "./wav.js";

const CEILING = 0.6;
const FADE = 0.02;    // seconds: long enough to hide clicks
const LEAD = 0.03;    // seconds ahead that changes are planned
const FADE_IN = 0.6;  // seconds, when a sound starts

let context, stopOther;

/** Browsers only allow sound after a tap, so this is called from one. */
function ready() {
  if (!context) {
    try { context = new AudioContext({ sampleRate: RATE }); } catch { context = new AudioContext(); }
  }
  if (context.state !== "running") context.resume();
  return context;
}

/**
 * Some headphone adapters doze off in silence, and lose the start of the next sound. So
 * while anything plays, a rumble too faint and low to hear goes out beside it. It's steady,
 * whatever is chosen and wherever the volume is, so it can't give anything away.
 */
const HUM = 0.001;  // -60 dB: still more than nothing with the phone turned down by 40 dB
let hum, resting;

function makeHum(ctx) {
  const n = ctx.sampleRate * 4, next = random(5), x = Float32Array.from({ length: n }, () => next() * 2 - 1);
  const keep = Math.exp((-2 * Math.PI * 40) / ctx.sampleRate);  // smooths away all but the lowest pitches
  for (let pass = 0; pass < 2; pass++) {
    let y = 0;
    for (let i = 0; i < n; i++) y = y * keep + x[i];  // a lap to settle, so that the loop has no seam
    for (let i = 0; i < n; i++) x[i] = y = y * keep + x[i];
    const middle = x.reduce((a, v) => a + v, 0) / n;
    const size = Math.sqrt(x.reduce((a, v) => a + (v - middle) ** 2, 0) / n);
    for (let i = 0; i < n; i++) x[i] = (x[i] - middle) / size;
  }
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  buffer.copyToChannel(x, 0);
  return buffer;
}

let humBuffer;
function keepAwake(ctx) {
  clearTimeout(resting);
  if (hum) return;
  humBuffer ??= makeHum(ctx);
  const source = ctx.createBufferSource(), gain = ctx.createGain();
  source.buffer = humBuffer;
  source.loop = true;
  gain.gain.value = 0;
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(HUM, ctx.currentTime + 0.2);
  source.connect(gain).connect(ctx.destination);
  source.start();
  hum = { source, gain };
}

/** Stop it soon, unless something else starts first. */
function letRest() {
  clearTimeout(resting);
  resting = setTimeout(() => {
    if (!hum) return;
    const { source, gain } = hum, t = context.currentTime;
    hum = null;
    gain.gain.setValueAtTime(HUM, t);
    gain.gain.linearRampToValueAtTime(0, t + 0.2);
    source.stop(t + 0.2);
  }, 1000);
}

/** Call from the tap itself when the sound isn't ready yet, so it may play later. */
export const allowSound = () => { ready(); };

export class Player {
  /** onStop is called when something else on the page starts playing. */
  constructor(onStop) {
    this.onStop = onStop;
    this.volume = 0.5;
  }

  get playing() { return !!this.source; }

  /**
   * Start, or swap to other samples at the same moment. `from` is 0-1.
   * Starting fades in gently, a little before `from`, so that the moment asked for is
   * heard in full. Swaps are quick. `rate` is the speed: 1 is normal.
   * `pace` is the sound's own samples a second.
   */
  play(samples, pace, from, starting = false, rate = 1) {
    const ctx = ready();
    if (!this.out) {
      this.out = ctx.createGain();
      this.out.gain.value = this.loudness();
      this.out.connect(ctx.destination);
    }
    keepAwake(ctx);
    const sides = Array.isArray(samples) ? samples : [samples];  // stereo comes as [left, right]
    // Copied first, as it takes time and everything after this is against the clock.
    const buffer = ctx.createBuffer(sides.length, sides[0].length, pace);
    sides.forEach((side, c) => buffer.copyToChannel(side, c));
    const carryOn = this.playing, t = this.end();
    if (starting) {
      if (stopOther && stopOther !== this.onStop) stopOther();
      stopOther = this.onStop;
      this.fade = ctx.createGain();
      this.fade.gain.value = 0;
      this.fade.gain.setValueAtTime(0, t);
      this.fade.gain.linearRampToValueAtTime(1, t + FADE_IN);
      this.fade.connect(this.out);
    }
    if (!carryOn) this.length = buffer.duration;
    const at = carryOn ? this.position(t) : starting ? Math.max(0, from - (FADE_IN * rate) / this.length) : from;
    this.length = buffer.duration;
    const offset = Math.round(at * buffer.length) % buffer.length;  // a whole sample, so that both sounds line up
    this.source = ctx.createBufferSource();
    this.source.buffer = buffer;
    this.source.loop = true;
    this.source.playbackRate.value = this.rate = rate;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.gain.setValueAtTime(0, t);
    this.gain.gain.linearRampToValueAtTime(1, t + FADE);
    this.source.connect(this.gain).connect(this.fade);
    this.source.start(t, offset / pace);
    this.zero = t - offset / pace / rate;
    this.begins = t;
    this.free = t + FADE;
    this.full = 1;
  }

  // Squared, because hearing isn't linear: halfway then sounds about half as loud.
  loudness() { return CEILING * this.volume ** 2; }

  setVolume(v) {
    this.volume = v;
    this.out?.gain.setTargetAtTime(this.loudness(), context.currentTime, 0.02);
  }

  /** Whether the browser is really letting sound out. */
  get blocked() { return this.playing && context.state !== "running"; }

  /** How far through, 0-1, now or at a time to come. */
  position(t = context.currentTime) { return ((((t - this.zero) * this.rate) / this.length) % 1 + 1) % 1; }

  /** How far through the reader is hearing, 0-1. Wireless headphones can be a good way behind. */
  heard() { return this.position(Math.max(this.begins, context.currentTime - (context.outputLatency || 0))); }

  silence() {
    if (!this.source) return;
    this.end();
    letRest();
  }

  /**
   * Fade out what's playing, and say when the next sound should start. Its fade in is the
   * mirror image of this fade out, so the two always add up. Times are on an exact sample,
   * and a little ahead, so that both are in place before the browser gets there. A crossfade
   * always finishes before the next one starts, so there are never three sounds at once.
   */
  end() {
    const soon = Math.ceil((context.currentTime + LEAD) * context.sampleRate) / context.sampleRate;
    const { source, begins } = this;
    this.source = null;
    if (source && begins > soon) {  // it hasn't started, so the next sound can take its place
      source.stop();
      return (this.free = begins);
    }
    const t = Math.max(soon, this.free ?? 0);
    if (source) {
      const { gain } = this.gain;
      gain.setValueAtTime(this.full, t);
      gain.linearRampToValueAtTime(0, t + FADE);
      source.stop(t + FADE);
    }
    return (this.free = t);
  }
}

// --- sound files and the microphone: never uploaded, never stored --------------

const CAN_READ = [[0x664c6143, decode], [0x52494646, readWav]];  // "fLaC" and "RIFF"
const LOOK_AT = 15;  // seconds from the start: enough for the 8 we use, after any silence

/**
 * The reader's file. FLAC and most WAV files are read here, number for number. Anything else
 * goes through the browser, which hands back fractions, so those are rounded to 16 bits.
 */
export async function readSound(blob) {
  if (blob.size > 100e6) throw new Error("Too big");
  const buffer = await blob.arrayBuffer(), bytes = new Uint8Array(buffer);
  const start = bytes.length > 4 ? new DataView(buffer).getUint32(0) : 0;
  for (const [mark, read] of CAN_READ) {
    if (mark !== start) continue;
    try {
      const sound = read(bytes, LOOK_AT);
      if (sound.bits > 24 || sound.rate < 8000 || sound.rate > 96000) break;
      try { return prepare({ ...sound, exact: true }); } catch { return prepare({ ...read(bytes), exact: true }); }  // a long silence
    } catch { /* the browser may still manage */ }
  }
  const audio = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(buffer);
  return prepare(rounded(Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c)), RATE));
}

/** Fractions from -1 to 1 as 16-bit whole numbers. */
const rounded = (channels, rate) => ({ rate, bits: 16, channels: channels.map(c =>
  Int32Array.from(c, v => Math.max(-32768, Math.min(32767, Math.round(v * 32768))))) });

/**
 * Record from the microphone for a few seconds, straight from its samples: a browser's own
 * recorder would squeeze them first, and lose some. Nothing is played back while recording,
 * so it can't howl. onStart runs once the reader has allowed it.
 */
export async function record(seconds, onStart) {
  stopOther?.();
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const ctx = new AudioContext();
  try {
    await ctx.audioWorklet.addModule(new URL("./mic-worklet.js", import.meta.url));
    const listener = new AudioWorkletNode(ctx, "mic", { numberOfOutputs: 1, outputChannelCount: [1] }), pieces = [];
    listener.port.onmessage = e => pieces.push(e.data);
    ctx.createMediaStreamSource(stream).connect(listener).connect(ctx.destination);  // the worklet's output is silent
    await ctx.resume();
    onStart();
    await new Promise(r => setTimeout(r, seconds * 1000));
    const all = new Float32Array(pieces.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    for (const p of pieces) { all.set(p, at); at += p.length; }
    return prepare(rounded([all], ctx.sampleRate));
  } finally {
    stream.getTracks().forEach(t => t.stop());
    ctx.close();
  }
}
