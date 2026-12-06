import { onboarding } from './onboarding.ts';
import { route, routes, type RouteName } from './routes.ts';

// `state` previews a designed state on any screen: rift://welcome?state=offline
export type Params = { page?: number; state?: string } | undefined;
export type ParamList = Record<RouteName, Params>;

export const pathFor = (name: RouteName) => name.replace(/(?<!^)([A-Z])/g, '-$1').toLowerCase();

// Deep links (and Expo web URLs): /welcome?page=2, /camera-priming, … /status.
// URL params arrive as strings; `page` is parsed so onboarding steps match.
export const linking = {
  prefixes: ['rift://'],
  config: { screens: Object.fromEntries(routes.map((r) => [r.name, { path: pathFor(r.name), parse: { page: Number } }])) },
};

// The primary action's destination: the next onboarding step while onboarding, else the route table.
export function destination(name: RouteName, params: Params): { name: RouteName; params: Params } | undefined {
  const index = onboarding.findIndex((s) => s.route === name && s.page === params?.page);
  const step = index >= 0 ? onboarding[index + 1] : undefined;
  if (step) return { name: step.route, params: step.page ? { page: step.page } : undefined };
  const next = route(name).primary?.next;
  return next ? { name: next, params: undefined } : undefined;
}
