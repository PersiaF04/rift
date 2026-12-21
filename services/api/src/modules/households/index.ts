// Public port of the households module; other modules import only this file.
export const MODULE = 'households' as const;

export interface Port {}

export { systemDeps, type Deps, type Actor } from './deps.ts';
export { createHousehold, createInvite, revokeInvite, joinHousehold, leaveHousehold } from './household.ts';
export { generateWeek, claimSlot, DEFAULT_CHORES } from './rota.ts';
