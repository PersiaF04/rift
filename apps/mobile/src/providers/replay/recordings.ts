import type { Household, PlayerProfile, PlayerStatus, QuestBoard, SocialBoard, Verdict } from '../../api/types.ts';
import type { ProofRedaction } from '../../audit/sample.ts';

// Recorded responses served in replay mode. Sample Rifts stand in for an empty first board
// (BRIEF.md: sample data instead of blank states) until seeds and fixtures land (Claude's lane).
export type Recordings = { board: QuestBoard; household: Household; profile: PlayerProfile; status: PlayerStatus; social: SocialBoard; verdict: Omit<Extract<Verdict, { status: 'approved' }>, 'proofId'>;
  rejection: Omit<Extract<Verdict, { status: 'rejected' }>, 'proofId'>;
  redactions: ProofRedaction[];
};

export const recordings: Recordings = {
  board: {
    asOf: '2026-12-05T09:00:00Z',
    rifts: [
      { id: 'rift-desk', title: 'Clear the desk', surface: 'desk', effort: 1, xpPreview: 40, proofKind: 'camera', sample: true },
      { id: 'rift-sink', title: 'Empty the sink', surface: 'sink', effort: 2, xpPreview: 60, proofKind: 'camera', sample: true },
      { id: 'rift-floor', title: 'Clear the floor', surface: 'floor', effort: 2, xpPreview: 60, proofKind: 'housemate', sample: true },
    ],
  },
  status: {
    rank: 'E', xp: 120, xpToNextRank: 380, trialEligible: false,
    stats: { discipline: 3, focus: 2, order: 4, knowledge: 1, vitality: 2 },
  },
  profile: { handle: 'persia', rank: 'E', timezone: 'Europe/London', energyPattern: 'morning' },
  verdict: { status: 'approved', xpAwarded: 40 },
  rejection: { status: 'rejected', reason: 'The after photo shows a different desk.', appealable: true },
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
    invite: { code: 'FLAT3-7Q2K', expiresAt: '2026-12-12T09:00:00Z', expired: false },
    spotChecks: [{ proofId: 'proof-floors', chore: 'Floors', by: 'Ali' }, { proofId: 'proof-dishes', chore: 'Dishes', by: 'Sam', confirmedBy: 'Jo' }],
  },
  social: {
    inviteHandle: '@persia', resetsAt: '2026-12-07T00:00:00Z',
    friends: [{ id: 'm-sam', handle: '@sam', name: 'Sam', rank: 'D', weeklyXp: 180 }, { id: 'm-ali', handle: '@ali', name: 'Ali', rank: 'E', weeklyXp: 140 }, { id: 'm-jo', handle: '@jo', name: 'Jo', rank: 'E', weeklyXp: 95 }],
    householdBoard: [{ id: 'm-sam', name: 'Sam', rank: 'D', xp: 180 }, { id: 'm-ali', name: 'Ali', rank: 'E', xp: 140 }, { id: 'm-persia', name: 'Persia', rank: 'E', xp: 120, me: true }, { id: 'm-jo', name: 'Jo', rank: 'E', xp: 95 }],
    friendsBoard: [{ id: 'm-sam', name: 'Sam', rank: 'D', xp: 180 }, { id: 'm-ali', name: 'Ali', rank: 'E', xp: 140 }, { id: 'm-persia', name: 'Persia', rank: 'E', xp: 120, me: true }],
    duels: [{ duelId: 'duel-ali', opponentId: 'm-ali', opponentName: 'Ali', status: 'active', myXp: 120, opponentXp: 140, endsAt: '2026-12-07T00:00:00Z' }],
  },
};
