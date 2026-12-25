// FLAC, in full: an encoder and a decoder written from the standard, RFC 9639.
// Everything the page shows comes from here. No DOM.
//
// A sound is { rate, bits, channels: [Int32Array, ...] }.
// encode() gives { file, frames }. Each frame says how it was made, so that the
// page can show it. decode() turns a file back into a sound, and checks it.

export const BLOCK = 4096;      // samples in each block, as in the reference encoder
export const MOST_WEIGHTS = 12; // the most the streamable subset allows up to 48,000 Hz (section 7)
export const MOST_SPLITS = 6;          // up to 2 ** 6 parts, each with its own Rice parameter
const SMALLEST = 32;            // samples in a part. Smaller ones cost time and save next to nothing

const RATES = [0, 88200, 176400, 192000, 8000, 16000, 22050, 24000, 32000, 44100, 48000, 96000];
const DEPTHS = [0, 8, 12, 0, 16, 20, 24, 32];
// Stereo, by its code in the frame header. "Side" is left less right.
export const LEFT_SIDE = 8, SIDE_RIGHT = 9, MID_SIDE = 10;

// --- bits --------------------------------------------------------------------------

class BitWriter {
  constructor() { this.bytes = new Uint8Array(1 << 16); this.at = 0; }

  room(bits) {
    if ((this.at + bits) / 8 + 1 < this.bytes.length) return;
    const more = new Uint8Array(Math.max(this.bytes.length * 2, Math.ceil((this.at + bits) / 8) + 64));
    more.set(this.bytes);
    this.bytes = more;
  }

  /** The low n bits of a whole number, up to 32. Negative numbers come out as two's complement. */
  put(value, n) {
    this.room(n);
    while (n > 0) {
      const free = 8 - (this.at & 7), take = Math.min(free, n);
      this.bytes[this.at >> 3] |= ((value >>> (n - take)) & ((1 << take) - 1)) << (free - take);
      this.at += take;
      n -= take;
    }
  }

  /** So many noughts, then a one. */
  unary(noughts) {
    this.room(noughts + 1);
    this.at += noughts;
    this.put(1, 1);
  }

  toByte() { this.at = Math.ceil(this.at / 8) * 8; }
  slice(from = 0) { return this.bytes.slice(from, this.at / 8); }
}

class BitReader {
  constructor(bytes, byte = 0) { this.bytes = bytes; this.at = byte * 8; }

  get(n) {
    if (this.at + n > this.bytes.length * 8) throw new Error("The file ends too soon");
    let value = 0;
    while (n > 0) {
      const left = 8 - (this.at & 7), take = Math.min(left, n);
      value = value * (1 << take) + ((this.bytes[this.at >> 3] >> (left - take)) & ((1 << take) - 1));
      this.at += take;
      n -= take;
    }
    return value;
  }

  signed(n) {
    if (!n) return 0;
    const v = this.get(n);
    return v >= 2 ** (n - 1) ? v - 2 ** n : v;
  }

  unary() {
    let noughts = 0;
    while (true) {
      const byte = this.bytes[this.at >> 3];
      if (byte === undefined) throw new Error("The file ends too soon");
      const rest = (byte << (this.at & 7)) & 255;
      if (rest) {
        const more = Math.clz32(rest) - 24;
        this.at += more + 1;
        return noughts + more;
      }
      const skip = 8 - (this.at & 7);
      noughts += skip;
      this.at += skip;
    }
  }
}

// --- checksums ----------------------------------------------------------------------

function crcTable(bits, polynomial) {
  const top = 1 << (bits - 1), mask = 2 ** bits - 1;
  return Uint16Array.from({ length: 256 }, (_, i) => {
    let v = i << (bits - 8);
    for (let k = 0; k < 8; k++) v = v & top ? (v << 1) ^ polynomial : v << 1;
    return v & mask;
  });
}
const TABLE8 = crcTable(8, 0x07), TABLE16 = crcTable(16, 0x8005);

export function crc8(bytes, from, to) {
  let v = 0;
  for (let i = from; i < to; i++) v = TABLE8[v ^ bytes[i]];
  return v;
}
export function crc16(bytes, from, to) {
  let v = 0;
  for (let i = from; i < to; i++) v = ((v << 8) & 0xffff) ^ TABLE16[(v >> 8) ^ bytes[i]];
  return v;
}

