import { nextRank, rankFloor } from '@rift/rules';

import type { Rank } from '../api/types.ts';

export type Rung = { rank: Rank; xp: number; current: boolean; climb: number; lights: [number, number] };

// Top rung first, the way it is drawn. `climb` counts steps up from E;
// `lights` is the slice of the entrance in which the rung appears.
export function rungs(current: Rank): Rung[] {
  const ladder: Omit<Rung, 'lights'>[] = [];
  for (let rank: Rank | null = 'E'; rank; rank = nextRank(rank)) {
    ladder.unshift({ rank, xp: rankFloor(rank), current: rank === current, climb: ladder.length });
  }
  // Each rung takes two beats and starts one beat after the rung below it.
  const beats = ladder.length + 1;
  return ladder.map((r) => ({ ...r, lights: [r.climb / beats, (r.climb + 2) / beats] }));
}
