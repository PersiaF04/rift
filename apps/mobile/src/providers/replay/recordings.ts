import type { Household, PlayerProfile, PlayerStatus, QuestBoard, SocialSnapshot, Verdict } from '../../api/types.ts';
import type { ProofRedaction } from '../../audit/sample.ts';

// Recorded responses served in replay mode. Sample Rifts stand in for an empty first board
// (BRIEF.md: sample data instead of blank states) until seeds and fixtures land (Claude's lane).
export type Recordings = { board: QuestBoard; household: Household; profile: PlayerProfile; social: SocialSnapshot; status: PlayerStatus; verdict: Omit<Extract<Verdict, { status: 'approved' }>, 'proofId'>;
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
    inviteCode: 'RIFT-F9K2', resetsAt: '2026-12-14T00:00:00Z',
    friends: [
      { id: 'm-sam', handle: '@sam', name: 'Sam', privacy: 'full', weeklyXp: 160 },
      { id: 'm-ali', handle: '@ali', name: 'Ali', privacy: 'summary', weeklyXp: 140 },
      { id: 'm-jo', handle: '@jo', name: 'Jo', privacy: 'summary', weeklyXp: 90 },
    ],
    leaderboards: {
      household: [
        { playerId: 'm-sam', name: 'Sam', weeklyXp: 160 },
        { playerId: 'm-persia', name: 'Persia', weeklyXp: 120, isMe: true },
        { playerId: 'm-ali', name: 'Ali', weeklyXp: 140 },
        { playerId: 'm-jo', name: 'Jo', weeklyXp: 90 },
      ],
      friends: [
        { playerId: 'm-sam', name: 'Sam', weeklyXp: 160 },
        { playerId: 'm-ali', name: 'Ali', weeklyXp: 140 },
        { playerId: 'm-persia', name: 'Persia', weeklyXp: 120, isMe: true },
        { playerId: 'm-jo', name: 'Jo', weeklyXp: 90 },
      ],
    },
    duels: [{ id: 'duel-1', opponentId: 'm-ali', opponentName: 'Ali', myXp: 120, opponentXp: 140, endsAt: '2026-12-14T00:00:00Z', status: 'active' }],
  },
};
