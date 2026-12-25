// Reads WAV files that hold whole numbers, exactly. With `seconds`, only that much from the start.

export function readWav(bytes, seconds = Infinity) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const name = at => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (name(0) !== "RIFF" || name(8) !== "WAVE") throw new Error("Not a WAV file");
  let format;
  for (let at = 12; at + 8 <= bytes.length;) {
    const id = name(at), length = view.getUint32(at + 4, true), body = at + 8;
    if (id === "fmt ") {
      let kind = view.getUint16(body, true);
      if (kind === 0xfffe && length >= 26) kind = view.getUint16(body + 24, true);  // the longer kind of label
      format = { kind, count: view.getUint16(body + 2, true), rate: view.getUint32(body + 4, true), bits: view.getUint16(body + 14, true) };
    }
    if (id === "data") {
      if (!format || format.kind !== 1 || ![16, 24].includes(format.bits)) throw new Error("Not whole numbers of 16 or 24 bits");
      const { count, rate, bits } = format, size = bits / 8, n = Math.min(seconds * rate, Math.floor(Math.min(length, bytes.length - body) / size / count));
      const get = bits === 16 ? p => view.getInt16(p, true) : p => view.getUint16(p, true) | (view.getInt8(p + 2) << 16);
      return { rate, bits, channels: Array.from({ length: count }, (_, c) =>
        Int32Array.from({ length: n }, (_, i) => get(body + (i * count + c) * size))) };
    }
    at = body + length + (length % 2);
  }
  throw new Error("No sound in the file");
}
