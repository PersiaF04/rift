import { createHash } from 'node:crypto';

export const DERIVED_ARTEFACT_KINDS = ['ledgers', 'leaderboards', 'media', 'caches', 'analytics'] as const;
export type ArtefactKind = (typeof DERIVED_ARTEFACT_KINDS)[number];

export interface DerivedStore {
  readonly kind: ArtefactKind;
  purgePlayer(playerId: string): Promise<number>;
  countForPlayer(playerId: string): Promise<number>;
}

export interface HardDeleteEvent { pos: number; type: string; payload: unknown; }
export interface ErasureReceipt { pos: number; playerIdHash: string; tombstoneId: string; purged: Record<ArtefactKind, number>; }
export interface ErasureVerification { clean: boolean; remaining: Record<ArtefactKind, number>; }

const hashId = (playerId: string): string => createHash('sha256').update(playerId).digest('hex');

function assertAllKinds(stores: readonly DerivedStore[]): void {
  const seen = new Set(stores.map((s) => s.kind));
  if (seen.size !== stores.length) throw new Error('duplicate derived store kind');
  const missing = DERIVED_ARTEFACT_KINDS.filter((k) => !seen.has(k));
  if (missing.length > 0) throw new Error(`missing derived stores: ${missing.join(', ')}`);
}

function parsePayload(payload: unknown): { playerId: string; tombstoneId: string } {
  if (!payload || typeof payload !== 'object') throw new Error('invalid account.hard_deleted payload');
  const { playerId, tombstoneId } = payload as Record<string, unknown>;
  if (typeof playerId !== 'string' || !playerId.trim()) throw new Error('missing playerId');
  if (typeof tombstoneId !== 'string' || !tombstoneId.trim()) throw new Error('missing tombstoneId');
  return { playerId, tombstoneId };
}

/** Outbox sink that purges every derived artefact store on `account.hard_deleted`. */
export function createDerivedErasureSink(deps: { stores: readonly DerivedStore[]; onReceipt?: (r: ErasureReceipt) => void }) {
  assertAllKinds(deps.stores);
  const completed = new Set<number>();
  return {
    async apply(event: HardDeleteEvent): Promise<void> {
      if (event.type !== 'account.hard_deleted' || completed.has(event.pos)) return;
      const { playerId, tombstoneId } = parsePayload(event.payload);
      const purged = {} as Record<ArtefactKind, number>;
      for (const store of deps.stores) purged[store.kind] = await store.purgePlayer(playerId);
      completed.add(event.pos);
      deps.onReceipt?.({ pos: event.pos, playerIdHash: hashId(playerId), tombstoneId, purged });
    },
  };
}

export async function verifyDerivedErasure(stores: readonly DerivedStore[], playerId: string): Promise<ErasureVerification> {
  assertAllKinds(stores);
  const remaining = {} as Record<ArtefactKind, number>;
  let clean = true;
  for (const store of stores) {
    const count = await store.countForPlayer(playerId);
    remaining[store.kind] = count;
    if (count > 0) clean = false;
  }
  return { clean, remaining };
}
