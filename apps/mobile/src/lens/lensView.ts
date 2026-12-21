import type { Surface } from '../api/types.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';
import type { ScreenState } from '../states/screenState.ts';
import { openRiftAnchor, riftPlacement, type ArTracker, type RiftAnchor, type RiftPlacement } from './anchor.ts';
import { redact, type LensDevice } from './redact.ts';

export type CatalogueRift = { id: string; title: string; xpPreview: number };
export type LensReady = { anchor: RiftAnchor; surface?: Surface; redactedKinds: string[]; cameraDenied: boolean; catalogueRifts: CatalogueRift[] };
export type LensPresentation = { placement: RiftPlacement; kicker: string; title: string; trackingNote: string; redactionNote: string };

// Replay plane tracker until native ARKit / ARCore lands (Part 3/3 of #30).
export const createReplayTracker = (): ArTracker => ({
  locate: async (surface) => ({
    id: `replay-plane-${surface}`, surface,
    pose: { x: 0.1, y: 0.75, z: -1.1, yaw: 0.15 }, screen: { x: 0.56, y: 0.48 }, confidence: 0.88,
  }),
});

export async function loadLensView(input: { lens: LensDevice; provider: RiftProvider; tracker?: ArTracker }): Promise<ScreenState<LensReady>> {
  const device = await input.lens.readDevice().catch(() => null);
  if (!device) return { kind: 'error', retryable: true };
  if (device.cameraGranted === false) {
    const anchor = await openRiftAnchor({ device, tracker: input.tracker });
    const board = await input.provider.getQuestBoard();
    if (!board.ok) return board.error.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: board.error.kind === 'unavailable' || board.error.kind === 'rate_limited' };
    const catalogueRifts = board.value.rifts.slice(0, 3).map(({ id, title, xpPreview }) => ({ id, title, xpPreview }));
    return { kind: 'ready', data: { anchor, redactedKinds: [], cameraDenied: true, catalogueRifts } };
  }
  const scan = await input.lens.capture().then((f) => redact(f, input.lens.detect)).catch(() => null);
  if (!scan) return { kind: 'error', retryable: true };
  if (!scan.surface) return { kind: 'empty' };
  const anchor = await openRiftAnchor({ device, surface: scan.surface, tracker: input.tracker });
  return { kind: 'ready', data: { anchor, surface: scan.surface, redactedKinds: scan.redacted.map((r) => r.kind), cameraDenied: false, catalogueRifts: [] } };
}

export function lensPresentation(ready: LensReady, reducedMotion: boolean): LensPresentation {
  const placement = riftPlacement(ready.anchor, reducedMotion);
  const kicker = ready.cameraDenied ? 'S3 // CATALOGUE' : placement.mode === 'ar' ? 'S3 // AR LENS' : 'S3 // 2D OVERLAY';
  const title = ready.cameraDenied ? 'Pick a Rift without the camera' : ready.surface ? `A ${ready.surface} is in view` : 'A Rift is ready';
  const trackingNote = placement.mode === 'ar'
    ? `${placement.modeLabel} · ${placement.followTracking ? 'live lock' : 'static lock (reduced motion)'}`
    : placement.modeLabel;
  const redactionNote = ready.cameraDenied
    ? 'Camera is off. Play from the quest catalogue.'
    : ready.redactedKinds.length ? `Hidden on this phone: ${ready.redactedKinds.join(', ')}` : 'Nothing private in view';
  return { placement, kicker, title, trackingNote, redactionNote };
}
