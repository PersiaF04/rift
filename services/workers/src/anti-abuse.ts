// Proof anti-abuse gate (E3.R6): perceptual hash duplicates, nonce reuse,
// and EXIF vs nonce time-travel checks. Runs before any XP is awarded.

export type GrayscaleImage = { width: number; height: number; pixels: Uint8Array };
export type AbuseFlag = 'duplicate_image' | 'nonce_reuse' | 'time_mismatch';
export type AntiAbuseOptions = { maxHammingDistance?: number; maxClockSkewMs?: number };
export type AntiAbuseVerdict = { ok: boolean; allowXp: boolean; flags: AbuseFlag[]; hashes: { before: bigint; after: bigint } };

export interface ProofSubmission {
  proofId: string; playerId: string; nonce: string;
  nonceIssuedAtMs: number; nonceExpiresAtMs: number; submittedAtMs: number;
  beforeImage: GrayscaleImage; afterImage: GrayscaleImage;
  beforeExifAtMs: number; afterExifAtMs: number;
}

/** Port. SQL impl enforces nonce uniqueness via PRIMARY KEY(nonce) and stores hashes idempotently by proof_id. */
export interface AntiAbuseStore {
  claimNonce(nonce: string, proofId: string): Promise<boolean>;
  listHashes(playerId: string, excludeProofId: string): Promise<bigint[]>;
  recordHashes(playerId: string, proofId: string, hashes: bigint[]): Promise<void>;
}

export const DEFAULT_MAX_HAMMING_DISTANCE = 8;
export const DEFAULT_MAX_CLOCK_SKEW_MS = 60_000;

/** In-bounds read of the fixed 9x8 grid; `?? 0` only satisfies the index type. */
const cell = (grid: Float64Array, i: number): number => grid[i] ?? 0;

/** Area-weighted mean of the pixels under the fractional box [fx0,fx1) x [fy0,fy1). */
function areaMean({ width, pixels }: GrayscaleImage, fx0: number, fx1: number, fy0: number, fy1: number): number {
  let sum = 0;
  for (let py = Math.floor(fy0); py < Math.ceil(fy1); py++) {
    const wy = Math.min(fy1, py + 1) - Math.max(fy0, py);
    for (let px = Math.floor(fx0); px < Math.ceil(fx1); px++) sum += (pixels[py * width + px] ?? 0) * wy * (Math.min(fx1, px + 1) - Math.max(fx0, px));
  }
  return sum / ((fx1 - fx0) * (fy1 - fy0));
}

/** The image downsampled to a 9x8 grid of area-averaged grayscale cells. */
function grid9x8(img: GrayscaleImage): Float64Array {
  const grid = new Float64Array(72);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 9; x++) {
      grid[y * 9 + x] = areaMean(img, (x * img.width) / 9, ((x + 1) * img.width) / 9, (y * img.height) / 8, ((y + 1) * img.height) / 8);
    }
  }
  return grid;
}

/** 64-bit difference hash (dHash) over a 9x8 fractional area-averaged grayscale grid. */
export function dhash64(img: GrayscaleImage): bigint {
  const { width, height, pixels } = img;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 1 || pixels.length !== width * height) {
    throw new RangeError('invalid grayscale image dimensions');
  }
  const grid = grid9x8(img);
  let hash = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) hash = (hash << 1n) | (cell(grid, y * 9 + x) > cell(grid, y * 9 + x + 1) ? 1n : 0n);
  return hash;
}

export function hammingDistance(a: bigint, b: bigint): number {
  let x = (a ^ b) & 0xffffffffffffffffn, dist = 0;
  while (x !== 0n) { x &= x - 1n; dist++; }
  return dist;
}

export function hasTimeMismatch(p: ProofSubmission, skewMs = DEFAULT_MAX_CLOCK_SKEW_MS): boolean {
  const times = [p.nonceIssuedAtMs, p.nonceExpiresAtMs, p.submittedAtMs, p.beforeExifAtMs, p.afterExifAtMs];
  if (times.some((t) => !Number.isFinite(t)) || p.nonceExpiresAtMs < p.nonceIssuedAtMs || p.submittedAtMs > p.nonceExpiresAtMs || p.afterExifAtMs < p.beforeExifAtMs) return true;
  const minT = p.nonceIssuedAtMs - skewMs, maxT = Math.min(p.nonceExpiresAtMs, p.submittedAtMs) + skewMs;
  return p.beforeExifAtMs < minT || p.afterExifAtMs < minT || p.beforeExifAtMs > maxT || p.afterExifAtMs > maxT;
}

export function createMemoryAntiAbuseStore(): AntiAbuseStore {
  const nonces = new Map<string, string>(), hashes = new Map<string, Map<string, bigint[]>>();
  return {
    async claimNonce(nonce, proofId) {
      const owner = nonces.get(nonce);
      if (owner !== undefined && owner !== proofId) return false;
      nonces.set(nonce, proofId);
      return true;
    },
    async listHashes(playerId, excludeProofId) {
      const out: bigint[] = [];
      for (const [id, list] of hashes.get(playerId) ?? []) if (id !== excludeProofId) out.push(...list);
      return out;
    },
    async recordHashes(playerId, proofId, list) {
      let byProof = hashes.get(playerId);
      if (!byProof) hashes.set(playerId, (byProof = new Map()));
      byProof.set(proofId, [...list]);
    },
  };
}

export async function checkAntiAbuse(proof: ProofSubmission, store: AntiAbuseStore, opts: AntiAbuseOptions = {}): Promise<AntiAbuseVerdict> {
  const maxDist = opts.maxHammingDistance ?? DEFAULT_MAX_HAMMING_DISTANCE;
  const skewMs = opts.maxClockSkewMs ?? DEFAULT_MAX_CLOCK_SKEW_MS;
  const before = dhash64(proof.beforeImage), after = dhash64(proof.afterImage);
  const flags: AbuseFlag[] = [];
  if (!(await store.claimNonce(proof.nonce, proof.proofId))) flags.push('nonce_reuse');
  const prior = await store.listHashes(proof.playerId, proof.proofId);
  if (hammingDistance(before, after) <= maxDist || prior.some((h) => hammingDistance(before, h) <= maxDist || hammingDistance(after, h) <= maxDist)) flags.push('duplicate_image');
  if (hasTimeMismatch(proof, skewMs)) flags.push('time_mismatch');
  if (flags.length === 0) await store.recordHashes(proof.playerId, proof.proofId, [before, after]);
  return { ok: flags.length === 0, allowXp: flags.length === 0, flags, hashes: { before, after } };
}
