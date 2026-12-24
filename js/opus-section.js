// Section 12: FLAC against Opus. The Opus files were made beforehand, once and ten times over (PLAN.md says how).

import { prepare, wave, waveAxis } from "./charts.js";
import { percent } from "./demo.js";
import { biggest, kB } from "./sections.js";
import { flac, piece, playable, sidesOf, SoundDemo } from "./sound-demo.js";
import { soundNow } from "./sounds.js";

/** An Opus file, opened by the browser: its size, and [left, right] as fractions. */
async function openOpus(name, rate) {
  const file = await fetch(`sounds/${name}.opus`);
  if (!file.ok) throw new Error(`${name}.opus: ${file.status}`);
  const buffer = await file.arrayBuffer(), size = buffer.byteLength;
  const audio = await new OfflineAudioContext(2, 1, rate).decodeAudioData(buffer);
  return { size, sides: [audio.getChannelData(0), audio.getChannelData(1)] };
}

export class OpusSection extends SoundDemo {
  compute({ sound, bitrate, copies }) {
    const { bits, rate } = soundNow(sound), top = 2 ** (bits - 1), sides = sidesOf(sound), made = flac(sound, { stereo: true });
    const name = `opus-${bitrate}${copies === "10" ? "-tenth" : ""}`, opus = piece(name, () => openOpus(name, rate));
    const both = piece("both orchestra", () => sides.map(side => playable(side, bits)));
    const lost = piece(`lost ${name}`, () => both.map((side, c) => side.map((v, i) => v - (opus.sides[c][i] ?? 0))));
    // Opus gives fractions back, so round them to the file's own whole numbers before comparing.
    const changed = piece(`changed ${name}`, () => {
      let n = 0;
      sides.forEach((side, c) => side.forEach((v, i) => { n += Math.round((opus.sides[c][i] ?? 0) * top) !== v; }));
      return n / sides.length / sides[0].length;
    });
    return { made, opus, changed, versions: { original: both, flac: piece("flac orchestra", () => made.backs.map(side => playable(side, bits))), opus: opus.sides, lost } };
  }

  show({ made, opus, changed, versions }, c) {
    const { method } = this.state, { rate, bits } = this.sound, original = versions.original[0], shown = versions[method][0];
    const [ctx, w, h] = prepare(this.chart("both")), n = Math.round(rate * 0.012), from = Math.max(0, Math.min(original.length - n, this.moment(original.length) - (n >> 1)));
    const peak = Math.max(biggest(original.subarray(from, from + n).map(v => v * 1000)), biggest(shown.subarray(from, from + n).map(v => v * 1000))) / 1000, scale = (h / 2 - 6) / (peak * 1.1);
    waveAxis(ctx, c, w, h / 2, scale, peak);
    const line = (x, colour, thick) => wave(ctx, i => x[i] ?? 0, from, n, [0, w], h / 2, scale, colour, thick);
    line(original, c.muted, method === "flac" ? 5 : 2);
    if (method !== "original") line(shown, method === "flac" ? c.accent : c.second, 1.75);
    const raw = (original.length * 2 * bits) / 8;
    this.out("raw", kB(raw));
    this.out("flac", `${kB(made.file.length)}, ${percent(made.file.length / raw)}`);
    this.out("opus", `${kB(opus.size)}, ${percent(opus.size / raw)}`);
    this.out("same", made.intact ? "none" : "some");
    this.out("changed", `${(changed * 100).toFixed(1)}%`);
  }
}
