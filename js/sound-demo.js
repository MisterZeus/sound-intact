// SoundDemo: a sound that can be played in several versions while its charts
// follow along. The base for most sections.
//
// State: sound (music, voice or own), method (the version that plays), at (the
// moment shown, 0-1), volume (0-1), and whatever else the section controls.
//
// A subclass lists its versions, charts and controls in its config, works out
// the versions in `compute(settings)`, and draws in `show(result, colours)`.

import { away } from "./away.js";
import { colours } from "./charts.js";
import { Demo, number, percent } from "./demo.js";
import { allowSound, Player, readSound, record } from "./player.js";
import { getSound, MENU, own, setOwnSound, soundKey, soundNow, SOUNDS } from "./sounds.js";
import { there } from "./there-and-back.js";

const RECORD_SECONDS = 5;
const SILENT = new Set(["volume", "k", "auto", "view"]);  // and these don't change what plays
const LIGHT = new Set(["at", "method", "volume", "loud", "k", "auto", "view"]);  // these never change the sounds themselves

/** What to tell the reader when a sound can't be made ready. */
const whatWentWrong = e => `The sound couldn't be made ready. Tap Play Sound to try again. (${e.name}: ${e.message})`;

// Whole-sound results are slow to make and big, so sections share the last few.
const recent = new Map();
export function remember(key, make) {
  if (recent.has(key)) {
    const v = recent.get(key);
    recent.delete(key);
    recent.set(key, v);
    return v;
  }
  const v = make();
  recent.set(key, v);
  if (recent.size > 24) recent.delete(recent.keys().next().value);
  return v;
}

/** Thrown by flac() when a sound hasn't been made into FLAC yet. settle() has it made, then tries again. */
class NotYet {
  constructor(key, input, options, make) { Object.assign(this, { key, input, options, make }); }
}

/** A sound made into FLAC, and back again (there-and-back.js). One channel, unless options.stereo. Only for use in compute(), which is run again once it's ready. */
export function flac(sound, options = {}) {
  const key = `flac ${soundKey(sound)} ${JSON.stringify(options)}`;
  return remember(key, () => { throw new NotYet(key, sound, options); });
}

/** Whole numbers as the fractions, from -1 to 1, that browsers play. */
export const playable = (samples, bits, by = 1) => Float32Array.from(samples, v => (v * by) / 2 ** (bits - 1));

/** Slow work done here, with a breath before each piece. `make` may also give a promise. Also only for use in compute(). */
export const piece = (key, make) => remember(key, () => { throw new NotYet(key, null, null, make); });

/** Left and right. The same twice, if the sound was never in stereo. */
export const sidesOf = sound => soundNow(sound).sides ?? [soundNow(sound).samples, soundNow(sound).samples];

/** Have the worker make a sound into FLAC. Not remembered: flac() does that. */
export function makeFlac(sound, options, wanted) {
  const { rate, bits, samples } = soundNow(sound), encode = { rate, bits, channels: options.stereo ? sidesOf(sound) : [samples] };
  return away({ encode, options }, () => there(encode, options), wanted);
}

/** Do what a NotYet asks for, and remember it. */
async function getReady({ key, input, options, make }, wanted) {
  if (make) {
    await new Promise(r => setTimeout(r, 16));  // long enough for the page to draw and to notice a finger
    const made = await make();
    remember(key, () => made);
    return;
  }
  const made = await makeFlac(input, options, wanted);
  if (!made) return;  // the reader moved on before its turn
  remember(key, () => made);
}

