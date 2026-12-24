// Section 8: flip some bits of a real file, and see what's left.

import { prepare, wave, waveAxis } from "./charts.js";
import { number } from "./demo.js";
import { BLOCK, rescue } from "./flac.js";
import { average, biggest, original } from "./sections.js";
import { flac, piece, playable, SoundDemo } from "./sound-demo.js";
import { random, soundKey, soundNow } from "./sounds.js";

/** A copy of a file with some bits flipped, anywhere after the notes at the start. */
export function flipBits(file, count, turn) {
  const next = random(100 + turn), out = file.slice(), start = 42 * 8, seen = new Set();
  while (seen.size < count) seen.add(start + Math.floor(next() * (file.length * 8 - start)));
  for (const bit of seen) out[bit >> 3] ^= 128 >> (bit & 7);
  return out;
}

export class DamageSection extends SoundDemo {
  constructor(root, config) {
    super(root, config);
    this.jump = true;  // show the first damage as soon as there is some
    const row = this.$(".canvas-actions");
    this.button(row, "Next damage", () => this.next());
    this.button(row, "Flip other bits", () => { this.state.turn++; this.jump = true; this.changed("turn"); });
  }

  changed(key) {
    if (key === undefined || key === "flips" || key === "sound") this.jump = true;
    super.changed(key);
  }

  compute({ sound, flips, turn }) {
    const { samples, bits } = soundNow(sound), made = flac(sound), key = `${soundKey(sound)} ${flips} ${turn}`;
    const got = piece(`damage ${key}`, () => {
      const file = flipBits(made.file, flips, turn), noticed = rescue(file), ignored = rescue(file, BLOCK, true).channels[0];
      // What comes out can be far louder than the sound, so it's turned down where it plays.
      const usual = 1.5 * average(samples), heard = playable(ignored, bits);
      let wrong = 0;
      for (const k of noticed.lost) {
        const from = k * BLOCK, to = Math.min(samples.length, from + BLOCK), by = Math.min(1, usual / (average(ignored, from, to) || 1));
        for (let i = from; i < to; i++) { heard[i] *= by; wrong += ignored[i] !== samples[i]; }
      }
      return { lost: noticed.lost, noticed: noticed.channels[0], ignored, wrong, heard, quiet: playable(noticed.channels[0], bits) };
    });
    if (this.jump) { this.jump = false; this.goTo(got.lost[0] ?? 0, samples.length); }
    return { ...got, versions: { original: original(sound), ignored: got.heard, noticed: got.quiet } };
  }

  goTo(k, length) {
    this.state.at = Math.min(1, ((k + 0.5) * BLOCK) / (length - 1));
    this.controlFor.at.sync();
  }

  next() {
    const { lost } = this.result ?? {}, n = this.sound?.samples.length;
    if (!lost?.length) return;
    this.goTo(lost.find(k => k > Math.floor(this.moment(n) / BLOCK)) ?? lost[0], n);
    this.changed("at");
  }

  show({ lost, noticed, ignored, wrong }, c) {
    const { samples } = this.sound, { method } = this.state, last = Math.ceil(samples.length / BLOCK), now = Math.min(last - 1, Math.floor(this.moment(samples.length) / BLOCK));
    const from = Math.max(0, Math.min((last - 3), now - 1)) * BLOCK, n = Math.min(3 * BLOCK, samples.length - from);
    const [ctx, w, h] = prepare(this.chart("damage")), x = i => ((i - from) / (3 * BLOCK)) * w, shown = { original: samples, noticed, ignored }[method];
    ctx.fillStyle = c.faint;
    for (const k of lost) {
      const a = Math.max(0, x(k * BLOCK)), b = Math.min(w, x((k + 1) * BLOCK));
      if (b > a) ctx.fillRect(a, 0, b - a, h);
    }
    const peak = Math.max(biggest(samples, from, from + n), biggest(shown, from, from + n)), scale = (h / 2 - 6) / peak;
    waveAxis(ctx, c, w, h / 2, scale, peak);
    const line = (y, a, b, colour, thick) => wave(ctx, i => y[i] ?? 0, a, b - a, [x(a), x(b) - x(a)], h / 2, scale, colour, thick);
    if (method !== "original") line(samples, from, from + n, c.muted, 1.5);
    for (let at = from; at < from + n; at += BLOCK) {
      line(shown, at, Math.min(samples.length, at + BLOCK), method !== "original" && lost.includes(at / BLOCK) ? c.second : c.accent, 1);
    }
    this.out("this", lost.includes(now) ? "damaged" : "fine");
    this.out("lost", `${lost.length} of ${last}`);
    this.out("wrong", number(wrong));
    this.out("right", number(samples.length - wrong));
  }
}
