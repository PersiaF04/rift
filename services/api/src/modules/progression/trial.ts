import { randomUUID } from 'node:crypto';
import { evaluateTrial, nextRank, trialEligibility, trialSetFor } from '@rift/rules';
import type { TargetRank, TrialEligibility } from '@rift/rules';
import type { TrialRecord, TrialStore } from './trial-store.ts';

export type StartTrialResult = { ok: true; trial: TrialRecord } | { ok: false; reason: TrialEligibility['reason'] };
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
