import {
  CLAIM_ISOLATION, ClaimError,
  type AccountDeps, type ClaimReceipt, type ClaimRequest, type HouseholdOutcome,
} from './store.ts';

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
      const target = anon.status === 'merged' && anon.mergedInto ? await tx.getPlayer(anon.mergedInto) : anon;
      if (!target || target.accountKey !== req.accountKey) throw new ClaimError('already_claimed');
      const receipt: ClaimReceipt = {
        idempotencyKey: req.idempotencyKey, anonPlayerId: anon.id, accountKey: req.accountKey,
        targetPlayerId: target.id, mode: anon.status, xpTransferred: 0, proofsTransferred: 0,
        householdOutcome: 'kept', claimedAt: now,
      };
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
    let householdId = owner.householdId;
    let householdOutcome: HouseholdOutcome = 'kept';
    if (!owner.householdId && anon.householdId) {
      householdId = anon.householdId;
      householdOutcome = 'transferred';
    } else if (owner.householdId && anon.householdId && owner.householdId !== anon.householdId) {
      householdOutcome = 'conflict_kept_target';
    }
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
