"use client";
import { createElement as h, useState } from "react";
import { createReplayWaitlistProvider, WaitlistError } from "../waitlist/replay.ts";
import { describeWaitlistState, validateEmail, type WaitlistProvider, type WaitlistState } from "../waitlist/state.ts";

export type WaitlistFormProps = { provider?: WaitlistProvider; initialState?: WaitlistState; closed?: boolean };

export function WaitlistForm({ provider, initialState = { kind: "idle" }, closed = false }: WaitlistFormProps) {
  const [state, setState] = useState<WaitlistState>(initialState);
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [key, setKey] = useState(() => globalThis.crypto.randomUUID());
  const [client] = useState(() => provider ?? createReplayWaitlistProvider("ok"));
  const busy = state.kind === "submitting";
  const banner = describeWaitlistState(state);
  const joined = state.kind === "joined";

  const submit = async () => {
    const err = validateEmail(email);
    setFieldError(err);
    if (err || busy || closed) return;
    setState({ kind: "submitting", email: email.trim() });
    try {
      const receipt = await client.submit({ email, idempotencyKey: key });
      setState({ kind: "joined", receipt });
      setKey(globalThis.crypto.randomUUID());
    } catch (e) {
      const code = e instanceof WaitlistError ? e.code : "unavailable";
      if (code === "offline") setState({ kind: "offline" });
      else setState({ kind: "error", message: e instanceof Error ? e.message : "Try again.", retryable: code !== "invalid_input" });
    }
  };

  return h("form", { className: "panel stack", "aria-labelledby": "waitlist-heading", noValidate: true, onSubmit: (e: { preventDefault(): void }) => { e.preventDefault(); void submit(); } },
    h("h2", { id: "waitlist-heading" }, "Join the waitlist"),
    closed ? h("p", { className: "muted", role: "status" }, "Sign-ups open soon. Check back shortly.") : null,
    h("label", { htmlFor: "waitlist-email" }, "Email address"),
    h("input", { id: "waitlist-email", className: "field", type: "email", autoComplete: "email", value: email, disabled: busy || closed || joined, "aria-invalid": fieldError ? "true" : undefined, "aria-describedby": fieldError ? "waitlist-email-error" : undefined, onChange: (e: { target: { value: string } }) => setEmail(e.target.value) }),
    fieldError ? h("p", { id: "waitlist-email-error", role: "alert" }, fieldError) : null,
    banner ? h("section", { className: "stack-sm", role: banner.role, "aria-live": banner.role === "alert" ? "assertive" : "polite" },
      h("strong", null, `${banner.tag} ${banner.title}`), h("p", { className: "muted" }, banner.body)) : null,
    joined ? null : h("div", null, h("button", { type: "submit", className: "primary", disabled: busy || closed }, banner?.action ?? (busy ? "Registering…" : "Join waitlist"))),
  );
}
