// Client view of the RIFT API, named after the PRD (epics E2–E4, screens S1–S11).
// Shared wire primitives and schemas live in `@rift/contracts` (see `./contracts.ts`).

import type { Rank } from '@rift/contracts';

export type { Rank };
export type Stat = 'discipline' | 'focus' | 'order' | 'knowledge' | 'vitality';
export type Surface = 'desk' | 'sink' | 'floor' | 'bed' | 'shelf';
export type ProofKind = 'camera' | 'linked_service' | 'housemate' | 'recall';
export type EnergyPattern = 'morning' | 'afternoon' | 'evening' | 'night';
export type PlayerProfile = { handle: string; rank: Rank; timezone: string; energyPattern: EnergyPattern };
export type ProfileInput = Omit<PlayerProfile, 'rank'>;
export type Energy = 'low' | 'medium' | 'high'; // same levels as packages/rules
export type Cadence = 'daily' | 'weekly';
export type QuestKind = 'chore' | 'coding' | 'reading';

export type IdempotencyKey = string & { readonly __brand: 'IdempotencyKey' };

export type Rift = {
  id: string;
  title: string;
  surface?: Surface;
  kind?: QuestKind;
  cadence?: Cadence; // the server doesn't send it yet; missing means daily
  effort: 1 | 2 | 3;
  xpPreview: number; // the server decides the award; this is only a preview
  proofKind: ProofKind;
  sample: boolean;
};

export type NewQuest = { title: string; kind: QuestKind; effort: 1 | 2 | 3; cadence: Cadence; proofKind: ProofKind };

export type QuestBoard = { rifts: Rift[]; asOf: string };

export type ActiveRift = { riftId: string; startedAt: string };

export type ProofSubmission = {
  riftId: string;
  kind: ProofKind;
  beforeRef?: string; // redacted on the phone; nothing uploads if redaction failed
  afterRef?: string;
  recallAnswers?: readonly string[];
  nonce?: string; attestation?: Attestation; // the server nonce and device attestation the capture is bound to
  redaction?: RedactionReceipt; // camera only: intake refuses a camera proof without one
};

/** The phone's statement that on-device redaction passed on the submitted frames. */
export type RedactionReceipt = { verdict: 'passed'; regionCount: number };

export type ProofNonce = { value: string; expiresAt: string };
export type Attestation = { kind: 'placeholder' | 'app_attest' | 'play_integrity'; nonce: string; token: string | null };

export type ProofReceipt = { proofId: string; status: 'pending_verification' };

export type Verdict =
  | { proofId: string; status: 'pending_verification'; estimateSeconds?: number }
  | { proofId: string; status: 'approved'; xpAwarded: number; rankUp?: Rank }
  | { proofId: string; status: 'rejected'; reason: string; appealable: true; appealId?: string }; // appealId: an appeal is already open

export type StatusHistoryItem = { id: string; title: string; detail: string; at: string };
export type TrialTask = { id: string; taskType: 'chore' | 'coding' | 'reading' | 'study' | 'workout'; effort: 1 | 2 | 3; status: 'pending' | 'approved' };
export type RankTrial = { id: string; fromRank: Rank; targetRank: Exclude<Rank, 'E'>; status: 'eligible' | 'open' | 'passed' | 'expired'; expiresAt?: string; tasks: TrialTask[] };

export type PlayerStatus = {
  rank: Rank;
  xp: number;
  xpToNextRank: number;
  stats: Record<Stat, number>;
  trialEligible: boolean;
  openTrial?: boolean;
  history?: StatusHistoryItem[];
};

export type Member = { id: string; name: string };
export type Claim = { day: number; memberId: string; name: string; at: string };
export type SpotCheck = { proofId: string; chore: string; by: string; confirmedBy?: string; questionedBy?: string };
export type SwapRequest = { id: string; day: number; fromMemberId: string; toMemberId: string; status: 'pending' | 'accepted' | 'declined' };

export type HouseChatChannel = 'telegram' | 'whatsapp';
export type HouseChatLinkInfo = { channel: HouseChatChannel; chatId: string; isTestChat: boolean };
export type HouseChatLinkInput = { channel: HouseChatChannel; chatId: string; isTestChat?: boolean };

// `null` from getHousehold means no house yet. `chatOptIn`: the Keeper posts to the house chat (E6.R6).
export type Household = { name: string; me: string; members: Member[]; chores: string[]; claims: Claim[];
  swaps?: SwapRequest[]; invite: { code: string; expiresAt: string; expired: boolean }; spotChecks: SpotCheck[]; chatOptIn: boolean;
  chatLink?: HouseChatLinkInfo | null };
// What the house lead sends to set a house up; the server builds the rota and invite.
export type HouseholdDraft = { name: string; members: string[]; chores: { name: string; effort: 1 | 2 | 3 }[] };
export type ClaimResult = { status: 'claimed'; household: Household } | { status: 'conflict'; first: Claim; household: Household };

