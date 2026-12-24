// Section 10: FLAC against ZIP. The sizes come from the browser's own copy of ZIP's method (DEFLATE).
// The coloured bytes come from a simplified one, which looks for repeats in the same way.

import { barList } from "./charts.js";
import { percent } from "./demo.js";
import { bytesOf } from "./limits-section.js";
import { kB, original } from "./sections.js";
import { flac, piece, SoundDemo } from "./sound-demo.js";
import { soundKey, soundNow } from "./sounds.js";

const REACH = 32768, SHOWN = 160, SHORTEST = 3, LONGEST = 258;  // ZIP's own limits, and the bytes on show

/** One channel as it would sit in a WAV file: the low byte of each sample first. */
function asBytes({ samples, bits }) {
  const size = bits / 8, out = new Uint8Array(samples.length * size);
  samples.forEach((v, i) => { for (let b = 0; b < size; b++) out[i * size + b] = v >> (8 * b); });
  return out;
}

async function zipped(bytes) {
  if (typeof CompressionStream === "undefined") return null;
  return (await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()).byteLength;
}

/** Which of the bytes from `from` on could be copied from earlier ones. */
export function repeats(bytes, from, count) {
  const seen = new Map(), out = new Array(count).fill(false), key = i => bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16);
  const note = i => { const k = key(i), list = seen.get(k); if (list) list.push(i); else seen.set(k, [i]); };
  for (let i = Math.max(0, from - REACH); i < from; i++) note(i);
  for (let i = from; i < from + count;) {
    let best = 0;
    for (const j of (seen.get(key(i)) ?? []).slice(-64)) {
      let n = 0;
      while (n < LONGEST && i + n < bytes.length && bytes[j + n] === bytes[i + n]) n++;
      if (n > best) best = n;
    }
    const step = best >= SHORTEST ? best : 1;
    for (let n = 0; n < step && i + n < from + count; n++) { out[i + n - from] = step > 1; note(i + n); }
    i += step;
  }
  return out;
}

export class ZipSection extends SoundDemo {
  compute({ sound }) {
    const key = soundKey(sound), made = flac(sound), bytes = piece(`bytes ${key}`, () => asBytes(soundNow(sound)));
    return { made, bytes, zip: piece(`zip ${key}`, () => zipped(bytes)), again: piece(`zip flac ${key}`, () => zipped(made.file)), versions: { original: original(sound) } };
  }

  show({ made, bytes, zip, again }, c) {
    const raw = bytesOf(this.sound), row = (label, size, colour) =>
      ({ label, value: size === null ? 0 : size / raw, note: size === null ? "not in this browser" : `${kB(size)}, ${size / raw < 0.01 ? "under 1%" : percent(size / raw)}`, colour, strong: true });
    barList(this.chart("zip"), c, [row("Original", raw, c.muted), row("ZIP", zip, c.second), row("FLAC", made.file.length, c.accent)], 1.02);
    const size = this.sound.bits / 8, from = Math.max(0, Math.min(bytes.length - SHOWN - 3, this.moment(this.sound.samples.length) * size));
    if (this.shown !== bytes || this.from !== from) {
      this.shown = bytes;
      this.from = from;
      const copied = repeats(bytes, from, SHOWN), box = this.$(".bytes");
      while (box.children.length < SHOWN) box.append(document.createElement("i"));
      copied.forEach((yes, i) => {
        box.children[i].textContent = bytes[from + i].toString(16).toUpperCase().padStart(2, "0");
        box.children[i].className = yes ? "part-first" : "part-mistakes";
      });
      this.copied = copied.filter(Boolean).length / SHOWN;
      box.setAttribute("aria-label", `${SHOWN} bytes in hexadecimal, with repeats marked`);
    }
    this.out("copied", percent(this.copied));
    this.out("winner", zip === null ? "can't tell" : zip < made.file.length ? "ZIP" : "FLAC");
    this.out("again", again === null ? "can't tell" : kB(again));
  }
}

export const ZIP_HTML = `<figure class="chart"><p class="side">The sound's bytes, as ZIP sees them</p><div class="bytes" role="img" tabindex="0"></div>
  <figcaption><span class="key part-first"></span>Seen before, so it can be copied <span class="key part-mistakes"></span>New</figcaption></figure>`;
