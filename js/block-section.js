// Section 5: how long a block should be.

import { minus, prepare, roundBelow, sideAxis, text, wave } from "./charts.js";
import { BLOCK } from "./flac.js";
import { biggest, kB, original } from "./sections.js";
import { flac, makeFlac, SoundDemo } from "./sound-demo.js";
import { soundKey, soundNow } from "./sounds.js";

export const LENGTHS = [512, 1024, 2048, 4096, 8192, 16384];
const WINDOW = 32768;  // samples shown: two of the longest blocks

const options = block => (block === BLOCK ? {} : { block });  // so that the usual length is shared with other sections
/** Bytes in the whole file, and how many of them aren't mistakes. */
const measured = ({ file, frames }) =>
  ({ all: file.length, rest: file.length - frames.reduce((sum, f) => sum + (f.blocks[0].parts?.bits ?? 0), 0) / 8 });

export class BlockSection extends SoundDemo {
  constructor(root, config) {
    super(root, config);
    this.sizes = new Map();
  }

  compute({ sound, block }) {
    const made = flac(sound, options(block)), key = soundKey(sound);
    this.sizes.set(`${key} ${block}`, measured(made));
    clearTimeout(this.later);
    this.later = setTimeout(() => this.others(sound, key), 200);
    return { made, versions: { original: original(sound) } };
  }

  /** Find the size with every other length, one at a time, so that the sliders never wait long. */
  async others(sound, key) {
    if (this.busy) return;
    this.busy = true;
    try {
      for (const block of LENGTHS.toReversed()) {
        if (this.sizes.has(`${key} ${block}`) || soundKey(sound) !== key) continue;
        this.sizes.set(`${key} ${block}`, measured(await makeFlac(sound, options(block))));
        this.schedule();
        if (this.settled.sound !== sound) break;
      }
    } catch (e) { console.error(e); }
    this.busy = false;
    if (this.settled.sound !== sound) this.others(this.settled.sound, soundKey(this.settled.sound));
  }

  show({ made }, c) {
    const { samples, rate } = this.sound, { block, sound } = this.settled, at = this.moment(samples.length);
    const now = Math.min(made.frames.length - 1, Math.floor(at / block)), frame = made.frames[now];
    this.drawBlocks(c, made, samples, at, now);
    this.drawSizes(c, soundKey(sound), block);
    const size = this.sizes.get(`${soundKey(sound)} ${block}`);
    this.out("lasts", `${(block / rate).toFixed(3)} seconds`);
    this.out("cost", `${((frame.size * 8) / frame.n).toFixed(1)} bits a sample`);
    this.out("all", kB(size.all));
    this.out("rest", `${(size.rest / 1000).toFixed(1)} kB`);
  }

  /** What each block costs, with the wave drawn over it. */
  drawBlocks(c, { frames }, samples, at, now) {
    const [ctx, w, h] = prepare(this.chart("blocks")), { bits } = this.sound, peak = bits;
    const from = Math.max(0, Math.min(samples.length - WINDOW, at - WINDOW / 2)), x = i => ((i - from) / WINDOW) * w, y = v => h - 4 - (v / peak) * (h - 12);
    sideAxis(ctx, c, w, [0, 1, 2, 3, 4].map(i => (i * peak) / 4).map(v => [y(v), v]));
    frames.forEach((f, k) => {
      const a = Math.max(0, x(f.start)), b = Math.min(w, x(f.start + f.n));
      if (b <= a) return;
      const cost = Math.min(peak, (f.size * 8) / f.n);
      ctx.globalAlpha = k === now ? 0.95 : 0.45;
      ctx.fillStyle = c.accent;
      ctx.fillRect(a + 0.5, y(cost), Math.max(0.5, b - a - 1), h - 4 - y(cost));
    });
    ctx.globalAlpha = 0.75;
    const n = Math.min(WINDOW, samples.length - from), scale = (h / 2 - 8) / biggest(samples);
    wave(ctx, i => samples[i] ?? 0, from, n, [0, (n / WINDOW) * w], h / 2, scale, c.fg, 0.5);
    ctx.globalAlpha = 1;
  }

  /** The whole file, for each length worked out so far. */
  drawSizes(c, key, block) {
    const [ctx, w, h] = prepare(this.chart("sizes")), foot = 22, step = w / LENGTHS.length;
    const list = LENGTHS.map(b => this.sizes.get(`${key} ${b}`)?.all / 1000), known = list.filter(v => v);
    const low = Math.min(...known), high = Math.max(...known), room = Math.max(high - low, low * 0.04) * 0.2;
    const bottom = low - room, top = Math.max(high, low * 1.04) + room, y = v => h - foot - ((v - bottom) / (top - bottom)) * (h - foot - 8);
    const gap = Math.max(1, roundBelow((top - bottom) / 3)), marks = [];
    for (let v = Math.ceil(bottom / gap) * gap; v < top; v += gap) marks.push([y(v), +v.toPrecision(6)]);
    sideAxis(ctx, c, w, marks);
    ctx.strokeStyle = c.muted;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    list.forEach((v, i) => { if (v) ctx.lineTo((i + 0.5) * step, y(v)); });
    ctx.stroke();
    list.forEach((v, i) => {
      const x = (i + 0.5) * step, here = LENGTHS[i] === block;
      text(ctx, c, minus(LENGTHS[i]), x, h - 6, "center", here ? c.fg : c.muted);
      if (!v) return text(ctx, c, "…", x, (h - foot) / 2);
      ctx.fillStyle = known.length === LENGTHS.length && v === low ? c.third : c.accent;
      ctx.beginPath();
      ctx.arc(x, y(v), here ? 7 : 4.5, 0, 7);
      ctx.fill();
    });
  }
}
