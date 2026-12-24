// Section 6: what left and right have in common, and the four ways to store a pair.

import { FOOT, prepare, roundBelow, sideAxis, text } from "./charts.js";
import { BLOCK, LEFT_SIDE, MID_SIDE, SIDE_RIGHT } from "./flac.js";
import { kB } from "./sections.js";
import { flac, piece, playable, sidesOf, SoundDemo } from "./sound-demo.js";
import { soundKey, soundNow } from "./sounds.js";

// The two things stored, by the frame's layout code, and the colour for each way.
const WAYS = [[1, "left", "right", "Left + right", "muted"], [LEFT_SIDE, "left", "side", "Left + side", "accent"],
  [SIDE_RIGHT, "side", "right", "Side + right", "second"], [MID_SIDE, "middle", "side", "Mid + side", "third"]];

/** The file's size if every block were stored one way. Frames end on a whole byte. */
const sizeWith = ({ file, frames }, a, b) => file.length + frames.reduce((sum, { blocks, costs }) =>
  sum + Math.ceil((costs[a] + costs[b]) / 8) - Math.ceil((blocks[0].bits + blocks[1].bits) / 8), 0);

export class StereoSection extends SoundDemo {
  compute({ sound }) {
    const { bits } = soundNow(sound), key = soundKey(sound), [left, right] = sidesOf(sound), made = flac(sound, { stereo: true });
    const play = (name, make) => piece(`${name} ${key}`, make);
    return { made, versions: {
      original: play("sides", () => [playable(left, bits), playable(right, bits)]),
      middle: play("middle", () => playable(left.map((v, i) => (v + right[i]) >> 1), bits)),
      side: play("side", () => playable(left.map((v, i) => v - right[i]), bits, 0.5)),  // it can be twice as tall
    } };
  }

  show({ made }, c) {
    const { frames } = made, now = Math.min(frames.length - 1, Math.floor(this.moment(this.sound.samples.length) / BLOCK)), { n, costs, layout } = frames[now];
    const [ctx, w, h] = prepare(this.chart("ways")), step = w / 4;
    const totals = WAYS.map(([, a, b]) => (costs[a] + costs[b]) / n), peak = Math.max(1, ...totals) * 1.12;
    const y = v => h - FOOT - (v / peak) * (h - FOOT - 4), gap = roundBelow(peak / 2);
    sideAxis(ctx, c, w, Array.from({ length: Math.floor(peak / gap) + 1 }, (_, i) => [y(i * gap), i * gap]));
    WAYS.forEach(([code, a, b, name, colour], i) => {
      const x = i * step + step * 0.14, wide = step * 0.72, first = costs[a] / n;
      ctx.fillStyle = c[colour];
      ctx.globalAlpha = code === layout ? 1 : 0.4;
      ctx.fillRect(x, y(first), wide, h - FOOT - y(first));
      ctx.fillRect(x, y(totals[i]), wide, Math.max(0, y(first) - y(totals[i]) - 2));
      ctx.globalAlpha = 1;
      text(ctx, c, totals[i].toFixed(1), x + wide / 2, y(totals[i]) - 4, "center", code === layout ? c.fg : c.muted);
      text(ctx, c, name, (i + 0.5) * step, h - 5, "center", code === layout ? c.fg : c.muted);
    });
    this.drawSaved(c, frames, now);

    const [apart, , , middle] = WAYS.map(([, a, b]) => sizeWith(made, a, b)), best = made.file.length;
    this.out("used", WAYS.find(([code]) => code === layout)[3].toLowerCase());
    this.out("apart", kB(apart));
    this.out("middle", kB(middle));
    this.out("best", kB(best));
    this.out("saved", `${((1 - best / apart) * 100).toFixed(1)}%`);
  }

  /** How much each block saves over plain left and right, all through the sound. */
  drawSaved(c, frames, now) {
    const [ctx, w, h] = prepare(this.chart("saved")), step = w / frames.length, y = v => h - 6 - v * 2 * (h - 14);  // up to a half
    sideAxis(ctx, c, w, [0, 0.25, 0.5].map(v => [y(v), v * 100]));
    ctx.fillStyle = c.faint;
    ctx.fillRect(now * step, 0, Math.max(2, step), h - 6);
    frames.forEach(({ layout, costs, blocks }, k) => {
      const saved = 1 - (blocks[0].bits + blocks[1].bits) / (costs.left + costs.right);
      ctx.fillStyle = c[WAYS.find(([code]) => code === layout)[4]];
      ctx.fillRect(k * step + 0.25, y(saved), Math.max(0.5, step - 0.75), h - 6 - y(saved));
    });
  }
}
