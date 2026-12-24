// Section 7: a real file, byte by byte, coloured by what each part is for.

import { number, percent } from "./demo.js";
import { BLOCK } from "./flac.js";
import { original } from "./sections.js";
import { flac, SoundDemo } from "./sound-demo.js";

const FRONT = 112, BACK = 14;  // bytes of a frame to show from each end
const PARTS = { label: "Label", kind: "Kind of guess", first: "First samples", weights: "Weights", mistakes: "Mistakes", check: "Checksum" };
const hex = bytes => Array.from(bytes, v => v.toString(16).toUpperCase().padStart(2, "0"));

/** What each byte of a frame is for. One that's shared goes to whatever has most of it. */
export function partOfBytes({ marks, size }) {
  const out = [];
  let m = 0;
  for (let byte = 0; byte < size; byte++) {
    const share = {};
    for (let at = byte * 8, end = at + 8; at < end;) {
      while (marks[m][1] <= at) m++;
      const [part, to] = marks[m], next = Math.min(end, to);
      share[part] = (share[part] ?? 0) + next - at;
      at = next;
    }
    out.push(Object.entries(share).reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
  }
  return out;
}

const guessWords = ({ type, order }) => ({
  constant: "Every sample is the same, so here it is once", whole: "Guessing doesn't pay here, so the samples are stored whole",
  simple: `Simple guess, number ${order} from section 2`, made: `Made to measure, with ${order} weights` })[type];

/** The label at the start of a frame, piece by piece: [part, bytes, meaning]. */
function frameMeanings(bytes, frame, { rate, bits }, k) {
  const length = frame.marks[0][1] / 8, lead = Math.max(1, Math.clz32(~(bytes[4] << 24))), more = bytes.subarray(4 + lead, length - 1);
  return [
    ["label", bytes.subarray(0, 2), "A frame starts here"],
    ["label", bytes.subarray(2, 3), more.length ? "The number of samples, and how many a second. One is unusual, so it's written out below" : `${number(frame.n)} samples, at ${number(rate)} a second`],
    ["label", bytes.subarray(3, 4), `One channel, ${bits} bits for each sample`],
    ["label", bytes.subarray(4, 4 + lead), `Block number ${number(k)}, counting from 0`],
    ...(more.length ? [["label", more, `${number(frame.n)} samples, at ${number(rate)} a second`]] : []),
    ["label", bytes.subarray(length - 1, length), "Checksum for the label alone"],
    ["kind", bytes.subarray(length, length + 1), guessWords(frame.blocks[0])],
    ["check", bytes.subarray(-2), "Checksum for the whole frame, at the very end"],
  ];
}

/** The 42 bytes before the first frame. */
function startMeanings(file, frames, { rate, bits, samples }) {
  const sizes = frames.map(f => f.size);
  return [
    ["label", file.subarray(0, 4), "The letters “fLaC”"],
    ["kind", file.subarray(4, 8), "The last page of notes (and the only one), 34 bytes long"],
    ["weights", file.subarray(8, 12), `Blocks have at least, and at most, ${number(BLOCK)} samples`],
    ["weights", file.subarray(12, 18), `The smallest frame is ${number(Math.min(...sizes))} bytes, and the biggest ${number(Math.max(...sizes))}`],
    ["mistakes", file.subarray(18, 26), `${number(rate)} samples a second, 1 channel, ${bits} bits each, and ${number(samples.length)} samples in all`],
    ["first", file.subarray(26, 42), "The fingerprint of the original sound"],
  ];
}

export class FileSection extends SoundDemo {
  compute({ sound }) { return { made: flac(sound), versions: { original: original(sound) } }; }

  show({ made: { file, frames } }) {
    const k = Math.min(frames.length - 1, Math.floor(this.moment(this.sound.samples.length) / BLOCK)), frame = frames[k];
    const whole = this.state.view === "start", key = `${this.settled.sound} ${whole ? "start" : k}`;
    if (this.shown !== file || this.key !== key) {
      this.shown = file;
      this.key = key;
      const bytes = file.subarray(frame.from, frame.from + frame.size);
      if (whole) {
        const meanings = startMeanings(file, frames, this.sound);
        this.fill(file.subarray(0, 42), meanings.flatMap(([part, b]) => Array(b.length).fill(part)));
        this.explain(meanings);
      } else {
        this.fill(bytes, partOfBytes(frame));
        this.explain(frameMeanings(bytes, frame, this.sound, k));
      }
    }
    const sums = Object.fromEntries(Object.keys(PARTS).map(p => [p, 0]));
    let last = 0;
    for (const [part, to] of frame.marks) { if (part in sums) sums[part] += to - last; last = to; }
    this.out("number", `${k + 1} of ${frames.length}`);
    this.out("whole", `${number(frame.size)} bytes`);
    for (const part in sums) this.out(part, `${number(sums[part])} bits, ${sums[part] && sums[part] / last < 0.01 ? "under 1%" : percent(sums[part] / last)}`);
  }

  fill(bytes, parts) {
    const box = this.$(".bytes"), names = hex(bytes), hidden = bytes.length - FRONT - BACK;
    const cell = i => `<i class="part-${parts[i]}">${names[i]}</i>`, all = bytes.length > 0 ? [...bytes.keys()].filter(i => hidden <= 0 || i < FRONT || i >= bytes.length - BACK).map(cell) : [];
    if (hidden > 0) all.splice(FRONT, 0, `<i class="gap">${number(hidden)} more bytes, nearly all mistakes</i>`);
    box.innerHTML = all.join("");
    box.setAttribute("aria-label", `${number(bytes.length)} bytes in hexadecimal`);
  }

  explain(meanings) {
    this.$(".meanings tbody").innerHTML = meanings.map(([part, bytes, words]) => {
      const list = hex(bytes);
      return `<tr><th scope="row"><span class="key part-${part}"></span>${list.length > 8 ? `${list.slice(0, 6).join(" ")}…` : list.join(" ")}</th><td>${words}</td></tr>`;
    }).join("");
  }
}

export const FILE_HTML = `<figure class="chart"><div class="bytes" role="img" tabindex="0"></div>
  <figcaption>Two characters for each byte, in reading order. Scroll inside the box for more.</figcaption></figure>
  <table class="meanings"><caption>What the numbers say</caption><tbody></tbody></table>`;

export const FILE_READOUT = [["number", "Block"], ["whole", "Size of its frame"],
  ...Object.entries(PARTS).map(([k, v]) => [k, `<span class="key part-${k}"></span>${v}`])];
