export const MODULE = 'households';

// Public port of the households module; other modules import only this file.
export type Port = Record<string, never>;

export { DEFAULT_INVITE_TTL_MS, createMemoryHouseholdStore, createInvite, revokeInvite, joinByInvite, setRole, leaveHousehold } from './membership.ts';
export type { Role, Invite, InviteRecord, RotaTurn, HouseholdStore, HouseholdDeps, JoinResult, LeaveResult, RoleResult, RevokeResult } from './membership.ts';
