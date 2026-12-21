// Production-sized deterministic seed with skewed households (E17.R4, #96).
export interface SeedConfig { players?: number; seed?: number; heavyCount?: number; heavySize?: number; soloShare?: number }
export interface PerfSeed {
  players: number; seed: number; xp: Int32Array; householdId: Int32Array; weeklyEffort: Uint8Array;
  householdCount: number; heavyCount: number; heavySize: number; soloCount: number;
  householdOffsets: Int32Array; householdMembers: Int32Array;
}

export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateSeed(cfg: SeedConfig = {}): PerfSeed {
  const { players = 1_000_000, seed = 20261221, heavyCount = 25, heavySize = 200, soloShare = 0.25 } = cfg;
  if (players < 1 || heavyCount < 0 || heavySize < 1 || heavyCount * heavySize > players || soloShare < 0 || soloShare > 1) throw new RangeError('invalid seed config');
  const rng = createRng(seed);
  const xp = new Int32Array(players), householdId = new Int32Array(players).fill(-1), weeklyEffort = new Uint8Array(players);
  for (let i = 0; i < players; i++) { const u = rng(); xp[i] = Math.floor(u ** 4 * 35_000); weeklyEffort[i] = Math.floor(rng() * 18); }
  const sizes: number[] = [];
  let cursor = 0;
  const addHousehold = (size: number) => {
    const h = sizes.length;
    sizes.push(size);
    for (let k = 0; k < size; k++) householdId[cursor++] = h;
  };
  for (let h = 0; h < heavyCount; h++) addHousehold(heavySize);
  const normalEnd = players - Math.min(players - cursor, Math.floor(players * soloShare));
  while (normalEnd - cursor >= 2) addHousehold(normalEnd - cursor <= 6 ? normalEnd - cursor : 2 + Math.floor(rng() * 5));
  const householdOffsets = new Int32Array(sizes.length + 1);
  for (let h = 0; h < sizes.length; h++) householdOffsets[h + 1] = householdOffsets[h] + sizes[h];
  const householdMembers = Int32Array.from({ length: cursor }, (_, i) => i);
  return {
    players, seed, xp, householdId, weeklyEffort, householdCount: sizes.length,
    heavyCount, heavySize, soloCount: players - cursor, householdOffsets, householdMembers,
  };
}
