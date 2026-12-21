import { randomUUID } from 'node:crypto';
import { applyTrialPass, evaluateTrial, nextRank, trialEligibility, trialSetFor } from '@rift/rules';
import type { TargetRank, TrialEligibility } from '@rift/rules';
import type { TrialRecord, TrialStore } from './trial-store.ts';

export type StartTrialResult = { ok: true; trial: TrialRecord } | { ok: false; reason: TrialEligibility['reason'] };
export type RecordProofResult =
  | { ok: true; trial: TrialRecord; promoted: boolean }
  | { ok: false; reason: 'not_found' | 'not_open' | 'expired' | 'unknown_task' | 'proof_reused' };
export type TrialDeps = { store: TrialStore; now: () => number; ttlMs?: number; newId?: () => string };
export const DEFAULT_TRIAL_TTL_MS = 7 * 24 * 60 * 60_000;

async function loadActiveInTx(deps: TrialDeps, playerId: string): Promise<TrialRecord | null> {
  const trial = await deps.store.findOpen(playerId);
  if (!trial) return null;
  if (evaluateTrial(trial.tasks, trial.expiresAt, deps.now()) !== 'expired') return trial;
  await deps.store.saveTrial({ ...trial, status: 'expired' });
  return null;
}

/** Loads the player's resumable open trial from storage (survives app close / restart). */
export function getActiveTrial(deps: TrialDeps, playerId: string): Promise<TrialRecord | null> {
  return deps.store.tx(playerId, () => loadActiveInTx(deps, playerId));
}

export function startTrial(deps: TrialDeps, playerId: string, startKey: string): Promise<StartTrialResult> {
  return deps.store.tx(playerId, async (): Promise<StartTrialResult> => {
    const existing = await deps.store.findByStartKey(playerId, startKey);
    if (existing) return { ok: true, trial: existing };
    const player = await deps.store.getPlayer(playerId);
    if (!player) return { ok: false, reason: 'below_threshold' };
    const open = await loadActiveInTx(deps, playerId);
    const elig = trialEligibility({ rank: player.rank, totalXp: player.totalXp, openTrial: open !== null });
    if (!elig.eligible) return { ok: false, reason: elig.reason };
    const targetRank = nextRank(player.rank) as TargetRank;
    const now = deps.now();
    const trial: TrialRecord = {
      id: (deps.newId ?? randomUUID)(), playerId, fromRank: player.rank, targetRank, status: 'open',
      startKey, startedAt: now, expiresAt: now + (deps.ttlMs ?? DEFAULT_TRIAL_TTL_MS), passedAt: null,
      tasks: trialSetFor(targetRank).map((s, i) => ({ ...s, id: `t${i + 1}`, status: 'pending', proofId: null })),
    };
    await deps.store.saveTrial(trial);
    return { ok: true, trial };
  });
}

/** Records a verified proof for one trial task; promotes rank and writes outbox event when all pass. */
export function recordTrialProof(
  deps: TrialDeps,
  playerId: string,
  trialId: string,
  taskId: string,
  proofId: string,
): Promise<RecordProofResult> {
  return deps.store.tx(playerId, async (): Promise<RecordProofResult> => {
    const trial = await deps.store.findById(trialId);
    if (!trial || trial.playerId !== playerId) return { ok: false, reason: 'not_found' };
    const task = trial.tasks.find((t) => t.id === taskId);
    if (trial.status === 'passed' && task?.proofId === proofId) return { ok: true, trial, promoted: false };
    if (trial.status !== 'open') return { ok: false, reason: 'not_open' };
    const now = deps.now();
    if (evaluateTrial(trial.tasks, trial.expiresAt, now) === 'expired') {
      await deps.store.saveTrial({ ...trial, status: 'expired' });
      return { ok: false, reason: 'expired' };
    }
    if (!task) return { ok: false, reason: 'unknown_task' };
    if (task.proofId === proofId) return { ok: true, trial, promoted: false };
    if (trial.tasks.some((t) => t.proofId === proofId && t.id !== taskId)) return { ok: false, reason: 'proof_reused' };

    const tasks = trial.tasks.map((t) => (t.id === taskId ? { ...t, status: 'approved' as const, proofId } : t));
    const status = evaluateTrial(tasks, trial.expiresAt, now);
    const updated: TrialRecord = { ...trial, tasks, status, passedAt: status === 'passed' ? now : null };
    if (status === 'passed') {
      const player = await deps.store.getPlayer(playerId);
      if (!player) return { ok: false, reason: 'not_found' };
      const promoted = applyTrialPass(player, trial.targetRank);
      if (promoted.rank === player.rank) return { ok: false, reason: 'not_open' };
      await deps.store.commitPass(updated, promoted, {
        kind: 'progression.rank_promoted', playerId, trialId: trial.id,
        fromRank: trial.fromRank, toRank: promoted.rank, at: now,
      });
      return { ok: true, trial: updated, promoted: true };
    }
    await deps.store.saveTrial(updated);
    return { ok: true, trial: updated, promoted: false };
  });
}
