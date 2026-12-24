// The sections, in the order they appear on the page.

import { minus, prepare, roundBelow, sideAxis, text, wave, waveAxis } from "./charts.js";
import { number, percent } from "./demo.js";
import { BLOCK, costs, fold, madeToMeasure, mistakes, SIMPLE } from "./flac.js";
import { flac, piece, playable, remember, SoundDemo } from "./sound-demo.js";
import { soundKey, soundNow } from "./sounds.js";

export const average = (x, from = 0, to = x.length) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += Math.abs(x[i]);
  return sum / Math.max(1, to - from);
};
export const biggest = (x, from = 0, to = x.length) => {
  let most = 1;
  for (let i = Math.max(0, from); i < Math.min(x.length, to); i++) most = Math.max(most, Math.abs(x[i]));
  return most;
};
/** An average, with a decimal place only where it matters. */
export const size = v => (v < 10 ? v.toFixed(1) : number(v));
export const kB = bytes => `${number(bytes / 1000)} kB`;
export const original = sound => piece(`play ${soundKey(sound)}`, () => playable(soundNow(sound).samples, soundNow(sound).bits, soundNow(sound).down));

/** How far to turn mistakes up, to be about as loud as the sound without going over the top. */
const turnUp = (wrong, { samples, bits }) => Math.min(average(samples) / (average(wrong) || 1), (0.9 * 2 ** (bits - 1)) / biggest(wrong));

// --- 1. A lot of numbers ----------------------------------------------------------------

export class RawSection extends SoundDemo {
  constructor(root, config) {
    super(root, config);
    this.button(this.$(".canvas-actions"), "Download .flac", () => this.download());
  }

  compute({ sound }) {
    const { samples, bits } = soundNow(sound), made = flac(sound), key = soundKey(sound);
    const difference = remember(`difference ${key}`, () => samples.map((v, i) => v - made.back[i]));
    const changed = remember(`changed ${key}`, () => difference.reduce((sum, v) => sum + (v !== 0), 0));
    return { made, difference, changed, versions: { original: original(sound), flac: piece(`back ${key}`, () => playable(made.back, bits)),
      difference: piece(`play difference ${key}`, () => playable(difference, bits)) } };
  }

  show({ made, difference, changed }, c) {
    const { samples, bits, rate } = this.sound, { method } = this.state;
    const [ctx, w, h] = prepare(this.chart("wave"));
    const n = Math.round(rate * 0.008), centre = this.moment(samples.length);
    // Start where the wave crosses upwards, so the picture holds still as it plays.
    let from = Math.max(0, centre - (n >> 1));
    for (let i = 0; i < rate * 0.01; i++) if (samples[from + i] <= 0 && samples[from + i + 1] > 0) { from += i; break; }
    const peak = biggest(samples, from, from + n), scale = (h / 2 - 6) / (peak * 1.15);
    waveAxis(ctx, c, w, h / 2, scale, peak);
    const line = (x, colour, thick) => wave(ctx, i => x[i] ?? 0, from, n, [0, w], h / 2, scale, colour, thick);
    if (method === "difference") line(difference, c.second, 2.5);
    else {
      line(samples, c.muted, method === "original" ? 2.5 : 6);
      if (method === "flac") line(made.back, c.accent, 2);
    }
    this.compare(samples, made.back, difference, from);
    const before = (samples.length * bits) / 8, after = made.file.length;
    this.$(".size-flac").style.width = `${Math.min(1, after / before) * 100}%`;
    this.out("raw", kB(before));
    this.out("flac", `${kB(after)}, or ${percent(after / before)}`);
    this.out("checked", number(samples.length));
    this.out("changed", number(changed));
  }

  /** The numbers themselves, before and after. */
  compare(samples, back, difference, from) {
    const rows = [["Original", samples], ["From FLAC", back], ["Difference", difference]];
    const table = this.$(".numbers tbody");
    if (!table.rows.length) table.innerHTML = rows.map(([name]) => `<tr><th scope="row">${name}</th>${"<td></td>".repeat(5)}</tr>`).join("");
    rows.forEach(([, x], r) => { for (let i = 0; i < 5; i++) table.rows[r].cells[i + 1].textContent = minus(x[from + i] ?? 0); });
  }

