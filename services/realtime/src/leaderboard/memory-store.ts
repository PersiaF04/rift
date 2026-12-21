// In-memory LeaderboardStore for unit tests and local benchmarks.

import type { LeaderboardStore, ScoreRow } from './leaderboard.ts';

export function createMemoryLeaderboardStore(): LeaderboardStore {
  const applied = new Set<number>();
  const boards = new Map<string, Map<string, number>>();
  return {
    async hasApplied(pos) { return applied.has(pos); },
    async markApplied(pos) { applied.add(pos); },
    async incrBy(board, playerId, delta) {
      let s = boards.get(board);
      if (!s) boards.set(board, (s = new Map()));
      s.set(playerId, (s.get(playerId) ?? 0) + delta);
    },
    async top(board, limit): Promise<ScoreRow[]> {
      const s = boards.get(board);
      if (!s) return [];
      return [...s.entries()].map(([playerId, xp]) => ({ playerId, xp }))
        .sort((a, b) => b.xp - a.xp || a.playerId.localeCompare(b.playerId)).slice(0, limit);
    },
    async scores(board, playerIds) {
      const out = new Map<string, number>(), s = boards.get(board);
      if (!s) return out;
      for (const id of playerIds) { const xp = s.get(id); if (xp !== undefined) out.set(id, xp); }
      return out;
    },
    async clear() { applied.clear(); boards.clear(); },
  };
}
