import type { Surface } from '../api/types.ts';
import { t } from '../i18n/index.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';
import type { ScreenState } from '../states/screenState.ts';
import { openRiftAnchor, type ArTracker, type RiftAnchor } from './anchor.ts';
import { redact, type LensDevice } from './redact.ts';

export type LensViewData = {
  anchor: RiftAnchor; cameraDenied: boolean; redactionLine: string; riftTitle: string; surface?: Surface;
};

// Scans the room through the Lens or enters the 2D catalogue path when camera permission is off.
export async function loadLensView(input: {
  lens: LensDevice; provider: RiftProvider; tracker?: ArTracker;
}): Promise<ScreenState<LensViewData>> {
  const device = await input.lens.readDevice().catch(() => null);
  if (!device) return { kind: 'error', retryable: true };
  if (device.cameraGranted === false) {
    const anchor = await openRiftAnchor({ device, tracker: input.tracker });
    const board = await input.provider.getQuestBoard();
    if (!board.ok) {
      return board.error.kind === 'offline' ? { kind: 'offline' }
        : { kind: 'error', retryable: board.error.kind === 'unavailable' || board.error.kind === 'rate_limited' };
    }
    const first = board.value.rifts[0];
    if (!first) return { kind: 'empty' };
    return { kind: 'ready', data: { anchor, cameraDenied: true, redactionLine: 'Camera is off — pick a Rift from the quest catalogue', riftTitle: first.title } };
  }
  const scan = await input.lens.capture().then((f) => redact(f, input.lens.detect)).catch(() => null);
  if (!scan) return { kind: 'error', retryable: true };
  if (!scan.surface) return { kind: 'empty' };
  const anchor = await openRiftAnchor({ device, surface: scan.surface, tracker: input.tracker });
  const redactionLine = scan.redacted.length
    ? t('load.lensRedacted', { kinds: scan.redacted.map((r) => r.kind).join(', ') }) : t('load.lensClean');
  return { kind: 'ready', data: { anchor, cameraDenied: false, redactionLine, riftTitle: `Clear the ${scan.surface}`, surface: scan.surface } };
}
