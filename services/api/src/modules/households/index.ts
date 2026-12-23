export const MODULE = 'households';

// Public port of the households module; other modules import only this file.
export type Port = Record<string, never>;

export { DEFAULT_INVITE_TTL_MS, MIN_INVITE_TOKEN_CHARS, assertStrongInviteToken, createMemoryHouseholdStore, createInvite, revokeInvite, joinByInvite, setRole, leaveHousehold } from './membership.ts';
export type { Role, Invite, InviteRecord, RotaTurn, HouseholdStore, HouseholdDeps, JoinLimiter, JoinLimiters, JoinResult, LeaveResult, RoleResult, RevokeResult } from './membership.ts';

export { systemDeps, type Deps, type Actor } from './deps.ts';
export { createHousehold, createInvite as createHouseholdInvite, revokeInvite as revokeHouseholdInvite, joinHousehold, leaveHousehold as leaveHouseholdPg } from './household.ts';
export { DEFAULT_CHORES, generateWeek, claimSlot, type GenerateResult, type ClaimResult } from './rota.ts';
export { proposeSwap, acceptSwap, SWAP_TTL_MS, type SwapResult } from './swap.ts';
export { recordConfirmation, type ConfirmResult } from './confirm.ts';
