import type { ApiError, ApiResult, IdempotencyKey } from '../api/types.ts';
import type { RiftProvider } from '../providers/RiftProvider.ts';
import type { ReplayScenario } from '../providers/replay/ReplayProvider.ts';
import type { DataExportReceipt, DeleteReceipt, PrivacyActions, PrivacySummary } from './data.ts';

const DAY_MS = 86_400_000;
const failures: Partial<Record<ReplayScenario, ApiError>> = { error: { kind: 'unavailable' }, offline: { kind: 'offline' } };

type Options = {
  scenario?: ReplayScenario;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
};

// Reads the S24 "see what RIFT holds" summary from any RiftProvider without touching hot files.
export async function loadPrivacySummary(provider: RiftProvider): Promise<ApiResult<PrivacySummary>> {
  const [status, household, audit] = await Promise.all([provider.getStatus(), provider.getHousehold(), provider.auditQueue()]);
  if (!status.ok) return status;
  if (!household.ok) return household;
  if (!audit.ok) return audit;
  return {
    ok: true,
    value: {
      profile: `Rank ${status.value.rank}, ${status.value.xp} XP`,
      redactedProofCount: audit.value.rows.filter((r) => r.verdict === 'passed').length,
      householdName: household.value?.name,
      auditRowCount: audit.value.rows.length,
    },
  };
}

// Replay adapter for S24 export and 30-day account deletion; idempotent on the client-made key.
export function createReplayPrivacyActions({
  scenario = 'normal',
  now = () => new Date(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
}: Options = {}): PrivacyActions {
  const exports = new Map<IdempotencyKey, ApiResult<DataExportReceipt>>();
  const deletes = new Map<IdempotencyKey, ApiResult<DeleteReceipt>>();
  let sequence = 0;

  async function once<T>(store: Map<IdempotencyKey, ApiResult<T>>, key: IdempotencyKey, make: () => T): Promise<ApiResult<T>> {
    const seen = store.get(key);
    if (seen) return seen;
    await sleep(scenario === 'slow' ? 1500 : 150);
    const error = failures[scenario];
    const result: ApiResult<T> = error ? { ok: false, error } : { ok: true, value: make() };
    if (result.ok) store.set(key, result);
    return result;
  }

  return {
    exportData: (key) => once(exports, key, () => ({
      exportId: `export-${++sequence}`,
      expiresAt: new Date(now().getTime() + 7 * DAY_MS).toISOString(),
      formats: ['json', 'images'] as const,
    })),
    deleteAccount: (key) => once(deletes, key, () => {
      const at = now().getTime();
      return { scheduledAt: new Date(at).toISOString(), hardDeleteBy: new Date(at + 30 * DAY_MS).toISOString() };
    }),
  };
}