  download() {
    if (!this.result) return;
    const url = URL.createObjectURL(new Blob([this.result.made.file], { type: "audio/flac" })), a = document.createElement("a");
    a.href = url;
    a.download = "sound-intact.flac";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}

export const RAW_HTML = `<div class="table-wrap"><table class="numbers"><caption>The first five samples in the picture</caption><tbody></tbody></table></div>
  <div class="sizes" aria-hidden="true"><span>Original</span><div><i class="size-raw"></i></div><span>FLAC</span><div><i class="size-flac"></i></div></div>`;

// --- sections that play the guesses and the mistakes ------------------------------------------

class GuessSection extends SoundDemo {
  samples() {
    const { versions, louder } = this.result, { method, loud } = this.state;
    return (loud && method === "mistakes") ? louder : versions[method];
  }

  /** What plays, given the mistakes. */
  sounds(sound, wrong, key) {
    const { samples, bits } = soundNow(sound), top = (0.95 * 2 ** (bits - 1)) / biggest(wrong);
    return {
      versions: { original: original(sound),
        guesses: piece(`guesses ${key}`, () => playable(samples.map((v, i) => v - wrong[i]), bits)),
        mistakes: piece(`mistakes ${key}`, () => playable(wrong, bits, Math.min(1, top))) },
      louder: piece(`louder ${key}`, () => playable(wrong, bits, turnUp(wrong, soundNow(sound)))),
    };
  }
}

// --- 2. Guess the next sample ---------------------------------------------------------------

export class SimpleSection extends GuessSection {
  compute({ sound, guess }) {
    const { samples } = soundNow(sound), key = `simple ${guess} ${soundKey(sound)}`;
    const wrong = piece(`wrong ${key}`, () => mistakes(samples, SIMPLE[guess]));
    const typical = piece(`typical ${soundKey(sound)}`, () => SIMPLE.map(w => average(mistakes(samples, w), 4)));
    return { wrong, typical, ...this.sounds(sound, wrong, key) };
  }

  show({ wrong, typical }, c) {
    const { samples } = this.sound, { method } = this.state, { guess } = this.settled;
    const [ctx, w, h] = prepare(this.chart("guess"));
    const n = 40, at = Math.max(4, this.moment(samples.length)), from = Math.max(0, Math.min(samples.length - n, at - n / 2));
    const middle = h / 2, step = w / n, x = i => (i - from + 0.5) * step;
    let peak = biggest(samples, from, from + n);
    for (let i = from; i < from + n; i++) peak = Math.max(peak, Math.abs(samples[i] - wrong[i]));
    const scale = (middle - 8) / peak, y = v => middle - v * scale;
    ctx.fillStyle = c.faint;  // the sample whose numbers are given below
    ctx.fillRect(x(at) - step / 2, 0, step, h);
    waveAxis(ctx, c, w, middle, scale, peak);
    const stress = name => { ctx.globalAlpha = method === name || (method === "original" && name !== "mistakes") ? 1 : 0.55; };
    stress("mistakes");
    ctx.fillStyle = c.second;
    for (let i = from; i < from + n; i++) ctx.fillRect(x(i) - step * 0.35, middle, step * 0.7, y(wrong[i]) - middle);
    stress("original");
    ctx.fillStyle = c.accent;
    for (let i = from; i < from + n; i++) { ctx.beginPath(); ctx.arc(x(i), y(samples[i]), 3.2, 0, 7); ctx.fill(); }
    stress("guesses");
    ctx.strokeStyle = c.fg;
    ctx.lineWidth = 1.5;
    for (let i = from; i < from + n; i++) {
      ctx.beginPath();
      ctx.moveTo(x(i) - step * 0.45, y(samples[i] - wrong[i]));
      ctx.lineTo(x(i) + step * 0.45, y(samples[i] - wrong[i]));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    this.out("real", minus(samples[at]));
    this.out("guess", minus(samples[at] - wrong[at]));
    this.out("wrong", minus(wrong[at]));
    this.out("before", size(average(samples)));
    this.out("after", size(typical[guess]));
    this.out("best", GUESSES[typical.reduce((best, v, i) => (v < typical[best] ? i : best), 0)][1]);
  }
}

export const GUESSES = [["0", "Always nought"], ["1", "Same again"], ["2", "Straight line"], ["3", "Gentle curve"], ["4", "Bendier curve"]];

// --- 3. Made to measure ------------------------------------------------------------------------

const LOOK = 32;

export class MeasureSection extends GuessSection {
  compute({ sound, look }) {
    const { samples } = soundNow(sound), key = `made ${look} ${soundKey(sound)}`;
    const made = flac(sound, { exactly: look }), simple = flac(sound, { simple: true }), mixed = flac(sound);
    const join = made => {
      const all = new Int32Array(samples.length);
      for (const f of made.frames) all.set(f.blocks[0].type === "whole" ? new Int32Array(f.n) : f.blocks[0].wrong.map(v => v * 2 ** f.blocks[0].spare), f.start);
      return all;
    };
    const wrong = piece(`wrong ${key}`, () => join(made)), plain = piece(`wrong simple ${soundKey(sound)}`, () => join(simple));
    return { wrong, plain, made, simple, mixed, ...this.sounds(sound, wrong, key) };
  }

