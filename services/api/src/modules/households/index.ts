// Public surface of the households module (households, invites, the weekly rota, claims, swaps, confirmations).
// Other modules import only this file.
export const MODULE = "households" as const;

export interface Port {
  readonly module: typeof MODULE;
}

export { systemDeps, type Deps, type Actor } from "./deps.ts";
export { createHousehold, createInvite, revokeInvite, joinHousehold, leaveHousehold } from "./household.ts";
export { generateWeek, claimSlot, DEFAULT_CHORES } from "./rota.ts";
export { proposeSwap, acceptSwap } from "./swap.ts";
export { recordConfirmation } from "./confirm.ts";
