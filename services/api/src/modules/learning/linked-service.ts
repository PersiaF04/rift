// Official-API / user-authorized providers only — never HTML scraping against a service's terms.
export const OFFICIAL_PROVIDERS = ['github', 'codeforces_api', 'oauth_api'] as const;
export type LinkedCodingProvider = (typeof OFFICIAL_PROVIDERS)[number];

export type SubmissionQuery = { provider: LinkedCodingProvider; accountId: string; problemId: string; since?: string };
export type AcceptedSubmission = {
  provider: LinkedCodingProvider;
  accountId: string;
  problemId: string;
  submissionId: string;
  acceptedAt: string;
  language?: string;
};
export type SubmissionProofResult =
  | { status: 'accepted'; submissionId: string; acceptedAt: string; language?: string }
  | { status: 'not_found' }
  | { status: 'pending_verification'; reason: string };

/** Port for checking accepted coding submissions through an authorized linked-service API. */
export interface LinkedCodingService {
  checkAccepted(query: SubmissionQuery): Promise<SubmissionProofResult>;
}

export const replayKey = (q: Pick<SubmissionQuery, 'provider' | 'accountId' | 'problemId'>): string =>
  `${q.provider}:${q.accountId}:${q.problemId}`;

/** Runs a linked-service check; vendor outages hold the proof as pending rather than rejecting it. */
export async function verifyCodingSubmission(service: LinkedCodingService, query: SubmissionQuery): Promise<SubmissionProofResult> {
  if (!OFFICIAL_PROVIDERS.includes(query.provider)) throw new Error(`unsupported coding provider: ${String(query.provider)}`);
  const sinceMs = query.since === undefined ? null : Date.parse(query.since);
  if (sinceMs !== null && Number.isNaN(sinceMs)) throw new Error('query.since must be a valid ISO date');
  let res: SubmissionProofResult;
  try {
    res = await service.checkAccepted(query);
  } catch {
    return { status: 'pending_verification', reason: 'vendor_unavailable' };
  }
  if (res.status === 'accepted' && sinceMs !== null) {
    const acceptedMs = Date.parse(res.acceptedAt);
    if (Number.isNaN(acceptedMs) || acceptedMs < sinceMs) return { status: 'not_found' };
  }
  return res;
}

export function createFakeCodingService(
  opts: { accepted?: readonly AcceptedSubmission[]; pendingReason?: string; throwError?: Error } = {},
): LinkedCodingService {
  const rows = opts.accepted ?? [];
  return {
    async checkAccepted(q) {
      if (opts.throwError) throw opts.throwError;
      if (opts.pendingReason) return { status: 'pending_verification', reason: opts.pendingReason };
      const sinceMs = q.since === undefined ? null : Date.parse(q.since);
      const hit = rows.find(
        (r) =>
          r.provider === q.provider && r.accountId === q.accountId && r.problemId === q.problemId &&
          (sinceMs === null || Date.parse(r.acceptedAt) >= sinceMs),
      );
      if (!hit) return { status: 'not_found' };
      return { status: 'accepted', submissionId: hit.submissionId, acceptedAt: hit.acceptedAt, ...(hit.language ? { language: hit.language } : {}) };
    },
  };
}

/** Deterministic offline replay keyed by `${provider}:${accountId}:${problemId}`. */
export function createReplayCodingService(recordings: Record<string, SubmissionProofResult>): LinkedCodingService {
  const map = new Map<string, SubmissionProofResult>(Object.entries(recordings));
  return {
    async checkAccepted(q) {
      const hit = map.get(replayKey(q));
      return hit ? { ...hit } : { status: 'not_found' };
    },
  };
}
