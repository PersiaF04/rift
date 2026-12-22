import { AppealRequestSchema } from '@rift/contracts';
import type { SessionSigner } from '../../accounts/session.ts';
import { HttpError } from '../../http/router.ts';
import type { Route, RouteCtx } from '../../http/router.ts';
import { explainAppeal, raiseAppeal } from './appeals.ts';
import type { AppealDeps, AppealProof } from './appeals.ts';

/** Narrow port: the proof an appeal is about, or null when unknown. */
export interface ProofLookup { find(proofId: string): Promise<AppealProof | null> }
export type AppealRouteDeps = { appeals: AppealDeps; sessions: SessionSigner; proofs: ProofLookup };

const STATUS: Record<string, number> = {
  invalid_key: 400, missing_household: 400, not_owner: 403, not_found: 404,
  not_rejected: 409, already_decided: 409, idempotency_conflict: 409, route_mismatch: 409,
};
const fail = (code: string): never => { throw new HttpError(STATUS[code] ?? 400, code); };

/**
 * `/v1` appeal routes (raise, explain). They do not set `idempotent`: the router would replay a stored
 * reply before authenticating and key on the route template. Instead the store key is `${playerId}:${header}`,
 * so the appeals unique constraint decides duplicates per player.
 */
export function appealRoutes(deps: AppealRouteDeps): Route[] {
  const playerOf = (ctx: RouteCtx): string => {
    const m = /^Bearer (.+)$/.exec(String(ctx.headers.authorization ?? ''));
    const id = m ? deps.sessions.verify(m[1]) : null;
    if (!id) throw new HttpError(401, 'unauthorized');
    return id;
  };
  return [
    {
      method: 'POST',
      path: '/v1/appeals',
      async handle(ctx) {
        const playerId = playerOf(ctx);
        const parsed = AppealRequestSchema.safeParse(ctx.body);
        if (!parsed.success) throw new HttpError(400, 'invalid_request');
        const key = ctx.headers['idempotency-key'];
        if (typeof key !== 'string' || !/^[A-Za-z0-9_.:-]{8,128}$/.test(key)) throw new HttpError(400, 'idempotency_key_required');
        const proof = await deps.proofs.find(parsed.data.proofId);
        if (!proof) return fail('not_found');
        if (proof.playerId !== playerId) return fail('not_owner');
        // The server picks the route; the client can never claim one.
        const route = proof.householdId ? 'housemate' : 'council';
        const r = await raiseAppeal(deps.appeals, { proof, playerId, idempotencyKey: `${playerId}:${key}`, route });
        if (!r.ok) return fail(r.error);
        return { status: r.created ? 201 : 200, body: { appealId: r.appeal.appealId, proofId: r.appeal.proofId, status: r.appeal.status, route: r.appeal.route } };
      },
    },
    {
      method: 'GET',
      path: '/v1/appeals/:appealId',
      async handle(ctx) {
        const playerId = playerOf(ctx);
        const appeal = await deps.appeals.store.get(ctx.params.appealId);
        // Strangers get 404, never a hint that the appeal exists.
        if (!appeal || appeal.playerId !== playerId) return fail('not_found');
        return { status: 200, body: await explainAppeal(deps.appeals, appeal.appealId) };
      },
    },
  ];
}
