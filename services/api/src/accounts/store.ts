import { randomUUID } from 'node:crypto';
import type { Isolation } from '../db/ports.ts';

/** Named isolation level for account claim / merge read-then-write races (DDIA 8). */
export const CLAIM_ISOLATION: Isolation = 'SERIALIZABLE';

export type PlayerStatus = 'anonymous' | 'claimed' | 'merged';
export type HouseholdOutcome = 'kept' | 'transferred' | 'conflict_kept_target';
export type ClaimErrorCode = 'invalid_request' | 'player_not_found' | 'already_claimed' | 'idempotency_conflict';

export interface Player {
  id: string;
  status: PlayerStatus;
  accountKey: string | null;
  mergedInto: string | null;
  xp: number;
  proofIds: string[];
  householdId: string | null;
  createdAt: number;
  claimedAt: number | null;
}

export interface ClaimRequest {
  anonPlayerId: string;
  accountKey: string;
  idempotencyKey: string;
}

export interface ClaimReceipt {
  idempotencyKey: string;
  anonPlayerId: string;
  accountKey: string;
  targetPlayerId: string;
  mode: 'claimed' | 'merged';
  xpTransferred: number;
  proofsTransferred: number;
  householdOutcome: HouseholdOutcome;
  claimedAt: number;
}

export class ClaimError extends Error {
  readonly code: ClaimErrorCode;
  constructor(code: ClaimErrorCode, message = code) {
    super(message);
    this.name = 'ClaimError';
    this.code = code;
  }
}

export interface AccountTx {
  getPlayer(id: string): Promise<Player | null>;
  findByAccountKey(accountKey: string): Promise<Player | null>;
  savePlayer(player: Player): Promise<void>;
  getClaim(idempotencyKey: string): Promise<ClaimReceipt | null>;
  saveClaim(receipt: ClaimReceipt): Promise<void>;
}

export interface AccountStore {
  tx<T>(fn: (tx: AccountTx) => Promise<T>, opts: { isolation: Isolation }): Promise<T>;
}

export type AccountDeps = { store: AccountStore; now: () => number; newId?: () => string };

const clonePlayer = (p: Player): Player => ({ ...p, proofIds: [...p.proofIds] });

export function createMemoryAccountStore(opts?: { failOnSaveClaim?: boolean }): AccountStore & { lastIsolation: Isolation | null } {
  let players = new Map<string, Player>();
  let claims = new Map<string, ClaimReceipt>();
  let queue: Promise<unknown> = Promise.resolve();
  const store = {
    lastIsolation: null as Isolation | null,
    tx<T>(fn: (tx: AccountTx) => Promise<T>, txOpts: { isolation: Isolation }): Promise<T> {
      const run = async () => {
        store.lastIsolation = txOpts.isolation;
        const pSnap = new Map([...players].map(([k, v]) => [k, clonePlayer(v)]));
        const cSnap = new Map([...claims].map(([k, v]) => [k, { ...v }]));
        const tx: AccountTx = {
          async getPlayer(id) { const p = pSnap.get(id); return p ? clonePlayer(p) : null; },
          async findByAccountKey(key) {
            for (const p of pSnap.values()) if (p.accountKey === key) return clonePlayer(p);
            return null;
          },
          async savePlayer(p) {
            if (p.accountKey) {
              for (const o of pSnap.values()) if (o.id !== p.id && o.accountKey === p.accountKey) throw new Error('unique violation: account_key');
            }
            pSnap.set(p.id, clonePlayer(p));
          },
          async getClaim(key) { const c = cSnap.get(key); return c ? { ...c } : null; },
          async saveClaim(r) {
            if (opts?.failOnSaveClaim) throw new Error('injected failure');
            if (cSnap.has(r.idempotencyKey)) throw new Error('unique violation: idempotency_key');
            cSnap.set(r.idempotencyKey, { ...r });
          },
        };
        const out = await fn(tx);
        players = pSnap;
        claims = cSnap;
        return out;
      };
      const res = queue.then(run, run);
      queue = res.catch(() => {});
      return res;
    },
  };
  return store;
}

export function createAnonymousPlayer(deps: AccountDeps): Promise<Player> {
  const player: Player = {
    id: (deps.newId ?? randomUUID)(),
    status: 'anonymous',
    accountKey: null,
    mergedInto: null,
    xp: 0,
    proofIds: [],
    householdId: null,
    createdAt: deps.now(),
    claimedAt: null,
  };
  // One INSERT of a fresh random id: nothing is read first, so there's no race for a stricter level to settle, and it
  // can join the route's idempotency transaction (READ COMMITTED).
  return deps.store.tx(async (tx) => { await tx.savePlayer(player); return player; }, { isolation: 'READ COMMITTED' });
}
