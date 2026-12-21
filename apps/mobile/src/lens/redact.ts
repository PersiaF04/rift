import type { Surface } from '../api/types.ts';
import type { DeviceReading } from './gates.ts';

// Lens pipeline: detect → pixelate every face, screen and document → verify. Any failure is null; null never uploads.
export type Box = { x: number; y: number; w: number; h: number };
export type Region = { kind: 'face' | 'screen' | 'document'; box: Box };
export type Frame = { id: string; width: number; height: number; rgba: Uint8ClampedArray; capturedAt: string };
export type Detector = (frame: Frame) => Promise<{ surface?: Surface; confidence?: number; regions: Region[] }>;
export type LensDevice = { readDevice(): Promise<DeviceReading>; capture(): Promise<Frame>; detect: Detector };

const verified = new WeakSet<Frame>();
export const isRedacted = (frame: Frame): boolean => verified.has(frame);
function clamp({ x, y, w, h }: Box, f: Frame): Box | null {
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  const [x0, y0] = [Math.max(0, Math.floor(x)), Math.max(0, Math.floor(y))];
  return { x: x0, y: y0, w: Math.min(f.width, Math.ceil(x + w)) - x0, h: Math.min(f.height, Math.ceil(y + h)) - y0 };
}
// Blocks scale with the region, so a face is at most 6 blocks wide at any distance.
function cells(b: Box): Box[] {
  const size = Math.max(2, Math.ceil(Math.max(b.w, b.h) / 6)), out: Box[] = [];
  for (let y = b.y; y < b.y + b.h; y += size)
    for (let x = b.x; x < b.x + b.w; x += size) out.push({ x, y, w: Math.min(size, b.x + b.w - x), h: Math.min(size, b.y + b.h - y) });
  return out;
}
// Averages each channel over the cell, then checks the cell really is one colour.
function pixelate(rgba: Uint8ClampedArray, width: number, c: Box): boolean {
  const at: number[] = [];
  for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < c.x + c.w; x++) at.push((y * width + x) * 4);
  for (let ch = 0; ch < 4; ch++) {
    const mean = Math.round(at.reduce((sum, p) => sum + rgba[p + ch], 0) / at.length);
    for (const p of at) rgba[p + ch] = mean;
  }
  return at.every((p) => [0, 1, 2, 3].every((ch) => rgba[p + ch] === rgba[at[0] + ch]));
}
export async function redact(frame: Frame, detect: Detector): Promise<{ frame: Frame; surface?: Surface; confidence?: number; redacted: Region[] } | null> {
  try {
    if (frame.rgba.length !== frame.width * frame.height * 4) return null;
    const scene = await detect(frame), boxes = scene.regions.map((r) => clamp(r.box, frame));
    if (boxes.some((b) => b === null)) return null;
    const rgba = Uint8ClampedArray.from(frame.rgba);
    if (!boxes.flatMap((b) => cells(b as Box)).every((c) => pixelate(rgba, frame.width, c))) return null;
    const out = { ...frame, rgba }; verified.add(out);
    return { frame: out, surface: scene.surface, confidence: scene.confidence, redacted: scene.regions };
  } catch { return null; }
}
