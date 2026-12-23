import type { IdempotencyKey, ProofReceipt, Surface } from '../api/types.ts';
import { gate } from '../lens/gates.ts';
import { sealProof, submitProof, type Attest } from '../lens/proof.ts';
import { isRedacted, redact, type Frame, type LensDevice } from '../lens/redact.ts';
import { copyFor } from '../navigation/routes.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';
import { tutorialRiftId } from './onboardingSteps.ts';

export type DeskScan =
  | { ok: true; frame: Frame; surface: Surface; mode: 'ar' | 'fallback'; redactedKinds: readonly string[]; lines: string[] }
  | { ok: false; note: string };
export type AcceptOutcome = { ok: true; offline: boolean; before: Frame; note?: string } | { ok: false; note: string };
export type SealOutcome = { ok: true; offline: boolean; receipt?: ProofReceipt; note: string } | { ok: false; note: string };

const redactionFailed = 'Redaction failed. Nothing was uploaded.';
const offlineNote = () => copyFor('Tutorial').offline.body;
const capture = (lens: LensDevice) => lens.capture().then((f) => redact(f, lens.detect)).catch(() => null);

export async function scanDesk(lens: LensDevice): Promise<DeskScan> {
  const [device, scan] = await Promise.all([lens.readDevice(), capture(lens)]).catch(() => []);
  if (!device || !scan) return { ok: false, note: redactionFailed };
  if (!scan.surface) return { ok: false, note: 'Point at your desk and try again.' };
  const { mode, reasons } = gate(device);
  const redactedKinds = scan.redacted.map((r) => r.kind);
  return {
    ok: true,
    frame: scan.frame,
    surface: scan.surface,
    mode,
    redactedKinds,
    lines: [
      `A ${scan.surface} is in view`,
      redactedKinds.length ? `Hidden on this phone: ${redactedKinds.join(', ')}` : 'Nothing private in view',
      mode === 'ar' ? 'Lens view' : `Flat view: ${reasons.join(', ')}`,
    ],
  };
}

export async function acceptTutorial(provider: RiftProvider, lens: LensDevice, key: IdempotencyKey, before?: Frame | null): Promise<AcceptOutcome> {
  const frame = before && isRedacted(before) ? before : (await capture(lens))?.frame ?? null;
  if (!frame) return { ok: false, note: redactionFailed };
  const res = await provider.acceptRift(tutorialRiftId, key);
  if (res.ok) return { ok: true, offline: false, before: frame };
  return res.error.kind === 'offline' ? { ok: true, offline: true, before: frame, note: offlineNote() } : { ok: false, note: "That didn't save. Try again." };
}

// A send that failed offline still counts: the proof waits in the queue. Anything else asks for a retry.
const sendFailed = (kind: string): SealOutcome =>
  kind === 'offline' ? { ok: true, offline: true, note: offlineNote() } : { ok: false, note: "That didn't send. Try again." };
// The after frame is only taken once a redacted before frame exists.
const afterFrame = async (lens: LensDevice, before: Frame | null) =>
  before && isRedacted(before) ? (await capture(lens))?.frame ?? null : null;

export async function sealTutorial(
  provider: RiftProvider, lens: LensDevice, before: Frame | null, key: IdempotencyKey, { now = new Date(), attest }: { now?: Date; attest?: Attest } = {},
): Promise<SealOutcome> {
  const after = await afterFrame(lens, before);
  if (!before || !after) return { ok: false, note: redactionFailed };
  const nonce = await provider.getProofNonce(tutorialRiftId);
  if (!nonce.ok) return sendFailed(nonce.error.kind);
  const proof = await sealProof({ riftId: tutorialRiftId, nonce: nonce.value, before, after, now, attest });
  if (!proof) return { ok: false, note: 'Proof could not be sealed. Nothing was uploaded.' };
  const sent = await submitProof(provider, proof, key);
  return sent.ok ? { ok: true, offline: false, receipt: sent.value, note: 'Proof sealed. Pending verification.' } : sendFailed(sent.error.kind);
}
