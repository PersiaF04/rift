import type { LensDevice } from '../../lens/redact.ts';

// FAKE frame source for replay mode, no camera opened: a patterned 64×48 test card, one recorded face on a desk.
export function createReplayLens(overrides: Partial<LensDevice> = {}): LensDevice {
  let shot = 0;
  return {
    readDevice: async () => ({ frameMs: 33, battery: 0.8, charging: false, thermal: 'nominal' }),
    capture: async () => ({ id: `replay-frame-${++shot}`, width: 64, height: 48, capturedAt: new Date().toISOString(),
      rgba: new Uint8ClampedArray(64 * 48 * 4).map((_, i) => (i * 37) % 251) }),
    detect: async () => ({ surface: 'desk', confidence: 0.92, regions: [{ kind: 'face', box: { x: 8, y: 8, w: 18, h: 18 } }] }),
    ...overrides,
  };
}
