import type { ApiError, ApiResult, Household, Rift, Surface } from '../api/types.ts';
import { tutorialRiftId } from '../flow/onboardingSteps.ts';
import { claimConflict, rotaWeek } from '../house/rota.ts';
import { formatDate, formatPercent, formatWeekday, t } from '../i18n/index.ts';
import { boardRifts, proofLabel, selectRift } from '../lens/cameraPermission.ts';
import type { Params } from '../navigation/linking.ts';
import { copyFor, type RouteName } from '../navigation/routes.ts';
import { paywallLines } from '../paywall/paywall.ts';
import { createReplayProvider } from '../providers/replay/ReplayProvider.ts';
import { gate } from '../lens/gates.ts';
import { dataSummaryLines } from '../privacy/data.ts';
import { redact, type LensDevice } from '../lens/redact.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';
import { riftLine, sampleRifts } from '../quests/board.ts';
import { loadBoardWithCache, readCachedRift, type BoardStorage } from '../quests/boardCache.ts';
import { inboxLines } from '../result/inbox.ts';
import { judgingLoading, resultProofId, verdictLines } from '../result/verdict.ts';
import { serviceLine } from '../services/linked.ts';
import { boardLines, duelLine } from '../social/social.ts';
import type { ScreenState } from '../states/screenState.ts';

export type HomeRiftItem = { id: string; title: string; xpLabel: string; sample: boolean; isTop: boolean };
export type HouseholdSummary = { name: string; memberCount: number; roster: string; conflict?: string };
export type Loaded = { lines: string[]; surface?: Surface; rifts?: Rift[]; riftId?: string; home?: HomeRiftItem[]; household?: HouseholdSummary; cached?: boolean; savedAt?: string };
type Loader = (p: RiftProvider, lens: LensDevice, params?: Params, storage?: BoardStorage) => Promise<ApiResult<Loaded | null>>;

const house = async (p: RiftProvider, f: (h: Household) => Loaded | null) => map(await p.getHousehold(), (h) => (h ? f(h) : null));
const conflictLine = (h: Household, c = claimConflict(rotaWeek(h.members, h.chores, h.claims), h.me)) =>
  c ? [t('load.conflict', { name: c.first.name, day: formatWeekday(c.day), chore: c.chore })] : [];

const map = <T>(r: ApiResult<T>, f: (v: T) => Loaded | null): ApiResult<Loaded | null> =>
  r.ok ? { ok: true, value: f(r.value) } : r;

const riftWindow = (r: Rift): Loaded => ({
  riftId: r.id,
  surface: r.surface,
  lines: [r.title, t('load.effort', { effort: r.effort, max: 3 }), t('load.aboutXp', { xp: r.xpPreview }), ...(r.proofKind !== 'camera' ? [proofLabel(r.proofKind)] : [])],
});

async function loadRiftById(p: RiftProvider, riftId: string, storage?: BoardStorage): Promise<ApiResult<Loaded | null>> {
  const sample = sampleRifts.find((r) => r.id === riftId);
  if (sample) return { ok: true, value: riftWindow(sample) };
  const res = await p.getRift(riftId);
  const cached = !res.ok && res.error.kind === 'offline' && storage ? await readCachedRift(storage, riftId) : null;
  return cached ? { ok: true, value: riftWindow(cached) } : map(res, riftWindow);
}

// Offline, the tutorial Rift plays from the replay recordings on this phone instead of failing.
export async function readTutorialRift(online: RiftProvider, phone: RiftProvider = createReplayProvider()) {
  const first = await online.getRift(tutorialRiftId);
  const offline = !first.ok && first.error.kind === 'offline';
  return map(offline ? await phone.getRift(tutorialRiftId) : first, (r) =>
    ({ lines: [t('load.riftPreview', { title: r.title, xp: r.xpPreview }), ...(offline ? [copyFor('Tutorial').offline.body] : [])] }));
}

