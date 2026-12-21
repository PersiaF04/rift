// Client view of the RIFT API, named after the PRD (epics E2–E4, screens S1–S11).
// `packages/contracts` (Claude's lane) is the source of truth once it lands on main;
// this file then becomes re-exports from it, and the app keeps importing from here.

export type Rank = 'E' | 'D' | 'C' | 'B' | 'A' | 'S';
export type Stat = 'discipline' | 'focus' | 'order' | 'knowledge' | 'vitality';
export type Surface = 'desk' | 'sink' | 'floor' | 'bed' | 'shelf';
export type ProofKind = 'camera' | 'linked_service' | 'housemate' | 'recall';
export type EnergyPattern = 'morning' | 'afternoon' | 'evening' | 'night';
export type PlayerProfile = { handle: string; rank: Rank; timezone: string; energyPattern: EnergyPattern };
export type ProfileInput = Omit<PlayerProfile, 'rank'>;

export type IdempotencyKey = string & { readonly __brand: 'IdempotencyKey' };

export type Rift = {
  id: string;
  title: string;
  surface?: Surface;
  effort: 1 | 2 | 3;
  xpPreview: number; // the server decides the award; this is only a preview
  proofKind: ProofKind;
  sample: boolean;
};

export type QuestBoard = { rifts: Rift[]; asOf: string };

export type ActiveRift = { riftId: string; startedAt: string };

export type ProofSubmission = {
  riftId: string;
  kind: ProofKind;
  beforeRef?: string; // redacted on the phone; nothing uploads if redaction failed
  afterRef?: string;
  nonce?: string; attestation?: Attestation; // the server nonce and device attestation the capture is bound to
};

export type ProofNonce = { value: string; expiresAt: string };
export type Attestation = { kind: 'placeholder' | 'app_attest' | 'play_integrity'; nonce: string; token: string | null };

export type ProofReceipt = { proofId: string; status: 'pending_verification' };

export type Verdict =
  | { proofId: string; status: 'pending_verification'; estimateSeconds?: number }
  | { proofId: string; status: 'approved'; xpAwarded: number; rankUp?: Rank }
  | { proofId: string; status: 'rejected'; reason: string; appealable: true; appealId?: string }; // appealId: an appeal is already open

export type PlayerStatus = {
  rank: Rank;
  xp: number;
  xpToNextRank: number;
  stats: Record<Stat, number>;
  trialEligible: boolean;
};

export type Member = { id: string; name: string };
export type Claim = { day: number; memberId: string; name: string; at: string };
export type SpotCheck = { proofId: string; chore: string; by: string; confirmedBy?: string };

// `null` from getHousehold means no house yet. `chatOptIn`: the Keeper posts to the house chat (E6.R6).
export type Household = { name: string; me: string; members: Member[]; chores: string[]; claims: Claim[];
  invite: { code: string; expiresAt: string; expired: boolean }; spotChecks: SpotCheck[]; chatOptIn: boolean };

export type AppealReceipt = { appealId: string; proofId: string };

export type FriendPrivacy = 'summary' | 'full';
export type Friend = { id: string; handle: string; name: string; privacy: FriendPrivacy; weeklyXp: number; muted?: boolean };
export type LeaderboardScope = 'household' | 'friends';
export type LeaderboardEntry = { playerId: string; name: string; weeklyXp: number; isMe?: boolean };
export type DuelStatus = 'pending' | 'active' | 'won' | 'lost' | 'tied';
export type Duel = { id: string; opponentId: string; opponentName: string; myXp: number; opponentXp: number; endsAt: string; status: DuelStatus };
export type SocialSnapshot = { inviteCode: string; friends: Friend[]; leaderboards: Record<LeaderboardScope, LeaderboardEntry[]>; duels: Duel[]; resetsAt: string };

export type ApiError =
  | { kind: 'offline' }
  | { kind: 'unavailable' }
  | { kind: 'rate_limited'; retryAfterSeconds: number }
  | { kind: 'not_found' }
  | { kind: 'invalid'; message: string };

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: ApiError };
