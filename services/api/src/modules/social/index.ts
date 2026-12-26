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
export { createPgFriendStore } from './friends-pg.ts';
