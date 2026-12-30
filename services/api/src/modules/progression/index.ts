export const MODULE = 'progression';

export { grantOnce } from './ledger.ts';
export type { XpGrant } from './ledger.ts';

// Public port of the progression module; other modules import only this file.
export type Port = Record<string, never>;

export { createMemoryTrialStore } from './trial-store.ts';
export { createPgTrialStore, passedRankSql } from './trial-store-pg.ts';
export type { RankPromotedEvent, TrialRecord, TrialStore, TrialTaskRecord } from './trial-store.ts';
export { DEFAULT_TRIAL_TTL_MS, getActiveTrial, recordTrialProof, startTrial } from './trial.ts';
export type { RecordProofResult, StartTrialResult, TrialDeps } from './trial.ts';
export { statusRoutes } from './status-routes.ts';
export type { PlayerProgress, ProgressReader, StatusRouteDeps } from './status-routes.ts';
export { createPgProgressReader } from './progress-pg.ts';
export { trialRoutes } from './trial-routes.ts';
export type { TrialRouteDeps } from './trial-routes.ts';
export { createPgPlayHistory } from './play-history-pg.ts';
export type { HistoryEvent, PlayHistory } from './play-history-pg.ts';
export { echoRoutes } from './echo-routes.ts';
export type { AppEcho, EchoRouteDeps } from './echo-routes.ts';
