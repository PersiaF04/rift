import { toFailureState } from "./state.ts";
import type { AccountViewState } from "./types.ts";

/** A failed load replaces the view; a failed sign-in or account action stays on screen with an inline error. */
export type Failure = { kind: "replace"; state: AccountViewState } | { kind: "inline"; message: string };
export type FailurePlacement = "replace" | "inline";

export type RunDeps = {
  setBusy(busy: boolean): void;
  setInlineError(message: string | null): void;
  onReplace(state: AccountViewState): void;
  isOnline(): boolean;
};

export const OFFLINE_INLINE = "You're offline. Reconnect and try again.";

export function failureFor(err: unknown, online: boolean, placement: FailurePlacement): Failure {
  const state = toFailureState(err, online);
  if (placement === "replace") return { kind: "replace", state };
  return { kind: "inline", message: state.kind === "error" ? state.message : OFFLINE_INLINE };
}

/** Runs one provider call with a busy flag; any rejection lands where `placement` says, never unhandled. */
export async function runAction(fn: () => Promise<void>, deps: RunDeps, placement: FailurePlacement): Promise<void> {
  deps.setBusy(true);
  deps.setInlineError(null);
  try {
    await fn();
  } catch (err) {
    const failure = failureFor(err, deps.isOnline(), placement);
    if (failure.kind === "replace") deps.onReplace(failure.state);
    else deps.setInlineError(failure.message);
  } finally {
    deps.setBusy(false);
  }
}
