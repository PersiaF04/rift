import { onboarding } from '../navigation/onboarding.ts';
import type { RouteName } from '../navigation/routes.ts';

export type Target = { name: RouteName; params: { page?: number } | undefined };

// Skip, from any welcome step, lands straight in the tutorial Rift (E1.R1); so does finishing.
export const skipTarget: Target = { name: 'Tutorial', params: undefined };
export const tutorialComplete: Target = { name: 'Home', params: undefined };

export function welcomeNext(route: RouteName, page?: number): Target | undefined {
  const index = onboarding.findIndex((s) => s.route === route && s.page === page);
  if (index < 0) return undefined;
  const next = onboarding[index + 1];
  return next ? { name: next.route, params: next.page ? { page: next.page } : undefined } : skipTarget;
}

// The tutorial Rift teaches by playing: the Keeper speaks in system windows, one action each (E1.R3).
export const tutorialRiftId = 'rift-desk';
export type TutorialStep = { kicker: string; title: string; body: string; action: string };

export const tutorial: readonly TutorialStep[] = [
  { kicker: 'You have been assigned', title: 'A Rift has opened on your desk', body: 'Clear the desk. It takes about two minutes.', action: 'Accept' },
  { kicker: 'Rift in progress', title: 'Clear the desk', body: 'Put things away, bin the rubbish, wipe the surface. Tap when it is clear.', action: 'It is clear' },
  { kicker: 'Proof', title: 'Seal your proof', body: 'The Lens hides faces, screens and papers on this phone, then seals your before and after.', action: 'Seal proof' },
  { kicker: 'Rift cleared', title: 'That is the loop', body: 'Open, clear, prove. XP lands once the server checks a proof.', action: 'Open the quest board' },
];

export const nextTutorialStep = (index: number): number | undefined =>
  index + 1 < tutorial.length ? index + 1 : undefined;