const SHIFTS = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];
const SINES = Int32Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32));

/** MD5: a fingerprint of 16 bytes. */
export function md5(bytes) {
  const n = bytes.length, all = new Uint8Array(((n + 72) >> 6) << 6), view = new DataView(all.buffer);
  all.set(bytes);
  all[n] = 128;
  view.setUint32(all.length - 8, (n * 8) >>> 0, true);
  view.setUint32(all.length - 4, Math.floor(n / 2 ** 29), true);
  const state = Int32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476), words = new Int32Array(16);
  for (let at = 0; at < all.length; at += 64) {
    for (let i = 0; i < 16; i++) words[i] = view.getInt32(at + i * 4, true);
    let [a, b, c, d] = state;
    for (let i = 0; i < 64; i++) {
      const round = i >> 4;
      const f = round === 0 ? (b & c) | (~b & d) : round === 1 ? (d & b) | (~d & c) : round === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const word = words[[i, 5 * i + 1, 3 * i + 5, 7 * i][round] & 15];
      const sum = (a + f + SINES[i] + word) | 0, turn = SHIFTS[round][i & 3];
      a = d; d = c; c = b;
      b = (b + ((sum << turn) | (sum >>> (32 - turn)))) | 0;
    }
    state[0] += a; state[1] += b; state[2] += c; state[3] += d;
  }
  return new Uint8Array(state.buffer);
}

/** The samples as the fingerprint wants them: side by side, lowest byte first. */
function plainBytes({ bits, channels }) {
  const size = Math.ceil(bits / 8), n = channels[0].length, out = new Uint8Array(size * n * channels.length);
  let at = 0;
  for (let i = 0; i < n; i++) for (const c of channels) for (let b = 0; b < size; b++) out[at++] = c[i] >> (8 * b);
  return out;
}

// --- guessing --------------------------------------------------------------------------

/** The simple guesses, which every decoder knows (section 9.2.5). Weights for the last few samples, latest first. */
export const SIMPLE = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]];

/** What's wrong with each guess. The first few samples have too little before them to guess from, and stay 0. */
export function mistakes(x, weights, shift = 0) {
  const n = x.length, order = weights.length, out = new Int32Array(n), scale = 2 ** -shift, w = Float64Array.from(weights);
  for (let i = order; i < n; i++) {
    let sum = 0;
    for (let j = 0; j < order; j++) sum += w[j] * x[i - 1 - j];
    out[i] = x[i] - Math.floor(sum * scale);
  }
  return out;
}

/** How alike a stretch is to itself, moved along by 0, 1, 2... samples. Its ends are faded first. */
function likeness(x, most) {
  const n = x.length, edge = n / 4, faded = new Float64Array(n), out = new Float64Array(most + 1);
  for (let i = 0; i < n; i++) {
    const near = Math.min(i + 0.5, n - i - 0.5);
    faded[i] = x[i] * (near < edge ? 0.5 - 0.5 * Math.cos((Math.PI * near) / edge) : 1);
  }
  for (let lag = 0; lag <= most; lag++) {
    let sum = 0;
    for (let i = lag; i < n; i++) sum += faded[i] * faded[i - lag];
    out[lag] = sum;
  }
  return out;
}

/** The best weights for looking back at 1, 2... `most` samples (the Levinson-Durbin recursion). */
export function bestWeights(x, most) {
  const r = likeness(x, Math.min(most, x.length - 1)), all = [];
  let a = [], error = r[0];
  for (let i = 0; i < r.length - 1 && error > 0; i++) {
    let k = r[i + 1];
    for (let j = 0; j < i; j++) k -= a[j] * r[i - j];
    k /= error;
    const old = a;
    a = old.map((v, j) => v - k * old[i - 1 - j]);
    a.push(k);
    error *= 1 - k * k;
    if (!a.every(Number.isFinite)) break;
    all.push(a);
  }
  return all;
}

