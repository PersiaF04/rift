import type { PaywallOffer } from '../api/types.ts';

export type PaywallView = {
  headline: string; priceLine: string; trialTerms: string;
  paidHeading: string; paidItems: readonly string[]; freeHeading: string; freeItems: readonly string[];
  primaryAction: string; secondaryAction: string; restoreAction: string;
};

// S25 (E12.R4): clear price, explicit trial and cancel terms, no dark patterns.
export function paywallView(offer: PaywallOffer): PaywallView {
  const per = `${offer.priceDisplay} per ${offer.period}`;
  const trial = offer.trialDays > 0;
  return {
    headline: offer.planName,
    priceLine: trial ? `${per} after ${offer.trialDays}-day free trial` : per,
    trialTerms: trial
      ? `Free for ${offer.trialDays} days, then ${per} until you cancel. Cancel in two taps before day ${offer.trialDays} and you pay nothing.`
      : `Billed at ${per} until you cancel. Cancel in two taps at any time.`,
    paidHeading: `Included in ${offer.planName}`, paidItems: offer.paidFeatures,
    freeHeading: 'Always free', freeItems: offer.freeFeatures,
    primaryAction: trial ? 'Start trial' : 'Subscribe', secondaryAction: 'Stay on Free', restoreAction: 'Restore purchases',
  };
}

export const paywallLines = (offer: PaywallOffer): string[] => { const v = paywallView(offer); return [v.priceLine, v.trialTerms]; };

const darkPatterns: readonly [string, RegExp][] = [
  ['urgency or scarcity', /\b(limited time|only \d+ left|hurry|act now|expires in|last chance)\b/i],
  ['confirmshaming', /\b(no thanks,?\s+i|i don'?t want|lose your|give up|stay stuck|miss out)\b/i],
];

const namesPrice = (line: string, o: PaywallOffer) => line.includes(o.priceDisplay) && line.includes(o.period);
const copyChecks: readonly [string, (v: PaywallView, o: PaywallOffer) => boolean][] = [
  ['priceLine must name price and period', (v, o) => namesPrice(v.priceLine, o)],
  ['trialTerms must name renewal price and period', (v, o) => namesPrice(v.trialTerms, o)],
  ['trialTerms must explain how to cancel', (v) => /cancel/i.test(v.trialTerms)],
  ['trialTerms must name the trial length', (v, o) => o.trialDays <= 0 || v.trialTerms.includes(String(o.trialDays))],
  ['both free and paid tiers must be listed', (v) => v.freeItems.length > 0 && v.paidItems.length > 0],
];

// Copy-review gate for E12.R4: returns an empty list only when price, terms and tone pass.
export function auditPaywallCopy(view: PaywallView, offer: PaywallOffer): string[] {
  const issues = copyChecks.filter(([, ok]) => !ok(view, offer)).map(([issue]) => issue);
  const text = [view.headline, view.priceLine, view.trialTerms, view.primaryAction, view.secondaryAction, view.restoreAction].join(' ');
  for (const [label, pattern] of darkPatterns) if (pattern.test(text)) issues.push(`dark pattern: ${label}`);
  return issues;
}
