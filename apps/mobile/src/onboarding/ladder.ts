import { nextRank, rankFloor } from '@rift/rules';

import type { Rank } from '../api/types.ts';

export type Rung = { rank: Rank; xp: number; current: boolean; climb: number; lights: [number, number] };

// Top rung first, the way it is drawn. `climb` counts steps up from E;
// `lights` is the slice of the entrance in which the rung appears.
export function rungs(current: Rank): Rung[] {
  const ladder: Rung[] = [];
  for (let rank: Rank | null = 'E'; rank; rank = nextRank(rank)) {
    const climb = ladder.length;
    ladder.unshift({ rank, xp: rankFloor(rank), current: rank === current, climb, lights: [climb / 7, (climb + 2) / 7] });
  }
  return ladder;
}
