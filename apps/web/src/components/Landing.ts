import { createElement as h } from "react";
import { WaitlistForm, type WaitlistFormProps } from "./WaitlistForm.ts";

const STEPS = [
  ["Set a Rift", "Name one real thing you will do today."],
  ["Prove it", "Photo proof closes the Rift and writes it to your Ledger."],
  ["Hold your Domain", "Streaks and clears raise your rank in the System."],
] as const;

export function Landing({ form }: { form?: WaitlistFormProps }) {
  return h("div", { className: "stack" },
    h("header", { className: "stack-sm" },
      h("h1", null, "RIFT"),
      h("p", { className: "muted" }, "Turn daily habits into clears. The System tracks your Rifts, proof and Domain."),
      h("div", { className: "row" }, h("a", { href: "/account", className: "btn" }, "Open account"))),
    h("section", { className: "panel stack-sm", "aria-labelledby": "how-heading" },
      h("h2", { id: "how-heading" }, "How it works"),
      h("ol", { className: "stack-sm" }, ...STEPS.map(([t, b]) => h("li", { key: t }, h("strong", null, t), ` — ${b}`)))),
    h(WaitlistForm, form ?? {}),
    h("p", { className: "muted" }, "By joining you accept our ",
      h("a", { href: "/legal/terms" }, "Terms"), " and ", h("a", { href: "/legal/privacy" }, "Privacy Policy"), "."));
}
