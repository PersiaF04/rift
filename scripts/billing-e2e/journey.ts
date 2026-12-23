// Billing journey E2E harness across store events, server entitlements and app sync (issue #118).
// Pure orchestration over injected ports so real adapters from #72/#73/#74 plug into the same suite.

export const STORES = ['stripe', 'storekit', 'play'] as const;
export const EVENT_KINDS = ['purchase', 'renew', 'grace', 'restore', 'refund', 'cancel'] as const;

export type Store = (typeof STORES)[number];
export type BillingEventKind = (typeof EVENT_KINDS)[number];
export type EntitlementStatus = 'free' | 'active' | 'grace' | 'canceled' | 'refunded' | 'expired';

export interface BillingEvent {
  eventId: string;
  store: Store;
  kind: BillingEventKind;
  playerId: string;
  at: string;
  periodEnd?: string;
  graceEnd?: string;
}

export interface EntitlementView {
  tier: 'free' | 'paid';
  status: EntitlementStatus;
  store: Store | null;
  validUntil: string | null;
}

export interface BillingSystem {
  ingest(event: BillingEvent): Promise<{ applied: boolean; entitlement: EntitlementView }>;
  entitlement(playerId: string, at: string): Promise<EntitlementView>;
  syncApp(playerId: string, at: string): Promise<{ paid: boolean; status: EntitlementStatus }>;
}

export interface JourneyStep {
  event?: BillingEvent;
  at: string;
  expect: { applied?: boolean; tier: 'free' | 'paid'; status: EntitlementStatus; paid: boolean };
}

export interface SandboxJourney {
  name: string;
  store: Store;
  playerId: string;
  steps: JourneyStep[];
}

const FREE: EntitlementView = { tier: 'free', status: 'free', store: null, validUntil: null };
const isAfter = (until: string | null, at: string): boolean => until !== null && Date.parse(at) < Date.parse(until);

function resolveAt(stored: EntitlementView | undefined, at: string): EntitlementView {
  if (!stored) return FREE;
  if (stored.tier === 'paid' && stored.validUntil !== null && !isAfter(stored.validUntil, at)) {
    return { tier: 'free', status: 'expired', store: stored.store, validUntil: stored.validUntil };
  }
  return stored;
}

/** Grace runs to its own end when given; every other event moves the period end, if it has one. */
function untilFor(current: EntitlementView, ev: BillingEvent): string | null {
  const own = ev.kind === 'grace' ? (ev.graceEnd ?? ev.periodEnd) : ev.periodEnd;
  return own ?? current.validUntil;
}

const PAID_STATUS: Partial<Record<BillingEvent['kind'], EntitlementStatus>> = { grace: 'grace', cancel: 'canceled' };

function transition(current: EntitlementView, ev: BillingEvent): EntitlementView {
  const until = untilFor(current, ev);
  const valid = isAfter(until, ev.at);
  if (ev.kind === 'refund') return { tier: 'free', status: 'refunded', store: ev.store, validUntil: null };
  if (ev.kind === 'restore') return current.status === 'refunded' || !valid ? current : { tier: 'paid', status: 'active', store: ev.store, validUntil: until };
  if (!valid) return { tier: 'free', status: 'expired', store: ev.store, validUntil: until };
  const status = PAID_STATUS[ev.kind] ?? 'active';
  return { tier: 'paid', status, store: ev.store, validUntil: until };
}

/** Reference in-memory fake enforcing eventId idempotency and server-authoritative entitlements. */
export function createMemoryBillingSystem(): BillingSystem {
  const seen = new Set<string>();
  const rows = new Map<string, EntitlementView>();
  return {
    async ingest(event) {
      const current = resolveAt(rows.get(event.playerId), event.at);
      if (seen.has(event.eventId)) return { applied: false, entitlement: current };
      seen.add(event.eventId);
      const next = transition(current, event);
      rows.set(event.playerId, next);
      return { applied: true, entitlement: next };
    },
    entitlement: async (playerId, at) => resolveAt(rows.get(playerId), at),
    syncApp: async (playerId, at) => {
      const view = resolveAt(rows.get(playerId), at);
      return { paid: view.tier === 'paid', status: view.status };
    },
  };
}

export async function runBillingJourney(system: BillingSystem, journey: SandboxJourney): Promise<void> {
  for (const [i, step] of journey.steps.entries()) {
    const tag = `${journey.name}#${i}`;
    if (step.event) {
      const res = await system.ingest(step.event);
      if (step.expect.applied !== undefined && res.applied !== step.expect.applied) {
        throw new Error(`${tag}: expected applied=${step.expect.applied}, got ${res.applied}`);
      }
    }
    const [ent, app] = await Promise.all([system.entitlement(journey.playerId, step.at), system.syncApp(journey.playerId, step.at)]);
    if (ent.tier !== step.expect.tier || ent.status !== step.expect.status || app.paid !== step.expect.paid || app.status !== step.expect.status) {
      throw new Error(`${tag}: expected ${JSON.stringify(step.expect)}, got ent=${JSON.stringify(ent)} app=${JSON.stringify(app)}`);
    }
  }
}
