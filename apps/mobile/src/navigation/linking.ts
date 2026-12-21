import type { Rank } from '../api/types.ts';
import { welcomeNext } from '../flow/onboardingSteps.ts';
import { parseDeepLink } from '../notifications/deepLinks.ts';
import { devRoutes, route, routes, type DevRouteName, type RouteName } from './routes.ts';

// `state` previews a designed state on any screen: rift://welcome?state=offline
export type Params = {
  page?: number; state?: string; riftId?: string; proofId?: string; appealId?: string;
  ledgerId?: string; householdId?: string; duelId?: string; day?: number; rank?: Rank;
} | undefined;
export type ParamList = Record<RouteName | DevRouteName, Params>;

// The first screen opens on onboarding page 1.
export const initialParams: Params = { page: 1 };

// Metro sets __DEV__ on dev builds; production bundles and tests leave it unset.
export const devScreens = (globalThis as { __DEV__?: boolean }).__DEV__ === true ? devRoutes : [];

export const pathFor = (name: RouteName | DevRouteName) => name.replace(/(?<!^)([A-Z])/g, '-$1').toLowerCase();

// Deep links (and Expo web URLs): /welcome?page=2, /camera-priming, … /status.
// URL params arrive as strings; `page` is parsed so onboarding steps match.
export const linking = {
  prefixes: ['rift://'],
  config: { screens: {
    ...Object.fromEntries(routes.map((r) => [r.name, { path: pathFor(r.name), parse: { page: Number, day: Number } }])),
    ...Object.fromEntries(devScreens.map((r) => [r.name, { path: pathFor(r.name) }])),
  } },
};

// Resolves notification deep links (including shorthand paths like /rift/<id>) into React Navigation state.
export function resolveLinkPath(path: string) {
  const raw = `rift://${path.replace(/^\/+/, '')}`;
  const dest = parseDeepLink(raw);
  if (!dest) return undefined;
  const state = new URL(raw).searchParams.get('state') ?? undefined;
  return { routes: [{ name: dest.name, params: state ? { ...dest.params, state } : dest.params }] };
}

// The primary action's destination: the welcome flow while onboarding, else the route table.
export function destination(name: RouteName, params: Params): { name: RouteName; params: Params } | undefined {
  const step = welcomeNext(name, params?.page);
  if (step) return step;
  const next = route(name).primary?.next;
  return next ? { name: next, params: undefined } : undefined;
}