/** Weights as whole numbers of `precision` bits, to be divided by 2 ** shift. Null if they won't fit. */
export function wholeWeights(weights, precision) {
  const biggest = Math.max(...weights.map(Math.abs)), limit = 2 ** (precision - 1);
  if (!(biggest > 0)) return null;
  const shift = Math.min(15, precision - 2 - Math.floor(Math.log2(biggest)));
  if (shift < 0) return null;
  let carried = 0;  // each rounding error is passed on to the next weight
  const whole = weights.map(v => {
    carried += v * 2 ** shift;
    const q = Math.max(-limit, Math.min(limit - 1, Math.round(carried)));
    carried -= q;
    return q;
  });
  return { whole, shift };
}

// --- short codes for small numbers -------------------------------------------------------

/** Fold negative numbers in between the positive ones: 0, -1, 1, -2, 2 become 0, 1, 2, 3, 4. */
export const fold = v => (v < 0 ? -2 * v - 1 : 2 * v);
export const unfold = u => (u % 2 ? -(u + 1) / 2 : u / 2);

/**
 * Bits to write some mistakes, for each number of bits set aside, k, up to `most`. Whole mistakes, whole answers.
 * Any k below `least` is left at Infinity.
 */
export function costs(wrong, from, to, most, least = 0) {
  const out = new Float64Array(most + 1);
  for (let i = from; i < to; i++) {
    let u = (((wrong[i] << 1) ^ (wrong[i] >> 31)) >>> 0) >>> least;  // fold(), but quicker
    for (let k = least; u && k <= most; k++) {
      out[k] += u;
      u >>>= 1;
    }
  }
  for (let k = 0; k <= most; k++) out[k] = k < least ? Infinity : out[k] + (to - from) * (k + 1);
  return out;
}

/** The k worth trying for any mix of these parts. The best is always close to the size of the mistakes. */
function range(wrong, order, size, most) {
  let low = Infinity, high = 0;
  for (let from = order, end = size; from < wrong.length; from = end, end += size) {
    let sum = 0;
    for (let i = from; i < end; i++) sum += Math.abs(wrong[i]);
    const mean = (2 * sum) / Math.max(1, end - from);
    low = Math.min(low, mean);
    high = Math.max(high, mean);
  }
  const near = v => Math.max(0, Math.min(most, Math.floor(Math.log2(Math.max(1, v)))));
  return [Math.max(0, near(low) - 3), Math.min(most, near(high) + 2)];
}

const lowest = list => list.reduce((best, v, i) => (v < list[best] ? i : best), 0);

/** The cheapest way to split a block's mistakes into parts, each with its own k (section 9.2.7). */
export function split(wrong, order, bits, mostSplits = MOST_SPLITS) {
  const n = wrong.length, wide = bits > 16, most = wide ? 30 : 14;
  let deepest = 0;
  while (deepest < mostSplits && n % (2 << deepest) === 0 && n >> (deepest + 1) >= Math.max(order + 1, SMALLEST)) deepest++;
  // Work out the smallest parts, then add neighbours together.
  const [least, top] = range(wrong, order, n >> deepest, most);
  let parts = Array.from({ length: 1 << deepest }, (_, p) => costs(wrong, p ? p * (n >> deepest) : order, (p + 1) * (n >> deepest), top, least));
  let best;
  for (let depth = deepest; depth >= 0; depth--) {
    const ks = parts.map(lowest), long = ks.some(k => k > 14) ? 5 : 4;
    const total = 6 + parts.reduce((sum, p, i) => sum + long + p[ks[i]], 0);
    if (!best || total < best.bits) best = { bits: total, depth, ks, long };
    parts = Array.from({ length: parts.length >> 1 }, (_, i) => parts[2 * i].map((v, k) => v + parts[2 * i + 1][k]));
  }
  return best;
}

// --- one channel of one block -----------------------------------------------------------

/** How many low bits are 0 in every sample. Some files say 24 bits but only use 16. */
function spare(x) {
  let any = 0;
  for (const v of x) any |= v;
  return any ? 31 - Math.clz32(any & -any) : 0;
}

/** One way to code a block with these weights, and what it costs. */
function attempt(type, x, bits, weights, splits, precision = 0, shift = 0) {
  const order = weights.length, wrong = mistakes(x, weights, shift), parts = split(wrong, order, bits, splits);
  const about = 8 + (type === "made" ? 9 + order * precision : 0);  // which guess, and its weights
  return { type, order, weights, precision, shift, wrong, parts, about, start: order * bits, bits: about + order * bits + parts.bits };
}

