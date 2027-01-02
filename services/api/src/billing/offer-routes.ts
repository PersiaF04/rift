import type { SessionSigner } from '../accounts/session.ts';
import { bearerPlayer } from '../http/auth.ts';
import type { Route } from '../http/router.ts';
import { FREE_FEATURES, PAID_FEATURES } from './entitlement.ts';
import type { EntitlementFeatures } from './entitlement.ts';

/** The app's `PaywallOffer` (`apps/mobile/src/api/types.ts`): what `getPaywallOffer` reads. */
export type AppPaywallOffer = {
  planName: string; priceDisplay: string; period: 'month' | 'year'; trialDays: number;
  freeFeatures: readonly string[]; paidFeatures: readonly string[];
};
export type OfferPlan = Pick<AppPaywallOffer, 'planName' | 'priceDisplay' | 'period' | 'trialDays'>;
export type OfferEnv = {
  BILLING_PLAN_NAME?: string | undefined; BILLING_PRICE_DISPLAY?: string | undefined;
  BILLING_PERIOD?: string | undefined; BILLING_TRIAL_DAYS?: string | undefined;
};

/** What every player gets whatever their tier: the app's paywall copy lists these first. */
export const BASE_FEATURES: readonly string[] = ['Solo play', 'Core quests'];

/** One line per feature a tier turns on, in the order the paywall shows them. */
export function describeFeatures(f: EntitlementFeatures): string[] {
  const households = f.maxHouseholds === null ? 'Unlimited households' : f.maxHouseholds === 1 ? 'One household' : `${f.maxHouseholds} households`;
  return [
    ...(f.ledgerWebtoon ? ['Weekly Ledger webtoon'] : []), households,
    ...(f.rankTrialsHistory ? ['Rank Trials history'] : []), ...(f.advancedStats ? ['Advanced stats'] : []),
  ];
}

/**
 * The plan the host configures (the store's price text is the host's call, never a default here). Nothing set is
 * undefined, so the offer isn't served; a partial or invalid plan throws so a typo fails the boot, not the paywall.
 */
export function offerPlan(env: OfferEnv): OfferPlan | undefined {
  const read = (v: string | undefined): string => v?.trim() ?? '';
  const name = read(env.BILLING_PLAN_NAME), price = read(env.BILLING_PRICE_DISPLAY), period = read(env.BILLING_PERIOD), days = read(env.BILLING_TRIAL_DAYS);
  if (!name && !price && !period && !days) return undefined;
  if (!name || !price) throw new Error('BILLING_PLAN_NAME and BILLING_PRICE_DISPLAY must both be set');
  if (period !== 'month' && period !== 'year') throw new Error(`BILLING_PERIOD must be month or year: ${period}`);
  if (!/^\d{1,3}$/.test(days)) throw new Error(`BILLING_TRIAL_DAYS must be a whole number of days: ${days}`);
  return { planName: name, priceDisplay: price, period, trialDays: Number(days) };
}

export type OfferRouteDeps = { plan: OfferPlan; sessions: SessionSigner };

/** `GET /v1/billing/offer`: the plan, its trial and what each tier includes, from the entitlement table itself. */
export function offerRoutes(deps: OfferRouteDeps): Route[] {
  const body: AppPaywallOffer = {
    ...deps.plan,
    freeFeatures: [...BASE_FEATURES, ...describeFeatures(FREE_FEATURES)],
    paidFeatures: describeFeatures(PAID_FEATURES),
  };
  return [{
    method: 'GET',
    path: '/v1/billing/offer',
    async handle(ctx) {
      bearerPlayer(deps.sessions, ctx.headers);
      return { status: 200, body };
    },
  }];
}
