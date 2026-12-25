// Section 11: other open-source lossless formats. The numbers were measured beforehand (tools/compare).

import { colours, prepare, sideAxis, text } from "./charts.js";
import { Demo, number } from "./demo.js";
import { MEASURED } from "./others-data.js";

const FORMATS = { FLAC: "accent", WavPack: "second", ALAC: "third", TTA: "fg", "Monkey's Audio": "muted" };
const SIZE = 2, SPEED = { open: 4, make: 3 };

export class OthersSection extends Demo {
  build(stage) {
    stage.innerHTML = `
      <figure class="chart tall"><p class="side">↑ Size, in % of the original. Lower is smaller. This scale doesn't start at 0</p>
        <div class="canvas-wrap"><canvas role="img" aria-label="The size of each format's file, against its speed. The table below has the same numbers"></canvas></div>
        <figcaption>Speed, in times faster than playing. Further right is faster</figcaption></figure>
      <p class="side legend">${Object.entries(FORMATS).map(([name, colour]) => `<span class="nowrap"><span class="key ${colour === "fg" ? "ink" : colour === "muted" ? "grey" : colour}"></span>${name}</span>`).join(" ")}</p>
      <div class="controls"></div>
      <div class="table-wrap"><table class="results"><caption>Smallest first. Speeds are times faster than playing</caption>
        <thead><tr><th scope="col">Format</th><th scope="col">Size</th><th scope="col">Making</th><th scope="col">Opening</th></tr></thead><tbody></tbody></table></div>`;
    this.buildControls([
      { kind: "select", key: "music", label: "Music", options: [["orchestra16", "The orchestra, 16-bit"], ["orchestra24", "The orchestra, 24-bit"], ["piano24", "Lively piano, 24-bit, 96,000 a second"], ["quiet24", "Gentle piano, 24-bit, 96,000 a second"]] },
      { kind: "select", key: "speed", label: "Speed of", options: [["open", "Opening a file"], ["make", "Making a file"]] },
    ]);
    this.fillTable();  // straight away, so that nothing below moves later
  }

  draw() {
    const { music, speed } = this.state, { rows } = MEASURED[music], c = colours(this.stage), at = SPEED[speed];
    const [ctx, w, h] = prepare(this.$("canvas")), foot = 22;
    const sizes = rows.map(r => r[SIZE] * 100), low = Math.floor(Math.min(...sizes)) - 0.5, high = Math.ceil(Math.max(...sizes)) + 0.5;
    const y = v => 8 + ((high - v) / (high - low)) * (h - foot - 16), speeds = rows.map(r => r[at]), slow = Math.min(...speeds) * 0.85, fast = Math.max(...speeds) * 1.15;
    const x = v => 8 + (Math.log(v / slow) / Math.log(fast / slow)) * (w - 20);
    sideAxis(ctx, c, w, Array.from({ length: Math.floor(high) - Math.ceil(low) + 1 }, (_, i) => Math.ceil(low) + i).map(v => [y(v), v]));
    for (const v of [50, 100, 200, 500, 1000].filter(v => v > slow && v < fast)) text(ctx, c, number(v), x(v), h - 5);
    for (const [name, colour] of Object.entries(FORMATS)) {
      const mine = rows.filter(r => r[0] === name);
      ctx.strokeStyle = ctx.fillStyle = c[colour];
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const r of mine) ctx.lineTo(x(r[at]), y(r[SIZE] * 100));
      ctx.stroke();
      for (const r of mine) { ctx.beginPath(); ctx.arc(x(r[at]), y(r[SIZE] * 100), 4.5, 0, 7); ctx.fill(); }
    }
    this.fillTable();
  }

  fillTable() {
    if (this.listed === this.state.music) return;
    this.listed = this.state.music;
    this.$("tbody").innerHTML = MEASURED[this.listed].rows.toSorted((a, b) => a[SIZE] - b[SIZE]).map(([name, setting, size, make, open]) =>
      `<tr><th scope="row">${name}${setting === "only one" ? "" : ` <span class="setting">${setting.replace("-", "level ")}</span>`}</th><td>${(size * 100).toFixed(1)}%</td><td>${number(make)}</td><td>${number(open)}</td></tr>`).join("");
  }
}
