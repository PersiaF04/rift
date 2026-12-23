"use client";
import { createElement as h, useState } from "react";
import type { AccountProvider, AccountScenario, AccountViewState, SignInMethod } from "../account/types.ts";
import { createReplayAccountProvider, newIdempotencyKey } from "../account/replay.ts";
import { canConfirmDelete, DELETE_CONFIRM_PHRASE, describeAccountState, nextCancelStep, primaryActionFor, type CancelStep } from "../account/state.ts";
import { runAction, type FailurePlacement } from "../account/run.ts";

export type AccountAreaProps = {
  initialState: AccountViewState;
  provider?: AccountProvider;
  scenario?: AccountScenario;
};

const inlineErrorLine = (message: string | null) => (message ? h("p", { role: "alert" }, message) : null);

export function AccountArea({ initialState, provider, scenario }: AccountAreaProps) {
  const [state, setState] = useState<AccountViewState>(initialState);
  const [cancelStep, setCancelStep] = useState<CancelStep>("idle");
  const [portalNote, setPortalNote] = useState<string | null>(null);
  const [deleteInput, setDeleteInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const client = provider ?? createReplayAccountProvider(scenario ?? "active");

  const deps = { setBusy, setInlineError, onReplace: setState, isOnline: () => navigator.onLine };
  const run = (fn: () => Promise<void>, placement: FailurePlacement = "inline") => runAction(fn, deps, placement);
  const errorLine = inlineErrorLine(inlineError);

  const handleSignIn = (method: SignInMethod) => run(async () => setState(await client.signIn(method)));
  const handleRetry = () => run(async () => setState(await client.load()), "replace");
  const handleBack = () => setState({ kind: "signed_out" });

  if (state.kind !== "ready") {
    const banner = describeAccountState(state);
    const primary = primaryActionFor(state);
    return h("main", { className: "stack", "aria-busy": state.kind === "loading" ? "true" : undefined },
      h("h1", null, "Account"),
      h("section", { className: "panel stack", role: banner.role, "aria-live": banner.role === "alert" ? "assertive" : "polite" },
        h("h2", null, banner.title),
        h("p", { className: "muted" }, banner.body),
        state.kind === "loading"
          ? h("div", { className: "stack", "aria-hidden": "true" }, h("div", { className: "skeleton" }), h("div", { className: "skeleton" }))
          : null,
        state.kind === "signed_out" || state.kind === "expired"
          ? h("div", { className: "stack" },
              errorLine,
              h("button", { type: "button", className: "primary", disabled: busy, onClick: () => handleSignIn("passkey") }, primary),
              h("div", { className: "row" },
                h("button", { type: "button", disabled: busy, onClick: () => handleSignIn("apple") }, "Sign in with Apple"),
                h("button", { type: "button", disabled: busy, onClick: () => handleSignIn("google") }, "Sign in with Google")))
          : banner.action
            ? h("div", null, h("button", { type: "button", className: "primary", disabled: busy, onClick: state.kind === "error" && !state.retryable ? handleBack : handleRetry }, primary))
            : null,
      ),
    );
  }

  const { account } = state;
  const { subscription, exportJob, deletion } = account;

  const handleManage = () => run(async () => {
    const { url } = await client.openBillingPortal(newIdempotencyKey());
    setPortalNote(`Stripe test-mode billing session ready (${url}).`);
  });

  const handleCancelTap = () => {
    if (cancelStep === "idle") return setCancelStep(nextCancelStep("idle"));
    if (cancelStep === "confirm") {
      return void run(async () => {
        const updated = await client.cancelSubscription(newIdempotencyKey());
        setCancelStep(nextCancelStep("confirm"));
        setState({ kind: "ready", account: { ...account, subscription: updated } });
      });
    }
  };

  const handleExport = () => run(async () => {
    const job = await client.requestExport(newIdempotencyKey());
    setState({ kind: "ready", account: { ...account, exportJob: job } });
  });

  const handleDelete = () => run(async () => {
    const receipt = await client.requestDeletion(newIdempotencyKey());
    setState({ kind: "ready", account: { ...account, deletion: receipt } });
  });

  return h("main", { className: "stack" },
    h("header", { className: "stack" },
      h("h1", null, "Account"),
      h("p", { className: "muted" }, `@${account.handle} · ${account.email}`),
      errorLine,
    ),
    h("section", { className: "panel stack", "aria-labelledby": "sub-heading" },
      h("h2", { id: "sub-heading" }, "Subscription"),
      h("p", null, subscription.priceLabel),
      subscription.renewsAt ? h("p", { className: "muted" }, `Status: ${subscription.status} · Renews ${subscription.renewsAt}`) : null,
      portalNote ? h("p", { role: "status" }, portalNote) : null,
      h("div", { className: "row" },
        h("button", { type: "button", className: "primary", disabled: busy, onClick: handleManage }, primaryActionFor(state)),
        subscription.tier === "paid" && subscription.status === "active" && cancelStep === "idle"
          ? h("button", { type: "button", disabled: busy, onClick: handleCancelTap }, "Cancel subscription")
          : null,
      ),
      cancelStep === "confirm"
        ? h("div", { className: "row", role: "alert" },
            h("span", null, "Cancel at period end?"),
            h("button", { type: "button", className: "danger", disabled: busy, onClick: handleCancelTap }, "Confirm cancel"),
            h("button", { type: "button", disabled: busy, onClick: () => setCancelStep("idle") }, "Keep plan"))
        : null,
    ),
    h("section", { className: "panel stack", "aria-labelledby": "export-heading" },
      h("h2", { id: "export-heading" }, "Export your data"),
      h("p", { className: "muted" }, "Download a JSON and images archive of your Rifts, proofs, and Ledgers."),
      exportJob.status === "ready" && exportJob.downloadUrl
        ? h("p", { role: "status" }, `Export ready (${exportJob.progress}%). `, h("a", { href: exportJob.downloadUrl }, "Download archive"))
        : h("div", null, h("button", { type: "button", disabled: busy, onClick: handleExport }, "Export my data")),
    ),
    h("section", { className: "panel stack", "aria-labelledby": "delete-heading" },
      h("h2", { id: "delete-heading" }, "Delete account"),
      h("p", { className: "muted" }, "Hard delete completes within 30 days. Minimal audit tombstones are retained."),
      deletion
        ? h("p", { role: "status" }, `Deletion scheduled for ${deletion.scheduledHardDeleteAt}. ${deletion.tombstoneNotice}`)
        : h("div", { className: "stack" },
            h("label", { htmlFor: "delete-confirm" }, `Type ${DELETE_CONFIRM_PHRASE} to confirm account deletion`),
            h("input", { id: "delete-confirm", className: "field", value: deleteInput, onChange: (e: { target: { value: string } }) => setDeleteInput(e.target.value), autoComplete: "off" }),
            h("div", null, h("button", { type: "button", className: "danger", disabled: busy || !canConfirmDelete(deleteInput), onClick: handleDelete }, "Delete account"))),
    ),
  );
}
