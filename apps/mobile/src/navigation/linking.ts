import { welcomeNext } from '../flow/onboardingSteps.ts';
import { devRoutes, route, routes, type DevRouteName, type RouteName } from './routes.ts';

// `state` previews a designed state and `scale` previews Dynamic Type (1..3): rift://welcome?scale=2.5
export type Params = { page?: number; state?: string; scale?: number; permission?: string; noCamera?: boolean; riftId?: string; proofId?: string; code?: string } | undefined;
export type ParamList = Record<RouteName | DevRouteName, Params>;

export function parseScale(raw: string | number | undefined): number | undefined {
  const n = typeof raw === 'number' ? raw : raw === undefined ? NaN : Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.min(3, Math.max(1, n)) : undefined;
}

// The first screen opens on onboarding page 1.
export const initialParams: Params = { page: 1 };

// Metro sets __DEV__ on dev builds; production bundles and tests leave it unset.
export const devScreens = (globalThis as { __DEV__?: boolean }).__DEV__ === true ? devRoutes : [];

export const pathFor = (name: RouteName | DevRouteName) => name.replace(/(?<!^)([A-Z])/g, '-$1').toLowerCase();
const parseBool = (v: string) => v === 'true' || v === '1';

// Deep links (and Expo web URLs): /welcome?page=2, /camera-priming, … /status.
// URL params arrive as strings; `page` and `scale` are parsed so onboarding and Dynamic Type previews match.
export const linking = {
  prefixes: ['rift://'],
  config: { screens: {
    ...Object.fromEntries(routes.map((r) => [r.name, { path: pathFor(r.name), parse: { page: Number, scale: parseScale, noCamera: parseBool } }])),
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