  show({ wrong, plain, made, simple, mixed }, c) {
    const { samples, bits } = this.sound, { look } = this.settled, key = soundKey(this.settled.sound);
    const k = Math.min(made.frames.length - 1, Math.floor(this.moment(samples.length) / BLOCK));
    const { start, n } = made.frames[k], block = made.frames[k].blocks[0], easy = simple.frames[k].blocks[0];
    this.drawMistakes(c, wrong, plain, start, n);

    // What this block would cost, looking back at each number of samples.
    const ways = remember(`ways ${key} ${k}`, () => {
      const out = [], x = samples.subarray(start, start + n).map(v => v >> easy.spare);
      if (easy.type === "constant") return out;
      for (const { order, bits: cost, about, start: first } of madeToMeasure(x, bits - easy.spare, LOOK)) out[order] = [cost / n, (about + first) / n];
      return out;
    });
    const [ctx, w, h] = prepare(this.chart("cost")), foot = 20, line = easy.bits / n;
    const peak = Math.max(line, ...ways.filter(Boolean).map(([all]) => all), 1) * 1.08, y = v => h - foot - (v / peak) * (h - foot - 6), step = w / LOOK;
    const gap = roundBelow(peak / 2);
    sideAxis(ctx, c, w, Array.from({ length: Math.floor(peak / gap) + 1 }, (_, i) => [y(i * gap), i * gap]));
    ways.forEach(([all, about], order) => {
      const left = (order - 1) * step + 1;
      ctx.globalAlpha = order === look ? 1 : 0.45;
      ctx.fillStyle = c.accent;
      ctx.fillRect(left, y(all), step - 2, y(about) - y(all));
      ctx.fillStyle = c.third;
      ctx.fillRect(left, y(about), step - 2, h - foot - y(about));
    });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = c.fg;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(0, y(line));
    ctx.lineTo(w, y(line));
    ctx.stroke();
    ctx.setLineDash([]);
    for (const order of [1, 8, 16, 24, 32]) text(ctx, c, order, order === 32 ? w - 3 : (order - 0.5) * step, h - 5, order === 32 ? "right" : "center");

    this.out("number", `${k + 1} of ${made.frames.length}`);
    this.out("weights", block.type === "made" ? block.weights.slice(0, 3).map(v => minus(+(v / 2 ** block.shift).toFixed(2) || 0)).join("  ") + (look > 3 ? " …" : "") : "not needed");
    this.out("list", block.type === "made" ? `${number(block.about - 8)} bits` : "0 bits");
    this.out("simple", size(average(plain, start + 4, start + n)));
    this.out("made", size(average(wrong, start + look, start + n)));
    this.out("all-simple", kB(simple.file.length));
    this.out("all-made", kB(made.file.length));
    this.out("mixed", kB(mixed.file.length));
  }

  drawMistakes(c, wrong, plain, start, n) {
    const [ctx, w, h] = prepare(this.chart("mistakes"));
    const peak = Math.max(biggest(plain, start, start + n), biggest(wrong, start, start + n)), scale = (h / 2 - 6) / peak;
    waveAxis(ctx, c, w, h / 2, scale, peak);
    wave(ctx, i => plain[i] ?? 0, start, n, [0, w], h / 2, scale, c.muted, 1);
    wave(ctx, i => wrong[i] ?? 0, start, n, [0, w], h / 2, scale, c.second, 1);
  }
}

// --- 4. Small numbers, short codes -----------------------------------------------------------------

const ROWS = 8, CHOICES = 15, WIDEST = 24;  // rows of codes, settings to show, and characters that fit in a code

export class CodeSection extends SoundDemo {
  compute({ sound }) {
    return { made: flac(sound), versions: { original: original(sound) } };
  }

