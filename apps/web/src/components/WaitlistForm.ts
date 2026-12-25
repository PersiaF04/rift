"use client";
import { createElement as h, useState } from "react";
import { createReplayWaitlistProvider } from "../waitlist/replay.ts";
import { describeWaitlistState, type WaitlistProvider, type WaitlistState } from "../waitlist/state.ts";
import { runWaitlistSubmit } from "../waitlist/submit.ts";

export type WaitlistFormProps = { provider?: WaitlistProvider; initialState?: WaitlistState; closed?: boolean };

type Banner = ReturnType<typeof describeWaitlistState>;
type EmailFieldProps = { email: string; disabled: boolean; fieldError: string | null; onEmail: (value: string) => void };

function EmailField({ email, disabled, fieldError, onEmail }: EmailFieldProps) {
  const errorId = fieldError ? "waitlist-email-error" : undefined;
  return [
    h("label", { key: "label", htmlFor: "waitlist-email" }, "Email address"),
    h("input", { key: "input", id: "waitlist-email", className: "field", type: "email", autoComplete: "email", value: email, disabled, "aria-invalid": fieldError ? "true" : undefined, "aria-describedby": errorId, onChange: (e: { target: { value: string } }) => onEmail(e.target.value) }),
    fieldError ? h("p", { key: "error", id: errorId, role: "alert" }, fieldError) : null,
  ];
}

function BannerSection({ banner }: { banner: NonNullable<Banner> }) {
  return h("section", { className: "stack-sm", role: banner.role, "aria-live": banner.role === "alert" ? "assertive" : "polite" },
    h("strong", null, `${banner.tag} ${banner.title}`), h("p", { className: "muted" }, banner.body));
}

const submitLabel = (banner: Banner, busy: boolean) => banner?.action ?? (busy ? "Registering…" : "Join waitlist");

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
    if (busy) return;
    const out = await runWaitlistSubmit({ email, key, closed, provider: client }, setState);
    setFieldError(out.fieldError);
    if (out.state) setState(out.state);
    if (out.rotateKey) setKey(globalThis.crypto.randomUUID());
  };
  const onEmail = (value: string) => {
    // A different email must not reuse the key of a failed attempt.
    if (state.kind === "error" || state.kind === "offline") setKey(globalThis.crypto.randomUUID());
    setEmail(value);
  };

  return h("form", { className: "panel stack", "aria-labelledby": "waitlist-heading", noValidate: true, onSubmit: (e: { preventDefault(): void }) => { e.preventDefault(); void submit(); } },
    h("h2", { id: "waitlist-heading" }, "Join the waitlist"),
    closed ? h("p", { className: "muted", role: "status" }, "Sign-ups open soon. Check back shortly.") : null,
    ...EmailField({ email, disabled: busy || closed || joined, fieldError, onEmail }),
    banner ? h(BannerSection, { banner }) : null,
    joined ? null : h("div", null, h("button", { type: "submit", className: "primary", disabled: busy || closed }, submitLabel(banner, busy))),
  );
}
