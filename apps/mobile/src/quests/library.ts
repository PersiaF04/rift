import type { NewQuest, QuestKind } from '../api/types.ts';

export type LibraryQuest = NewQuest & { id: string; room?: string };

// Curated quests across chores, coding and reading (E5.R1–R3).
export const questLibrary: readonly LibraryQuest[] = [
  { id: 'lib-desk', title: 'Clear the desk', kind: 'chore', room: 'Study', effort: 1, cadence: 'daily', proofKind: 'camera' },
  { id: 'lib-sink', title: 'Empty the sink', kind: 'chore', room: 'Kitchen', effort: 2, cadence: 'daily', proofKind: 'camera' },
  { id: 'lib-bins', title: 'Take out the bins', kind: 'chore', room: 'Kitchen', effort: 1, cadence: 'weekly', proofKind: 'housemate' },
  { id: 'lib-leetcode', title: 'Solve one LeetCode medium', kind: 'coding', effort: 2, cadence: 'daily', proofKind: 'linked_service' },
  { id: 'lib-sysdesign', title: 'Sketch a system design', kind: 'coding', effort: 3, cadence: 'weekly', proofKind: 'recall' },
  { id: 'lib-chapter', title: 'Read one book chapter', kind: 'reading', effort: 1, cadence: 'daily', proofKind: 'recall' },
];

export const filterLibrary = (kind: QuestKind | 'all') =>
  kind === 'all' ? questLibrary : questLibrary.filter((q) => q.kind === kind);