  show({ made }, c) {
    const { samples, bits } = this.sound, at = this.moment(samples.length);
    const frame = made.frames[Math.min(made.frames.length - 1, Math.floor(at / BLOCK))], block = frame.blocks[0];
    const { wrong, order, parts } = block, count = frame.n - order;
    const each = Array.from(costs(wrong, order, frame.n, 30), v => v / count);
    const best = each.reduce((a, v, i) => (v < each[a] ? i : a), 0);
    const low = bits > 16 && best >= 8 ? 8 : 0, slider = this.controlFor.k.input;  // 24-bit sounds have bigger mistakes
    slider.min = low;
    slider.max = low + CHOICES - 1;
    this.state.k = this.state.auto ? best : Math.max(low, Math.min(low + CHOICES - 1, this.state.k));
    this.controlFor.k.sync();
    this.controlFor.k.input.disabled = this.state.auto;
    const { k } = this.state;

    this.rows(wrong, Math.max(order, Math.min(frame.n - ROWS, at - frame.start)), k);
    const [ctx, w, h] = prepare(this.chart("lengths")), foot = 20, peak = bits > 16 ? 32 : 24, step = w / CHOICES;
    const y = v => h - foot - (Math.min(v, peak) / peak) * (h - foot - 14);
    sideAxis(ctx, c, w, [0, 1, 2, 3, 4].map(i => (i * peak) / 4).map(v => [y(v), v]));
    each.slice(low, low + CHOICES).forEach((v, n) => {
      const i = low + n;
      ctx.fillStyle = i === best ? c.third : c.accent;
      ctx.globalAlpha = i === k ? 1 : 0.4;
      ctx.fillRect(n * step + 1.5, y(v), step - 3, h - foot - y(v));
      ctx.globalAlpha = 1;
      if (v > peak) text(ctx, c, "↑", (n + 0.5) * step, 11);
      text(ctx, c, i, (n + 0.5) * step, h - 5, "center", i === k ? c.fg : c.muted);
    });
    this.out("yours", `${size1(each[k])} bits`);
    this.out("best", `${best}, for ${size1(each[best])} bits`);
    this.out("plain", `${bits} bits`);
    this.out("parts", parts ? `${parts.ks.length === 1 ? "1 part" : `${parts.ks.length} parts`}, for ${size1((parts.bits) / count)} bits` : "no need: it's all one number");
  }

  /** A few mistakes in a row, and the bits for each. */
  rows(wrong, from, k) {
    const body = this.$(".codes tbody");
    if (!body.rows.length) body.innerHTML = `<tr><th scope="row"></th><td></td><td class="code"><i class="run"></i><i class="stop">1</i><i class="rest"></i></td><td></td></tr>`.repeat(ROWS);
    for (let r = 0; r < ROWS; r++) {
      const { cells } = body.rows[r], v = wrong[from + r] ?? 0, u = fold(v), noughts = Math.floor(u / 2 ** k), [run, , rest] = cells[2].children;
      cells[0].textContent = minus(v);
      cells[1].textContent = number(u);
      run.textContent = noughts > Math.min(12, WIDEST - k) ? `0…×${number(noughts)}` : "0".repeat(noughts);
      rest.textContent = k ? (u % 2 ** k).toString(2).padStart(k, "0") : "";
      cells[3].textContent = number(noughts + 1 + k);
    }
  }
}
const size1 = v => v.toFixed(1);

export const CODES_HTML = `<div class="table-wrap"><table class="codes"><caption>Eight mistakes in a row, and the bits for each</caption>
  <thead><tr><th scope="col">Mistake</th><th scope="col">Folded</th><th scope="col">Written as</th><th scope="col">Bits</th></tr></thead><tbody></tbody></table></div>
  <p class="side legend"><span class="key run"></span>Noughts to count <span class="key stop"></span>Stop <span class="key rest"></span>Bits set aside</p>`;