export function formatSceneLine(surface: Surface, confidence?: number): string {
  return confidence !== undefined && confidence >= 0 && confidence <= 1
    ? t('load.lensSurfaceConfidence', { surface, confidence: formatPercent(confidence) })
    : t('load.lensSurface', { surface });
}

// What each stub screen reads from the provider; `null` means a designed empty state.
// Screens without a loader are ready at once (their flows land in later issues).
export const loaders: Partial<Record<RouteName, Loader>> = {
  Lens: async (_p, lens) => {
    const [device, scan] = await Promise.all([lens.readDevice(), lens.capture().then((f) => redact(f, lens.detect))]).catch(() => []);
    if (!device || !scan) return { ok: false, error: { kind: 'unavailable' } };
    const { mode, reasons } = gate(device);
    return { ok: true, value: scan.surface ? { lines: [formatSceneLine(scan.surface, scan.confidence),
      scan.redacted.length ? t('load.lensRedacted', { kinds: scan.redacted.map((r) => r.kind).join(', ') }) : t('load.lensClean'),
      mode === 'ar' ? t('load.lensAr') : t('load.lensFlat', { reasons: reasons.join(', ') })] } : null };
  },
  Home: async (p, _l, params, storage) => {
    const res = await loadBoardWithCache(p, storage);
    if (!res.ok) return res;
    const list = boardRifts(res.value.board.rifts, params?.noCamera);
    if (!list.length) return res.value.cached ? { ok: false, error: { kind: 'offline' } } : { ok: true, value: null };
    return { ok: true, value: {
      riftId: list[0].id, lines: list.map(riftLine), rifts: list,
      home: list.map((r, i) => ({ id: r.id, title: r.title, xpLabel: t('load.aboutXp', { xp: r.xpPreview }), sample: r.sample, isTop: i === 0 })),
      ...(res.value.cached ? { cached: true, savedAt: res.value.savedAt } : {}),
    } };
  },
  RiftWindow: async (p, _lens, params, storage) => {
    if (params?.riftId) return loadRiftById(p, params.riftId, storage);
    return map(await loadBoardWithCache(p, storage), ({ board }) => {
      const r = selectRift(board.rifts, params);
      return r ? riftWindow(r) : null;
    });
  },
  Judging: async (p, _l, params) => map(await p.getVerdict(params?.proofId ?? resultProofId), (v) => ({ lines: [judgingLoading(v)] })),
  Result: async (p, _l, params) => map(await p.getVerdict(params?.proofId ?? resultProofId), (v) => ({ lines: verdictLines(v) })),
  Tutorial: (p) => readTutorialRift(p),
  Status: async (p) => map(await p.getStatus(), (s) => s.xp === 0 ? null : {
    lines: [t('load.rank', { rank: s.rank }), t('load.xpProgress', { xp: s.xp, remaining: s.xpToNextRank }),
      ...Object.entries(s.stats).map(([k, v]) => t('load.stat', { name: `${k[0].toUpperCase()}${k.slice(1)}`, value: v }))],
  }),
  Household: (p) => house(p, (h) => {
    if (h.members.length < 2) return null;
    const roster = h.members.map((m) => (m.id === h.me ? t('load.memberYou', { name: m.name }) : m.name)).join(', ');
    const conflict = conflictLine(h)[0];
    return {
      lines: [h.name, roster, ...(conflict ? [conflict] : [])],
      household: { name: h.name, memberCount: h.members.length, roster, conflict },
    };
  }),
  RotaWeek: (p) => house(p, (h) => {
    const week = rotaWeek(h.members, h.chores, h.claims);
    return week.length ? { lines: [...week.map((s) => t('load.rotaSlot', { day: formatWeekday(s.day), chore: s.chore, member: s.member.name })), ...conflictLine(h)] } : null;
  }),
  Invite: (p) => house(p, (h) => ({ lines: h.invite.expired
    ? [t('load.inviteExpired'), t('load.inviteAskNew')]
    : [t('load.inviteCode', { code: h.invite.code }), t('load.inviteQr'), t('load.inviteExpires', { date: formatDate(h.invite.expiresAt) })] })),
  SpotCheck: (p) => house(p, (h) => h.spotChecks.length ? { lines: h.spotChecks.map((c) =>
    c.confirmedBy ? t('load.spotConfirmed', { chore: c.chore, by: c.by, confirmedBy: c.confirmedBy }) : t('load.spotPending', { chore: c.chore, by: c.by })) } : null),
  EchoGallery: async (p) => map(await p.getEchoes(), (list) =>
    list.length ? { lines: list.map((e) => (e.earnedAt ? `${e.name}: ${e.moments.length} moments` : `Locked: ${e.hint}`)) } : null),
  Friends: async (p) => map(await p.getSocial(), (s) =>
    s.friends.length || s.householdBoard.length ? { lines: [...boardLines(s.friends.length ? s.friendsBoard : s.householdBoard, s.friends.length ? 'friends' : 'household', s.resetsAt), ...s.duels.map(duelLine)] } : null),
  ProfileSetup: async (p) => map(await p.getProfile(), (u) => (u ? { lines: [`@${u.handle}`, u.timezone, u.energyPattern] } : null)),
  Privacy: async (p) => map(await p.getPrivacySummary(), (s) => ({ lines: dataSummaryLines(s) })),
  LinkedServices: async (p) => map(await p.getLinkedServices(), (list) => (list.length ? { lines: list.map(serviceLine) } : null)),
  Ledger: async (_p, _l, params) => ({ ok: true, value: params?.ledgerId ? { lines: [`Ledger ${params.ledgerId}`, 'Your week drawn panel by panel.'] } : null }),
  Inbox: async (p) => {
    const [inbox, appeals] = await Promise.all([p.getInbox(), p.getAppeals()]);
    if (!inbox.ok) return inbox;
    if (!appeals.ok) return appeals;
    const lines = [...inbox.value.map((n) => `${n.title}: ${n.body}`), ...inboxLines(appeals.value)];
    return { ok: true, value: lines.length ? { lines } : null };
  },
  NotificationSettings: async (p) => map(await p.getNotificationSettings(), (s) => ({
    lines: [s.quietHours.enabled ? `Quiet hours ${s.quietHours.startHour}:00–${s.quietHours.endHour}:00` : 'Quiet hours off', `Weekly cap ${s.weeklyCap}`],
  })),
  Paywall: async (p) => map(await p.getPaywallOffer(), (offer) => ({ lines: paywallLines(offer) })),
};

