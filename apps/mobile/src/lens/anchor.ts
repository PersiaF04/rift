import type { Surface } from '../api/types.ts';
import { gate, type DeviceReading } from './gates.ts';

// Rift opening anchor: world-anchored on AR-capable phones, 2D overlay otherwise (E2.R3, E2.R4).
export type Point2D = { x: number; y: number };
export type Pose3D = { x: number; y: number; z: number; yaw: number };
export type PlaneHit = { id: string; surface: Surface; pose: Pose3D; screen: Point2D; confidence: number };
export type ArTracker = { locate(surface: Surface): Promise<PlaneHit | null> };

export type RiftAnchor =
  | { kind: 'ar'; surface: Surface; anchorId: string; pose: Pose3D; screen: Point2D }
  | { kind: 'overlay_2d'; surface?: Surface; screen: Point2D; reasons: string[] };

export type RiftPlacement = {
  mode: RiftAnchor['kind'];
  screen: Point2D;
  followTracking: boolean;
  modeLabel: string;
  primaryAction: 'Open a Rift here';
  next: 'RiftWindow';
};

export const MIN_ANCHOR_CONFIDENCE = 0.5;
export const FALLBACK_SCREEN_POINT: Point2D = { x: 0.5, y: 0.45 };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const finitePose = (p: Pose3D) => [p.x, p.y, p.z, p.yaw].every(Number.isFinite);
const finitePoint = (p: Point2D) => Number.isFinite(p.x) && Number.isFinite(p.y);
const fallback = (reasons: string[], surface?: Surface): RiftAnchor =>
  ({ kind: 'overlay_2d', surface, screen: FALLBACK_SCREEN_POINT, reasons });

export async function openRiftAnchor(input: {
  device: DeviceReading; surface?: Surface; tracker?: ArTracker;
}): Promise<RiftAnchor> {
  const { mode, reasons } = gate(input.device);
  if (mode === 'fallback') return fallback(reasons, input.surface);
  if (!input.surface || !input.tracker) return fallback(['No surface locked'], input.surface);
  try {
    const hit = await input.tracker.locate(input.surface);
    if (!hit || !hit.id || !(hit.confidence >= MIN_ANCHOR_CONFIDENCE) || !finitePose(hit.pose) || !finitePoint(hit.screen)) {
      return fallback(['Surface tracking lost'], input.surface);
    }
    return { kind: 'ar', surface: hit.surface, anchorId: hit.id, pose: hit.pose,
      screen: { x: clamp01(hit.screen.x), y: clamp01(hit.screen.y) } };
  } catch {
    return fallback(['Surface tracking lost'], input.surface);
  }
}

export function riftPlacement(anchor: RiftAnchor, reducedMotion: boolean): RiftPlacement {
  const modeLabel = anchor.kind === 'ar'
    ? `Anchored to ${anchor.surface}`
    : `2D overlay: ${anchor.reasons.join(', ')}`;
  return {
    mode: anchor.kind,
    screen: anchor.screen,
    followTracking: anchor.kind === 'ar' && !reducedMotion,
    modeLabel,
    primaryAction: 'Open a Rift here',
    next: 'RiftWindow',
  };
}
