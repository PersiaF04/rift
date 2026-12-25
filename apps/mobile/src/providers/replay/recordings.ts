import type { AccountSession, AppealItem, Echo, Household, InboxItem, KeeperSettings, Ledger, LinkedService, NotificationSettings, PaywallOffer, PlayerProfile, PlayerStatus, QuestBoard, RankTrial, SocialBoard, Verdict } from '../../api/types.ts';
import type { ProofRedaction } from '../../audit/sample.ts';

// Recorded responses served in replay mode. Sample Rifts stand in for an empty first board
// (BRIEF.md: sample data instead of blank states) until seeds and fixtures land (Claude's lane).
export type Recordings = { board: QuestBoard; household: Household; ledger: Ledger; paywall: PaywallOffer; profile: PlayerProfile; keeperSettings: KeeperSettings; status: PlayerStatus; trial: RankTrial; echoes: Echo[]; social: SocialBoard; account: AccountSession;
  verdict: Omit<Extract<Verdict, { status: 'approved' }>, 'proofId'>;
  rejection: Omit<Extract<Verdict, { status: 'rejected' }>, 'proofId'>;
  appeals: AppealItem[];
  redactions: ProofRedaction[]; inbox: InboxItem[]; notificationSettings: NotificationSettings; linkedServices: LinkedService[];
};

