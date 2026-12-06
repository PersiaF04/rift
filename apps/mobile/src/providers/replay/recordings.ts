import type { PlayerStatus, QuestBoard, Verdict } from '../../api/types.ts';
import type { ProofRedaction } from '../../audit/sample.ts';

// Recorded responses served in replay mode. Sample Rifts stand in for an empty first board
// (BRIEF.md: sample data instead of blank states) until seeds and fixtures land (Claude's lane).
export type Recordings = { board: QuestBoard; status: PlayerStatus; verdict: Omit<Extract<Verdict, { status: 'approved' }>, 'proofId'>;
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
  verdict: { status: 'approved', xpAwarded: 40 },
  redactions: [
    { id: 'proof-r1', redactionVerdict: 'passed', ts: '2026-12-05T09:10:00Z', regions: [{ kind: 'face', x: 12, y: 40, width: 64, height: 64 }] },
    { id: 'proof-r2', redactionVerdict: 'passed', ts: '2026-12-05T09:20:00Z', regions: [{ kind: 'text', x: 200, y: 310, width: 120, height: 30 }, { kind: 'screen', x: 0, y: 0, width: 300, height: 180 }] },
    { id: 'proof-r3', redactionVerdict: 'failed', ts: '2026-12-05T09:30:00Z', regions: [] },
    { id: 'proof-r4', redactionVerdict: 'passed', ts: '2026-12-05T09:40:00Z', regions: [] },
  ],
};
