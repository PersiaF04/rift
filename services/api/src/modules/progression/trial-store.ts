import type { PlayerState, Rank, TargetRank, TrialStatus, TrialTaskState } from '@rift/rules';

export type TrialTaskRecord = TrialTaskState & { proofId: string | null };
export type TrialRecord = {
  id: string; playerId: string; fromRank: Rank; targetRank: TargetRank; status: TrialStatus;
  startKey: string; startedAt: number; expiresAt: number; passedAt: number | null;
  tasks: TrialTaskRecord[];
};
export type RankPromotedEvent = {
  kind: 'progression.rank_promoted'; playerId: string; trialId: string;
  fromRank: Rank; toRank: Rank; at: number;
};

/** Persistence port. SQL adapter enforces isolation (SERIALIZABLE / FOR UPDATE) + partial unique index. */
export interface TrialStore {
  /** Runs fn inside a per-player isolated transaction (SERIALIZABLE / FOR UPDATE in SQL). */
  tx<T>(playerId: string, fn: () => Promise<T>): Promise<T>;
  getPlayer(playerId: string): Promise<PlayerState | null>;
  findByStartKey(playerId: string, startKey: string): Promise<TrialRecord | null>;
  findOpen(playerId: string): Promise<TrialRecord | null>;
  findById(trialId: string): Promise<TrialRecord | null>;
  saveTrial(trial: TrialRecord): Promise<void>;
  /**
   * Atomically persists the passed trial, promoted player state, and outbox event in one transaction, naming the
   * proof whose approval passed it (the verdict's `rankUp` reads it).
   */
  commitPass(trial: TrialRecord, nextState: PlayerState, event: RankPromotedEvent, passingProofId: string): Promise<void>;
}

const clone = <T>(v: T): T => structuredClone(v);

export function createMemoryTrialStore(
  initialPlayers: Record<string, PlayerState> = {},
): TrialStore & { outbox: RankPromotedEvent[]; players: Map<string, PlayerState> } {
  const players = new Map(Object.entries(initialPlayers).map(([k, v]) => [k, { ...v }]));
  const trials = new Map<string, TrialRecord>();
  const locks = new Map<string, Promise<unknown>>();
  const outbox: RankPromotedEvent[] = [];
  return {
    outbox, players,
    tx(playerId, fn) {
      const prev = locks.get(playerId) ?? Promise.resolve();
      const next = prev.then(fn, fn);
      locks.set(playerId, next.catch(() => {}));
      return next;
    },
    async getPlayer(id) { return players.get(id) ? { ...players.get(id)! } : null; },
    async findByStartKey(playerId, startKey) {
      for (const t of trials.values()) if (t.playerId === playerId && t.startKey === startKey) return clone(t);
      return null;
    },
    async findOpen(playerId) {
      for (const t of trials.values()) if (t.playerId === playerId && t.status === 'open') return clone(t);
      return null;
    },
    async findById(id) { return trials.has(id) ? clone(trials.get(id)!) : null; },
    async saveTrial(trial) {
      if (trial.status === 'open') {
        for (const t of trials.values()) {
          if (t.playerId === trial.playerId && t.status === 'open' && t.id !== trial.id) {
            throw new Error('unique violation: rank_trials_one_open_per_player');
          }
        }
      }
      trials.set(trial.id, clone(trial));
    },
    async commitPass(trial, nextState, event) {
      trials.set(trial.id, clone(trial));
      players.set(trial.playerId, { ...nextState });
      outbox.push({ ...event });
    },
  };
}
