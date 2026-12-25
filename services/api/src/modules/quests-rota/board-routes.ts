import { createHash } from 'node:crypto';
import type { SessionSigner } from '../../accounts/session.ts';
import { bearerPlayer } from '../../http/auth.ts';
import type { Route } from '../../http/router.ts';
import { choreXp } from './catalogue.ts';
import type { Chore } from './catalogue.ts';
import type { VerificationGate } from './custom-quests.ts';

/** One Rift as the app's `QuestBoard` shows it; `xpPreview` is only a preview, the ledger decides the award. */
export type BoardRift = { id: string; title: string; kind: 'chore'; cadence: 'daily'; effort: 1 | 2 | 3; xpPreview: number; proofKind: 'camera' | 'housemate'; sample: false };

export type BoardRouteDeps = { catalogue: () => Promise<readonly Chore[]>; gate: VerificationGate; sessions: SessionSigner; now: () => number; size?: number };

const DAY_MS = 86_400_000;

/** A stable per-player offset that spreads players across the catalogue; two players can still share a board. */
const playerOffset = (playerId: string): number => createHash('sha256').update(playerId).digest().readUInt32BE(0);

/** Today's daily chores for one player: a window into the catalogue that moves one step each UTC day.
 * Variety, not separation: household-distinct boards belong to the rota. Pure. */
export function dailyBoard(catalogue: readonly Chore[], gate: VerificationGate, playerId: string, now: number, size = 5): BoardRift[] {
  const daily = catalogue.filter((c) => c.cadence === 'daily');
  if (daily.length === 0) return [];
  const start = (playerOffset(playerId) + Math.floor(now / DAY_MS)) % daily.length;
  const proofKind = gate.allowsCamera('chore') ? 'camera' : 'housemate';
  return Array.from({ length: Math.min(size, daily.length) }, (_, i) => {
    const c = daily[(start + i) % daily.length] as Chore;
    return { id: c.id, title: c.name, kind: 'chore', cadence: 'daily', effort: c.effort, xpPreview: choreXp(c), proofKind, sample: false };
  });
}

/** `GET /v1/quests/board`: the caller's board of Rifts for today, behind a bearer session. */
export function boardRoutes(deps: BoardRouteDeps): Route[] {
  return [{
    method: 'GET',
    path: '/v1/quests/board',
    async handle(ctx) {
      const playerId = bearerPlayer(deps.sessions, ctx.headers);
      const now = deps.now();
      const rifts = dailyBoard(await deps.catalogue(), deps.gate, playerId, now, deps.size);
      return { status: 200, body: { rifts, asOf: new Date(now).toISOString() } };
    },
  }];
}
