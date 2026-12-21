export const MODULE = 'social';

// Public port of the social module; other modules import only this file.
export type Port = Record<string, never>;

export { COOP_ISOLATION, computeShares } from './coop-shares.ts';
export type { CoopRift, CoopContribution, CoopShare, CoopSettlement } from './coop-shares.ts';
export { createMemoryCoopStore, openCoopRift, recordContribution, settleCoopRift } from './coop.ts';
export type { ContributeResult, SettleResult, CoopStore, CoopDeps } from './coop.ts';
