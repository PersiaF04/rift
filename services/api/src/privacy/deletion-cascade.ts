// Outbox-driven account deletion cascade (E14.R2, #119): removes primary data,
// records a non-PII audit tombstone, emits `account.deleted` for the outbox
// relay, and replays tombstones after backup restores to prevent resurrection.

export const ACCOUNT_DELETED_EVENT = 'account.deleted';
export const HARD_DELETE_SLA_DAYS = 30;
export const ARTEFACT_KINDS = ['ledgers', 'leaderboards', 'media', 'caches', 'analytics'] as const;
export type ArtefactKind = (typeof ARTEFACT_KINDS)[number];

export interface DeletionTombstone {
  accountId: string;
  requestedAt: string;
  deletedAt: string;
  hardDeleteDueAt: string;
}
export interface AccountDeletedPayload { accountId: string; deletedAt: string; }
export interface ArtefactStore {
  readonly kind: ArtefactKind;
  countFor(accountId: string): Promise<number>;
  purgeAccount(accountId: string): Promise<number>;
}
export interface PrimaryAccountStore { hasAccount(id: string): Promise<boolean>; deleteAccount(id: string): Promise<void>; }
export interface TombstoneStore { record(t: DeletionTombstone): Promise<void>; list(): Promise<DeletionTombstone[]>; }
export interface DeletionOutboxWriter { append(type: string, payload: AccountDeletedPayload): Promise<number>; }
export interface HardDeleteDeps {
  primary: PrimaryAccountStore;
  tombstones: TombstoneStore;
  outbox: DeletionOutboxWriter;
  clock: () => Date;
}

export async function executeHardDelete(
  deps: HardDeleteDeps,
  req: { accountId: string; requestedAt: Date },
): Promise<{ tombstone: DeletionTombstone; outboxPos: number }> {
  const deletedAt = deps.clock();
  const hardDeleteDueAt = new Date(req.requestedAt.getTime() + HARD_DELETE_SLA_DAYS * 86_400_000);
  const tombstone: DeletionTombstone = {
    accountId: req.accountId,
    requestedAt: req.requestedAt.toISOString(),
    deletedAt: deletedAt.toISOString(),
    hardDeleteDueAt: hardDeleteDueAt.toISOString(),
  };
  await deps.primary.deleteAccount(req.accountId);
  await deps.tombstones.record(tombstone);
  const outboxPos = await deps.outbox.append(ACCOUNT_DELETED_EVENT, {
    accountId: req.accountId,
    deletedAt: tombstone.deletedAt,
  });
  return { tombstone, outboxPos };
}

export function createDeletionSinks(stores: Record<ArtefactKind, ArtefactStore>) {
  return ARTEFACT_KINDS.map((kind) => ({
    async apply(event: { pos: number; type: string; payload: unknown }) {
      if (event.type !== ACCOUNT_DELETED_EVENT) return;
      await stores[kind].purgeAccount((event.payload as AccountDeletedPayload).accountId);
    },
  }));
}

export async function replayTombstonesOnRestore(
  tombstones: TombstoneStore,
  primary: PrimaryAccountStore,
  stores: Record<ArtefactKind, ArtefactStore>,
): Promise<number> {
  const all = await tombstones.list();
  for (const t of all) {
    await primary.deleteAccount(t.accountId);
    for (const kind of ARTEFACT_KINDS) await stores[kind].purgeAccount(t.accountId);
  }
  return all.length;
}
