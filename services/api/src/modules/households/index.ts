// Public port of the households module; other modules import only this file.
export const MODULE = 'households' as const;

export interface Port {}

export { systemDeps, type Deps, type Actor } from './deps.ts';
export { createHousehold, createInvite, revokeInvite, joinHousehold, leaveHousehold } from './household.ts';
export { generateWeek, claimSlot, DEFAULT_CHORES } from './rota.ts';
export { proposeSwap, acceptSwap, SWAP_TTL_MS } from './swap.ts';
export { recordConfirmation } from './confirm.ts';
