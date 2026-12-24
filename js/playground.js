// The playground: the whole encoder, with every setting, links and downloads.

import { addressFor, readAddress, setAddress } from "./address.js";
import { LENGTHS } from "./block-section.js";
import { prepare, sideAxis } from "./charts.js";
import { percent } from "./demo.js";
import { BLOCK, MOST_SPLITS, MOST_WEIGHTS } from "./flac.js";
import { Queue } from "./queue.js";
import { kB } from "./sections.js";
import { flac, makeFlac, piece, playable, sidesOf, SoundDemo } from "./sound-demo.js";
import { soundKey, soundNow } from "./sounds.js";

export const GUESSING = [["nought", "Always nought"], ["simple", "Simple guesses"], ["made", "Made to measure"]];
const COLOURS = { constant: "muted", whole: "second", simple: "third", made: "accent" };

/** Settings as the encoder takes them. The usual ones are left out, so that results are shared with other sections. */
function options({ channels, guessing, weights, block, splits }) {
  const o = {};
  if (channels !== "1") o.stereo = true;
  if (channels === "apart") o.apart = true;
  if (guessing !== "made") o[guessing] = true;
  else if (weights !== MOST_WEIGHTS) o.weights = weights;
  if (block !== BLOCK) o.block = block;
  if (splits !== MOST_SPLITS) o.splits = splits;
  return o;
}

export class Playground extends SoundDemo {
  constructor(root, config) {
    super(root, config);
    const row = this.$(".canvas-actions");
    this.button(row, "Download .flac", () => this.download());
    this.button(row, "Copy link", () => this.copyLink());
    this.usual = new Queue(() => this.schedule());
  }

  compute(s) {
    const { samples, bits, down } = soundNow(s.sound), made = flac(s.sound, options(s)), two = s.channels !== "1";
    const before = two ? sidesOf(s.sound) : [samples], key = `${soundKey(s.sound)} ${two}`, now = `${key} ${JSON.stringify(options(s))}`;
    const play = (name, list) => piece(name, () => list().map(x => playable(x, bits, down)));
    const difference = piece(`differences ${now}`, () => before.map((x, c) => x.map((v, i) => v - made.backs[c][i])));
    const changed = piece(`changes ${now}`, () => difference.reduce((sum, x) => x.reduce((n, v) => n + (v !== 0), sum), 0));
    this.usual.want(key, async () => (await makeFlac(s.sound, two ? { stereo: true } : {})).file.length);
    return { made, changed, key, raw: (before.length * samples.length * bits) / 8, versions: {
      original: play(`before ${key}`, () => before), flac: play(`after ${now}`, () => made.backs), difference: play(`play differences ${now}`, () => difference) } };
  }

  show({ made, changed, key, raw }, c) {
    const { samples, bits, rate } = this.sound, { block, guessing, weights } = this.settled, count = made.backs.length;
    const [ctx, w, h] = prepare(this.chart("whole")), y = v => h - 6 - (Math.min(v, bits) / bits) * (h - 14), x = i => (i / samples.length) * w;
    const now = Math.min(made.frames.length - 1, Math.floor(this.moment(samples.length) / block));
    ctx.fillStyle = c.faint;
    ctx.fillRect(x(now * block), 0, Math.max(2, x(block)), h - 6);
    sideAxis(ctx, c, w, [0, 1, 2, 3, 4].map(i => (i * bits) / 4).map(v => [y(v), v]));
    made.frames.forEach((f, k) => {
      const from = x(f.start), wide = x(f.n), top = y((f.size * 8) / f.n / count), gap = wide > 2 ? 0.5 : 0;
      f.blocks.forEach((b, i) => {  // both channels' kinds, one above the other
        const part = (h - 6 - top) / count;
        ctx.globalAlpha = k === now ? 1 : 0.65;
        ctx.fillStyle = c[COLOURS[b.type]];
        ctx.fillRect(from, top + i * part, Math.max(0.5, wide - gap), part);
      });
    });
    ctx.globalAlpha = 1;
    const size = made.file.length, usual = this.usual.get(key);
    this.out("size", `${kB(size)}, or ${percent(size / raw)}`);
    this.out("raw", kB(raw));
    this.out("each", `${((size * 8) / samples.length / count).toFixed(1)}, down from ${bits}`);
    this.out("changed", String(changed));
    const more = (size / usual - 1) * 100;
    this.out("usual", !usual ? "\u2026" : size === usual ? "the same" : Math.abs(more) < 0.05 ? "within 0.1%" : `${Math.abs(more).toFixed(1)}% ${more < 0 ? "smaller" : "bigger"}`);
    this.out("took", `${(made.took / 1000).toFixed(2)} s`);
    const long = block > (rate > 48000 ? 16384 : 4608), far = rate <= 48000 && guessing === "made" && weights > 12;
    this.out("anywhere", long ? "maybe not: long blocks" : far ? "maybe not: many weights" : "yes");
  }

  changed(key) {
    this.controlFor.weights.input.disabled = this.state.guessing !== "made";
    super.changed(key);
    if (key !== "volume" && key !== "at") setAddress(this.query());
  }

  // --- links hold settings only, never the reader's sound ---------------------------

  query() {
    const { sound, method, channels, guessing, weights, block, splits } = this.state;
    return new URLSearchParams({ s: sound === "own" ? "music" : sound, v: method, c: channels, g: guessing, w: weights, b: block, p: splits }).toString();
  }

  /** Take settings from the address, checking every one. Returns whether there were any. */
  loadFromAddress() {
    const query = readAddress();
    if (!query) return false;
    const q = new URLSearchParams(query), next = { ...this.initial };
    const pick = (key, name, allowed) => { if (allowed.includes(q.get(name))) next[key] = q.get(name); };
    const whole = (key, name, least, most) => { const v = Number(q.get(name)); if (q.get(name) && Number.isInteger(v) && v >= least && v <= most) next[key] = v; };
    pick("sound", "s", this.config.sounds);
    pick("method", "v", Object.keys(this.config.versions));
    pick("channels", "c", ["1", "2", "apart"]);
    pick("guessing", "g", GUESSING.map(([v]) => v));
    whole("weights", "w", 1, 32);
    whole("splits", "p", 0, MOST_SPLITS);
    if (LENGTHS.includes(Number(q.get("b")))) next.block = Number(q.get("b"));
    Object.assign(this.state, next);
    this.sync();
    this.controlFor.weights.input.disabled = next.guessing !== "made";
    super.changed();
    return true;
  }

  async copyLink() {
    const url = new URL(addressFor(this.query()), location.href).href;
    const mine = this.state.sound === "own" ? " It can't carry your sound, so it opens with the music." : "";
    try {
      await navigator.clipboard.writeText(url);
      this.say(`Link copied.${mine}`);
    } catch {
      setAddress(this.query());
      this.say(`Copy the link from the address bar.${mine}`);
    }
  }

  download() {
    if (!this.result) return;
    const url = URL.createObjectURL(new Blob([this.result.made.file], { type: "audio/flac" })), a = document.createElement("a");
    a.href = url;
    a.download = `sound-intact-${this.settled.sound}.flac`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}
