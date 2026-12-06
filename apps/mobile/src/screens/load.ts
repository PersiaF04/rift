import type { ApiError, ApiResult } from '../api/types.ts';
import type { RouteName } from '../navigation/routes.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';
import type { ScreenState } from '../states/screenState.ts';

type Loaded = { lines: string[] };
type Loader = (p: RiftProvider) => Promise<ApiResult<Loaded | null>>;

const map = <T>(r: ApiResult<T>, f: (v: T) => Loaded | null): ApiResult<Loaded | null> =>
  r.ok ? { ok: true, value: f(r.value) } : r;

// What each stub screen reads from the provider; `null` means a designed empty state.
// Screens without a loader are ready at once (their flows land in later issues).
export const loaders: Partial<Record<RouteName, Loader>> = {
  Home: async (p) => map(await p.getQuestBoard(), (b) =>
    b.rifts.length ? { lines: b.rifts.map((r) => `${r.title}, about ${r.xpPreview} XP${r.sample ? ', sample' : ''}`) } : null),
  RiftWindow: async (p) => map(await p.getQuestBoard(), (b) =>
    b.rifts[0] ? { lines: [b.rifts[0].title, `Effort ${b.rifts[0].effort} of 3`, `About ${b.rifts[0].xpPreview} XP`] } : null),
  Result: async (p) => map(await p.getVerdict('proof-replay'), (v) =>
    ({ lines: v.status === 'approved' ? [`Approved, ${v.xpAwarded} XP`] : v.status === 'rejected' ? [`Rejected: ${v.reason}`] : ['Pending verification'] })),
  Status: async (p) => map(await p.getStatus(), (s) => s.xp === 0 ? null : {
    lines: [`Rank ${s.rank}`, `${s.xp} XP, ${s.xpToNextRank} to the next rank`, ...Object.entries(s.stats).map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)} ${v}`)],
  }),
};

export function toState(result: ApiResult<Loaded | null>): ScreenState<Loaded> {
  if (result.ok) return result.value ? { kind: 'ready', data: result.value } : { kind: 'empty' };
  return errorState(result.error);
}

const errorState = (e: ApiError): ScreenState<Loaded> =>
  e.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: e.kind === 'unavailable' || e.kind === 'rate_limited' };

export async function loadScreen(name: RouteName, provider: RiftProvider): Promise<ScreenState<Loaded>> {
  const loader = loaders[name];
  return loader ? toState(await loader(provider)) : { kind: 'ready', data: { lines: [] } };
}

const previews: Record<string, ScreenState<Loaded>> = {
  empty: { kind: 'empty' }, loading: { kind: 'loading' }, error: { kind: 'error', retryable: true }, offline: { kind: 'offline' },
};

export const previewState = (kind: string | undefined): ScreenState<Loaded> | undefined => (kind && Object.hasOwn(previews, kind) ? previews[kind] : undefined);
