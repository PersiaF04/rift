import { WaitlistError } from "./replay.ts";
import { validateEmail, type WaitlistProvider, type WaitlistState } from "./state.ts";

export type SubmitOutcome = {
  fieldError: string | null;
  /** null when nothing was sent (invalid email or closed). */
  state: WaitlistState | null;
  /** True only after `joined`: the next attempt needs a fresh idempotency key. */
  rotateKey: boolean;
};

/** One submit attempt. `onSubmitting` fires before the provider call. */
export async function runWaitlistSubmit(
  args: { email: string; key: string; closed?: boolean; provider: WaitlistProvider },
  onSubmitting: (state: WaitlistState) => void = () => {},
): Promise<SubmitOutcome> {
  const fieldError = validateEmail(args.email);
  if (fieldError || args.closed) return { fieldError, state: null, rotateKey: false };
  onSubmitting({ kind: "submitting", email: args.email.trim() });
  try {
    const receipt = await args.provider.submit({ email: args.email, idempotencyKey: args.key });
    return { fieldError: null, state: { kind: "joined", receipt }, rotateKey: true };
  } catch (e) {
    const code = e instanceof WaitlistError ? e.code : "unavailable";
    if (code === "offline") return { fieldError: null, state: { kind: "offline" }, rotateKey: false };
    return {
      fieldError: null,
      state: { kind: "error", message: e instanceof Error ? e.message : "Try again.", retryable: code !== "invalid_input" },
      rotateKey: false,
    };
  }
}
