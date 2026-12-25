import type { Surface } from '../../apps/mobile/src/api/types.ts';
import { classifyScene, SURFACES } from '../../apps/mobile/src/lens/scene.ts';
import { FRAME_BUDGET_MS, TARGET_FPS } from '../../apps/mobile/src/lens/sceneRunner.ts';
import { loadSceneFixtures, renderSceneFixture, type SceneFixture } from './scene-fixtures.ts';

export type PerSurfaceMetric = { surface: Surface; total: number; correct: number; accuracy: number; meanConfidence: number };
export type SceneEvalReport = {
  total: number;
  correct: number;
  accuracy: number;
  perSurface: PerSurfaceMetric[];
  misses: { id: string; expected: Surface; predicted: Surface | null; confidence: number }[];
  avgFrameMs: number;
  p95FrameMs: number;
  fps: number;
  meetsFpsTarget: boolean;
};

/** Mean and p95 frame time, and the fps the mean implies (infinite when frames take no measurable time). */
function frameStats(timings: readonly number[]): { avgFrameMs: number; p95FrameMs: number; fps: number } {
  const sorted = [...timings].sort((a, b) => a - b);
  const avgFrameMs = timings.reduce((a, b) => a + b, 0) / Math.max(1, timings.length);
  const p95FrameMs = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
  return { avgFrameMs, p95FrameMs, fps: avgFrameMs > 0 ? 1000 / avgFrameMs : Number.POSITIVE_INFINITY };
}

export function evaluateSceneFixtures(
  fixtures: readonly SceneFixture[] = loadSceneFixtures(),
  width = 320,
  height = 240,
): SceneEvalReport {
  const frames = fixtures.map((f) => ({ fixture: f, frame: renderSceneFixture(f, width, height) }));
  // Warm up JIT once before measuring frame timings.
  if (frames.length > 0) classifyScene(frames[0].frame);

  const bySurface = Object.fromEntries(
    SURFACES.map((surface) => [surface, { total: 0, correct: 0, confSum: 0 }]),
  ) as Record<Surface, { total: number; correct: number; confSum: number }>;
  const misses: SceneEvalReport['misses'] = [];
  const timings: number[] = [];
  let correct = 0;

  for (const { fixture, frame } of frames) {
    const pred = classifyScene(frame);
    timings.push(pred.elapsedMs);
    const bucket = bySurface[fixture.surface];
    bucket.total++;
    bucket.confSum += pred.confidence;
    if (pred.surface === fixture.surface) {
      correct++;
      bucket.correct++;
    } else {
      misses.push({ id: fixture.id, expected: fixture.surface, predicted: pred.surface, confidence: pred.confidence });
    }
  }

  const { avgFrameMs, p95FrameMs, fps } = frameStats(timings);

  return {
    total: fixtures.length,
    correct,
    accuracy: fixtures.length ? correct / fixtures.length : 0,
    perSurface: SURFACES.map((surface) => {
      const b = bySurface[surface];
      return { surface, total: b.total, correct: b.correct, accuracy: b.total ? b.correct / b.total : 0, meanConfidence: b.total ? b.confSum / b.total : 0 };
    }),
    misses,
    avgFrameMs,
    p95FrameMs,
    fps,
    meetsFpsTarget: avgFrameMs <= FRAME_BUDGET_MS && fps >= TARGET_FPS,
  };
}
