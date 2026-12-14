import { MEDIA } from "./contract";

const CHECK_BYTES = 4096;

function ascii(bytes: Uint8Array, at: number, text: string) {
  return text.length + at <= bytes.length &&
    [...text].every((character, index) => bytes[at + index] === character.charCodeAt(0));
}

function prefixes(bytes: Uint8Array, pattern: readonly number[]) {
  return pattern.length <= bytes.length && pattern.every((value, index) => bytes[index] === value);
}

function ebmlField(bytes: Uint8Array, offset: number, sizeField: boolean) {
  const first = bytes[offset] ?? 0;
  for (let width = 1, marker = 0x80; width <= 4; width++, marker >>= 1) {
    if (!(first & marker)) continue;
    if (offset + width > bytes.length) return null;
    let value = sizeField ? first & (marker - 1) : first;
    for (let i = 1; i < width; i++) value = value * 256 + bytes[offset + i];
    return { value, next: offset + width };
  }
  return null;
}

function isWebM(bytes: Uint8Array) {
  if (!prefixes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return false;
  const header = ebmlField(bytes, 4, true);
  if (!header || header.next + header.value > bytes.length) return false;
  const end = header.next + header.value;
  for (let at = header.next; at < end;) {
    const id = ebmlField(bytes, at, false);
    const field = id && ebmlField(bytes, id.next, true);
    if (!id || !field || field.next + field.value > end) return false;
    if (id.value === 0x4282) return field.value === 4 && ascii(bytes, field.next, "webm");
    at = field.next + field.value;
  }
  return false;
}

function isMP4(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 0; at + 8 <= bytes.length;) {
    const size = view.getUint32(at);
    if (size < 8 || at + size > bytes.length) return false;
    if (ascii(bytes, at + 4, "ftyp")) {
      // A File Type box contains both a major brand and a minor version.
      return size >= 16;
    }
    if (!["free", "skip", "wide"].some((atom) => ascii(bytes, at + 4, atom))) return false;
    at += size;
  }
  return false;
}

export function hasStudioMediaHeader(path: string, bytes: Uint8Array) {
  const extension = path.split(".").at(-1);
  if (extension === MEDIA["image/jpeg"]) return prefixes(bytes, [0xff, 0xd8, 0xff]);
  if (extension === MEDIA["image/png"]) return prefixes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (extension === MEDIA["image/webp"]) return ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP");
  if (extension === MEDIA["video/webm"]) return isWebM(bytes);
  if (extension === MEDIA["video/mp4"]) return isMP4(bytes);
  return false;
}

// A signed URL comes only from Storage, never from the publish payload.
// Probe a short prefix; reasonable file integrity checking is not transcoding.
export async function verifyStudioMediaHeader(signedUrl: string, path: string) {
  try {
    const response = await fetch(signedUrl, {
      headers: { Range: "bytes=0-" + (CHECK_BYTES - 1) },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel().catch(() => {});
      return response.status === 404 ? "missing" : "unavailable";
    }
    const reader = response.body.getReader();
    const bytes = new Uint8Array(CHECK_BYTES);
    let length = 0;
    try {
      while (length < bytes.length) {
        const chunk = await reader.read();
        if (chunk.done) break;
        const prefix = chunk.value.subarray(0, bytes.length - length);
        bytes.set(prefix, length);
        length += prefix.length;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    return hasStudioMediaHeader(path, bytes.subarray(0, length)) ? "ready" : "invalid";
  } catch {
    return "unavailable";
  }
}
