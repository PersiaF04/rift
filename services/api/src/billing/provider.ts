import type { BillingProvider, SubscriptionEvent, SubscriptionEventKind } from './entitlement.ts';

/** A store's verified view of one receipt / purchase token; the player comes from the session, never the store. */
export type VerifiedPurchase = Omit<SubscriptionEvent, 'playerId'>;
export type ReceiptRequest = Readonly<{ provider: BillingProvider; receipt: string }>;

/** Port for App Store / Play / Stripe verification. Always called OUTSIDE a database transaction. */
export interface BillingProviderPort {
  readonly mode: 'fake' | 'replay';
  /** Resolves null when the store does not recognise the receipt. */
  verifyReceipt(req: ReceiptRequest): Promise<VerifiedPurchase | null>;
}

const receiptKey = (r: ReceiptRequest) => `${r.provider}:${r.receipt}`;

/** Test fake: answers from a fixed table and records every call. */
export function createFakeBillingProvider(
  table: Readonly<Record<string, VerifiedPurchase>>,
): BillingProviderPort & { calls: ReceiptRequest[] } {
  const calls: ReceiptRequest[] = [];
  return {
    mode: 'fake', calls,
    async verifyReceipt(req) { calls.push(req); return table[receiptKey(req)] ?? null; },
  };
}

const DAY = 86_400_000;
const REPLAY: Readonly<Record<string, { kind: SubscriptionEventKind; endIn: number; graceIn?: number }>> = {
  'replay-active': { kind: 'purchased', endIn: 30 * DAY },
  'replay-trial': { kind: 'trial_started', endIn: 7 * DAY },
  'replay-grace': { kind: 'entered_grace', endIn: -DAY, graceIn: 6 * DAY },
  'replay-expired': { kind: 'expired', endIn: -DAY },
  'replay-revoked': { kind: 'revoked', endIn: 30 * DAY },
};

/** Deterministic offline provider for RIFT_PROVIDERS=replay: receipts named in REPLAY verify relative to now(). */
export function createReplayBillingProvider(now: () => number): BillingProviderPort {
  return {
    mode: 'replay',
    async verifyReceipt({ provider, receipt }) {
      const fx = REPLAY[receipt];
      if (!fx) return null;
      const t = now();
      return {
        eventId: `replay:${provider}:${receipt}`, provider, originalTransactionId: `${provider}-${receipt}`,
        kind: fx.kind, occurredAt: t - DAY, currentPeriodEnd: t + fx.endIn,
        graceEndsAt: fx.graceIn === undefined ? null : t + fx.graceIn,
      };
    },
  };
}

/** RIFT_PROVIDERS picks the billing backend; only `replay` exists until store credentials land. */
export function selectBillingProvider(name: string | undefined, now: () => number): BillingProviderPort {
  const chosen = name || 'replay';
  if (chosen !== 'replay') throw new Error(`Unknown RIFT_PROVIDERS "${chosen}" for billing; available: replay`);
  return createReplayBillingProvider(now);
}
