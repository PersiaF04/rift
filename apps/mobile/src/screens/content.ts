import { skipTarget, welcomeNext } from '../flow/onboardingSteps.ts';
import { t } from '../i18n/index.ts';
import { initialParams } from '../navigation/linking.ts';
import { onboardingStep } from '../navigation/onboarding.ts';
import { initialRoute, route, type RouteName } from '../navigation/routes.ts';

// What a welcome step shows when ready: header, step, heading, body, the one primary action and the skip.
export function welcomeContent(name: RouteName, page?: number) {
  const step = onboardingStep(name, page);
  return {
    header: route(name).title,
    step: step?.label,
    n: step?.n,
    m: step?.m,
    title: step?.heading ?? route(name).title,
    body: step?.body,
    primary: route(name).primary?.label ?? t('welcome.continue'),
    next: welcomeNext(name, page),
    secondary: t('welcome.skip'),
    skip: skipTarget,
  };
}

export const firstScreen = () => welcomeContent(initialRoute, initialParams?.page);
