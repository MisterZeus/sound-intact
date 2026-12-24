// Drawing helpers for the charts. Every chart asks `prepare` for a cleared
// canvas at the screen's own resolution, measured in CSS pixels. x = 0 is the
// left of the plot: the numbers up the side go in the gutter, at x < 0.

export function colours(element) {
  const style = getComputedStyle(element);
  const get = name => style.getPropertyValue(`--${name}`).trim();
  return { fg: get("fg"), bg: get("bg"), muted: get("muted"), line: get("line"), faint: get("faint"), grid: get("grid"),
    accent: get("accent"), second: get("second"), third: get("third"), font: style.fontFamily };
}

const GUTTER = 54;  // room for "−32,768"
export const FOOT = 20;  // room under a chart for its labels

export function prepare(canvas, gutter = GUTTER) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.lineJoin = "round";
  ctx.translate(gutter, 0);
  return [ctx, w - gutter, h];
}

/** A number as text, with commas and a proper minus sign. */
export const minus = v => v.toLocaleString("en-GB", { maximumFractionDigits: 3 }).replace("-", "\u2212");

/** Numbers up the side, as [y, value] pairs, each with a faint line across. */
export function sideAxis(ctx, c, w, marks, lines = true) {
  ctx.strokeStyle = c.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const [y, value] of marks) {
    text(ctx, c, minus(value), -6, y + 4, "right");
    if (!lines) continue;
    ctx.moveTo(0, Math.round(y) + 0.5);
    ctx.lineTo(w, Math.round(y) + 0.5);
  }
  ctx.stroke();
}

/** The biggest round number (1, 2 or 5, with noughts) that isn't above v. */
export function roundBelow(v) {
  const size = 10 ** Math.floor(Math.log10(v) + 1e-9), lead = v / size + 1e-9;
  return +((lead >= 5 ? 5 : lead >= 2 ? 2 : 1) * size).toPrecision(1);
}

/** The side numbers for a wave, in the whole numbers that its samples are. */
export function waveAxis(ctx, c, w, middle, scale, peak) {
  const v = roundBelow(peak);
  sideAxis(ctx, c, w, [[middle - v * scale, v], [middle, 0], [middle + v * scale, -v]]);
}

export function text(ctx, c, words, x, y, align = "center", colour = c.muted) {
  ctx.font = `12px ${c.font}`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(words, x, y);
}

/**
 * A stretch of a wave. at(i) gives a sample; `from` and `n` say which ones.
 * Long stretches show the tallest and lowest point in each half pixel.
 */
export function wave(ctx, at, from, n, [left, width], middle, scale, colour, thick) {
  if (n > width * 3) {
    // A thin bar for each half pixel. Stroking a line this jagged is many times slower.
    ctx.fillStyle = colour;
    for (let px = 0; px < width; px += 0.5) {
      let low = Infinity, high = -Infinity;
      const a = from + Math.max(0, Math.floor((px * n) / width) - 1), b = from + Math.floor(((px + 0.5) * n) / width);
      for (let i = a; i < b; i++) { const v = at(i); if (v < low) low = v; if (v > high) high = v; }
      if (high < low) continue;
      ctx.fillRect(left + px, middle - high * scale - thick / 2, Math.min(0.5, width - px), (high - low) * scale + thick);
    }
    return;
  }
  ctx.strokeStyle = colour;
  ctx.lineWidth = thick;
  ctx.beginPath();
  for (let i = 0; i < n; i++) ctx.lineTo(left + (i / (n - 1)) * width, middle - at(from + i) * scale);
  ctx.stroke();
}

/**
 * Bars lying down, each under its own label. Rows are { label, value, note, colour, strong }: value is 0-1, or
 * undefined if it isn't known yet. The space for a bar is `room` times longer than a value of 1.
 */
export function barList(canvas, c, rows, room = 1) {
  const [ctx, w, h] = prepare(canvas, 0), tall = h / rows.length;
  rows.forEach(({ label, value, note = "", colour, strong }, i) => {
    const y = i * tall, wide = w - 16;
    text(ctx, c, label, 8, y + 16, "left", strong ? c.fg : c.muted);
    text(ctx, c, value === undefined ? "…" : note, w - 8, y + 16, "right", strong ? c.fg : c.muted);
    ctx.fillStyle = c.faint;
    ctx.fillRect(8, y + 22, wide / room, tall - 28);
    if (value === undefined) return;
    ctx.globalAlpha = strong ? 1 : 0.5;
    ctx.fillStyle = colour;
    ctx.fillRect(8, y + 22, Math.max(1, (value * wide) / room), tall - 28);
    ctx.globalAlpha = 1;
  });
}
