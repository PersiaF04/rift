// Household and friends leaderboards with weekly reset (E10.R2, DDIA 12).
// Fed from the outbox relay as a Sink; rebuildable from Postgres via AwardSource.

import type { OutboxEvent, Sink } from '../relay/relay.ts';

export interface XpAwardedPayload { playerId: string; xp: number; occurredAt: string; householdId?: string | null; }
export interface AwardRecord extends XpAwardedPayload { pos: number; }
export interface ScoreRow { playerId: string; xp: number; }
export interface LeaderboardEntry extends ScoreRow { rank: number; }

export interface LeaderboardStore {
  hasApplied(pos: number): Promise<boolean>;
  markApplied(pos: number): Promise<void>;
  incrBy(board: string, playerId: string, delta: number): Promise<void>;
  top(board: string, limit: number): Promise<ScoreRow[]>;
  scores(board: string, playerIds: readonly string[]): Promise<Map<string, number>>;
  clear(): Promise<void>;
}
export interface AwardSource {
  readAwards(week?: string): AsyncIterable<AwardRecord> | Promise<readonly AwardRecord[]>;
}
export interface Leaderboard {
  readonly sink: Sink;
  household(householdId: string, at: Date | string, limit?: number): Promise<LeaderboardEntry[]>;
  friends(playerId: string, friendIds: readonly string[], at: Date | string, limit?: number): Promise<LeaderboardEntry[]>;
  rebuild(source: AwardSource, week?: string): Promise<number>;
}

/** ISO-8601 UTC week key (`YYYY-Www`), resetting every Monday at 00:00:00Z. */
export function weekKey(at: Date | string): string {
  const d = typeof at === 'string' ? new Date(at) : new Date(at.getTime());
  if (Number.isNaN(d.getTime())) throw new RangeError(`invalid timestamp: ${String(at)}`);
  const day = d.getUTCDay() || 7;
  const thu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - day));
  const week = Math.ceil(((thu.getTime() - Date.UTC(thu.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  return `${thu.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export const houseBoardKey = (householdId: string, week: string): string => `lb:house:${householdId}:${week}`;
export const weekBoardKey = (week: string): string => `lb:week:${week}`;

export function rankEntries(rows: readonly ScoreRow[]): LeaderboardEntry[] {
  const sorted = [...rows].sort((a, b) => b.xp - a.xp || a.playerId.localeCompare(b.playerId));
  let rank = 0, prevXp = Number.NaN;
  return sorted.map((row, idx) => ({ rank: row.xp !== prevXp ? (prevXp = row.xp, rank = idx + 1) : rank, playerId: row.playerId, xp: row.xp }));
}

const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

function parseAward(payload: unknown): XpAwardedPayload {
  if (!payload || typeof payload !== 'object') throw new TypeError('xp.awarded payload must be an object');
  const p = payload as Record<string, unknown>;
  if (!isNonEmptyString(p.playerId)) throw new TypeError('xp.awarded requires playerId');
  if (typeof p.xp !== 'number' || !Number.isFinite(p.xp)) throw new TypeError('xp.awarded requires finite xp');
  if (!isNonEmptyString(p.occurredAt)) throw new TypeError('xp.awarded requires occurredAt');
  return { playerId: p.playerId, xp: p.xp, occurredAt: p.occurredAt, householdId: isNonEmptyString(p.householdId) ? p.householdId : null };
}

export function createLeaderboard(store: LeaderboardStore): Leaderboard {
  async function applyAward(pos: number, award: XpAwardedPayload, onlyWeek?: string): Promise<boolean> {
    if (await store.hasApplied(pos)) return false;
    const week = weekKey(award.occurredAt);
    if (onlyWeek && week !== onlyWeek) return false;
    if (award.xp > 0) {
      await store.incrBy(weekBoardKey(week), award.playerId, award.xp);
      if (award.householdId) await store.incrBy(houseBoardKey(award.householdId, week), award.playerId, award.xp);
    }
    await store.markApplied(pos);
    return true;
  }

  return {
    sink: {
      async apply(event: OutboxEvent): Promise<void> {
        if (event.type === 'xp.awarded') await applyAward(event.pos, parseAward(event.payload));
      },
    },
    async household(householdId, at, limit = 50) {
      return limit <= 0 ? [] : rankEntries(await store.top(houseBoardKey(householdId, weekKey(at)), limit));
    },
    async friends(playerId, friendIds, at, limit = 50) {
      if (limit <= 0) return [];
      const ids = [...new Set([playerId, ...friendIds])];
      const map = await store.scores(weekBoardKey(weekKey(at)), ids);
      return rankEntries(ids.map((id) => ({ playerId: id, xp: map.get(id) ?? 0 }))).slice(0, limit);
    },
    async rebuild(source, week) {
      await store.clear();
      const raw = source.readAwards(week);
      let count = 0;
      if (Symbol.asyncIterator in raw) for await (const r of raw) { if (await applyAward(r.pos, r, week)) count++; }
      else for (const r of await raw) { if (await applyAward(r.pos, r, week)) count++; }
      return count;
    },
  };
}
