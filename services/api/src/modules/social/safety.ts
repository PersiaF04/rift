import { randomUUID } from 'node:crypto';

export const REPORT_REASONS = new Set(['harassment', 'cheating', 'inappropriate_content', 'impersonation', 'spam'] as const);
export const REPORT_TARGET_KINDS = new Set(['player', 'proof', 'ledger'] as const);
export type ReportReason = typeof REPORT_REASONS extends Set<infer T> ? T : never;
export type ReportTargetKind = typeof REPORT_TARGET_KINDS extends Set<infer T> ? T : never;

export type ModerationReport = {
  id: string; idempotencyKey: string; reporterId: string; targetId: string;
  reason: ReportReason; targetKind: ReportTargetKind; targetRef: string | null;
  status: 'queued'; createdAt: string;
};
export type ReportInput = {
  idempotencyKey: string; reporterId: string; targetId: string;
  reason: ReportReason; targetKind: ReportTargetKind; targetRef?: string | null;
};
export type MessageGate = { allowed: true } | { allowed: false; reason: 'stranger' | 'blocked' };

/** Port for social safety persistence. SQL enforces PKs and UNIQUE(idempotency_key). */
export interface SafetyStore {
  block(blockerId: string, blockedId: string, at: string): Promise<void>;
  unblock(blockerId: string, blockedId: string): Promise<void>;
  isBlockedEitherWay(a: string, b: string): Promise<boolean>;
  mute(muterId: string, mutedId: string, at: string): Promise<void>;
  unmute(muterId: string, mutedId: string): Promise<void>;
  isMuted(muterId: string, mutedId: string): Promise<boolean>;
  enqueueReport(report: ModerationReport): Promise<ModerationReport>;
  listQueuedReports(): Promise<ModerationReport[]>;
}

/** Port for checking whether two players are friends or housemates (non-strangers). */
export interface RelationshipPort { areConnected(a: string, b: string): Promise<boolean>; }
export type SafetyDeps = { store: SafetyStore; relationships: RelationshipPort; now: () => Date; nextId?: () => string };

const pairKey = (a: string, b: string) => `${a}\0${b}`;

export function createMemorySafetyStore(): SafetyStore {
  const blocks = new Set<string>(), mutes = new Set<string>();
  const reportsByKey = new Map<string, ModerationReport>(), queue: ModerationReport[] = [];
  return {
    async block(a, b) { blocks.add(pairKey(a, b)); },
    async unblock(a, b) { blocks.delete(pairKey(a, b)); },
    async isBlockedEitherWay(a, b) { return blocks.has(pairKey(a, b)) || blocks.has(pairKey(b, a)); },
    async mute(a, b) { mutes.add(pairKey(a, b)); },
    async unmute(a, b) { mutes.delete(pairKey(a, b)); },
    async isMuted(a, b) { return mutes.has(pairKey(a, b)); },
    async enqueueReport(report) {
      const existing = reportsByKey.get(report.idempotencyKey);
      if (existing) return { ...existing };
      const stored = { ...report };
      reportsByKey.set(report.idempotencyKey, stored);
      queue.push(stored);
      return { ...stored };
    },
    async listQueuedReports() { return queue.map((r) => ({ ...r })); },
  };
}

function assertNotSelf(actorId: string, targetId: string, action: string): void {
  if (!actorId || !targetId) throw new Error(`${action}: actor and target are required`);
  if (actorId === targetId) throw new Error(`${action}: cannot target self`);
}

export async function blockPlayer(deps: SafetyDeps, blockerId: string, blockedId: string): Promise<void> {
  assertNotSelf(blockerId, blockedId, 'block');
  await deps.store.block(blockerId, blockedId, deps.now().toISOString());
}
export const unblockPlayer = (deps: SafetyDeps, blockerId: string, blockedId: string) => deps.store.unblock(blockerId, blockedId);
export async function mutePlayer(deps: SafetyDeps, muterId: string, mutedId: string): Promise<void> {
  assertNotSelf(muterId, mutedId, 'mute');
  await deps.store.mute(muterId, mutedId, deps.now().toISOString());
}
export const unmutePlayer = (deps: SafetyDeps, muterId: string, mutedId: string) => deps.store.unmute(muterId, mutedId);
export const isMuted = (deps: SafetyDeps, muterId: string, mutedId: string) => deps.store.isMuted(muterId, mutedId);

export async function reportPlayer(deps: SafetyDeps, input: ReportInput): Promise<ModerationReport> {
  assertNotSelf(input.reporterId, input.targetId, 'report');
  if (!input.idempotencyKey.trim()) throw new Error('report: idempotencyKey is required');
  if (!REPORT_REASONS.has(input.reason)) throw new Error(`report: unknown reason ${String(input.reason)}`);
  if (!REPORT_TARGET_KINDS.has(input.targetKind)) throw new Error(`report: unknown targetKind ${String(input.targetKind)}`);
  return deps.store.enqueueReport({
    id: (deps.nextId ?? randomUUID)(), idempotencyKey: input.idempotencyKey,
    reporterId: input.reporterId, targetId: input.targetId,
    reason: input.reason, targetKind: input.targetKind, targetRef: input.targetRef ?? null,
    status: 'queued', createdAt: deps.now().toISOString(),
  });
}

/** E10.R5: no free text to strangers, and never across a block in either direction. */
export async function canSendFreeText(deps: SafetyDeps, fromId: string, toId: string): Promise<MessageGate> {
  if (await deps.store.isBlockedEitherWay(fromId, toId)) return { allowed: false, reason: 'blocked' };
  if (!(await deps.relationships.areConnected(fromId, toId))) return { allowed: false, reason: 'stranger' };
  return { allowed: true };
}
