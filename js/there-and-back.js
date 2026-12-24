// One channel of a sound made into a .flac file, and the file opened again.

import { decode, encode } from "./flac.js";

/** { file, frames, back, intact }: `back` is what came out of the file, `intact` whether its fingerprint matched. */
export function there({ rate, bits, samples }, options) {
  const made = encode({ rate, bits, channels: [samples] }, options), opened = decode(made.file);
  return { ...made, back: opened.channels[0], intact: opened.intact };
}
