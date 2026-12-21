import { welcomeNext } from '../flow/onboardingSteps.ts';
import { devRoutes, route, routes, type DevRouteName, type RouteName } from './routes.ts';

// `state` previews a designed state on any screen: rift://welcome?state=offline
export type Params = { page?: number; state?: string; permission?: string; noCamera?: boolean; riftId?: string; proofId?: string } | undefined;
export type ParamList = Record<RouteName | DevRouteName, Params>;

// The first screen opens on onboarding page 1.
export const initialParams: Params = { page: 1 };

// Metro sets __DEV__ on dev builds; production bundles and tests leave it unset.
export const devScreens = (globalThis as { __DEV__?: boolean }).__DEV__ === true ? devRoutes : [];

export const pathFor = (name: RouteName | DevRouteName) => name.replace(/(?<!^)([A-Z])/g, '-$1').toLowerCase();
const parseBool = (v: string) => v === 'true' || v === '1';

// Deep links (and Expo web URLs): /welcome?page=2, /camera-priming, … /status.
// URL params arrive as strings; `page` is parsed so onboarding steps match.
export const linking = {
  prefixes: ['rift://'],
  config: { screens: {
    ...Object.fromEntries(routes.map((r) => [r.name, { path: pathFor(r.name), parse: { page: Number, noCamera: parseBool } }])),
    ...Object.fromEntries(devScreens.map((r) => [r.name, { path: pathFor(r.name) }])),
  } },
};

const flowParams = (p: Params): Params =>
  p?.noCamera || p?.riftId || p?.proofId
    ? { ...(p.noCamera ? { noCamera: true } : {}), ...(p.riftId ? { riftId: p.riftId } : {}), ...(p.proofId ? { proofId: p.proofId } : {}) }
    : undefined;

// The primary action's destination: the welcome flow while onboarding, else the route table.
export function destination(name: RouteName, params: Params): { name: RouteName; params: Params } | undefined {
  const step = welcomeNext(name, params?.page);
  if (step) return step;
  const next = route(name).primary?.next;
  return next ? { name: next, params: flowParams(params) } : undefined;
}
