import type { Account, AccountProvider, AccountScenario, AccountViewState, DeletionReceipt, ExportJob, Subscription } from "./types.ts";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SCENARIOS = new Set<AccountScenario>(["active", "free", "signed_out", "expired", "loading", "error", "offline"]);

export function newIdempotencyKey(generator: () => string = () => globalThis.crypto.randomUUID()): string {
  const key = generator();
  if (!UUID_V4.test(key)) throw new Error("Idempotency key must be a v4 UUID");
  return key;
}

const sampleAccount = (tier: "free" | "paid"): Account => ({
  id: "acc_demo_01",
  handle: "kieran",
  email: "kieran@rift.example",
  subscription: tier === "paid"
    ? { tier: "paid", status: "active", priceLabel: "£6.99 / month (Stripe test mode)", renewsAt: "2027-01-21", portalUrl: "#stripe-test-portal" }
    : { tier: "free", status: "free", priceLabel: "Free tier — solo play and one household", portalUrl: "#stripe-test-checkout" },
  exportJob: { id: "exp_none", status: "idle", progress: 0 },
});

const dedupe = <T>(cache: Map<string, T>, key: string, build: () => T): T => {
  if (!UUID_V4.test(key)) throw new Error("Invalid idempotency key");
  const seen = cache.get(key);
  if (seen) return seen;
  const value = build();
  cache.set(key, value);
  return value;
};

export function createReplayAccountProvider(scenario: AccountScenario = "active"): AccountProvider {
  if (!SCENARIOS.has(scenario)) throw new Error(`Unknown account scenario: ${scenario}`);
  let current = sampleAccount(scenario === "free" ? "free" : "paid");
  const cancels = new Map<string, Subscription>();
  const exports = new Map<string, ExportJob>();
  const deletions = new Map<string, DeletionReceipt>();
  let seq = 0;

  return {
    async load(): Promise<AccountViewState> {
      if (scenario === "loading") return { kind: "loading" };
      if (scenario === "signed_out") return { kind: "signed_out" };
      if (scenario === "expired") return { kind: "expired", lastHandle: current.handle };
      if (scenario === "error") return { kind: "error", retryable: true, message: "We couldn't reach your account right now." };
      if (scenario === "offline") return { kind: "offline" };
      return { kind: "ready", account: { ...current } };
    },
    async signIn(): Promise<AccountViewState> { return { kind: "ready", account: { ...current } }; },
    async openBillingPortal(key) {
      if (!UUID_V4.test(key)) throw new Error("Invalid idempotency key");
      return { url: current.subscription.portalUrl ?? "#stripe-test-portal" };
    },
    async cancelSubscription(key) {
      return dedupe(cancels, key, () => (current = { ...current, subscription: { ...current.subscription, status: "cancelling" } }).subscription);
    },
    async requestExport(key) {
      return dedupe(exports, key, () => (current = { ...current, exportJob: { id: `exp_${++seq}`, status: "ready", progress: 100, downloadUrl: "#export-json-images" } }).exportJob);
    },
    async requestDeletion(key) {
      return dedupe(deletions, key, () => {
        const receipt: DeletionReceipt = { id: `del_${++seq}`, scheduledHardDeleteAt: "2027-01-20", tombstoneNotice: "Hard delete within 30 days; minimal audit tombstones retained." };
        current = { ...current, deletion: receipt };
        return receipt;
      });
    },
  };
}

export function selectAccountProvider(env: Record<string, string | undefined> = {}, scenario: AccountScenario = "active"): AccountProvider {
  const mode = env.RIFT_PROVIDERS ?? "replay";
  if (mode !== "replay") throw new Error(`Unsupported RIFT_PROVIDERS mode: ${mode}`);
  return createReplayAccountProvider(scenario);
}