/** The precision of the weights, much as the reference encoder picks it. */
const precisionFor = (bits, n) => (bits > 17 ? 14 : n > 4608 ? 13 : n > 2304 ? 12 : n > 1152 ? 11 : 10);

/** Every made-to-measure guess worth trying, for looking back at `from` to `most` samples. */
export function madeToMeasure(x, bits, most, from = 1, splits = MOST_SPLITS) {
  const precision = precisionFor(bits, x.length), out = [];
  for (const weights of bestWeights(x, Math.min(most, x.length - 1))) {
    if (weights.length < from) continue;
    const w = wholeWeights(weights, precision);
    if (w) out.push(attempt("made", x, bits, w.whole, splits, precision, w.shift));
  }
  return out;
}

export const simpleGuesses = (x, bits, splits = MOST_SPLITS) => SIMPLE.filter(w => w.length < x.length).map(w => attempt("simple", x, bits, w, splits));

const cheapest = list => list.reduce((a, b) => (b.bits < a.bits ? b : a));

/**
 * The best way to code one channel of one block. Options: weights (the most to look back at),
 * exactly (look back at just this many, wherever that's possible), simple (only the simple guesses),
 * nought (always guess 0), splits (at most 2 ** this many parts).
 */
export function codeBlock(x, bits, { weights = MOST_WEIGHTS, exactly = 0, simple = false, nought = false, splits = MOST_SPLITS } = {}) {
  if (x.every(v => v === x[0])) return { type: "constant", value: x[0], bits: 8 + bits, order: 0, spare: 0, wrong: new Int32Array(x.length) };
  const unused = spare(x);
  if (unused) { x = x.map(v => v >> unused); bits -= unused; }
  let ways;
  if (exactly) ways = madeToMeasure(x, bits, exactly, exactly, splits);
  if (!ways?.length) ways = nought ? [attempt("simple", x, bits, [], splits)] : [...simpleGuesses(x, bits, splits), ...(simple ? [] : madeToMeasure(x, bits, weights, 1, splits))];
  let best = cheapest(ways);
  const whole = 8 + bits * x.length;
  if (whole < best.bits) best = { type: "whole", order: 0, bits: whole, wrong: x };  // guessing doesn't pay
  return { ...best, bits: best.bits + unused, spare: unused, first: x.slice(0, best.order), depth: bits, x: best.type === "whole" ? x : undefined };
}

/** Write a coded block. `mark` is told what each stretch of bits was for. */
function writeBlock(out, b, mark) {
  const type = { constant: 0, whole: 1, simple: 8 + b.order, made: 31 + b.order }[b.type];
  out.put(type, 7);  // a nought, then six bits
  out.put(b.spare ? 1 : 0, 1);
  if (b.spare) out.unary(b.spare - 1);
  mark("kind");
  if (b.type === "constant") { out.put(b.value, b.bits - 8 - b.spare); return mark("first"); }
  if (b.type === "whole") { for (const v of b.x) out.put(v, b.depth); return mark("first"); }
  for (const v of b.first) out.put(v, b.depth);
  mark("first");
  if (b.type === "made") {
    out.put(b.precision - 1, 4);
    out.put(b.shift, 5);
    for (const w of b.weights) out.put(w, b.precision);
    mark("weights");
  }
  const { depth, ks, long } = b.parts, n = b.wrong.length;
  out.put(long - 4, 2);
  out.put(depth, 4);
  ks.forEach((k, p) => {
    out.put(k, long);
    for (let i = p ? p * (n >> depth) : b.order; i < (p + 1) * (n >> depth); i++) {
      const u = fold(b.wrong[i]);
      out.unary(Math.floor(u / 2 ** k));
      out.put(u, k);
    }
  });
  mark("mistakes");
}

// --- whole files ---------------------------------------------------------------------------

/** A frame's number, in the same variable length as UTF-8. */
function putNumber(out, v) {
  if (v < 128) return out.put(v, 8);
  let more = 1;
  while (v >= 2 ** (6 * more + 6 - more)) more++;
  out.put((0xff00 >> (more + 1)) & 0xff | Math.floor(v / 2 ** (6 * more)), 8);
  for (let i = more - 1; i >= 0; i--) out.put(0x80 | (Math.floor(v / 2 ** (6 * i)) & 63), 8);
}

