import type { ClaimedJob, JobQueue } from './queue.ts';
import type { RouterResult } from './router/modelRouter.ts';
import type { VendorRequest } from './router/vendors.ts';

export type VerdictMessage = {
  messageId: string; proofId: string; approved: boolean; confidence: number; vendorId: string; reason?: string;
};
export interface VerdictSink { deliver(msg: VerdictMessage): Promise<void>; }
export type JudgeDeps = {
  queue: JobQueue; router: { route(req: VendorRequest): Promise<RouterResult> };
  sink: VerdictSink; onDeviceThreshold?: number; baseBackoffMs?: number;
};
export type JudgeOutcome = { kind: 'delivered'; vendorId: string; approved: boolean } | { kind: 'pending'; reason: string };

/** Judges a proof outside any DB transaction. Vendor failures hold the proof pending, never rejected. */
export async function judgeProof(claimed: ClaimedJob, deps: JudgeDeps): Promise<JudgeOutcome> {
  const { job, leaseToken, attempts } = claimed;
  const threshold = deps.onDeviceThreshold ?? 0.85;
  const backoffMs = (deps.baseBackoffMs ?? 1000) * Math.min(attempts, 5);

  let vendorId = 'on_device', approved = false, confidence = 0, reason: string | undefined;
  if (!job.skipOnDevice && job.onDeviceScore !== undefined && job.onDeviceScore >= threshold) {
    approved = true; confidence = job.onDeviceScore;
  } else {
    const res = await deps.router.route({
      proofId: job.proofId, taskType: job.taskType, beforeRef: job.beforeRef, afterRef: job.afterRef,
    });
    if (res.kind === 'unavailable') {
      await deps.queue.fail(job.id, leaseToken, backoffMs);
      return { kind: 'pending', reason: res.reason };
    }
    ({ vendorId, approved, confidence, reason } = res);
  }
  await deps.sink.deliver({ messageId: `${job.id}:v1`, proofId: job.proofId, approved, confidence, vendorId, reason });
  await deps.queue.ack(job.id, leaseToken);
  return { kind: 'delivered', vendorId, approved };
}
