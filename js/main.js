// What each section starts with and which controls it shows. To add a section:
// write its prose in index.html and add an entry here.

import { initAbbrTips } from "./abbr-tips.js";
import { keepPlace, openedAfresh, watchPlayground } from "./address.js";
import { BlockSection, LENGTHS } from "./block-section.js";
import { DamageSection } from "./damage-section.js";
import { number } from "./demo.js";
import { LimitsSection, KINDS } from "./limits-section.js";
import { OpusSection } from "./opus-section.js";
import { OthersSection } from "./others-section.js";
import { ZipSection, ZIP_HTML } from "./zip-section.js";
import { GUESSING, Playground } from "./playground.js";
import { FileSection, FILE_HTML, FILE_READOUT } from "./file-section.js";
import { initHero } from "./hero.js";
import { CodeSection, CODES_HTML, GUESSES, MeasureSection, RawSection, RAW_HTML, SimpleSection } from "./sections.js";
import { StereoSection } from "./stereo-section.js";

const start = { sound: "music", at: 0.3013, volume: 0.5 };
const HEIGHT = "Height of the wave, as the numbers in the file";
const PLAYS = { original: "Sound", guesses: "Guesses", mistakes: "Mistakes" };
const LOUD = { kind: "toggle", key: "loud", label: "Turn up mistakes" };