function writeHeader(out, { n, rate, bits, layout, number }) {
  const from = out.at / 8;
  out.put(0xfff8, 16);  // "a frame starts here", and that blocks are all the same size
  const power = Math.log2(n), known = [576, 1152, 2304, 4608].indexOf(n);
  const size = n === 192 ? 1 : known >= 0 ? 2 + known : Number.isInteger(power) && power >= 8 && power <= 15 ? power : n <= 256 ? 6 : 7;
  const speed = RATES.indexOf(rate) > 0 ? RATES.indexOf(rate) : rate < 65536 ? 13 : 0;
  out.put(size, 4);
  out.put(speed, 4);
  out.put(layout, 4);
  out.put(Math.max(0, DEPTHS.indexOf(bits)), 3);
  out.put(0, 1);
  putNumber(out, number);
  if (size === 6) out.put(n - 1, 8);
  if (size === 7) out.put(n - 1, 16);
  if (speed === 13) out.put(rate, 16);
  out.put(crc8(out.bytes, from, out.at / 8), 8);
}

/** The ways to split two channels up, and the cheapest of them (section 4.2). */
function codeStereo(left, right, bits, options) {
  const side = left.map((v, i) => v - right[i]), mid = left.map((v, i) => (v + right[i]) >> 1);
  const l = codeBlock(left, bits, options), r = codeBlock(right, bits, options);
  if (options.apart) return [1, [l, r], { left: l.bits, right: r.bits }];
  const s = codeBlock(side, bits + 1, options), m = codeBlock(mid, bits, options);
  const [layout, coded] = [[1, [l, r]], [LEFT_SIDE, [l, s]], [SIDE_RIGHT, [s, r]], [MID_SIDE, [m, s]]]
    .reduce((a, b) => (b[1][0].bits + b[1][1].bits < a[1][0].bits + a[1][1].bits ? b : a));
  return [layout, coded, { left: l.bits, right: r.bits, middle: m.bits, side: s.bits }];
}

/** A whole sound as a .flac file. Options: block (samples in each), apart (never share between left and right), and those of codeBlock. */
export function encode(sound, options = {}) {
  const { rate, bits, channels } = sound, { block = BLOCK } = options, total = channels[0].length;
  const out = new BitWriter(), frames = [];
  for (const c of "fLaC") out.put(c.charCodeAt(0), 8);
  out.put(0x80, 8);  // the last block of notes, and the only one: what's needed to play the file
  out.put(34, 24);
  const notes = out.at / 8;
  out.put(block, 16);
  out.put(block, 16);
  out.put(0, 24);  // the smallest and biggest frame, filled in at the end
  out.put(0, 24);
  out.put(rate, 20);
  out.put(channels.length - 1, 3);
  out.put(bits - 1, 5);
  out.put(Math.floor(total / 2 ** 32), 4);
  out.put(total, 32);
  for (const v of md5(plainBytes(sound))) out.put(v, 8);
  for (let start = 0; start < total; start += block) {
    const parts = channels.map(c => c.subarray(start, start + block)), from = out.at / 8, n = parts[0].length;
    const [layout, coded, costs] = channels.length === 2 ? codeStereo(...parts, bits, options)
      : [channels.length - 1, parts.map(p => codeBlock(p, bits, options))];
    writeHeader(out, { n, rate, bits, layout, number: frames.length });
    const marks = [];  // [what for, up to which bit of the frame]
    const mark = what => { const to = out.at - from * 8; if (to > (marks.at(-1)?.[1] ?? 0)) marks.push([what, to]); };
    mark("label");
    coded.forEach(b => writeBlock(out, b, mark));
    out.toByte();
    mark("spare");
    out.put(crc16(out.bytes, from, out.at / 8), 16);
    mark("check");
    for (const b of coded) { delete b.x; delete b.first; }
    frames.push({ start, n, layout, from, size: out.at / 8 - from, blocks: coded, marks, costs });
  }
  const file = out.slice(), sizes = frames.map(f => f.size), view = new DataView(file.buffer);
  const put24 = (at, v) => { view.setUint8(at, v >> 16); view.setUint16(at + 1, v & 0xffff); };
  put24(notes + 4, Math.min(...sizes));
  put24(notes + 7, Math.max(...sizes));
  return { file, frames };
}

