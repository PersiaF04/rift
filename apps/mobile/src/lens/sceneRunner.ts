import type { Surface } from '../api/types.ts';
import type { Frame } from './redact.ts';
import {
  classifyScene,
  DEFAULT_MIN_CONFIDENCE,
  SURFACES,
  type SceneClassifier,
  type SurfaceScore,
} from './scene.ts';

export const TARGET_FPS = 15;
export const FRAME_BUDGET_MS = 1000 / TARGET_FPS;

export type SceneFrameReport = {
  surface: Surface | null;
  confidence: number;
  scores: readonly SurfaceScore[];
  frameMs: number;
  avgFrameMs: number;
  fps: number;
  meetsFpsTarget: boolean;
  frames: number;
};

export type SceneTrackerOptions = {
  classify?: SceneClassifier;
  alpha?: number;
  windowSize?: number;
  minConfidence?: number;
};

export type SceneTracker = {
  process(frame: Frame): Promise<SceneFrameReport>;
  reset(): void;
};

// Smooths per-frame surface scores with an EMA and tracks rolling throughput against the 15 fps floor.
export function createSceneTracker(opts: SceneTrackerOptions = {}): SceneTracker {
  const classify = opts.classify ?? classifyScene;
  const alpha = Math.min(1, Math.max(0.05, opts.alpha ?? 0.4));
  const windowSize = Math.max(1, Math.floor(opts.windowSize ?? 15));
  const minConfidence = opts.minConfidence ?? DEFAULT_MIN_CONFIDENCE;

  let ema: Record<Surface, number> | null = null;
  const timings: number[] = [];
  let frames = 0;

  return {
    async process(frame: Frame): Promise<SceneFrameReport> {
      const pred = await classify(frame, { minConfidence: 0 });
      const frameMs = Math.max(0, Number.isFinite(pred.elapsedMs) ? pred.elapsedMs : 0);
      timings.push(frameMs);
      if (timings.length > windowSize) timings.shift();
      const avgFrameMs = timings.reduce((a, b) => a + b, 0) / timings.length;
      const fps = avgFrameMs > 0 ? 1000 / avgFrameMs : Number.POSITIVE_INFINITY;
      const meetsFpsTarget = avgFrameMs <= FRAME_BUDGET_MS;

      if (pred.scores.length === 0) {
        return { surface: null, confidence: 0, scores: [], frameMs, avgFrameMs, fps, meetsFpsTarget, frames };
      }

      const bySurface = Object.fromEntries(pred.scores.map((s) => [s.surface, s.confidence])) as Record<Surface, number>;
      if (!ema) {
        ema = Object.fromEntries(SURFACES.map((s) => [s, bySurface[s] ?? 0])) as Record<Surface, number>;
      } else {
        for (const s of SURFACES) ema[s] = alpha * (bySurface[s] ?? 0) + (1 - alpha) * ema[s];
      }
      frames++;

      const sum = SURFACES.reduce((acc, s) => acc + ema![s], 0) || 1;
      const scores = SURFACES
        .map((surface) => ({ surface, confidence: ema![surface] / sum }))
        .sort((a, b) => b.confidence - a.confidence);
      const best = scores[0];
      return {
        surface: best.confidence >= minConfidence ? best.surface : null,
        confidence: best.confidence,
        scores,
        frameMs,
        avgFrameMs,
        fps,
        meetsFpsTarget,
        frames,
      };
    },
    reset() {
      ema = null;
      timings.length = 0;
      frames = 0;
    },
  };
}
