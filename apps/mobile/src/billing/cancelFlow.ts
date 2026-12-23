import type { CancelOutcome } from './subscriptionLayer.ts';
import type { BillingError, BillingResult, Entitlement } from './types.ts';

export type CancelStep =
  | { kind: 'idle' }
  | { kind: 'confirming' }
  | { kind: 'cancelling' }
  | { kind: 'cancelled'; openedUrl: string }
  | { kind: 'failed'; error: BillingError };

export type CancelView = { title?: string; note?: string; primaryLabel?: string; secondaryLabel?: string; busy?: boolean };

export const canCancel = (e: Entitlement): boolean => e.status === 'active' || e.status === 'trial' || e.status === 'grace';

// Tap 1: open inline confirmation without leaving the screen or guilting the player.
export const tapCancel = (step: CancelStep): CancelStep =>
  step.kind === 'idle' || step.kind === 'failed' ? { kind: 'confirming' } : step;

export const dismissCancel = (step: CancelStep): CancelStep => (step.kind === 'confirming' ? { kind: 'idle' } : step);

// Tap 2 result: either recorded cancellation or an honest retryable error.
export const afterCancel = (res: BillingResult<CancelOutcome>): CancelStep =>
  res.ok ? { kind: 'cancelled', openedUrl: res.value.openedUrl } : { kind: 'failed', error: res.error };

export function cancelView(step: CancelStep): CancelView {
  switch (step.kind) {
    case 'idle': return { primaryLabel: 'Cancel subscription', note: 'Cancel in two taps. Solo play and one household stay free.' };
    case 'confirming': return {
      title: 'Cancel RIFT Pro?',
      note: 'Access continues until your current period ends. Solo play and one household stay free.',
      primaryLabel: 'Confirm cancellation', secondaryLabel: 'Keep subscription',
    };
    case 'cancelling': return { primaryLabel: 'Cancelling subscription', busy: true };
    case 'cancelled': return { title: 'Subscription cancelled', note: 'Renewal is off. You can review billing in your store settings.' };
    case 'failed': return step.error.kind === 'offline'
      ? { primaryLabel: 'Try cancelling again', note: "You're offline. Cancellation was not sent." }
      : { primaryLabel: 'Try cancelling again', note: "We couldn't reach the store. Nothing was lost." };
  }
}

const storeNames: Record<NonNullable<Entitlement['store']>, string> = { storekit: 'App Store', play: 'Google Play', stripe: 'web' };

export function entitlementSummary(e: Entitlement): string {
  switch (e.status) {
    case 'free': return 'Free tier: solo play, one household, and core quests.';
    case 'trial': return 'RIFT Pro trial active.';
    case 'active': return `RIFT Pro active${e.store ? ` via ${storeNames[e.store]}` : ''}.`;
    case 'grace': return `Payment grace period${e.graceUntil ? ` until ${e.graceUntil.slice(0, 10)}` : ''}. Update billing in your store.`;
    case 'cancelled': return 'Cancelled: access continues until the current period ends.';
    case 'expired': return 'Expired: back on the free tier.';
  }
}
