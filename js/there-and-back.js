// A sound made into a .flac file, and the file opened again.

import { decode, encode } from "./flac.js";

/** { file, frames, back, intact }: `back` is the first channel that came out of the file, `backs` all of them, `intact` whether its fingerprint matched. */
export function there({ rate, bits, channels }, options) {
  const made = encode({ rate, bits, channels }, options), opened = decode(made.file);
  return { ...made, back: opened.channels[0], backs: opened.channels, intact: opened.intact };
}
