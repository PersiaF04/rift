import type { NewQuest, ProofKind, QuestKind } from '../api/types.ts';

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

export type LibraryFilter = QuestKind | 'all';
export const libraryFilters: readonly { id: LibraryFilter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'chore', label: 'Chores' }, { id: 'coding', label: 'Coding' }, { id: 'reading', label: 'Reading' },
];
export const libraryFilterIds = libraryFilters.map((f) => f.id);
export const libraryFilterLabel = Object.fromEntries(libraryFilters.map((f) => [f.id, f.label])) as Record<LibraryFilter, string>;

const proofLabel: Record<ProofKind, string> = {
  camera: 'Camera proof', linked_service: 'Linked service', housemate: 'Housemate check', recall: 'Recall check',
};

// One readable line per quest: where, how hard, how often and how it is proved.
export const questDetail = (q: LibraryQuest) =>
  [q.room, `Effort ${q.effort}`, q.cadence === 'weekly' ? 'Weekly' : 'Daily', proofLabel[q.proofKind]].filter(Boolean).join(' · ');
