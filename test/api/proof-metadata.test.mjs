import { test } from "node:test";
import assert from "node:assert/strict";

import { hasImageMetadata, stripImageMetadata } from "../../services/api/src/modules/proof/index.ts";

// A hand-built JPEG: SOI, segments, then a scan of entropy-coded bytes and EOI.
const seg = (marker, payload) => [0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff, ...payload];
const ascii = (s) => [...Buffer.from(s, "latin1")];
const jfif = seg(0xe0, ascii("JFIF\0\x01\x01\0\0\x01\0\x01\0\0"));
const exifGps = seg(0xe1, ascii("Exif\0\0GPSLatitude=51.5072;GPSLongitude=-0.1276"));
const xmp = seg(0xe1, ascii("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>"));
const icc = seg(0xe2, ascii("ICC_PROFILE\0\x01\x01"));
const adobe = seg(0xee, ascii("Adobe\0\x64\0\0\0\0\x01"));
const comment = seg(0xfe, ascii("shot at 12 Elm Road"));
const dqt = seg(0xdb, [0, ...Array(64).fill(1)]), sof = seg(0xc0, [8, 0, 2, 0, 2, 1, 1, 0x11, 0]);
const scan = [...seg(0xda, [1, 1, 0, 0, 0x3f, 0]), 0x12, 0xff, 0x00, 0x34, 0xff, 0xd9];
const jpeg = (...parts) => Uint8Array.from([0xff, 0xd8, ...parts.flat(), ...scan]);

test("EXIF/GPS, XMP, ICC and comments are removed; JFIF, Adobe, tables, frame and scan survive byte for byte", () => {
  const out = stripImageMetadata(jpeg(jfif, exifGps, xmp, icc, adobe, comment, dqt, sof));
  assert.deepEqual([...out], [...jpeg(jfif, adobe, dqt, sof)]);
  assert.ok(!Buffer.from(out).includes("GPSLatitude") && !Buffer.from(out).includes("Elm Road"));
  assert.equal(hasImageMetadata(out), false, "stripped output is clean");
  assert.equal(hasImageMetadata(jpeg(jfif, exifGps, dqt, sof)), true);
});

test("a clean JPEG is unchanged, and stripping twice is the same as once", () => {
  const clean = jpeg(jfif, dqt, sof);
  assert.deepEqual([...stripImageMetadata(clean)], [...clean]);
  const once = stripImageMetadata(jpeg(exifGps, dqt, sof));
  assert.deepEqual([...stripImageMetadata(once)], [...once]);
});

test("fails closed: non-JPEG, truncated or malformed bytes return null and count as unsafe", () => {
  const good = jpeg(jfif, exifGps, dqt, sof);
  const bad = [
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), // PNG signature
    new Uint8Array(0),
    good.subarray(0, 10), // cut inside the EXIF segment
    Uint8Array.from([0xff, 0xd8, ...seg(0xe1, []).slice(0, 2), 0x00, 0x01, ...scan]), // length shorter than its own field
    Uint8Array.from([0xff, 0xd8, 0x00, ...dqt, ...scan]), // junk where a marker should be
    Uint8Array.from([0xff, 0xd8, 0xff, 0xd0, ...scan]), // restart marker before the scan
    Uint8Array.from([0xff, 0xd8, ...dqt]), // no scan, no EOI
  ];
  for (const bytes of bad) {
    assert.equal(stripImageMetadata(bytes), null);
    assert.equal(hasImageMetadata(bytes), true);
  }
});
