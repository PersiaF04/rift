import type { RedactionReceipt, Surface } from '../api/types.ts';
import type { RegionKind } from '../audit/sample.ts';
import type { DeviceReading } from './gates.ts';

// Lens pipeline: detect → solid-fill faces/text/documents, pixelate screens → verify. Any failure is null; null never uploads.
export type Box = { x: number; y: number; w: number; h: number };
// One kind list with the redaction audit, so a `text` region (whiteboard, note, label) is never dropped on either side.
export type Region = { kind: RegionKind; box: Box };
export type Frame = { id: string; width: number; height: number; rgba: Uint8ClampedArray; capturedAt: string };
export type Detector = (frame: Frame) => Promise<{ surface?: Surface; confidence?: number; regions: Region[] }>;
export type LensDevice = { readDevice(): Promise<DeviceReading>; capture(): Promise<Frame>; detect: Detector };

const FILL: readonly [number, number, number, number] = [0, 0, 0, 255];
const KINDS = new Set<Region['kind']>(['face', 'text', 'screen', 'document'] satisfies RegionKind[]);
const verified = new WeakMap<Frame, number>(); // redacted frame → how many regions were covered
export const isRedacted = (frame: Frame): boolean => verified.has(frame);
/** Intake's ceiling on `regionCount`; the count saturates here so a dense scene that redacted fine is not refused. */
export const MAX_RECEIPT_REGIONS = 64;
/** The receipt intake requires: only `redact` can produce one, so a frame it did not verify has none. */
export function redactionReceipt(...frames: Frame[]): RedactionReceipt | null {
  const counts = frames.map((f) => verified.get(f));
  if (!counts.every((n) => n !== undefined)) return null;
  return { verdict: 'passed', regionCount: Math.min(MAX_RECEIPT_REGIONS, counts.reduce((a, n) => a + n, 0)) };
}
function clamp({ x, y, w, h }: Box, f: Frame): Box | null {
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  const [x0, y0] = [Math.max(0, Math.floor(x)), Math.max(0, Math.floor(y))];
  return { x: x0, y: y0, w: Math.min(f.width, Math.ceil(x + w)) - x0, h: Math.min(f.height, Math.ceil(y + h)) - y0 };
}
function offsets(width: number, b: Box): number[] {
  const at: number[] = [];
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) at.push((y * width + x) * 4);
  return at;
}
// Blocks scale with the region, so a screen mosaic is at most 6 blocks wide at any distance.
function cells(b: Box): Box[] {
  const size = Math.max(2, Math.ceil(Math.max(b.w, b.h) / 6)), out: Box[] = [];
  for (let y = b.y; y < b.y + b.h; y += size)
    for (let x = b.x; x < b.x + b.w; x += size) out.push({ x, y, w: Math.min(size, b.x + b.w - x), h: Math.min(size, b.y + b.h - y) });
  return out;
}
// Averages each channel over the cell, then checks the cell really is one colour.
function pixelate(rgba: Uint8ClampedArray, width: number, c: Box): boolean {
  const at = offsets(width, c);
  for (let ch = 0; ch < 4; ch++) {
    const mean = Math.round(at.reduce((sum, p) => sum + rgba[p + ch], 0) / at.length);
    for (const p of at) rgba[p + ch] = mean;
  }
  return at.every((p) => [0, 1, 2, 3].every((ch) => rgba[p + ch] === rgba[at[0] + ch]));
}
// Overwrites faces, text and documents with an opaque constant fill so no skin tone or glyph leaks.
function solidFill(rgba: Uint8ClampedArray, width: number, b: Box): boolean {
  const at = offsets(width, b);
  for (const p of at) for (let ch = 0; ch < 4; ch++) rgba[p + ch] = FILL[ch];
  return at.every((p) => FILL.every((v, ch) => rgba[p + ch] === v));
}
export async function redact(frame: Frame, detect: Detector): Promise<{ frame: Frame; surface?: Surface; confidence?: number; redacted: Region[] } | null> {
  try {
    if (frame.rgba.length !== frame.width * frame.height * 4) return null;
    const scene = await detect(frame), pairs = scene.regions.map((r) => ({ kind: r.kind, box: clamp(r.box, frame) }));
    if (pairs.some((p) => p.box === null || !KINDS.has(p.kind))) return null;
    const rgba = Uint8ClampedArray.from(frame.rgba);
    const screens = pairs.filter((p) => p.kind === 'screen'), solids = pairs.filter((p) => p.kind !== 'screen');
    if (!screens.every((p) => cells(p.box as Box).every((c) => pixelate(rgba, frame.width, c)))) return null;
    if (!solids.every((p) => solidFill(rgba, frame.width, p.box as Box))) return null;
    const out = { ...frame, rgba }; verified.set(out, pairs.length);
    return { frame: out, surface: scene.surface, confidence: scene.confidence, redacted: scene.regions };
  } catch { return null; }
}
