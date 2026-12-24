// A sound made into a .flac file, and the file opened again.

import { decode, encode } from "./flac.js";

/** { file, frames, back, intact }: `back` is the first channel that came out of the file, `backs` all of them, `intact` whether
 * its fingerprint matched, and `took` how many milliseconds the file took to make. */
export function there({ rate, bits, channels }, options) {
  const began = performance.now(), made = encode({ rate, bits, channels }, options), took = performance.now() - began, opened = decode(made.file);
  return { ...made, took, back: opened.channels[0], backs: opened.channels, intact: opened.intact };
}
