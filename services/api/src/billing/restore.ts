import type { Entitlement } from './entitlement.ts';
import type { BillingProviderPort, ReceiptRequest } from './provider.ts';
import { BillingError, getPlayerEntitlement, ingestSubscriptionEvent, type IngestResult, type SubscriptionDeps } from './subscriptions.ts';

export type RestoreDeps = SubscriptionDeps & { provider: BillingProviderPort };
export type RestoreResult = { status: IngestResult['status']; entitlement: Entitlement };

const CONFLICT_MESSAGE = 'This purchase is already linked to another RIFT account. Sign in to that account to use it.';

/**
 * Restores one store receipt for the signed-in player. Verification runs first, outside any transaction;
 * the result is then ingested SERIALIZABLE, where UNIQUE (provider, original_transaction_id) keeps one owner.
 */
export async function restorePurchases(deps: RestoreDeps, playerId: string, req: ReceiptRequest): Promise<RestoreResult> {
  if (!playerId || !req.receipt) throw new BillingError('invalid_receipt');
  const verified = await deps.provider.verifyReceipt(req);
  if (!verified || verified.provider !== req.provider) throw new BillingError('invalid_receipt');
  let ingested: IngestResult;
  try {
    ingested = await ingestSubscriptionEvent(deps, { ...verified, playerId });
  } catch (err) {
    if (err instanceof BillingError && err.code === 'receipt_owned_by_another_player') {
      throw new BillingError(err.code, CONFLICT_MESSAGE);
    }
    throw err;
  }
  return { status: ingested.status, entitlement: await getPlayerEntitlement(deps, playerId) };
}
