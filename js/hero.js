// The header: a wave is squeezed into half its width, then opens out again and lands
// exactly on the faint copy it left behind. It plays once, in about five seconds;
// Replay runs it again. Readers who ask for reduced motion get the finished picture.

import { random } from "./sounds.js";

const SECONDS = 5, BARS = 90, SQUEEZED = 0.42;

/** How far squeezed the wave is, 0-1, at each point of the animation: in, hold, out. */
const squeeze = p => {
  const ease = v => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };
  return ease(p / 0.36) - ease((p - 0.6) / 0.36);
};

export function initHero(hero) {
  if (!hero) return;
  const canvas = document.createElement("canvas");
  canvas.className = "hero-wave";
  canvas.setAttribute("aria-hidden", "true");
  hero.prepend(canvas);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "hero-pause";
  button.textContent = "Replay";
  button.setAttribute("aria-label", "Replay the title animation");
  hero.append(button);

  const next = random(4);
  const tall = Array.from({ length: BARS }, (_, i) =>
    0.12 + 0.88 * Math.abs(Math.sin(i * 0.21) * Math.sin(i * 0.057 + 0.6)) * (0.55 + 0.45 * next()));
  let start = performance.now(), frame = 0, visible = true;

  function draw(p) {
    const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext("2d"), style = getComputedStyle(hero);
    ctx.scale(dpr, dpr);
    const bars = (colour, by) => {
      const step = (w * by) / BARS;
      ctx.fillStyle = style.getPropertyValue(colour).trim();
      for (let i = 0; i < BARS; i++) {
        const high = tall[i] * h * 0.9;
        ctx.fillRect((w - w * by) / 2 + (i + 0.22) * step, (h - high) / 2, step * 0.56, high);
      }
    };
    bars("--faint", 1);
    bars("--ink", 1 - (1 - SQUEEZED) * squeeze(p));
  }
  function tick(now) {
    const p = still.matches || !visible ? 1 : Math.min(1, Math.max(0, (now - start) / 1000 - 0.5) / SECONDS);
    draw(p);
    frame = p < 1 ? requestAnimationFrame(tick) : 0;
  }
  function run() {
    cancelAnimationFrame(frame);
    button.hidden = still.matches;
    tick(performance.now());
  }
  button.addEventListener("click", () => { start = performance.now(); run(); });
  new ResizeObserver(run).observe(hero);
  new IntersectionObserver(([e]) => (visible = e.isIntersecting)).observe(hero);
  still.addEventListener("change", run);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", run);
}