const SECTIONS = {
  raw: {
    type: RawSection,
    versions: { original: "Original", flac: "From FLAC", difference: "Difference" },
    charts: [{ name: "wave", side: HEIGHT, label: "A close-up of the sound wave, with the original behind the one from the FLAC file", caption: "The wave, very close up. The original is the thick grey line." }],
    after: RAW_HTML,
    controls: [],
    readout: [["raw", "Original"], ["flac", "As FLAC"], ["checked", "Samples checked"], ["changed", "Samples changed"]],
    own: true,
    state: { ...start, at: 0.279, method: "flac" },
  },
  guess: {
    type: SimpleSection,
    versions: PLAYS,
    charts: [{ name: "guess", tall: true, side: HEIGHT, label: "Forty samples in a row, with the guess for each and how wrong it was", caption: `<span class="key accent"></span>Real <span class="key ink"></span>Guess <span class="key second"></span>Mistake` }],
    controls: [{ kind: "select", key: "guess", label: "Guess", options: GUESSES }, LOUD],
    readout: [["real", "Shaded sample"], ["guess", "Its guess"], ["wrong", "Mistake to store"], ["before", "Typical sample"], ["after", "Typical mistake"], ["best", "Best for this sound"]],
    own: true,
    state: { ...start, at: 0.2792, method: "original", guess: "1", loud: true },
  },
  measure: {
    type: MeasureSection,
    versions: PLAYS,
    charts: [
      { name: "mistakes", side: "Mistakes in this block, as the numbers in the file", label: "The mistakes through one block, with simple and made-to-measure guesses", caption: `<span class="key grey"></span>Best simple guess <span class="key second"></span>Made to measure` },
      { name: "cost", side: "Bits for each sample in this block", label: "What the block costs, for each number of samples looked back at", caption: `Samples looked back at. The dashed line is the best simple guess.<br><span class="key accent"></span>Mistakes <span class="key third"></span>Weights and first samples` },
    ],
    controls: [{ kind: "range", key: "look", label: "Looks back at", min: 1, max: 32, format: v => `${v}` }, LOUD],
    readout: [["number", "Block"], ["weights", "Weights"], ["list", "To store the weights"], ["simple", "Mistakes, simple"], ["made", "Mistakes, measured"], ["all-simple", "File, all simple"], ["all-made", "File, all measured"], ["mixed", "File, best of each"]],
    own: true,
    state: { ...start, at: 0.8533, method: "original", look: 8, loud: true },
  },
  codes: {
    type: CodeSection,
    versions: null,
    charts: [{ name: "lengths", side: "Average bits for each mistake in this block", label: "How long the codes are on average, for each number of bits set aside", caption: `Bits set aside. <span class="key third"></span>Shortest <span class="key accent"></span>The rest` }],
    after: CODES_HTML,
    controls: [{ kind: "toggle", key: "auto", label: "Pick the best" }, { kind: "range", key: "k", label: "Bits set aside", min: 0, max: 14, format: v => `${v}` }],
    readout: [["yours", "Average with this setting"], ["best", "Best to set aside"], ["parts", "Block split into parts"], ["plain", "Without any of this"]],
    own: true,
    state: { ...start, at: 0.8533, method: "original", auto: true, k: 0 },
  },
  blocks: {
    type: BlockSection,
    versions: null,
    charts: [
      { name: "blocks", side: "Bits for each sample", label: "What each block costs, with the wave drawn over it", caption: "Each bar is a block. The wave is drawn over them, to show what's in each." },
      { name: "sizes", side: "Size of the whole file, in kB. This scale doesn't start at 0", label: "The size of the file for each length of block", caption: `Samples in each block. <span class="key third"></span>Smallest file` },
    ],
    controls: [{ kind: "range", key: "block", label: "Block length", min: 0, max: LENGTHS.length - 1, toSlider: v => LENGTHS.indexOf(v), fromSlider: i => LENGTHS[i], format: number }],
    readout: [["lasts", "Each block lasts"], ["cost", "This block"], ["all", "Whole file"], ["rest", "Of that, not mistakes"]],
    own: true,
    state: { ...start, method: "original", block: 4096 },
  },
  stereo: {
    type: StereoSection,
    stereo: true,
    sounds: ["close", "music", "orchestra", "voice"],
    versions: { original: "Both sides", middle: "Middle", side: "Side" },
    charts: [
      { name: "ways", side: "Bits for each pair of samples in this block", label: "What this block costs, stored in each of four ways", caption: "Each bar is two channels, one on top of the other. FLAC uses the shortest." },
      { name: "saved", side: "Saved in each block, in %", label: "How much each block saves, through the whole sound", caption: `<span class="key accent"></span>Left + side <span class="key second"></span>Side + right <span class="key third"></span>Mid + side` },
    ],
    controls: [],
    readout: [["used", "This block uses"], ["apart", "File, left + right"], ["middle", "File, mid + side"], ["best", "File, best of each"], ["saved", "Saved by sharing"]],
    own: true,
    state: { ...start, sound: "close", method: "original" },
  },
  file: {
    type: FileSection,
    versions: null,
    charts: [],
    after: FILE_HTML,
    controls: [{ kind: "select", key: "view", label: "Show", options: [["frame", "One block, as stored"], ["start", "The start of the file"]] }],
    readout: FILE_READOUT,
    own: true,
    state: { ...start, at: 0.8533, method: "original", view: "frame" },
  },
  damage: {
    type: DamageSection,
    versions: { original: "Original", ignored: "Damage ignored", noticed: "Damage noticed" },
    charts: [{ name: "damage", side: HEIGHT, label: "Three blocks of the wave, with damaged ones shaded", caption: `Three blocks. Shaded ones are damaged.<br><span class="key accent"></span>Fine <span class="key second"></span>Damaged <span class="key grey"></span>The real thing` }],
    controls: [{ kind: "range", key: "flips", label: "Bits flipped", min: 1, max: 20, format: v => `${v}` }],
    readout: [["this", "This block"], ["lost", "Blocks damaged"], ["wrong", "Wrong samples, if ignored"], ["right", "Samples still perfect"]],
    own: true,
    state: { ...start, method: "ignored", flips: 6, turn: 1 },
  },
  limits: {
    type: LimitsSection,
    sounds: KINDS,
    versions: null,
    charts: [{ name: "kinds", side: "Size as FLAC, against the original", label: "How small FLAC can make each kind of sound", caption: "The sound chosen is the bright one." }],
    controls: [],
    readout: [["raw", "Original"], ["flac", "As FLAC"], ["each", "Bits for each sample"], ["second", "Each second, as FLAC"], ["how", "Stored as"], ["spare", "Empty low bits"]],
    own: true,
    state: { ...start, sound: "orchestra", method: "original" },
  },
  zip: {
    type: ZipSection,
    sounds: ["music", "voice", "orchestra", "beeps"],
    versions: null,
    charts: [{ name: "zip", side: "Size of the file", label: "The size of the original, as ZIP and as FLAC", caption: "The same samples, squeezed two ways." }],
    after: ZIP_HTML,
    controls: [],
    readout: [["winner", "Smaller"], ["copied", "Repeats, of these bytes"], ["again", "FLAC file, zipped"]],
    own: true,
    state: { ...start, method: "original" },
  },
  others: { type: OthersSection, state: { music: "orchestra16", speed: "open" } },
  opus: {
    type: OpusSection,
    stereo: true,
    sounds: ["orchestra"],
    versions: { original: "Original", flac: "FLAC", opus: "Opus", lost: "Lost by Opus" },
    charts: [{ name: "both", side: "Height of the wave (1 is the limit)", label: "A close-up of the wave, with the original behind", caption: `<span class="key grey"></span>Original <span class="key accent"></span>FLAC <span class="key second"></span>Opus` }],
    controls: [
      { kind: "select", key: "bitrate", label: "Opus bitrate", options: [["32", "32 kb/s"], ["64", "64 kb/s"], ["128", "128 kb/s"]] },
      { kind: "select", key: "copies", label: "Copies", options: [["1", "Squeezed once"], ["10", "A copy of a copy, ten times"]] },
    ],
    readout: [["raw", "Original"], ["flac", "As FLAC"], ["opus", "As Opus"], ["same", "Samples FLAC changed"], ["changed", "Samples Opus changed"]],
    state: { ...start, sound: "orchestra", at: 0.75, method: "opus", bitrate: "64", copies: "1" },
  },
  playground: {
    type: Playground,
    stereo: true,
    sounds: ["music", "close", "voice", "orchestra", "piano", "loud", "beeps", "noise"],
    versions: { original: "Original", flac: "From FLAC", difference: "Difference" },
    charts: [{ name: "whole", side: "Bits for each sample, block by block", label: "What each block costs, all through the sound", caption: `Two channels sit one on top of the other.<br><span class="nowrap"><span class="key accent"></span>Made to measure</span> <span class="nowrap"><span class="key third"></span>Simple</span> <span class="nowrap"><span class="key second"></span>Stored whole</span> <span class="nowrap"><span class="key grey"></span>One number</span>` }],
    controls: [
      { kind: "select", key: "channels", label: "Channels", options: [["1", "One"], ["2", "Two, sharing where it helps"], ["apart", "Two, kept apart"]] },
      { kind: "select", key: "guessing", label: "Guessing", options: GUESSING },
      { kind: "range", key: "weights", label: "Looks back at", min: 1, max: 32, format: v => `up to ${v}` },
      { kind: "range", key: "block", label: "Block length", min: 0, max: LENGTHS.length - 1, toSlider: v => LENGTHS.indexOf(v), fromSlider: i => LENGTHS[i], format: number },
      { kind: "range", key: "splits", label: "Parts in a block", min: 0, max: 6, format: v => (v ? `up to ${2 ** v}` : "1") },
    ],
    readout: [["size", "As FLAC"], ["raw", "Original"], ["each", "Bits for each sample"], ["changed", "Samples changed"], ["usual", "Against the usual"], ["took", "Time to make"], ["anywhere", "Plays anywhere"]],
    own: true,
    state: { ...start, method: "flac", channels: "2", guessing: "made", weights: 12, block: 4096, splits: 6 },
  },
};

initHero(document.querySelector(".hero"));
let playground;
for (const root of document.querySelectorAll(".demo")) {
  const config = SECTIONS[root.dataset.section];
  const demo = new config.type(root, config);
  if (root.id === "playground") playground = demo;
}
const section = document.getElementById("playground");
if (playground.loadFromAddress() && openedAfresh()) section.scrollIntoView();
addEventListener("hashchange", () => { if (playground.loadFromAddress()) section.scrollIntoView(); });
watchPlayground(section);
keepPlace();
initAbbrTips({ focusable: ".text abbr" });
