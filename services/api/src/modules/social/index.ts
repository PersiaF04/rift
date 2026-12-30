export const MODULE = 'social';

// Public port of the social module; other modules import only this file.
export type Port = Record<string, never>;

export { COOP_ISOLATION, computeShares } from './coop-shares.ts';
export type { CoopRift, CoopContribution, CoopShare, CoopSettlement } from './coop-shares.ts';
export { createMemoryCoopStore, openCoopRift, recordContribution, settleCoopRift } from './coop.ts';
export type { ContributeResult, SettleResult, CoopStore, CoopDeps } from './coop.ts';

export {
  blockPlayer, unblockPlayer, mutePlayer, unmutePlayer, isMuted,
  reportPlayer, canSendFreeText, createMemorySafetyStore, REPORT_REASONS, REPORT_TARGET_KINDS,
} from './safety.ts';
export type {
  ReportReason, ReportTargetKind, ModerationReport, ReportInput,
  MessageGate, SafetyStore, RelationshipPort, SafetyDeps,
} from './safety.ts';
export { DUEL_SETTLEMENT_ISOLATION, DUEL_TRANSITION_ISOLATION, DuelNotFoundError, EXPIRY_SWEEP_LIMIT, applyDuelEvent, createWeeklyDuel, expireLapsedDuels, decideWinner, settleWeeklyDuel } from './duels.ts';
export type { CreateDuelInput, DuelDeps, DuelOutcome, DuelResult, DuelStore, DuelTx, WeeklyDuel } from './duels.ts';
export { DuelPairTakenError, createPgDuelStore } from './duel-store-pg.ts';
export { BLOCK_ISOLATION, pgBlockPlayer } from './block-pg.ts';
export type { BlockResult } from './block-pg.ts';
export { createPgFriendLinkStore } from './friend-links-pg.ts';
export { FRIEND_ISOLATION, createPgFriendStore } from './friends-pg.ts';
export { socialBoard, weekEndsAt } from './board.ts';
export type { AppBoardEntry, AppDuel, AppFriend, BoardFriend, BoardPlayer, SocialBoard, SocialInput } from './board.ts';
export { createPgSocialReader } from './board-pg.ts';
export type { SocialReader, SocialSnapshot } from './board-pg.ts';
export { socialRoutes } from './social-routes.ts';
export { duelActionRoutes } from './duel-action-routes.ts';
export type { DuelActionRouteDeps } from './duel-action-routes.ts';
export { createPgDuelOpponents, duelRoutes, isoWeekKey } from './duel-routes.ts';
export type { DuelOpponents, DuelRouteDeps } from './duel-routes.ts';
export type { SocialRouteDeps } from './social-routes.ts';
