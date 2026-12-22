// Server-backed BillingSystem for the billing journey E2E (issue #118, slice 2).
// Drives the real services/api billing module (SERIALIZABLE ingestion + cross-provider entitlement)
// so recorded sandbox journeys check production rules, not the reference fake.
import {
  createMemorySubscriptionStore, getPlayerEntitlement, ingestSubscriptionEvent,
  type BillingProvider, type Entitlement, type SubscriptionEventKind, type SubscriptionStore,
} from '../../services/api/src/billing/index.ts';
import type { BillingEvent, BillingEventKind, BillingSystem, EntitlementStatus, EntitlementView, Store } from './journey.ts';

const PROVIDER: Readonly<Record<Store, BillingProvider>> = { stripe: 'stripe', storekit: 'storekit', play: 'play_billing' };
const STORE: Readonly<Record<BillingProvider, Store>> = { stripe: 'stripe', storekit: 'storekit', play_billing: 'play' };
const KIND: Readonly<Record<BillingEventKind, SubscriptionEventKind>> = {
  purchase: 'purchased', renew: 'renewed', grace: 'entered_grace', restore: 'restored', refund: 'revoked', cancel: 'canceled',
};

const ms = (iso: string): number => {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) throw new Error(`invalid timestamp: ${iso}`);
  return t;
};

/** Maps the server's entitlement onto the journey vocabulary; unknown states fail loudly. */
export function toEntitlementView(ent: Entitlement): EntitlementView {
  const store = ent.provider ? STORE[ent.provider] : null;
  const validUntil = ent.expiresAt === null ? null : new Date(ent.expiresAt).toISOString();
  if (ent.tier === 'paid') {
    const paid: Partial<Record<Entitlement['state'], EntitlementStatus>> = {
      active: 'active', trialing: 'active', grace_period: 'grace', canceled: 'canceled',
    };
    const status = paid[ent.state];
    if (!status) throw new Error(`unmapped paid state: ${ent.state}`);
    return { tier: 'paid', status, store, validUntil };
  }
  const free: Partial<Record<Entitlement['state'], EntitlementStatus>> = {
    none: 'free', expired: 'expired', revoked: 'refunded', billing_retry: 'expired',
  };
  const status = free[ent.state];
  if (!status) throw new Error(`unmapped free state: ${ent.state}`);
  return { tier: 'free', status, store, validUntil: null };
}

/** One subscription per (store, player); period end carries over for events the store sends without one. */
export function createServerBillingSystem(store: SubscriptionStore = createMemorySubscriptionStore()): BillingSystem {
  const deps = (at: string) => ({ store, now: () => ms(at) });
  const entitlement = async (playerId: string, at: string) => toEntitlementView(await getPlayerEntitlement(deps(at), playerId));
  return {
    async ingest(ev: BillingEvent) {
      const provider = PROVIDER[ev.store];
      const originalTransactionId = `${ev.store}:${ev.playerId}`;
      const prior = await store.tx((tx) => tx.getSubscription(provider, originalTransactionId), { isolation: 'READ COMMITTED' });
      const periodEnd = ev.periodEnd ?? (prior ? new Date(prior.currentPeriodEnd).toISOString() : ev.at);
      const res = await ingestSubscriptionEvent(deps(ev.at), {
        eventId: ev.eventId, provider, originalTransactionId, playerId: ev.playerId, kind: KIND[ev.kind],
        occurredAt: ms(ev.at), currentPeriodEnd: ms(periodEnd), graceEndsAt: ev.graceEnd ? ms(ev.graceEnd) : null,
      });
      return { applied: res.status === 'applied', entitlement: await entitlement(ev.playerId, ev.at) };
    },
    entitlement,
    // The app only sees the server's JSON over the wire; round-trip it so nothing local leaks in.
    async syncApp(playerId, at) {
      const wire = JSON.parse(JSON.stringify(await getPlayerEntitlement(deps(at), playerId))) as Entitlement;
      const view = toEntitlementView(wire);
      return { paid: wire.active && view.tier === 'paid', status: view.status };
    },
  };
}
