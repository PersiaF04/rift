import type { ApiError, ApiResult, AppealItem, AuthErrorKind, AuthResult, ClaimResult, DuelActionReceipt, Household, IdempotencyKey, LinkedService, PlayerProfile, ProofSubmission, Rift } from '../../api/types.ts';
import { buildAuditQueue } from '../../audit/sample.ts';
import { firstClaim } from '../../house/rota.ts';
import { moveDuel } from '../../social/duel-moves.ts';
import type { RiftProvider } from '../RiftProvider.ts';
import { recordings as defaults, type Recordings } from './recordings.ts';

// `scenario` lets every designed state be reached with no backend:
// normal, empty board, server error, offline, slow responses (shows loading), rejected proof, or auth errors.
export type ReplayScenario = 'normal' | 'empty' | 'error' | 'offline' | 'slow' | 'rejected' | 'cancelled' | 'account_exists';

type Options = {
  scenario?: ReplayScenario;
  now?: () => Date;
  recordings?: Recordings;
  auditRate?: number;
  sleep?: (ms: number) => Promise<void>;
};

const DAY_MS = 86_400_000;
const failures: Partial<Record<ReplayScenario, ApiError>> = { error: { kind: 'unavailable' }, offline: { kind: 'offline' } };

function applySpotCheck(household: Recordings['household'], proofId: string, decision: 'confirm' | 'question'): ApiResult<Recordings['household']> {
  const item = household.spotChecks.find((c) => c.proofId === proofId);
  if (!item) return { ok: false, error: { kind: 'not_found' } };
  if (item.confirmedBy) return { ok: false, error: { kind: 'invalid', message: `Already confirmed by ${item.confirmedBy}.` } };
  if (item.questionedBy) return { ok: false, error: { kind: 'invalid', message: `Already questioned by ${item.questionedBy}.` } };
  const reviewer = household.members.find((m) => m.id === household.me)?.name ?? 'You';
  const patch = decision === 'confirm' ? { confirmedBy: reviewer } : { questionedBy: reviewer };
  return { ok: true, value: { ...household, spotChecks: household.spotChecks.map((c) => (c.proofId === proofId ? { ...c, ...patch } : c)) } };
}

