// What each section starts with and which controls it shows. To add a section:
// write its prose in index.html and add an entry here.

import { initAbbrTips } from "./abbr-tips.js";
import { keepPlace } from "./address.js";
import { initHero } from "./hero.js";
import { CodeSection, CODES_HTML, GUESSES, MeasureSection, RawSection, RAW_HTML, SimpleSection } from "./sections.js";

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
};

initHero(document.querySelector(".hero"));
for (const root of document.querySelectorAll(".demo")) {
  const config = SECTIONS[root.dataset.section];
  new config.type(root, config);
}
keepPlace();
initAbbrTips({ focusable: ".text abbr" });