export function toState<T>(result: ApiResult<T | null>): ScreenState<T> {
  if (result.ok) return result.value ? { kind: 'ready', data: result.value } : { kind: 'empty' };
  return errorState(result.error);
}

const errorState = (e: ApiError): ScreenState<never> =>
  e.kind === 'offline' ? { kind: 'offline' } : { kind: 'error', retryable: e.kind === 'unavailable' || e.kind === 'rate_limited' };

export async function loadScreen(name: RouteName, provider: RiftProvider, lens: LensDevice, paramsOrRiftId?: Params | string, storage?: BoardStorage): Promise<ScreenState<Loaded>> {
  const loader = loaders[name];
  const params: Params = typeof paramsOrRiftId === 'string' ? { riftId: paramsOrRiftId } : paramsOrRiftId;
  return loader ? toState(await loader(provider, lens, params, storage)) : { kind: 'ready', data: { lines: [] } };
}

const previews: Record<string, ScreenState<never>> = {
  empty: { kind: 'empty' }, loading: { kind: 'loading' }, error: { kind: 'error', retryable: true }, offline: { kind: 'offline' },
};

export const previewState = <T = Loaded>(kind: string | undefined): ScreenState<T> | undefined => (kind && Object.hasOwn(previews, kind) ? previews[kind] : undefined);
