import {
  CLAIM_ISOLATION, ClaimError,
  type AccountDeps, type AccountTx, type ClaimReceipt, type ClaimRequest, type HouseholdOutcome, type Player,
} from './store.ts';

/** The owner keeps its household; the anon's moves over only when the owner has none. */
export function mergeHousehold(owner: Player, anon: Player): { householdId: Player['householdId']; householdOutcome: HouseholdOutcome } {
  if (!owner.householdId && anon.householdId) return { householdId: anon.householdId, householdOutcome: 'transferred' };
  const conflict = owner.householdId && anon.householdId && owner.householdId !== anon.householdId;
  return { householdId: owner.householdId, householdOutcome: conflict ? 'conflict_kept_target' : 'kept' };
}

/** A retry of an already claimed or merged player: allowed only for the same account, and it moves nothing. */
async function reclaimReceipt(tx: AccountTx, anon: Player, req: ClaimRequest, now: number): Promise<ClaimReceipt> {
  const target = anon.status === 'merged' && anon.mergedInto ? await tx.getPlayer(anon.mergedInto) : anon;
  if (!target || target.accountKey !== req.accountKey) throw new ClaimError('already_claimed');
  return {
    idempotencyKey: req.idempotencyKey, anonPlayerId: anon.id, accountKey: req.accountKey,
    targetPlayerId: target.id, mode: anon.status === 'merged' ? 'merged' : 'claimed', xpTransferred: 0, proofsTransferred: 0,
    householdOutcome: 'kept', claimedAt: now,
  };
}

/**
 * Claims an account for an anonymous player atomically under SERIALIZABLE isolation (DDIA 8, 13).
 *
 * Merge rules when `accountKey` already belongs to an existing player (`owner`):
 * - Surviving identity: `owner` survives; `anon` is marked `status = 'merged'` (`mergedInto = owner.id`).
 * - XP: additive (`owner.xp += anon.xp`; `anon.xp = 0`).
 * - Proofs: reassigned and deduplicated onto `owner` (`anon.proofIds = []`).
 * - Household link: transferred if `owner` has none; `owner`'s household kept on conflict (`conflict_kept_target`).
 */
export function claimAccount(deps: AccountDeps, req: ClaimRequest): Promise<ClaimReceipt> {
  if (!req.anonPlayerId.trim() || !req.accountKey.trim() || !req.idempotencyKey.trim()) {
    return Promise.reject(new ClaimError('invalid_request'));
  }
  return deps.store.tx(async (tx) => {
    const existingClaim = await tx.getClaim(req.idempotencyKey);
    if (existingClaim) {
      if (existingClaim.anonPlayerId !== req.anonPlayerId || existingClaim.accountKey !== req.accountKey) {
        throw new ClaimError('idempotency_conflict');
      }
      return existingClaim;
    }
    const anon = await tx.getPlayer(req.anonPlayerId);
    if (!anon) throw new ClaimError('player_not_found');
    const now = deps.now();

    if (anon.status !== 'anonymous') {
      const receipt = await reclaimReceipt(tx, anon, req, now);
      await tx.saveClaim(receipt);
      return receipt;
    }

    const owner = await tx.findByAccountKey(req.accountKey);
    if (!owner) {
      await tx.savePlayer({ ...anon, status: 'claimed', accountKey: req.accountKey, claimedAt: now });
      const receipt: ClaimReceipt = {
        idempotencyKey: req.idempotencyKey, anonPlayerId: anon.id, accountKey: req.accountKey,
        targetPlayerId: anon.id, mode: 'claimed', xpTransferred: 0, proofsTransferred: 0,
        householdOutcome: 'kept', claimedAt: now,
      };
      await tx.saveClaim(receipt);
      return receipt;
    }

    const mergedProofs = [...new Set([...owner.proofIds, ...anon.proofIds])];
    const proofsTransferred = mergedProofs.length - owner.proofIds.length;
    const { householdId, householdOutcome } = mergeHousehold(owner, anon);
    await tx.savePlayer({ ...owner, xp: owner.xp + anon.xp, proofIds: mergedProofs, householdId });
    await tx.savePlayer({ ...anon, status: 'merged', mergedInto: owner.id, xp: 0, proofIds: [], householdId: null, claimedAt: now });
    const receipt: ClaimReceipt = {
      idempotencyKey: req.idempotencyKey, anonPlayerId: anon.id, accountKey: req.accountKey,
      targetPlayerId: owner.id, mode: 'merged', xpTransferred: anon.xp, proofsTransferred,
      householdOutcome, claimedAt: now,
    };
    await tx.saveClaim(receipt);
    return receipt;
  }, { isolation: CLAIM_ISOLATION });
}
