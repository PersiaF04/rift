import type { Surface } from '../api/types.ts';
import type { ArTracker, PlaneHit, Point2D, Pose3D } from './anchor.ts';
import type { DeviceReading, Thermal } from './gates.ts';

// Native ARKit (iOS) and ARCore (Android) bridge exposed by the RiftAr Expo module (E2.R3, E2.R4).
export type PlaneAlignment = 'horizontal' | 'vertical';
export type NativePlaneHit = { id: string; pose: Pose3D; screen: Point2D; confidence: number };
export type NativeTelemetry = {
  arSupported: boolean; cameraGranted: boolean; battery: number;
  charging: boolean; thermal: string | number; frameMs: number;
};
export interface NativeArBridge {
  locatePlane(alignment: PlaneAlignment): Promise<NativePlaneHit | null>;
  readTelemetry(): Promise<NativeTelemetry>;
}

const THERMAL_BY_NAME: Record<string, Thermal> = {
  nominal: 'nominal', none: 'nominal', light: 'nominal',
  fair: 'fair', moderate: 'fair', serious: 'serious', severe: 'serious',
  critical: 'critical', emergency: 'critical', shutdown: 'critical',
};
const THERMAL_BY_CODE: readonly Thermal[] = ['nominal', 'fair', 'serious', 'critical'];
// Fails closed for AR only; camera permission comes from the permission port, not the bridge.
const FAIL_CLOSED_DEVICE: DeviceReading = {
  frameMs: Number.NaN, battery: Number.NaN, charging: false,
  thermal: 'critical', arSupported: false,
};

export const surfaceAlignment = (_surface: Surface): PlaneAlignment => 'horizontal';

export function normalizeThermal(raw: unknown): Thermal {
  if (typeof raw === 'string') return THERMAL_BY_NAME[raw.toLowerCase()] ?? 'critical';
  if (typeof raw === 'number' && Number.isInteger(raw)) return THERMAL_BY_CODE[raw] ?? 'critical';
  return 'critical';
}

function isBridge(value: unknown): value is NativeArBridge {
  if (!value || typeof value !== 'object') return false;
  const mod = value as Record<string, unknown>;
  return typeof mod.locatePlane === 'function' && typeof mod.readTelemetry === 'function';
}

export function loadNativeArBridge(): NativeArBridge | null {
  const g = globalThis as { expo?: { modules?: Record<string, unknown> } };
  const candidate = g.expo?.modules?.RiftAr;
  return isBridge(candidate) ? candidate : null;
}

export function createNativeArTracker(bridge: NativeArBridge | null = loadNativeArBridge()): ArTracker {
  return {
    async locate(surface: Surface): Promise<PlaneHit | null> {
      if (!bridge) return null;
      try {
        const hit = await bridge.locatePlane(surfaceAlignment(surface));
        if (!hit || typeof hit.id !== 'string' || !hit.id) return null;
        return { id: hit.id, surface, pose: hit.pose, screen: hit.screen, confidence: hit.confidence };
      } catch {
        return null;
      }
    },
  };
}

const validNumber = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;

function mergeFrameMs(nativeMs: unknown, measuredMs: unknown): number {
  const a = validNumber(nativeMs, 0, Number.POSITIVE_INFINITY);
  const b = validNumber(measuredMs, 0, Number.POSITIVE_INFINITY);
  return a !== null && b !== null ? Math.max(a, b) : (a ?? b ?? Number.NaN);
}

export function createNativeDeviceReader(
  bridge: NativeArBridge | null = loadNativeArBridge(),
  opts: { frameMs?: () => number | undefined } = {},
): () => Promise<DeviceReading> {
  return async () => {
    if (!bridge) return { ...FAIL_CLOSED_DEVICE };
    try {
      const t = await bridge.readTelemetry();
      return {
        arSupported: Boolean(t.arSupported),
        cameraGranted: Boolean(t.cameraGranted),
        battery: validNumber(t.battery, 0, 1) ?? Number.NaN,
        charging: Boolean(t.charging),
        thermal: normalizeThermal(t.thermal),
        frameMs: mergeFrameMs(t.frameMs, opts.frameMs?.()),
      };
    } catch {
      return { ...FAIL_CLOSED_DEVICE };
    }
  };
}
