// Strips EXIF, GPS, XMP, ICC and comment metadata from a proof frame before it is stored or
// sent to a vision vendor (E14.R1). Pure: bytes in, bytes out. Fails closed: anything that is
// not a well-formed baseline JPEG returns null, and a null frame never leaves intake.

const SOI = 0xd8, EOI = 0xd9, SOS = 0xda, APP0 = 0xe0, APP14 = 0xee, COM = 0xfe;

/** APP0 (JFIF) and APP14 (Adobe colour transform) carry decoding hints only; every other APPn and COM can hold metadata. */
const isMetadata = (marker: number): boolean => (marker > APP0 && marker <= 0xef && marker !== APP14) || marker === COM;
// TEM and RST0..7 have no length field and must not appear before the scan.
const isStandalone = (marker: number): boolean => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

type Segment = { marker: number; end: number } | null;

/** Reads the segment at `at`: its marker and where it ends (EOI and SOS end the walk). Null when malformed. */
function readSegment(bytes: Uint8Array, at: number): Segment {
  const marker = bytes[at + 1];
  if (bytes[at] !== 0xff || marker === undefined) return null;
  if (marker === 0xff || marker === SOI || isStandalone(marker)) return null;
  if (marker === EOI) return { marker, end: at + 2 };
  if (marker === SOS) return { marker, end: bytes.length }; // the scan onward is entropy-coded image data, no metadata segments
  const end = lengthEnd(bytes, at);
  return end === null ? null : { marker, end };
}

/** End of a length-prefixed segment; the length counts its own two bytes, so anything under 2 is malformed. */
function lengthEnd(bytes: Uint8Array, at: number): number | null {
  const hi = bytes[at + 2], lo = bytes[at + 3];
  if (hi === undefined || lo === undefined) return null;
  const end = at + 2 + ((hi << 8) | lo);
  return end - at < 4 || end > bytes.length ? null : end;
}

/** Returns the JPEG with every metadata segment removed, or null if the bytes are not a JPEG this can vouch for. */
export function stripImageMetadata(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== SOI) return null;
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  for (let at = 2; at < bytes.length;) {
    const seg = readSegment(bytes, at);
    if (!seg) return null;
    if (!isMetadata(seg.marker)) kept.push(bytes.subarray(at, seg.end));
    if (seg.marker === EOI || seg.marker === SOS) return concat(kept);
    at = seg.end;
  }
  return null; // ran out of bytes before a scan or EOI
}

/** True when any metadata segment survives; intake checks this on the stripped output before forwarding. */
export function hasImageMetadata(bytes: Uint8Array): boolean {
  const stripped = stripImageMetadata(bytes);
  return stripped === null || stripped.length !== bytes.length;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
