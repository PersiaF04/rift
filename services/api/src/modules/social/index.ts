export const MODULE = 'social';

// Public port of the social module; other modules import only this file.
export interface Port {}

export { COOP_ISOLATION, computeShares } from './coop-shares.ts';
export type { CoopRift, CoopContribution, CoopShare, CoopSettlement } from './coop-shares.ts';
