export const MODULE = 'households';

// Public port of the households module; other modules import only this file.
export interface Port {}

export { DEFAULT_INVITE_TTL_MS, createMemoryHouseholdStore, createInvite, revokeInvite, joinByInvite, setRole, leaveHousehold } from './membership.ts';
export type { Role, Invite, InviteRecord, RotaTurn, HouseholdStore, HouseholdDeps, JoinResult, LeaveResult, RoleResult, RevokeResult } from './membership.ts';
export { DEFAULT_SAMPLE_RATE, assertSampleRate, createMemorySpotCheckStore, configureSampleRate, maybeCreateSpotCheck, respondSpotCheck } from './spot-checks.ts';
export type { HouseholdRole, HouseholdMember, SpotCheckStatus, SpotCheckDecision, SpotCheckRecord, DecideSpotCheckResult, SpotCheckStore, SpotCheckDeps } from './spot-checks.ts';
export { createMemoryDisputeStore } from './dispute-store.ts';
export type { DisputeOutcome, DisputeStatus, DisputeEvidence, DisputeLogAction, DisputeLogEntry, DisputeRecord, DisputeStore } from './dispute-store.ts';
export { raiseDispute, addDisputeEvidence, voteOnDispute, decideDisputeAsLead, getDisputeLog } from './disputes.ts';
export type { DisputeDeps } from './disputes.ts';
