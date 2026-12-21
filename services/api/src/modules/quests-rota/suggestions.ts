import { rankRiftSuggestions } from '@rift/rules';
import type { RiftCandidate, SuggestionContext } from '@rift/rules';

export interface SuggestionStore {
  listWaitingRifts(playerId: string): Promise<readonly RiftCandidate[]>;
}

/** Loads waiting Rifts from the injected store and ranks at most three via packages/rules (E2.R5). */
export async function suggestRifts(
  store: SuggestionStore,
  ctx: SuggestionContext,
): Promise<RiftCandidate[]> {
  const candidates = await store.listWaitingRifts(ctx.playerId);
  return rankRiftSuggestions(candidates, ctx);
}
