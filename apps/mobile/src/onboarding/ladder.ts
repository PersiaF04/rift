import { nextRank, rankFloor } from '@rift/rules';

import type { Rank } from '../api/types.ts';

export type Rung = { rank: Rank; xp: number; current: boolean; climb: number };

// Top rung first, the way it is drawn. `climb` counts steps up from E.
export function rungs(current: Rank): Rung[] {
  const ladder: Rung[] = [];
  for (let rank: Rank | null = 'E'; rank; rank = nextRank(rank)) {
    ladder.unshift({ rank, xp: rankFloor(rank), current: rank === current, climb: ladder.length });
  }
  return ladder;
}
