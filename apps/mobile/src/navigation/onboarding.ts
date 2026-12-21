import type { RouteName } from './routes.ts';

// Onboarding is three steps at most (E1.R1): two welcome pages, then camera priming.
export const onboarding: readonly { route: RouteName; page?: number; heading: string; body: string }[] = [
  { route: 'Welcome', page: 1, heading: 'Real chores. Real proof.', body: 'A real-life game: the Keeper opens Rifts where work is waiting in your rooms.' },
  { route: 'Welcome', page: 2, heading: 'Clear them to rank up.', body: 'Prove it with the Lens or a housemate. You climb from E to S.' },
  { route: 'CameraPriming', heading: 'The Lens sees your room.', body: 'Faces, screens and papers are blurred on this phone before anything leaves it.' },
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
  return { ...onboarding[index], n, m, label: `Step ${n} of ${m}`, last: n === m };
}
