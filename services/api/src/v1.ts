import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createPgDeletionScheduler } from './account/pg-deletion.ts';
import { deletionRoutes } from './account/routes.ts';
import { offerPlan, offerRoutes } from './billing/index.ts';
import type { OfferEnv } from './billing/index.ts';
import { accountRoutes, createPgAccountStore, createSessionSigner } from './accounts/index.ts';
import type { Db } from './db/ports.ts';
import { createPgProblemReports, feedbackRoutes } from './feedback/index.ts';
import { createRouter } from './http/router.ts';
import type { Router } from './http/router.ts';
import { dbIdempotency, inIdempotentTx } from './idempotency.ts';
import { createPgKeeperSettings, keeperSettingsRoutes } from './keeper/index.ts';
import { createPgLinkedServices, linkedServiceRoutes } from './linked/index.ts';
import { createPgLedgerStore, createPgShareLinkStore, ledgerRoutes, ledgerShareRoutes, webOrigin } from './ledger/index.ts';
import { createPgInbox, createPgNotificationSettings, inboxRoutes, notificationSettingsRoutes } from './notifications/index.ts';
import { createPgPlayHistory, createPgProgressReader, createPgTrialStore, echoRoutes, statusRoutes, trialRoutes } from './modules/progression/index.ts';
import {
  appealListRoutes, appealRoutes, createPgAppealStore, createPgProofIntake, createPgProofLookup, createPgProofRifts, createPgVerdictReader, nonceRoutes,
  proofRiftTitles, verdictRoutes,
} from './modules/proof/index.ts';
import { acceptRoutes, boardRoutes, createPgCustomQuestStore, createPgRiftStarts, createVerificationGate, dailyBoard, loadCatalogue, questRoutes } from './modules/quests-rota/index.ts';
import type { Chore } from './modules/quests-rota/index.ts';
import { createPgExportRequests, createPgPrivacyFacts, exportRequestRoutes, privacySummaryRoutes } from './privacy/index.ts';
import { createPgDuelOpponents, createPgDuelStore, createPgSocialReader, duelActionRoutes, duelRoutes, socialRoutes } from './modules/social/index.ts';
import { createPgProfileStore, profileRoutes } from './profile/index.ts';

/** The chore catalogue the image ships (`.dockerignore` keeps `fixtures/chores`); read once; a failed read is retried. */
export const CATALOGUE_PATH = resolve(import.meta.dirname, '../../../fixtures/chores/catalogue.jsonl');
const once = <T>(load: () => Promise<T>) => { let p: Promise<T> | undefined; return () => (p ??= load().catch((e: unknown) => { p = undefined; throw e; })); };

/**
 * WEB_ORIGIN: the web app's origin, which share links point at; unset, `POST /v1/ledger/:id/share` isn't served.
 * BILLING_*: the plan the paywall offers (`offerPlan`); unset, `GET /v1/billing/offer` isn't served.
 */
export type V1Env = { SESSION_SECRET?: string | undefined; WEB_ORIGIN?: string | undefined } & OfferEnv;

/**
 * The `/v1` business API on Postgres. Without SESSION_SECRET (from the host's secret store) no bearer token can be
 * minted or checked, so it returns undefined and the server serves only health and flags rather than failing to boot.
 */
export function createV1(db: Db, env: V1Env, now: () => number = Date.now): Router | undefined {
  const secret = env.SESSION_SECRET?.trim();
  if (!secret) return undefined;
  const sessions = createSessionSigner(secret, now);
  const catalogue = once((): Promise<Chore[]> => loadCatalogue(CATALOGUE_PATH, { readFile: (p) => readFile(p, 'utf8') }));
  // Fail-closed gate: no task type has passed camera verification yet, so the board offers housemate proof.
  const gate = createVerificationGate();
  const onBoard = async (playerId: string, riftId: string, at: number) => dailyBoard(await catalogue(), gate, playerId, at).some((r) => r.id === riftId);
  // Every store runs on `keyed`: inside a keyed route it joins the key's transaction and connection, so a route never
  // checks out a second connection while holding one (a full pool would deadlock); elsewhere it is `db` itself.
  const keyed = inIdempotentTx(db);
  const starts = createPgRiftStarts(keyed);
  const progress = createPgProgressReader(keyed, now);
  const trials = { store: createPgTrialStore(keyed), now };
  const ledgers = createPgLedgerStore(keyed);
  const origin = env.WEB_ORIGIN?.trim();
  const shares = origin ? ledgerShareRoutes({ links: { ledgers, links: createPgShareLinkStore(keyed), now }, sessions, origin: webOrigin(origin) }) : [];
  const plan = offerPlan(env);
  const offer = plan ? offerRoutes({ plan, sessions }) : [];
  const appeals = createPgAppealStore(keyed);
  const profiles = createPgProfileStore(keyed);
  const duels = createPgDuelStore(keyed);
  const riftNames = async () => new Map((await catalogue()).map((c) => [c.id, c.name]));
  return createRouter([
    ...accountRoutes({ accounts: { store: createPgAccountStore(keyed), now }, sessions }),
    ...statusRoutes({ progress, sessions, now }),
    ...trialRoutes({ trials, progress, sessions, now }),
    ...echoRoutes({ history: createPgPlayHistory(keyed), sessions, choreName: async (id) => (await riftNames()).get(id) }),
    ...boardRoutes({ catalogue, gate, sessions, now }),
    ...acceptRoutes({ onBoard, starts, sessions, now }),
    ...questRoutes({ store: createPgCustomQuestStore(keyed), gate, sessions, now }),
    ...profileRoutes({ store: profiles, progress, sessions, now }),
    ...keeperSettingsRoutes({ store: createPgKeeperSettings(keyed), sessions, now }),
    ...notificationSettingsRoutes({ store: createPgNotificationSettings(keyed), sessions, now }),
    ...inboxRoutes({ store: createPgInbox(keyed), sessions }),
    ...linkedServiceRoutes({ store: createPgLinkedServices(keyed), sessions }),
    ...socialRoutes({ reader: createPgSocialReader(keyed), sessions, now }),
    ...duelRoutes({
      duels, opponents: createPgDuelOpponents(keyed),
      handle: async (id) => (await profiles.get(id))?.handle, sessions, now,
    }),
    ...duelActionRoutes({ duels, sessions, now }),
    ...ledgerRoutes({ store: ledgers, sessions }),
    ...shares,
    ...offer,
    ...privacySummaryRoutes({ facts: createPgPrivacyFacts(keyed), progress, sessions }),
    ...exportRequestRoutes({ store: createPgExportRequests(keyed), sessions, newId: randomUUID, now }),
    ...feedbackRoutes({ reports: createPgProblemReports(keyed, randomUUID), sessions, now }),
    ...appealListRoutes({ store: appeals, titles: proofRiftTitles(createPgProofRifts(keyed), riftNames), sessions }),
    ...appealRoutes({ appeals: { store: appeals, now }, sessions, proofs: createPgProofLookup(keyed) }),
    ...deletionRoutes({ store: createPgDeletionScheduler(keyed), sessions, now }),
    ...nonceRoutes({ opened: (p, r, at) => starts.opened(p, r, at), nonces: { store: createPgProofIntake(keyed).nonces, now }, sessions }),
    ...verdictRoutes({ verdicts: createPgVerdictReader(keyed), sessions }),
  ], { idempotency: dbIdempotency(db) });
}
