export type SignInMethod = "passkey" | "apple" | "google";
export type PlanTier = "free" | "paid";
export type SubscriptionStatus = "free" | "active" | "cancelling" | "grace";

export type Subscription = { tier: PlanTier; status: SubscriptionStatus; priceLabel: string; renewsAt?: string; portalUrl?: string };
export type ExportJob = { id: string; status: "idle" | "running" | "ready"; progress: number; downloadUrl?: string };
export type DeletionReceipt = { id: string; scheduledHardDeleteAt: string; tombstoneNotice: string };
export type Account = { id: string; handle: string; email: string; subscription: Subscription; exportJob: ExportJob; deletion?: DeletionReceipt };

export type AccountViewState =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "expired"; lastHandle?: string }
  | { kind: "error"; retryable: boolean; message: string }
  | { kind: "offline" }
  | { kind: "ready"; account: Account };

export type AccountScenario = "active" | "free" | "signed_out" | "expired" | "loading" | "error" | "offline";

export interface AccountProvider {
  load(): Promise<AccountViewState>;
  signIn(method: SignInMethod): Promise<AccountViewState>;
  openBillingPortal(idempotencyKey: string): Promise<{ url: string }>;
  cancelSubscription(idempotencyKey: string): Promise<Subscription>;
  requestExport(idempotencyKey: string): Promise<ExportJob>;
  requestDeletion(idempotencyKey: string): Promise<DeletionReceipt>;
}
