import type { ApiError, ApiResult, Household, Rift } from '../api/types.ts';
import { tutorialRiftId } from '../flow/onboardingSteps.ts';
import { claimConflict, days, rotaWeek } from '../house/rota.ts';
import type { Params } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { createReplayProvider } from '../providers/replay/ReplayProvider.ts';
import { sampleRifts } from '../quests/board.ts';
import { gate } from '../lens/gates.ts';
import { dataSummaryLines } from '../privacy/data.ts';
import { redact, type LensDevice } from '../lens/redact.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';
import { judgingLoading, resultProofId, verdictLines } from '../result/verdict.ts';
import { boardLines, duelLine } from '../social/social.ts';
import type { ScreenState } from '../states/screenState.ts';

type Loaded = { lines: string[] };
type Loader = (p: RiftProvider, lens: LensDevice, params?: Params) => Promise<ApiResult<Loaded | null>>;
const riftLines = (r: Rift): Loaded => ({ lines: [r.title, `Effort ${r.effort} of 3`, `About ${r.xpPreview} XP`] });

const house = async (p: RiftProvider, f: (h: Household) => Loaded | null) => map(await p.getHousehold(), (h) => (h ? f(h) : null));
const conflictLine = (h: Household, c = claimConflict(rotaWeek(h.members, h.chores, h.claims), h.me)) =>
  c ? [`${c.first.name} claimed it first: ${days[c.day]}, ${c.chore}. Pick another day.`] : [];

const map = <T>(r: ApiResult<T>, f: (v: T) => Loaded | null): ApiResult<Loaded | null> =>
  r.ok ? { ok: true, value: f(r.value) } : r;

// Offline, the tutorial Rift plays from the replay recordings on this phone instead of failing.
export async function readTutorialRift(online: RiftProvider, phone: RiftProvider = createReplayProvider()) {
  const first = await online.getRift(tutorialRiftId);
  const offline = !first.ok && first.error.kind === 'offline';
  return map(offline ? await phone.getRift(tutorialRiftId) : first, (r) =>
    ({ lines: [`${r.title}, about ${r.xpPreview} XP`, ...(offline ? [copyFor('Tutorial').offline.body] : [])] }));
}

// What each stub screen reads from the provider; `null` means a designed empty state.
// Screens without a loader are ready at once (their flows land in later issues).
export const loaders: Partial<Record<RouteName, Loader>> = {
  Lens: async (_p, lens) => {
    const [device, scan] = await Promise.all([lens.readDevice(), lens.capture().then((f) => redact(f, lens.detect))]).catch(() => []);
    if (!device || !scan) return { ok: false, error: { kind: 'unavailable' } };
    const { mode, reasons } = gate(device);
    return { ok: true, value: scan.surface ? { lines: [`A ${scan.surface} is in view`,
      scan.redacted.length ? `Hidden on this phone: ${scan.redacted.map((r) => r.kind).join(', ')}` : 'Nothing private in view',
      mode === 'ar' ? 'Lens view' : `Flat view: ${reasons.join(', ')}`] } : null };
  },
  Home: async (p) => map(await p.getQuestBoard(), (b) =>
    b.rifts.length ? { lines: b.rifts.map((r) => `${r.title}, about ${r.xpPreview} XP${r.sample ? ', sample' : ''}`) } : null),
  RiftWindow: async (p, _lens, params) => {
    if (!params?.riftId) return map(await p.getQuestBoard(), (b) => (b.rifts[0] ? riftLines(b.rifts[0]) : null));
    const found = await p.getRift(params.riftId);
    if (found.ok) return { ok: true, value: riftLines(found.value) };
    if (found.error.kind === 'not_found') {
      const sample = sampleRifts.find((r) => r.id === params.riftId);
      if (sample) return { ok: true, value: riftLines(sample) };
    }
    return found;
  },
  Judging: async (p) => map(await p.getVerdict(resultProofId), (v) => ({ lines: [judgingLoading(v)] })),
  Result: async (p) => map(await p.getVerdict(resultProofId), (v) => ({ lines: verdictLines(v) })),
  Tutorial: (p) => readTutorialRift(p),
  Status: async (p) => map(await p.getStatus(), (s) => s.xp === 0 ? null : {
    lines: [`Rank ${s.rank}`, `${s.xp} XP, ${s.xpToNextRank} to the next rank`, ...Object.entries(s.stats).map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)} ${v}`)],
  }),
  Household: (p) => house(p, (h) => h.members.length < 2 ? null : {
    lines: [h.name, h.members.map((m) => (m.id === h.me ? `${m.name} (you)` : m.name)).join(', '), ...conflictLine(h)] }),
  RotaWeek: (p) => house(p, (h) => {
    const week = rotaWeek(h.members, h.chores, h.claims);
    return week.length ? { lines: [...week.map((s) => `${days[s.day]}: ${s.chore}, ${s.member.name}`), ...conflictLine(h)] } : null;
  }),
  Invite: (p) => house(p, (h) => ({ lines: h.invite.expired
    ? ['This invite has expired.', 'Ask for a new link.']
    : [`Invite code ${h.invite.code}`, 'QR code: placeholder, scanning is not built yet', `Expires ${h.invite.expiresAt.slice(0, 10)}`] })),
  SpotCheck: (p) => house(p, (h) => h.spotChecks.length ? { lines: h.spotChecks.map((c) =>
    c.confirmedBy ? `${c.chore} by ${c.by}: already confirmed by ${c.confirmedBy}` : `${c.chore} by ${c.by}: confirm or question`) } : null),
  Friends: async (p) => map(await p.getSocial(), (s) =>
    s.friends.length || s.householdBoard.length ? { lines: [...boardLines(s.friends.length ? s.friendsBoard : s.householdBoard, s.friends.length ? 'friends' : 'household', s.resetsAt), ...s.duels.map(duelLine)] } : null),
  ProfileSetup: async (p) => map(await p.getProfile(), (u) => (u ? { lines: [`@${u.handle}`, u.timezone, u.energyPattern] } : null)),
  Privacy: async (p) => map(await p.getPrivacySummary(), (s) => ({ lines: dataSummaryLines(s) })),
};

export function toState(result: ApiResult<Loaded | null>): ScreenState<Loaded> {
  if (result.ok) return result.value ? { kind: 'ready', data: result.value } : { kind: 'empty' };
  return errorState(result.error);
}

const errorState = (e: ApiError): ScreenState<Loaded> =>
  e.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: e.kind === 'unavailable' || e.kind === 'rate_limited' };

export async function loadScreen(name: RouteName, provider: RiftProvider, lens: LensDevice, params?: Params): Promise<ScreenState<Loaded>> {
  const loader = loaders[name];
  return loader ? toState(await loader(provider, lens, params)) : { kind: 'ready', data: { lines: [] } };
}

const previews: Record<string, ScreenState<Loaded>> = {
  empty: { kind: 'empty' }, loading: { kind: 'loading' }, error: { kind: 'error', retryable: true }, offline: { kind: 'offline' },
};

export const previewState = (kind: string | undefined): ScreenState<Loaded> | undefined => (kind && Object.hasOwn(previews, kind) ? previews[kind] : undefined);