export const recordings: Recordings = {
  board: {
    asOf: '2026-12-05T09:00:00Z',
    rifts: [
      { id: 'rift-desk', title: 'Clear the desk', surface: 'desk', effort: 1, xpPreview: 40, proofKind: 'camera', sample: true },
      { id: 'rift-sink', title: 'Empty the sink', surface: 'sink', effort: 2, xpPreview: 60, proofKind: 'camera', sample: true },
      { id: 'rift-floor', title: 'Clear the floor', surface: 'floor', cadence: 'weekly', effort: 2, xpPreview: 60, proofKind: 'housemate', sample: true },
    ],
  },
  status: {
    rank: 'E', xp: 120, xpToNextRank: 380, trialEligible: false,
    stats: { discipline: 3, focus: 2, order: 4, knowledge: 1, vitality: 2 },
    history: [
      { id: 'h-1', title: 'Clear the desk', detail: '+40 XP · Order', at: '2026-12-05' },
      { id: 'h-2', title: 'Empty the sink', detail: '+60 XP · Discipline', at: '2026-12-04' },
    ],
  },
  trial: {
    id: 'trial-d-1', fromRank: 'E', targetRank: 'D', status: 'eligible',
    tasks: [{ id: 't1', taskType: 'chore', effort: 2, status: 'pending' }, { id: 't2', taskType: 'study', effort: 2, status: 'pending' }],
  },
  profile: { handle: 'persia', rank: 'E', timezone: 'Europe/London', energyPattern: 'morning' },
  account: { playerId: 'anon-replay', anonymous: true },
  verdict: { status: 'approved', xpAwarded: 40 },
  rejection: { status: 'rejected', reason: 'The after photo shows a different desk.', appealable: true },
  appeals: [
    { appealId: 'appeal-seed-1', proofId: 'proof-sink', riftTitle: 'Empty the sink', status: 'overturned', reason: 'Before and after match the same sink.', xpAwarded: 60, updatedAt: '2026-12-05T10:15:00Z' },
    { appealId: 'appeal-seed-2', proofId: 'proof-floor', riftTitle: 'Clear the floor', status: 'upheld', reason: 'Floor still has clothes in the corner.', updatedAt: '2026-12-05T11:00:00Z' },
  ],
  redactions: [
    { id: 'proof-r1', redactionVerdict: 'passed', ts: '2026-12-05T09:10:00Z', regions: [{ kind: 'face', x: 12, y: 40, width: 64, height: 64 }] },
    { id: 'proof-r2', redactionVerdict: 'passed', ts: '2026-12-05T09:20:00Z', regions: [{ kind: 'text', x: 200, y: 310, width: 120, height: 30 }, { kind: 'screen', x: 0, y: 0, width: 300, height: 180 }] },
    { id: 'proof-r3', redactionVerdict: 'failed', ts: '2026-12-05T09:30:00Z', regions: [] },
    { id: 'proof-r4', redactionVerdict: 'passed', ts: '2026-12-05T09:40:00Z', regions: [] },
  ],
  household: {
    name: 'Flat 3', me: 'm-persia', chores: ['Bins', 'Dishes', 'Floors', 'Bathroom'], chatOptIn: false,
    members: [{ id: 'm-persia', name: 'Persia' }, { id: 'm-sam', name: 'Sam' }, { id: 'm-ali', name: 'Ali' }, { id: 'm-jo', name: 'Jo' }],
    claims: [{ day: 2, memberId: 'm-sam', name: 'Sam', at: '2026-12-05T08:00:00Z' },
      { day: 2, memberId: 'm-persia', name: 'Persia', at: '2026-12-05T08:05:00Z' }],
    swaps: [{ id: 'swap-tue', day: 1, fromMemberId: 'm-sam', toMemberId: 'm-persia', status: 'pending' }],
    invite: { code: 'FLAT3-7Q2K', expiresAt: '2026-12-12T09:00:00Z', expired: false },
    spotChecks: [{ proofId: 'proof-floors', chore: 'Floors', by: 'Ali' }, { proofId: 'proof-dishes', chore: 'Dishes', by: 'Sam', confirmedBy: 'Jo' }],
  },
  linkedServices: [{ id: 'github', name: 'GitHub', status: 'connected', handle: 'persia' }],
  keeperSettings: { tone: 'strict', quietHours: { enabled: true, startHour: 22, endHour: 7 }, updatedAt: '2026-12-05T09:00:00Z' },
  ledger: {
    id: 'ledger-2026-w49', weekOf: '2026-12-01', status: 'ready',
    panels: [
      { id: 'p1', kind: 'rift_clear', title: 'Desk cleared', narration: 'Tuesday night. You cleared the desk before midnight.', redactedRef: 'redacted:proof-r1' },
      { id: 'p2', kind: 'house_win', title: 'Flat 3 rota complete', narration: 'All four turns landed without a missed day.', redactedRef: 'redacted:proof-r2' },
      { id: 'p3', kind: 'rank_up', title: 'Rank D reached', narration: 'Three verified clears sealed the trial.', impact: 'RANK UP — D', redactedRef: 'redacted:proof-r4' },
    ],
  },
  paywall: { planName: 'RIFT Plus', priceDisplay: '£4.99', period: 'month', trialDays: 7,
    freeFeatures: ['Solo play', 'One household', 'Core quests'],
    paidFeatures: ['Weekly Ledger webtoon', 'Unlimited households', 'Rank Trials history', 'Advanced stats'] },
  echoes: [
    { id: 'first-seal', name: 'First Seal', hint: 'Clear your first Rift.', earnedAt: '2026-12-01T07:15:00Z',
      moments: [{ id: 'm-1', title: 'Clear the desk', at: '2026-12-01T07:15:00Z' }] },
    { id: 'full-rota', name: 'Full Rota', hint: 'Complete a full household rota week.', earnedAt: '2026-12-05T19:00:00Z',
      moments: [{ id: 'm-2', title: 'Bins (Mon)', at: '2026-12-01T18:30:00Z' }, { id: 'm-3', title: 'Dishes (Thu)', at: '2026-12-04T20:10:00Z' }] },
    { id: 'dawn-runner', name: 'Dawn Runner', hint: 'Clear 10 Rifts between 04:00 and 08:00.', moments: [] },
    { id: 'night-watch', name: 'Night Watch', hint: 'Clear 10 Rifts after 22:00.', moments: [] },
    { id: 'code-smith', name: 'Code Smith', hint: 'Clear 10 coding Rifts.', moments: [] },
  ],
  social: {
    inviteHandle: '@persia', resetsAt: '2026-12-07T00:00:00Z',
    friends: [{ id: 'm-sam', handle: '@sam', name: 'Sam', rank: 'D', weeklyXp: 180 }, { id: 'm-ali', handle: '@ali', name: 'Ali', rank: 'E', weeklyXp: 140 }, { id: 'm-jo', handle: '@jo', name: 'Jo', rank: 'E', weeklyXp: 95 }],
    householdBoard: [{ id: 'm-sam', name: 'Sam', rank: 'D', xp: 180 }, { id: 'm-ali', name: 'Ali', rank: 'E', xp: 140 }, { id: 'm-persia', name: 'Persia', rank: 'E', xp: 120, me: true }, { id: 'm-jo', name: 'Jo', rank: 'E', xp: 95 }],
    friendsBoard: [{ id: 'm-sam', name: 'Sam', rank: 'D', xp: 180 }, { id: 'm-ali', name: 'Ali', rank: 'E', xp: 140 }, { id: 'm-persia', name: 'Persia', rank: 'E', xp: 120, me: true }],
    duels: [{ duelId: 'duel-ali', opponentId: 'm-ali', opponentName: 'Ali', status: 'active', myXp: 120, opponentXp: 140, endsAt: '2026-12-07T00:00:00Z' }],
  },
  inbox: [
    { id: 'n-1', kind: 'rift_waiting', title: 'A Rift is waiting', body: 'Empty the sink is open in Flat 3.', createdAt: '2026-12-05T09:30:00Z', read: false, target: { kind: 'rift_waiting', riftId: 'rift-sink' } },
    { id: 'n-2', kind: 'proof_judged', title: 'Proof sealed', body: 'Clear the desk approved for 40 XP.', createdAt: '2026-12-05T09:15:00Z', read: false, target: { kind: 'proof_judged', proofId: 'proof-replay' } },
    { id: 'n-3', kind: 'ledger_ready', title: 'Weekly Ledger ready', body: 'Week 49 is drawn and waiting.', createdAt: '2026-12-05T08:00:00Z', read: true, target: { kind: 'ledger_ready', ledgerId: '2026-W49' } },
    { id: 'n-4', kind: 'spot_check', title: 'Spot-check requested', body: 'Sam asks: did the desk get cleared?', createdAt: '2026-12-05T07:45:00Z', read: false, target: { kind: 'spot_check', householdId: 'flat-3', proofId: 'proof-replay' } },
  ],
  notificationSettings: {
    quietHours: { enabled: true, startHour: 22, endHour: 8 }, weeklyCap: 14, smartSend: true,
    kinds: { rota_turn: true, rift_waiting: true, proof_judged: true, appeal_outcome: true, rank_up: true, ledger_ready: true, duel_result: true, spot_check: true },
  },
};
