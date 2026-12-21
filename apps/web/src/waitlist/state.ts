export type WaitlistRequest = { email: string; idempotencyKey: string };
export type WaitlistReceipt = { id: string; email: string; position: number; alreadyJoined: boolean; joinedAt: string };
export type WaitlistState =
  | { kind: "idle" }
  | { kind: "submitting"; email: string }
  | { kind: "joined"; receipt: WaitlistReceipt }
  | { kind: "error"; message: string; retryable: boolean }
  | { kind: "offline" };
export type WaitlistBanner = { role: "status" | "alert"; tag: string; title: string; body: string; action?: string };
export interface WaitlistProvider { submit(req: WaitlistRequest): Promise<WaitlistReceipt>; }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const normalizeEmail = (raw: string): string => raw.trim().toLowerCase();

export function validateEmail(raw: string): string | null {
  const email = normalizeEmail(raw);
  if (!email) return "Enter an email address to join the waitlist.";
  return email.length > 254 || !EMAIL_RE.test(email) ? "Enter a valid email address." : null;
}

export function describeWaitlistState(state: WaitlistState): WaitlistBanner | null {
  switch (state.kind) {
    case "idle": return null;
    case "submitting": return { role: "status", tag: "[ SYSTEM ]", title: "Recording entry", body: `Registering ${state.email} on the waitlist.` };
    case "joined":
      return state.receipt.alreadyJoined
        ? { role: "status", tag: "[ REGISTERED ]", title: "Already on the waitlist", body: `Position #${state.receipt.position} is reserved for ${state.receipt.email}.` }
        : { role: "status", tag: "[ REGISTERED ]", title: "You have been registered", body: `Position #${state.receipt.position} assigned for ${state.receipt.email}.` };
    case "error": return { role: "alert", tag: "[ ERROR ]", title: "Waitlist unavailable", body: state.message, ...(state.retryable ? { action: "Try again" } : {}) };
    case "offline": return { role: "alert", tag: "[ OFFLINE ]", title: "Connection lost", body: "Reconnect to submit your waitlist entry.", action: "Try again" };
  }
}
