import type { ProofKind, Rift } from '../api/types.ts';
import type { Params } from '../navigation/linking.ts';
import type { RouteName } from '../navigation/routes.ts';

// E1.R2 / S2: real reason before the OS camera prompt; denial or restriction opens the non-camera path.
export type CameraPermissionStatus = 'undetermined' | 'granted' | 'denied' | 'restricted';
export type CameraPermissionResult = { status: CameraPermissionStatus; canAskAgain: boolean };
export type CameraPermissionPort = { check(): Promise<CameraPermissionResult>; request(): Promise<CameraPermissionResult>; openSettings(): Promise<void> };
export type PrimingAction = 'request' | 'noCamera' | 'retry' | 'settings';
export type PrimingView = {
  statusBadge?: string; title: string; body: string; detail: string;
  primary: { label: string; action: 'request' | 'noCamera' };
  secondary?: { label: string; action: 'noCamera' | 'retry' | 'settings' };
};

export const grantedTarget: { name: RouteName; params: Params } = { name: 'Lens', params: undefined };
export const noCameraTarget: { name: RouteName; params: Params } = { name: 'Home', params: { noCamera: true } };
const statuses = new Set<string>(['undetermined', 'granted', 'denied', 'restricted']);
export const parsePermission = (raw: string | undefined): CameraPermissionStatus | undefined =>
  raw && statuses.has(raw) ? (raw as CameraPermissionStatus) : undefined;

export function primingView(r: CameraPermissionResult): PrimingView {
  if (r.status === 'denied') return {
    statusBadge: 'Camera denied', title: 'Camera is off',
    body: 'You can still play without it. Pick a Rift from the quest board and confirm clears with a housemate or linked service.',
    detail: r.canAskAgain ? 'Allow the camera now, or turn it on later in your phone settings.' : 'Turn the camera back on anytime in your phone settings.',
    primary: { label: 'Play without the camera', action: 'noCamera' },
    secondary: r.canAskAgain ? { label: 'Try again', action: 'retry' } : { label: 'Open settings', action: 'settings' },
  };
  if (r.status === 'restricted') return {
    statusBadge: 'Camera restricted', title: 'Camera is restricted on this phone',
    body: 'A device policy or parental control keeps the camera off. Every non-camera Rift on the quest board is still open to you.',
    detail: 'Confirm clears with a housemate or a linked service instead.',
    primary: { label: 'Play without the camera', action: 'noCamera' },
  };
  return {
    title: 'The Lens sees your room.',
    body: 'Faces, screens and papers are blurred on this phone before anything leaves it.',
    detail: 'The camera reads a surface to open a Rift and check before-and-after proof. You can also play without it.',
    primary: { label: 'Allow camera', action: 'request' },
    secondary: { label: 'Play without the camera', action: 'noCamera' },
  };
}

export const requestCamera = (port: CameraPermissionPort): Promise<CameraPermissionResult> =>
  port.request().catch(() => ({ status: 'denied', canAskAgain: true }));
export const createReplayCameraPermission = (outcome: CameraPermissionStatus = 'granted', canAskAgain = false): CameraPermissionPort =>
  ({ check: async () => ({ status: 'undetermined', canAskAgain: true }), request: async () => ({ status: outcome, canAskAgain }), openSettings: async () => {} });

export type ExpoPermissionResponse = { status: string; canAskAgain?: boolean; granted?: boolean };
export type ExpoCameraPermissionSource = {
  getCameraPermissionsAsync(): Promise<ExpoPermissionResponse>;
  requestCameraPermissionsAsync(): Promise<ExpoPermissionResponse>;
};

export function mapExpoPermission(r: ExpoPermissionResponse): CameraPermissionResult {
  if (r.granted || r.status === 'granted') return { status: 'granted', canAskAgain: false };
  if (r.status === 'restricted') return { status: 'restricted', canAskAgain: false };
  if (r.status === 'undetermined') return { status: 'undetermined', canAskAgain: r.canAskAgain ?? true };
  return { status: 'denied', canAskAgain: r.canAskAgain ?? false };
}

export function createExpoCameraPermission(source: ExpoCameraPermissionSource, openSettings: () => Promise<void>): CameraPermissionPort {
  return {
    check: async () => mapExpoPermission(await source.getCameraPermissionsAsync()),
    request: async () => mapExpoPermission(await source.requestCameraPermissionsAsync()),
    openSettings,
  };
}

export const boardRifts = (rifts: readonly Rift[], noCamera?: boolean): Rift[] =>
  noCamera ? rifts.filter((r) => r.proofKind !== 'camera') : [...rifts];

export const selectRift = (rifts: readonly Rift[], params?: { noCamera?: boolean; riftId?: string }): Rift | undefined => {
  const pool = boardRifts(rifts, params?.noCamera);
  return (params?.riftId ? pool.find((r) => r.id === params.riftId) : undefined) ?? pool[0];
};

const proofLabels: Record<ProofKind, string> = {
  camera: 'Camera proof', housemate: 'Housemate confirmation', linked_service: 'Linked service check', recall: 'Spoken Recall check',
};
export const proofLabel = (kind: ProofKind): string => proofLabels[kind];
