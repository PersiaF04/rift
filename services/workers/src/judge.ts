import type { ClaimedJob, JobQueue } from './queue.ts';
import type { RouterResult } from './router/modelRouter.ts';
import type { VendorRequest } from './router/vendors.ts';

export type VerdictMessage = {
  messageId: string; proofId: string; approved: boolean; confidence: number; vendorId: string; reason?: string | undefined;
};
export interface VerdictSink { deliver(msg: VerdictMessage): Promise<void>; }
export type JudgeDeps = {
  queue: JobQueue; router: { route(req: VendorRequest): Promise<RouterResult> };
  sink: VerdictSink; onDeviceThreshold?: number; baseBackoffMs?: number;
};
export type JudgeOutcome = { kind: 'delivered'; vendorId: string; approved: boolean } | { kind: 'pending'; reason: string };

/** Judges a proof outside any DB transaction (on-device first, then the router). Vendor
 *  failure, doubt or failed delivery holds it pending with backoff, never rejected. */
export async function judgeProof(claimed: ClaimedJob, deps: JudgeDeps): Promise<JudgeOutcome> {
  const { job, leaseToken, attempts } = claimed;
  const backoffMs = (deps.baseBackoffMs ?? 1000) * Math.min(attempts, 5);
  const onDevice = !job.skipOnDevice && (job.onDeviceScore ?? 0) >= (deps.onDeviceThreshold ?? 0.85);
  const res: RouterResult = onDevice
    ? { kind: 'verdict', vendorId: 'on_device', approved: true, confidence: job.onDeviceScore ?? 0 }
    : await deps.router.route({ proofId: job.proofId, taskType: job.taskType, beforeRef: job.beforeRef, afterRef: job.afterRef });
  if (res.kind === 'unavailable') {
    await deps.queue.fail(job.id, leaseToken, backoffMs);
    return { kind: 'pending', reason: res.reason };
  }
  const { vendorId, approved, confidence, reason } = res;
  try {
    await deps.sink.deliver({ messageId: `${job.id}:verdict`, proofId: job.proofId, approved, confidence, vendorId, reason });
  } catch {
    await deps.queue.fail(job.id, leaseToken, backoffMs);
    return { kind: 'pending', reason: 'delivery_failed' };
  }
  await deps.queue.ack(job.id, leaseToken);
  return { kind: 'delivered', vendorId, approved };
}