// --- decoding ----------------------------------------------------------------------------------

function readBlock(r, n, bits, started) {
  if (r.get(1)) throw new Error("Not a FLAC block");
  const type = r.get(6), unused = r.get(1) ? r.unary() + 1 : 0;
  bits -= unused;
  if (bits < 1) throw new Error("Not a FLAC block");
  const x = bits > 32 ? new Float64Array(n) : new Int32Array(n), scale = 2 ** unused;
  started?.(x);
  const done = () => (unused ? x.map(v => v * scale) : x);
  if (type === 0) return x.fill(r.signed(bits)), done();
  if (type === 1) { for (let i = 0; i < n; i++) x[i] = r.signed(bits); return done(); }
  const simple = type >= 8 && type <= 12, order = simple ? type - 8 : type - 31;
  if ((!simple && type < 32) || order > n) throw new Error("A kind of block that FLAC doesn't have");
  for (let i = 0; i < order; i++) x[i] = r.signed(bits);
  let weights = SIMPLE[order], shift = 0;
  if (!simple) {
    const precision = r.get(4) + 1;
    shift = r.signed(5);
    if (precision === 16 || shift < 0) throw new Error("Weights that FLAC doesn't allow");
    weights = Array.from({ length: order }, () => r.signed(precision));
  }
  const method = r.get(2), depth = r.get(4), long = 4 + method, size = n >> depth;
  if (method > 1 || size * 2 ** depth !== n || size < order) throw new Error("Parts that don't fit the block");
  const back = 2 ** -shift;
  for (let p = 0, i = order; p < 1 << depth; p++) {
    const k = r.get(long), whole = k === 2 ** long - 1, width = whole ? r.get(5) : 0, step = 2 ** k;
    for (const end = (p + 1) * size; i < end; i++) {
      const wrong = whole ? r.signed(width) : unfold(r.unary() * step + r.get(k));
      let guess = 0;
      for (let j = 0; j < order; j++) guess += weights[j] * x[i - 1 - j];
      x[i] = wrong + Math.floor(guess * back);
    }
  }
  return done();
}

/** Undo the sharing between left and right. */
function unshare([a, b], layout) {
  if (layout === LEFT_SIDE) return [a, a.map((v, i) => v - b[i])];
  if (layout === SIDE_RIGHT) return [b.map((v, i) => a[i] + v), b];
  // Mid lost its half when it was rounded down. If side is odd, there was one.
  const twice = i => a[i] * 2 + (Math.abs(b[i]) % 2);
  return [a.map((_, i) => (twice(i) + b[i]) / 2), a.map((_, i) => (twice(i) - b[i]) / 2)];
}

/** The next frame. If `careless`, damage is let through, and whatever was read of the block is kept. */
function readFrame(r, file, info, careless = false) {
  const { n, number, layout, bits, count, from } = readLabel(r, file, info), side = layout === SIDE_RIGHT ? 0 : layout > 7 ? 1 : -1;
  const parts = [];
  try {
    for (let c = 0; c < count; c++) parts[c] = readBlock(r, n, bits + (c === side ? 1 : 0), x => { parts[c] = x; });
    r.at = Math.ceil(r.at / 8) * 8;
    if (crc16(file, from, r.at / 8) !== r.get(16)) throw new Error("A frame is damaged");
  } catch (e) {
    if (!careless) throw e;
    while (parts.length < count) parts.push(new Int32Array(n));
  }
  return { n, number, parts: layout > 7 ? unshare(parts, layout) : parts };
}

