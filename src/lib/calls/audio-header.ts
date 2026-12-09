/**
 * Reads channel count (and, for WAV, duration) from the first bytes of a recording, so
 * stereo calls can be transcribed per channel. Unknown formats return nulls; the pipeline
 * then falls back to speaker detection.
 */
export type AudioHeaderInfo = {
  channels: number | null;
  durationMs: number | null;
};

const ascii = (b: Uint8Array, at: number, len: number) =>
  String.fromCharCode(...b.subarray(at, at + len));

export function inspectAudioHeader(
  bytes: Uint8Array,
  totalSize?: number,
): AudioHeaderInfo {
  if (
    bytes.length >= 12 &&
    ascii(bytes, 0, 4) === "RIFF" &&
    ascii(bytes, 8, 4) === "WAVE"
  )
    return inspectWav(bytes, totalSize);
  return { channels: inspectMp3Channels(bytes), durationMs: null };
}

function inspectWav(b: Uint8Array, totalSize?: number): AudioHeaderInfo {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let channels: number | null = null;
  let byteRate = 0;
  let offset = 12;
  while (offset + 8 <= b.length) {
    const id = ascii(b, offset, 4);
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt " && offset + 16 <= b.length) {
      channels = view.getUint16(offset + 10, true);
      byteRate = view.getUint32(offset + 16, true);
    } else if (id === "data") {
      // Recorders that stream WAV often leave the data size as 0 or 0xFFFFFFFF: use the file size.
      const dataSize =
        size > 0 && size < 0xffffffff
          ? size
          : totalSize
            ? totalSize - offset - 8
            : 0;
      const durationMs =
        byteRate > 0 && dataSize > 0
          ? Math.round((dataSize / byteRate) * 1000)
          : null;
      return { channels: channels || null, durationMs };
    }
    offset += 8 + size + (size % 2);
  }
  return { channels: channels || null, durationMs: null };
}

function inspectMp3Channels(b: Uint8Array): number | null {
  let i = 0;
  if (b.length >= 10 && ascii(b, 0, 3) === "ID3") {
    const size =
      ((b[6]! & 0x7f) << 21) |
      ((b[7]! & 0x7f) << 14) |
      ((b[8]! & 0x7f) << 7) |
      (b[9]! & 0x7f);
    i = 10 + size;
  }
  for (; i + 3 < b.length; i++) {
    // Frame sync (11 bits), MPEG version not reserved, layer not reserved, bitrate not "bad".
    if (
      b[i] === 0xff &&
      (b[i + 1]! & 0xe0) === 0xe0 &&
      (b[i + 1]! & 0x18) !== 0x08 &&
      (b[i + 1]! & 0x06) !== 0 &&
      (b[i + 2]! & 0xf0) !== 0xf0
    ) {
      const mode = b[i + 3]! >> 6;
      return mode === 3 ? 1 : 2;
    }
  }
  return null;
}
