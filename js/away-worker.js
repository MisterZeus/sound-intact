// The other thread (see away.js). Runs FLAC, and makes the music that is made in code.
// Gives back { id, made } or { id, error }.

import { there } from "./there-and-back.js";
import { SOUNDS } from "./sounds.js";

onmessage = ({ data: { id, make, encode, options } }) => {
  try {
    postMessage({ id, made: make ? SOUNDS[make].compose() : there(encode, options) });
  } catch (e) {
    postMessage({ id, error: String(e?.message ?? e) });
  }
};