export class SoundDemo extends Demo {
  build(stage) {
    const { versions, charts, readout, own: takesOwn, after = "" } = this.config;
    stage.innerHTML = `
      ${versions ? `<div class="versions" role="group" aria-label="Which version to hear and see"></div>` : ""}
      ${charts.map(({ name, label, side, caption, tall }) => `<figure class="chart${tall ? " tall" : ""}"><p class="side">↑ ${side}</p><div class="canvas-wrap"><canvas
        data-chart="${name}" role="img" aria-label="${label}"></canvas></div>
        <figcaption>${caption}</figcaption></figure>`).join("")}
      ${after}
      <div class="canvas-actions"></div>
      <p class="note" role="status"></p>
      <div class="controls"></div>
      <div class="readout"><dl>${readout.map(([name, label]) =>
        `<dt>${label}</dt><dd data-out="${name}"></dd>`).join("")}</dl><div class="actions"></div></div>`;
    this.note = this.$(".note");
    this.buttons = Object.entries(versions ?? {}).map(([name, label]) => {
      const b = this.button(this.$(".versions"), label, () => {
        this.state.method = name;
        this.changed("method");
      });
      b.dataset.version = name;
      return b;
    });
    this.buildControls([
      { kind: "select", key: "sound", label: "Sound", options: (this.config.sounds ?? MENU).map(k => [k, SOUNDS[k].label]) },
      ...this.config.controls,
      { kind: "range", key: "at", label: "Moment", min: 0, max: 1, step: 0.0005,
        format: v => `${(v * this.seconds()).toFixed(2)} s` },
      { kind: "range", key: "volume", label: "Volume", min: 0, max: 1, step: 0.01, format: percent },
    ]);
    own.listeners.push(() => this.offerOwn());
    this.player = new Player(() => this.stop());
    this.playButton = this.button(this.$(".canvas-actions"), "Play Sound", () => (this.playing ? this.stop() : this.play()));
    if (takesOwn) this.buildOwn();
    this.buildReset();
    // Sound shouldn't carry on once its controls are out of reach.
    new IntersectionObserver(([e]) => { if (!e.isIntersecting && this.playing) this.stop(); }).observe(stage);
    document.addEventListener("visibilitychange", () => { if (document.hidden && this.playing) this.stop(); });
  }

  /** The sound now shown. */
  get sound() { return soundNow(this.settled?.sound ?? this.state.sound); }
  seconds() { return this.sound ? this.sound.samples.length / this.sound.rate : 8; }

  // --- getting ready --------------------------------------------------------------

  arrive() { this.settle(); }

  /** Take on the settings the sliders now show, and work out the versions. */
  async settle() {
    const wanted = { ...this.state }, turn = (this.turn = (this.turn ?? 0) + 1);
    if (!soundNow(wanted.sound) || !this.result) this.say("Getting the sound ready…");
    try {
      await getSound(wanted.sound);
      if (turn !== this.turn) return;  // the reader has moved on
      this.stage.classList.add("busy");
      const result = await this.work(wanted, () => turn === this.turn);
      if (!result) return;  // the reader has moved on
      this.stage.classList.remove("busy");
      this.result = result;
      this.settled = wanted;
      this.say(this.config.own ? this.aboutOwn(wanted.sound) : "");
    } catch (e) {
      console.error(e);
      if (turn !== this.turn) return;
      this.stage.classList.remove("busy");
      this.cancelWait();
      this.say(whatWentWrong(e));
      return;
    }
    if (this.waiting) {
      this.cancelWait();
      this.play();
    } else if (this.playing) this.send();
    this.controlFor.at.sync();
    this.schedule();
  }

  /** Run compute(), squeezing whatever it asks for. Gives up, with null, when no longer wanted. */
  async work(wanted, still) {
    while (true) {
      try { return this.compute(wanted); } catch (e) {
        if (!(e instanceof NotYet)) throw e;
        await getReady(e, still);
        if (!still()) return null;
      }
    }
  }

  aboutOwn(sound) {
    const safe = "Your sounds stay on this device. They're never uploaded or kept. Up to 8 seconds are used.";
    if (sound !== "own") return safe;
    const { rate, bits, exact, sides } = soundNow("own");
    return `${exact ? "Your file was read number for number" : "Your sound was rounded to 16 bits"}: ${number(rate)} samples a second, ${bits} bits each.${
      sides && !this.config.stereo ? " Its two channels were mixed into one." : ""} ${safe}`;
  }

  say(words) { this.note.textContent = words; }

