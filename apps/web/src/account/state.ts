import type { AccountViewState } from "./types.ts";

export const DELETE_CONFIRM_PHRASE = "DELETE";
export type CancelStep = "idle" | "confirm" | "submitted";
export type StateBanner = { role: "status" | "alert"; title: string; body: string; action?: string };

export const canConfirmDelete = (typed: string): boolean => typed.trim() === DELETE_CONFIRM_PHRASE;
export const nextCancelStep = (step: Exclude<CancelStep, "submitted">): Exclude<CancelStep, "idle"> => (step === "idle" ? "confirm" : "submitted");

export function primaryActionFor(state: AccountViewState): string {
  switch (state.kind) {
    case "ready": return "Manage subscription";
    case "signed_out": return "Sign in with passkey";
    case "expired": return "Sign in again";
    case "error": return state.retryable ? "Try again" : "Back to sign in";
    case "offline": return "Try again";
    case "loading": return "Loading";
  }
}

export const GENERIC_FAILURE = "Something went wrong. Try again.";

/**
 * Maps a provider rejection to a view state so the UI never dead-ends or swallows errors.
 * The provider's own message is never shown: it may carry server internals once a real HTTP provider exists.
 */
export function toFailureState(_err: unknown, online: boolean): AccountViewState {
  if (!online) return { kind: "offline" };
  return { kind: "error", retryable: true, message: GENERIC_FAILURE };
}

export function describeAccountState(state: Exclude<AccountViewState, { kind: "ready" }>): StateBanner {
  switch (state.kind) {
    case "loading":
      return { role: "status", title: "Loading your account", body: "Fetching your subscription and data controls." };
    case "signed_out":
      return { role: "status", title: "Sign in to RIFT", body: "Use your passkey, Apple, or Google account to manage your subscription and data." };
    case "expired":
      return {
        role: "alert",
        title: "Your sign-in has expired",
        body: state.lastHandle
          ? `Sign in again as @${state.lastHandle} to manage your subscription, export data, or delete your account.`
          : "Sign in again to manage your subscription, export data, or delete your account.",
        action: "Sign in again",
      };
    case "error":
      return { role: "alert", title: "Account unavailable", body: state.message, action: primaryActionFor(state) };
    case "offline":
      return { role: "alert", title: "You're offline", body: "Reconnect to manage your subscription, export data, or delete your account.", action: "Try again" };
  }
}