/** What a frame's label says. */
function readLabel(r, file, info) {
  const from = r.at / 8;
  if (r.get(15) !== 0x7ffc) throw new Error("A frame doesn't start where it should");
  r.get(1);
  const size = r.get(4), speed = r.get(4), layout = r.get(4), depth = r.get(3);
  r.get(1);
  const lead = r.get(8), more = Math.clz32(~(lead << 24));
  let number = more ? lead & (0x7f >> more) : lead;
  for (let i = 1; i < more; i++) number = number * 64 + (r.get(8) & 63);
  const n = size === 1 ? 192 : size === 6 ? r.get(8) + 1 : size === 7 ? r.get(16) + 1 : size < 6 ? 144 << size : 1 << size;
  if (speed === 12) r.get(8); else if (speed > 12) r.get(16);
  if (crc8(file, from, r.at / 8) !== r.get(8)) throw new Error("A frame's label is damaged");
  if (!size || layout > 10) throw new Error("A frame that FLAC doesn't have");
  const bits = depth ? DEPTHS[depth] : info.bits, count = layout < 8 ? layout + 1 : 2;
  if (bits !== info.bits || count !== info.count) throw new Error("The file changes its format halfway through");
  return { n, number, layout, bits, count, from };
}

/** What a file says about itself, up to the first frame. */
function readNotes(r, file) {
  if (r.get(32) !== 0x664c6143) throw new Error("Not a FLAC file");
  let info, print;
  for (let last = 0; !last;) {
    last = r.get(1);
    const type = r.get(7), length = r.get(24), end = r.at / 8 + length;
    if (type === 0) {
      r.at += 80;
      info = { rate: r.get(20), count: r.get(3) + 1, bits: r.get(5) + 1, total: r.get(36) };
      print = file.slice(r.at / 8, r.at / 8 + 16);
    }
    r.at = end * 8;
  }
  if (!info) throw new Error("Not a FLAC file");
  return { info, print };
}

/**
 * A file back into a sound. `intact` says whether its fingerprint matches (null if it has none).
 * With `seconds`, it stops after about that much, and can't check the fingerprint.
 */
export function decode(file, seconds = Infinity) {
  const r = new BitReader(file), { info, print } = readNotes(r, file), pieces = [];
  let got = 0;
  const enough = seconds * info.rate;
  while ((info.total ? got < info.total : r.at < file.length * 8) && got < enough) {
    const { parts } = readFrame(r, file, info);
    pieces.push(parts);
    got += parts[0].length;
  }
  const channels = Array.from({ length: info.count }, (_, c) => {
    const all = new Int32Array(got);
    let at = 0;
    for (const p of pieces) { all.set(p[c], at); at += p[c].length; }
    return all;
  });
  const sound = { rate: info.rate, bits: info.bits, channels };
  const intact = print.some(Boolean) && got < enough ? md5(plainBytes(sound)).every((v, i) => v === print[i]) : null;
  return { ...sound, intact };
}

/**
 * Get what we can from a damaged file whose blocks are all one size, as ours are. A frame whose checksum is wrong
 * becomes silence, as in the reference decoder, or whatever comes out of it if `careless`. Then it looks for
 * the next label. Gives { channels, lost }: `lost` lists the numbers of the blocks that didn't come through.
 */
export function rescue(file, block = BLOCK, careless = false) {
  const r = new BitReader(file), { info } = readNotes(r, file), top = 2 ** (info.bits - 1);
  const channels = Array.from({ length: info.count }, () => new Int32Array(info.total)), good = new Set();
  let expected = 0;
  const place = ({ number, parts }) => parts.forEach((p, c) => {
    const at = number * block, room = info.total - at;
    channels[c].set(p.subarray(0, room).map(v => Math.max(-top, Math.min(top - 1, v))), at);
  });
  for (let at = r.at / 8; at + 8 < file.length;) {
    if (file[at] !== 0xff || (file[at + 1] & 0xfe) !== 0xf8) { at++; continue; }
    r.at = at * 8;
    let frame;
    try {
      frame = readFrame(r, file, info);
      if (frame.number * block >= info.total) throw new Error("No such block");
      good.add(frame.number);
      expected = frame.number + 1;
      place(frame);
      at = r.at / 8;
    } catch {
      if (careless) {
        r.at = at * 8;
        try {
          frame = readFrame(r, file, info, true);
          if (frame.number === expected) place(frame);
        } catch { /* its label is damaged too, so there's no telling what this was */ }
      }
      at++;
    }
  }
  const lost = Array.from({ length: Math.ceil(info.total / block) }, (_, i) => i).filter(i => !good.has(i));
  return { channels, lost };
}
