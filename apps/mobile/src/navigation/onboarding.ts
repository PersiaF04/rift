import { t } from '../i18n/index.ts';
import type { RouteName } from './routes.ts';

// Onboarding is three steps at most (E1.R1): two welcome pages, then camera priming.
export const onboarding: readonly { route: 'Welcome' | 'CameraPriming'; page?: number; heading: string; body: string }[] = [
  { route: 'Welcome', page: 1, heading: t('onboarding.1.heading'), body: t('onboarding.1.body') },
  { route: 'Welcome', page: 2, heading: t('onboarding.2.heading'), body: t('onboarding.2.body') },
  { route: 'CameraPriming', heading: t('onboarding.3.heading'), body: t('onboarding.3.body') },
];

// A bare /welcome link (or non-numeric ?page) lands on page 1 instead of stranding the player.
export function onboardingIndex(route: RouteName, page?: number): number {
  const resolved = route === 'Welcome' && (page === undefined || Number.isNaN(page)) ? 1 : page;
  return onboarding.findIndex((s) => s.route === route && s.page === resolved);
}

export function onboardingStep(route: RouteName, page?: number) {
  const index = onboardingIndex(route, page);
  if (index < 0) return undefined;
  const n = index + 1;
  const m = onboarding.length;
  return { ...onboarding[index], n, m, label: t('onboarding.stepLabel', { n, m }), last: n === m };
}
