// Section 9: what squeezes well, and what doesn't.

import { barList } from "./charts.js";
import { number, percent } from "./demo.js";
import { Queue } from "./queue.js";
import { kB, original } from "./sections.js";
import { flac, makeFlac, SoundDemo } from "./sound-demo.js";
import { getSound, soundKey, soundNow, SOUNDS } from "./sounds.js";

export const KINDS = ["silence", "padded", "piano", "orchestra16", "music", "voice", "orchestra", "loud", "noise"];
const HOW = { constant: "one number, repeated", whole: "whole, with no guessing", simple: "simple guesses", made: "made-to-measure guesses" };

export const bytesOf = ({ samples, bits }) => (samples.length * bits) / 8;
const share = (sound, made) => made.file.length / bytesOf(soundNow(sound));

export class LimitsSection extends SoundDemo {
  constructor(root, config) {
    super(root, config);
    this.shares = new Queue(() => this.schedule());
  }

  compute({ sound }) {
    const made = flac(sound), counts = {};
    for (const { blocks: [b] } of made.frames) counts[b.type] = (counts[b.type] ?? 0) + 1;
    this.shares.answers.set(soundKey(sound), share(sound, made));
    for (const kind of KINDS) this.shares.want(kind, async () => { await getSound(kind); return share(kind, await makeFlac(kind, {})); });
    return { made, how: Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0], versions: { original: original(sound) } };
  }

  show({ made, how }, c) {
    const { sound } = this.settled, { bits, samples } = this.sound, list = sound === "own" ? [...KINDS, "own"] : KINDS;
    barList(this.chart("kinds"), c, list.map(kind => {
      const value = this.shares.get(soundKey(kind));
      return { label: SOUNDS[kind]?.label ?? "Your sound", value, note: value < 0.01 ? "under 1%" : percent(value ?? 0), colour: c.accent, strong: kind === sound };
    }), 1.02);
    const spare = Math.min(...made.frames.map(f => f.blocks[0].spare));
    this.out("raw", kB(bytesOf(this.sound)));
    this.out("flac", made.file.length < 1000 ? `${number(made.file.length)} bytes` : kB(made.file.length));
    this.out("each", `${((made.file.length * 8) / samples.length).toFixed(1)}, down from ${bits}`);
    this.out("second", kB(made.file.length / (samples.length / this.sound.rate)));
    this.out("how", HOW[how]);
    this.out("spare", how === "constant" ? "all of them" : `${spare}`);
  }
}
