// House-chat admin (#172): only a household lead may link, unlink or opt a chat in.
// Members and players from other households fail closed with `forbidden`. Roles come
// from an injected lookup so the notifier never reads the API's member tables itself.
import type { HouseChatLink } from './dispatcher.ts';
import type { LinkChatInput, LinkChatResult, PgHouseChatStore } from './pg-store.ts';

export type HouseholdRole = 'lead' | 'member';
export type HouseholdRoleLookup = (householdId: string, playerId: string) => Promise<HouseholdRole | null>;
export type Forbidden = { ok: false; reason: 'forbidden' };
export type OptInResult = { ok: true; link: HouseChatLink } | Forbidden | { ok: false; reason: 'not_linked' };
export type HouseChatAdminStore = Pick<PgHouseChatStore, 'link' | 'unlink' | 'setOptIn'>;

const FORBIDDEN: Forbidden = { ok: false, reason: 'forbidden' };

export function createHouseChatAdmin(store: HouseChatAdminStore, roleOf: HouseholdRoleLookup) {
  const isLead = async (householdId: string, actorId: string) => (await roleOf(householdId, actorId)) === 'lead';
  return {
    /** `linkedBy` is always the acting lead, never a caller-supplied id. */
    async link(actorId: string, input: Omit<LinkChatInput, 'linkedBy'>): Promise<LinkChatResult | Forbidden> {
      if (!(await isLead(input.householdId, actorId))) return FORBIDDEN;
      return store.link({ ...input, linkedBy: actorId });
    },
    async unlink(actorId: string, householdId: string): Promise<{ ok: true; removed: boolean } | Forbidden> {
      if (!(await isLead(householdId, actorId))) return FORBIDDEN;
      return { ok: true, removed: await store.unlink(householdId) };
    },
    async setOptIn(actorId: string, householdId: string, chatOptIn: boolean): Promise<OptInResult> {
      if (!(await isLead(householdId, actorId))) return FORBIDDEN;
      const link = await store.setOptIn(householdId, chatOptIn);
      return link ? { ok: true, link } : { ok: false, reason: 'not_linked' };
    },
  };
}