  /** Hand the player what to play. */
  send(starting = false) {
    this.player.play(this.samples(), this.sound.rate, this.state.at, starting);
  }

  /** What plays. */
  samples() { return this.result.versions[this.state.method]; }

  changed(key) {
    if (key === undefined || key === "volume") this.player.setVolume(this.state.volume);
    if (key === undefined || !LIGHT.has(key)) {
      // Wait for the slider to rest a moment, as this can take a while on a phone.
      clearTimeout(this.timer);
      if (this.near) this.timer = setTimeout(() => this.settle(), 90);
    } else if (this.playing && !SILENT.has(key)) {
      if (key === "at") this.player.silence();
      this.swap ??= requestAnimationFrame(() => {
        this.swap = null;
        if (this.playing) this.send();
      });
    }
    this.schedule();
  }

  play() {
    if (!this.result) {  // not ready yet: start as soon as it is
      if (this.waiting) return this.cancelWait();
      allowSound();
      this.waiting = true;
      this.playButton.textContent = "Getting ready…";
      this.settle();
      return;
    }
    this.player.setVolume(this.state.volume);
    this.send(true);
    this.playing = true;
    this.playButton.textContent = "Stop";
    setTimeout(() => {
      if (this.playing && this.player.blocked) this.say("Your browser is blocking sound from this page. Check its autoplay setting for this site.");
    }, 1500);
    this.follow();
  }

  /** Keep the charts with the sound, about ten times a second: slow enough to read, and easy on batteries. */
  follow() {
    clearTimeout(this.following);
    if (!this.playing) return;
    this.following = setTimeout(() => requestAnimationFrame(() => {
      if (this.playing && this.player.playing) {
        this.state.at = +this.player.heard().toFixed(4);
        this.draw();
        this.controlFor.at.sync();  // after drawing, so that the page is only laid out once
      }
      this.follow();
    }), 80);
  }

  cancelWait() {
    if (!this.waiting) return;
    this.waiting = false;
    this.playButton.textContent = "Play Sound";
  }

  stop() {
    this.cancelWait();
    this.playing = false;
    this.player.silence();
    this.playButton.textContent = "Play Sound";
  }

  // --- drawing ----------------------------------------------------------------------

  draw() {
    for (const b of this.buttons) b.setAttribute("aria-pressed", b.dataset.version === this.state.method);
    if (!this.result) return;
    this.show(this.result, colours(this.stage));
  }

  chart(name) { return this.$(`[data-chart=${name}]`); }

  /** The sample at the moment shown. */
  moment(length) { return Math.round(this.state.at * (length - 1)); }

  // --- the reader's own sound ---------------------------------------------------------

  offerOwn() {
    const menu = this.controlFor.sound.input;
    if (![...menu.options].some(o => o.value === "own")) menu.add(new Option("Your sound", "own"));
    if (this.state.sound === "own" && this.near) this.settle();
  }

  buildOwn() {
    const row = this.$(".canvas-actions");
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*";
    input.hidden = true;
    this.stage.append(input);
    const use = sound => {
      Object.assign(this.state, { sound: "own", at: 0 });
      setOwnSound(sound);
      this.sync();
    };
    this.button(row, "Use your own sound", () => input.click());
    input.addEventListener("change", async () => {
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      this.stop();
      this.say("Opening…");
      try { use(await readSound(file)); } catch {
        this.say("That file couldn't be used. Try a FLAC, WAV or MP3 with at least half a second of sound.");
      }
    });
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") return;
    const mic = this.button(row, `Record ${RECORD_SECONDS} seconds`, async () => {
      this.stop();
      mic.disabled = true;
      this.say("Waiting for permission to use the microphone…");
      try {
        use(await record(RECORD_SECONDS, () => this.say(`Recording for ${RECORD_SECONDS} seconds. Say or sing something!`)));
      } catch (e) {
        this.say(e.name === "NotAllowedError" ? "The microphone wasn't allowed, so nothing was recorded."
          : "Nothing usable was recorded. Check your microphone and try again.");
      }
      mic.disabled = false;
    });
  }
}