export function createReplayProvider({ scenario = 'normal', recordings = defaults, auditRate, now = () => new Date(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }: Options = {}): RiftProvider {
  const applied = new Map<IdempotencyKey, ApiResult<unknown>>();
  let sequence = 0;

  async function reply<T>(value: () => T): Promise<ApiResult<T>> {
    await sleep(scenario === 'slow' ? 1500 : 150);
    const error = failures[scenario];
    return error ? { ok: false, error } : { ok: true, value: value() };
  }

  // Same key, same result: a retried action replays the first answer instead of applying twice.
  async function once<T>(key: IdempotencyKey, value: () => T): Promise<ApiResult<T>> {
    const seen = applied.get(key);
    if (seen) return seen as ApiResult<T>;
    const result = await reply(value);
    if (result.ok) applied.set(key, result);
    return result;
  }

  let household = recordings.household;
  let houseMade = scenario !== 'empty'; // the empty scenario starts with no house until createHousehold
  const services = (recordings.linkedServices ?? []).map((s) => ({ ...s }));
  let trial = recordings.trial;
  let profile: PlayerProfile | null = scenario === 'empty' ? null : recordings.profile;
  let social = recordings.social;
  const challenged = new Set<string>(); // duels this player sent: only the challenger may cancel
  let keeperSettings = recordings.keeperSettings;
  let notificationSettings = recordings.notificationSettings;
  const rifts = scenario === 'empty' ? [] : [...recordings.board.rifts];
  let account = recordings.account;
  const authApplied = new Map<IdempotencyKey, AuthResult>();
  const authFailures: Partial<Record<ReplayScenario, AuthErrorKind>> = {
    offline: 'network', error: 'unavailable', cancelled: 'cancelled', account_exists: 'account_exists',
  };
  const appeals = new Map<string, string>(); // proof id → its open appeal
  const raisedAppeals: AppealItem[] = [];
  const submitted = new Map<string, ProofSubmission>();
  const findRift = (riftId: string) => rifts.find((r) => r.id === riftId) ?? recordings.board.rifts.find((r) => r.id === riftId);
  const updateService = async (id: string, key: IdempotencyKey, patch: (s: LinkedService) => LinkedService): Promise<ApiResult<LinkedService>> => {
    const res = await once(key, () => {
      const i = services.findIndex((s) => s.id === id);
      return i < 0 ? null : (services[i] = patch(services[i]));
    });
    return res.ok && !res.value ? { ok: false, error: { kind: 'not_found' } } : (res as ApiResult<LinkedService>);
  };

  const ownerOf = (h: Household, day: number) => firstClaim(h.claims.filter((c) => c.day === day))?.memberId ?? h.members[day % h.members.length]?.id;
  async function withHouse<T>(key: IdempotencyKey, run: (h: Household) => ApiResult<T>): Promise<ApiResult<T>> {
    const seen = applied.get(key);
    if (seen) return seen as ApiResult<T>;
    const base = await reply(() => (houseMade ? household : null));
    if (!base.ok || !base.value) return base.ok ? { ok: false, error: { kind: 'not_found' } } : base;
    const res = run(base.value);
    if (res.ok) applied.set(key, res);
    return res;
  }

  return {
    getQuestBoard: () => reply(() => ({ ...recordings.board, rifts: [...rifts] })),
    addQuest: (quest, key) => once(key, () => {
      const created: Rift = { id: `rift-custom-${++sequence}`, ...quest, xpPreview: quest.effort * 20 + 20, sample: false };
      rifts.push(created);
      return created;
    }),
    async getRift(riftId) {
      const found = await reply(() => findRift(riftId));
      return found.ok && !found.value ? { ok: false, error: { kind: 'not_found' } } : (found as ApiResult<Rift>);
    },
    acceptRift: (riftId, key) => once(key, () => ({ riftId, startedAt: new Date().toISOString() })),
    getProofNonce: (riftId) => reply(() => ({ value: `replay-${riftId}-${++sequence}`, expiresAt: new Date(Date.now() + 300_000).toISOString() })),
    submitProof: (proof, key) => once(key, () => {
      const proofId = `proof-${++sequence}`;
      submitted.set(proofId, proof);
      return { proofId, status: 'pending_verification' as const };
    }),
    getVerdict: (proofId) => reply(() => {
      if (scenario === 'rejected') return { proofId, ...recordings.rejection, appealId: appeals.get(proofId) };
      const proof = submitted.get(proofId);
      // Housemate and linked-service proofs wait on someone else; recall is graded on submit like camera.
      if (proof && (proof.kind === 'housemate' || proof.kind === 'linked_service')) return { proofId, status: 'pending_verification' as const };
      return { proofId, ...recordings.verdict };
    }),
    appeal: (proofId, key) => once(key, () => {
      const existing = appeals.get(proofId);
      if (existing) return { appealId: existing, proofId };
      const appealId = `appeal-${++sequence}`;
      appeals.set(proofId, appealId);
      const riftTitle = recordings.board.rifts[0]?.title ?? 'Proof';
      raisedAppeals.unshift({ appealId, proofId, riftTitle, status: 'open', updatedAt: new Date().toISOString() });
      return { appealId, proofId };
    }),
    getAppeals: () => reply(() => (scenario === 'empty' ? [] : [...raisedAppeals, ...recordings.appeals])),
    getStatus: () => reply(() => ({ ...recordings.status, trialEligible: trial.status === 'eligible', openTrial: trial.status === 'open' })),
    getRankTrial: () => reply(() => (scenario === 'empty' ? null : trial)),
    startRankTrial: (key) => once(key, () => (trial = { ...trial, status: 'open', expiresAt: trial.expiresAt ?? new Date(now().getTime() + 7 * DAY_MS).toISOString() })),
    auditQueue: () => reply(() => buildAuditQueue(recordings.redactions, auditRate)),
    getHousehold: () => reply(() => (houseMade ? household : null)),
    createHousehold: (input, key) => once(key, () => {
      houseMade = true;
      const members = input.members.map((name, i) => ({ id: `m${i}`, name }));
      return (household = { name: input.name, me: 'm0', members, chores: input.chores.map((c) => c.name), claims: [], swaps: [],
        invite: { code: 'RIFT-NEW1', expiresAt: new Date(now().getTime() + 7 * DAY_MS).toISOString(), expired: false }, spotChecks: [], chatOptIn: false, chatLink: null });
    }),
    setChatOptIn: (on, key) => once(key, () => (household = { ...household, chatOptIn: on })),
    async saveHouseholdRota(name, members, chores, key) {
      if (!name.trim() || members.length < 2 || chores.length === 0)
        return { ok: false, error: { kind: 'invalid', message: 'Add a house name, at least 2 housemates, and 1 chore.' } };
      return once(key, () => {
        houseMade = true;
        return (household = { ...household, name: name.trim(), me: members[0].id, members: [...members], chores: [...chores], claims: [] });
      });
    },
    claimSlot: (day, key) => withHouse<ClaimResult>(key, (h) => {
      const me = h.members.find((m) => m.id === h.me);
      if (!Number.isInteger(day) || day < 0 || day > 6 || !me) return { ok: false, error: { kind: 'invalid', message: 'Invalid claim' } };
      const existing = firstClaim(h.claims.filter((c) => c.day === day));
      if (existing && existing.memberId !== me.id) return { ok: true, value: { status: 'conflict', first: existing, household: h } };
      if (!h.claims.some((c) => c.day === day && c.memberId === me.id))
        household = { ...h, claims: [...h.claims, { day, memberId: me.id, name: me.name, at: new Date().toISOString() }] };
      return { ok: true, value: { status: 'claimed', household } };
    }),
    requestSwap: (day, withMemberId, key) => withHouse(key, (h) => {
      const peer = h.members.find((m) => m.id === withMemberId);
      if (!Number.isInteger(day) || day < 0 || day > 6 || !peer || peer.id === h.me || ownerOf(h, day) !== h.me) return { ok: false, error: { kind: 'invalid', message: 'Invalid swap' } };
      const swaps = h.swaps ?? [];
      if (!swaps.some((s) => s.status === 'pending' && s.day === day && s.fromMemberId === h.me && s.toMemberId === peer.id))
        household = { ...h, swaps: [...swaps, { id: `swap-${++sequence}`, day, fromMemberId: h.me, toMemberId: peer.id, status: 'pending' }] };
      return { ok: true, value: household };
    }),
    respondSwap: (swapId, accept, key) => withHouse(key, (h) => {
      const swaps = h.swaps ?? [], req = swaps.find((s) => s.id === swapId && s.status === 'pending' && s.toMemberId === h.me);
      const to = req && h.members.find((m) => m.id === req.toMemberId);
      if (!req || !to || (accept && ownerOf(h, req.day) !== req.fromMemberId)) return { ok: false, error: { kind: 'invalid', message: 'Invalid swap response' } };
      household = { ...h, swaps: swaps.map((s) => (s.id === req.id ? { ...s, status: accept ? 'accepted' as const : 'declined' as const } : s)),
        claims: accept ? [...h.claims.filter((c) => c.day !== req.day), { day: req.day, memberId: to.id, name: to.name, at: new Date().toISOString() }] : h.claims };
      return { ok: true, value: household };
    }),
    getLinkedServices: () => reply(() => (scenario === 'empty' ? [] : services.map((s) => ({ ...s })))),
    connectService: (id, key) => updateService(id, key, (s) => ({ ...s, status: 'connected', handle: s.handle ?? 'persia', note: undefined })),
    disconnectService: (id, key) => updateService(id, key, (s) => ({ id: s.id, name: s.name, status: 'disconnected' })),
    async joinHousehold(code, key) {
      const seen = applied.get(key);
      if (seen) return seen as ApiResult<typeof household>;
      if (failures[scenario]) return { ok: false, error: failures[scenario]! };
      const clean = code.trim().toUpperCase();
      if (!clean || household.invite.expired || clean !== household.invite.code.toUpperCase())
        return { ok: false, error: { kind: 'invalid', message: household.invite.expired ? 'This invite has expired.' : 'Check the invite code.' } };
      return once(key, () => (household = { ...household }));
    },
    rotateInvite: (key) => once(key, () => (household = {
      ...household,
      invite: { code: `RIFT-${4822 + ++sequence}`, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(), expired: false },
    })),
    linkHouseChat: (input, key) => once(key, () => {
      const chatId = input.chatId.trim();
      const same = household.chatLink?.channel === input.channel && household.chatLink?.chatId === chatId;
      return (household = { ...household, chatOptIn: same ? household.chatOptIn : false, chatLink: { channel: input.channel, chatId, isTestChat: input.isTestChat ?? true } });
    }),
    unlinkHouseChat: (key) => once(key, () => (household = { ...household, chatOptIn: false, chatLink: null })),
    async reviewSpotCheck(proofId, decision, key) {
      const seen = applied.get(key);
      if (seen) return seen as ApiResult<typeof household>;
      await sleep(scenario === 'slow' ? 1500 : 150);
      const err = failures[scenario];
      if (err) return { ok: false, error: err };
      const again = applied.get(key);
      if (again) return again as ApiResult<typeof household>;
      const result = applySpotCheck(household, proofId, decision);
      if (result.ok) { household = result.value; applied.set(key, result); }
      return result;
    },
    getLedger: () => reply(() => (scenario === 'empty' ? null : recordings.ledger)),
    shareLedger: (ledgerId, key) => once(key, () => {
      const shareId = `share-${++sequence}`;
      return { shareId, url: `https://rift.app/ledger/${ledgerId}/${shareId}`, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString() };
    }),
    getPaywallOffer: () => reply(() => recordings.paywall),
    getEchoes: () => reply(() => (scenario === 'empty' ? [] : recordings.echoes)),
    getProfile: () => reply(() => profile),
    saveProfile: (input, key) => once(key, () => (profile = { rank: profile?.rank ?? recordings.profile.rank, ...input })),
    submitProblemReport: (report, key) => once(key, () => ({ reportId: `report-${++sequence}`, hasScreenshot: Boolean(report.screenshotRef) })),
    getSocial: () => reply(() => (scenario === 'empty' ? { ...social, friends: [], householdBoard: [], friendsBoard: [], duels: [] } : social)),
    async challengeDuel(opponentId, key) {
      const friend = social.friends.find((f) => f.id === opponentId);
      if (!friend) return reply(() => null).then((r) => (r.ok ? { ok: false as const, error: { kind: 'not_found' as const } } : r));
      return once(key, () => {
        const open = social.duels.find((d) => d.opponentId === opponentId && (d.status === 'pending' || d.status === 'active'));
        if (open) return open;
        const duel = { duelId: `duel-${++sequence}`, opponentId, opponentName: friend.name, status: 'pending' as const, myXp: 0, opponentXp: 0, endsAt: social.resetsAt };
        challenged.add(duel.duelId);
        return (social = { ...social, duels: [...social.duels, duel] }), duel;
      });
    },
    async respondDuel(duelId, action, key) {
      const seen = applied.get(key);
      if (seen) return seen as ApiResult<DuelActionReceipt>;
      const wire = await reply(() => null);
      if (!wire.ok) return wire;
      // Decided after the delay on the board as it is now, so concurrent moves never undo each other.
      const again = applied.get(key);
      if (again) return again as ApiResult<DuelActionReceipt>;
      const duel = social.duels.find((d) => d.duelId === duelId);
      const move = duel && moveDuel(social.duels, duel, action, challenged.has(duelId));
      if (!move) return { ok: false, error: { kind: 'not_found' } };
      if (!move.ok) return { ok: false, error: { kind: 'invalid', message: `This duel can't ${action} now.`, code: move.reason } };
      social = { ...social, duels: move.duels };
      const result = { ok: true as const, value: move.receipt };
      applied.set(key, result);
      return result;
    },
    getKeeperSettings: () => reply(() => keeperSettings),
    saveKeeperSettings: (next, key) => once(key, () => (keeperSettings = { ...next, updatedAt: new Date().toISOString() })),
    getInbox: () => reply(() => (scenario === 'empty' ? [] : recordings.inbox)),
    getNotificationSettings: () => reply(() => notificationSettings),
    saveNotificationSettings: (settings, key) => once(key, () => (notificationSettings = settings)),
    getAccount: () => reply(() => account),
    async authenticate(req, key) {
      const seen = authApplied.get(key);
      if (seen) return seen;
      await sleep(scenario === 'slow' ? 1500 : 150);
      const failure = authFailures[scenario];
      if (failure) return { ok: false, error: { kind: failure, provider: req.provider } };
      const claimedFrom = req.mode === 'claim' && account.anonymous ? (req.anonymousPlayerId ?? account.playerId) : undefined;
      account = {
        playerId: req.mode === 'claim' ? account.playerId : 'player-replay',
        anonymous: false,
        provider: req.provider,
        ...(claimedFrom ? { claimedFromAnonymousId: claimedFrom } : {}),
      };
      const result: AuthResult = { ok: true, value: account };
      authApplied.set(key, result);
      return result;
    },
    getPrivacySummary: () => reply(() => ({
      profile: profile ? `@${profile.handle}, Rank ${profile.rank}` : 'none',
      redactedProofCount: recordings.redactions.filter((r) => r.redactionVerdict === 'passed').length,
      householdName: scenario === 'empty' ? undefined : household.name,
      auditRowCount: buildAuditQueue(recordings.redactions, auditRate).rows.length,
    })),
    exportData: (key) => once(key, () => ({ exportId: `export-${++sequence}`, expiresAt: new Date(now().getTime() + 7 * DAY_MS).toISOString(), formats: ['json', 'images'] as const })),
    deleteAccount: (key) => once(key, () => {
      const at = now().getTime();
      return { scheduledAt: new Date(at).toISOString(), hardDeleteBy: new Date(at + 30 * DAY_MS).toISOString() };
    }),
  };
}
