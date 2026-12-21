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

// Copy-review gate for E12.R4: returns an empty list only when price, terms and tone pass.
export function auditPaywallCopy(view: PaywallView, offer: PaywallOffer): string[] {
  const issues: string[] = [];
  if (!view.priceLine.includes(offer.priceDisplay) || !view.priceLine.includes(offer.period)) issues.push('priceLine must name price and period');
  if (!view.trialTerms.includes(offer.priceDisplay) || !view.trialTerms.includes(offer.period)) issues.push('trialTerms must name renewal price and period');
  if (!/cancel/i.test(view.trialTerms)) issues.push('trialTerms must explain how to cancel');
  if (offer.trialDays > 0 && !view.trialTerms.includes(String(offer.trialDays))) issues.push('trialTerms must name the trial length');
  if (!view.freeItems.length || !view.paidItems.length) issues.push('both free and paid tiers must be listed');
  const text = [view.headline, view.priceLine, view.trialTerms, view.primaryAction, view.secondaryAction, view.restoreAction].join(' ');
  for (const [label, pattern] of darkPatterns) if (pattern.test(text)) issues.push(`dark pattern: ${label}`);
  return issues;
}
