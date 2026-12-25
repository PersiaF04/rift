import type { Surface } from '../api/types.ts';
import type { Frame } from './redact.ts';

export const SURFACES: readonly Surface[] = ['desk', 'sink', 'floor', 'bed', 'shelf'];
export const DEFAULT_MIN_CONFIDENCE = 0.45;

export type SurfaceScore = { surface: Surface; confidence: number };
export type ScenePrediction = {
  surface: Surface | null;
  confidence: number;
  scores: readonly SurfaceScore[];
  elapsedMs: number;
};
export type ClassifyOptions = { minConfidence?: number };
export type SceneClassifier = (frame: Frame, opts?: ClassifyOptions) => ScenePrediction | Promise<ScenePrediction>;

// 8D visual feature vector extracted from a 16x16 stride-sampled RGBA grid:
// [topLum, midLum, botLum, warmth, saturation, specular, horizEdge, vertEdge]
type Features = readonly [number, number, number, number, number, number, number, number];

const GRID = 16;
const WEIGHTS: Features = [1.8, 1.4, 2.0, 2.4, 1.6, 3.6, 3.2, 3.0];
const TEMPERATURE = 0.025;

const PROTOTYPES: Record<Surface, Features> = {
  desk:  [0.39, 0.44, 0.62, 0.57, 0.28, 0.02, 0.07, 0.06],
  sink:  [0.60, 0.80, 0.70, 0.46, 0.10, 0.34, 0.08, 0.06],
  floor: [0.49, 0.49, 0.49, 0.57, 0.26, 0.01, 0.06, 0.01],
  bed:   [0.36, 0.58, 0.58, 0.42, 0.32, 0.01, 0.05, 0.02],
  shelf: [0.45, 0.49, 0.48, 0.54, 0.50, 0.02, 0.32, 0.22],
};

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

// Reads a grid cell; every caller stays inside the GRID x GRID bounds, so 0 is never used in practice.
const cell = (lum: Float32Array, gx: number, gy: number) => lum[gy * GRID + gx] ?? 0;

function computeEdges(lum: Float32Array): [number, number] {
  let hSum = 0, vSum = 0;
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const l = cell(lum, gx, gy);
      if (gy + 1 < GRID) hSum += Math.abs(cell(lum, gx, gy + 1) - l);
      if (gx + 1 < GRID) vSum += Math.abs(cell(lum, gx + 1, gy) - l);
    }
  }
  const edges = GRID * (GRID - 1);
  return [Math.min(1, (hSum / edges) * 2.5), Math.min(1, (vSum / edges) * 2.5)];
}

function sampleCell(rgba: Frame['rgba'], idx: number) {
  // extractFeatures checks rgba.length === width * height * 4 first, so idx..idx+2 are in range.
  const r = (rgba[idx] ?? 0) / 255, g = (rgba[idx + 1] ?? 0) / 255, b = (rgba[idx + 2] ?? 0) / 255;
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const s = mx > 1e-4 ? (mx - mn) / mx : 0;
  return { l, s, w: (r - b + 1) * 0.5, spec: l > 0.78 && s < 0.16 ? 1 : 0 };
}

export function extractFeatures(frame: Frame): { features: Features; structured: boolean } | null {
  const { width, height, rgba } = frame;
  if (width <= 0 || height <= 0 || rgba.length !== width * height * 4) return null;
  const lum = new Float32Array(GRID * GRID);
  const bandSum: [number, number, number] = [0, 0, 0], bandN: [number, number, number] = [0, 0, 0];
  let warmth = 0, sat = 0, spec = 0, minL = 1, maxL = 0;
  for (let gy = 0; gy < GRID; gy++) {
    const y = Math.min(height - 1, Math.floor(((gy + 0.5) * height) / GRID));
    const band: 0 | 1 | 2 = gy < 5 ? 0 : gy < 11 ? 1 : 2;
    for (let gx = 0; gx < GRID; gx++) {
      const x = Math.min(width - 1, Math.floor(((gx + 0.5) * width) / GRID));
      const c = sampleCell(rgba, (y * width + x) * 4);
      lum[gy * GRID + gx] = c.l;
      minL = Math.min(minL, c.l);
      maxL = Math.max(maxL, c.l);
      bandSum[band] += c.l;
      bandN[band]++;
      warmth += c.w;
      sat += c.s;
      spec += c.spec;
    }
  }
  const n = GRID * GRID;
  const [hEdge, vEdge] = computeEdges(lum);
  const features: Features = [bandSum[0] / bandN[0], bandSum[1] / bandN[1], bandSum[2] / bandN[2], warmth / n, sat / n, spec / n, hEdge, vEdge];
  return { features, structured: maxL - minL >= 0.03 || hEdge + vEdge >= 0.02 };
}

export function classifyScene(frame: Frame, opts: ClassifyOptions = {}): ScenePrediction {
  const start = nowMs();
  const minConfidence = opts.minConfidence ?? DEFAULT_MIN_CONFIDENCE;
  const extracted = extractFeatures(frame);
  if (!extracted) return { surface: null, confidence: 0, scores: [], elapsedMs: nowMs() - start };
  if (!extracted.structured) {
    const scores = SURFACES.map((surface) => ({ surface, confidence: 1 / SURFACES.length }));
    return { surface: null, confidence: 1 / SURFACES.length, scores, elapsedMs: nowMs() - start };
  }
  const logits = SURFACES.map((surface) => {
    const proto = PROTOTYPES[surface];
    const d2 = proto.reduce((sum, p, i) => sum + (WEIGHTS[i] ?? 0) * ((extracted.features[i] ?? 0) - p) ** 2, 0);
    return -d2 / TEMPERATURE;
  });
  const maxLogit = Math.max(...logits);
  const exps = logits.map((z) => Math.exp(z - maxLogit));
  const sum = exps.reduce((a, b) => a + b, 0);
  const scores = SURFACES
    .map((surface, i) => ({ surface, confidence: (exps[i] ?? 0) / sum }))
    .sort((a, b) => b.confidence - a.confidence);
  const best = scores[0];
  if (!best) return { surface: null, confidence: 0, scores, elapsedMs: nowMs() - start };
  return {
    surface: best.confidence >= minConfidence ? best.surface : null,
    confidence: best.confidence,
    scores,
    elapsedMs: nowMs() - start,
  };
}