export type AppealReceipt = { appealId: string; proofId: string };
export type AppealStatus = 'open' | 'upheld' | 'overturned';
export type AppealItem = {
  appealId: string; proofId: string; riftTitle: string;
  status: AppealStatus; reason?: string; xpAwarded?: number; updatedAt: string;
};

export type LinkedServiceStatus = 'disconnected' | 'connecting' | 'connected' | 'auth_failed' | 'revoked';
export type LinkedService = { id: string; name: string; status: LinkedServiceStatus; handle?: string; note?: string };

export type ProblemReportSubmission = { description: string; screen?: string; screenshotRef?: string }; // redacted on the phone; never unredacted
export type ProblemReportReceipt = { reportId: string; hasScreenshot: boolean };
export type KeeperTone = 'strict' | 'encouraging';
export type QuietHours = { enabled: boolean; startHour: number; endHour: number };
export type KeeperSettings = { tone: KeeperTone; quietHours: QuietHours; updatedAt: string };
export type KeeperSettingsInput = Omit<KeeperSettings, 'updatedAt'>;
export type LedgerPanel = { id: string; kind: 'rift_clear' | 'rank_up' | 'house_win'; title: string; narration: string; impact?: string; redactedRef?: string };
export type Ledger = { id: string; weekOf: string; status: 'ready' | 'pending'; panels: LedgerPanel[] };
export type LedgerShare = { shareId: string; url: string; expiresAt: string };
export type PaywallOffer = { planName: string; priceDisplay: string; period: 'month' | 'year'; trialDays: number;
  freeFeatures: readonly string[]; paidFeatures: readonly string[] };
export type EchoMoment = { id: string; title: string; at: string };
export type Echo = { id: string; name: string; hint: string; earnedAt?: string; moments: EchoMoment[] };
export type BoardScope = 'household' | 'friends';
export type Friend = { id: string; handle: string; name: string; rank: Rank; weeklyXp: number };
export type BoardEntry = { id: string; name: string; rank: Rank; xp: number; me?: boolean };
export type Duel = { duelId: string; opponentId: string; opponentName: string; status: 'pending' | 'active' | 'won' | 'lost' | 'draw'; myXp: number; opponentXp: number; endsAt: string };
// A participant's move on a duel (`POST /v1/duels/:id/:action`); expiry is the server's sweep, never a client call.
export type DuelAction = 'accept' | 'decline' | 'cancel' | 'forfeit';
// The server's §5 lifecycle state after the move (services/api social `DuelStatus`), not the board's `Duel.status`.
export type DuelActionReceipt = { duelId: string; status: 'pending' | 'active' | 'declined' | 'cancelled' | 'expired' | 'settled' | 'forfeited' };
export type SocialBoard = { inviteHandle: string; friends: Friend[]; householdBoard: BoardEntry[]; friendsBoard: BoardEntry[]; duels: Duel[]; resetsAt: string };
// E11.R1–R4: push mirror inbox, 8 notification kinds, quiet hours, per-kind toggles and weekly cap.
export type NotificationKind =
  | 'rota_turn' | 'rift_waiting' | 'proof_judged' | 'appeal_outcome' | 'rank_up' | 'ledger_ready' | 'duel_result' | 'spot_check';

export type NotificationTarget =
  | { kind: 'rota_turn'; householdId: string; day?: number }
  | { kind: 'rift_waiting'; riftId: string }
  | { kind: 'proof_judged'; proofId: string }
  | { kind: 'appeal_outcome'; proofId: string; appealId: string }
  | { kind: 'rank_up'; rank: Rank }
  | { kind: 'ledger_ready'; ledgerId: string }
  | { kind: 'duel_result'; duelId: string }
  | { kind: 'spot_check'; householdId: string; proofId: string };

export type InboxItem = {
  id: string; kind: NotificationKind; title: string; body: string;
  createdAt: string; read: boolean; target: NotificationTarget;
};

export type NotificationSettings = {
  quietHours: QuietHours; kinds: Record<NotificationKind, boolean>; weeklyCap: number; smartSend: boolean;
};
export type AuthProvider = 'passkey' | 'apple' | 'google';
export type AuthMode = 'sign_in' | 'claim';
export type AccountSession = {
  playerId: string;
  anonymous: boolean;
  provider?: AuthProvider;
  claimedFromAnonymousId?: string;
};
export type AuthRequest = { mode: AuthMode; provider: AuthProvider; anonymousPlayerId?: string };
export type AuthErrorKind = 'cancelled' | 'network' | 'account_exists' | 'unavailable';
export type AuthError = { kind: AuthErrorKind; provider?: AuthProvider };
export type AuthResult = { ok: true; value: AccountSession } | { ok: false; error: AuthError };
export type ApiError =
  | { kind: 'offline' }
  | { kind: 'unavailable' }
  | { kind: 'rate_limited'; retryAfterSeconds: number }
  | { kind: 'not_found' }
  | { kind: 'invalid'; message: string; code?: string };

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: ApiError };
