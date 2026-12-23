import { t } from '../i18n/index.ts';
import { onboarding, onboardingIndex } from '../navigation/onboarding.ts';
import type { RouteName } from '../navigation/routes.ts';

export type Target = { name: 'Welcome' | 'CameraPriming' | 'Tutorial' | 'Home'; params: { page?: number } | undefined };

// Skip, from any welcome step, lands straight in the tutorial Rift (E1.R1); so does finishing.
export const skipTarget: Target = { name: 'Tutorial', params: undefined };
export const tutorialComplete: Target = { name: 'Home', params: undefined };

export function welcomeNext(route: RouteName, page?: number): Target | undefined {
  const index = onboardingIndex(route, page);
  if (index < 0) return undefined;
  const next = onboarding[index + 1];
  return next ? { name: next.route, params: next.page ? { page: next.page } : undefined } : skipTarget;
}

// The tutorial Rift teaches by playing: the Keeper speaks in system windows, one action each (E1.R3).
export const tutorialRiftId = 'rift-desk';
export type TutorialStep = { kicker: string; title: string; body: string; action: string };

export const tutorial: readonly TutorialStep[] = [
  { kicker: t('tutorial.1.kicker'), title: t('tutorial.1.title'), body: t('tutorial.1.body'), action: t('tutorial.1.action') },
  { kicker: t('tutorial.2.kicker'), title: t('tutorial.2.title'), body: t('tutorial.2.body'), action: t('tutorial.2.action') },
  { kicker: t('tutorial.3.kicker'), title: t('tutorial.3.title'), body: t('tutorial.3.body'), action: t('tutorial.3.action') },
  { kicker: t('tutorial.4.kicker'), title: t('tutorial.4.title'), body: t('tutorial.4.body'), action: t('tutorial.4.action') },
];

export const nextTutorialStep = (index: number): number | undefined =>
  index + 1 < tutorial.length ? index + 1 : undefined;
