// House-chat outbox sink (E6.R6): opt-in per household, test chats only until launch, text-only, idempotent by pos.
import { formatHouseChatEvent } from './format.ts';

export type ChatChannel = 'telegram' | 'whatsapp';
export type OutboxEvent = { pos: number; type: string; payload: unknown };
export type HouseChatLink = { householdId: string; channel: ChatChannel; chatId: string; chatOptIn: boolean; isTestChat: boolean };
export type TextChatMessage = { channel: ChatChannel; chatId: string; text: string; idempotencyKey: string };
export type ChatTransport = { send(message: TextChatMessage): Promise<void> };
export type HouseChatStore = {
  getLink(householdId: string): Promise<HouseChatLink | null>;
  hasDelivered(eventPos: number): Promise<boolean>;
  recordDelivery(eventPos: number, householdId: string): Promise<void>;
};
export type HouseChatSinkDeps = {
  store: HouseChatStore;
  transports: Partial<Record<ChatChannel, ChatTransport>>;
  allowLiveChats?: boolean;
  allowedTestChatIds?: ReadonlySet<string>;
};

export function createHouseChatSink(deps: HouseChatSinkDeps) {
  const allowLiveChats = deps.allowLiveChats ?? false;
  return {
    async apply(event: OutboxEvent): Promise<void> {
      const formatted = formatHouseChatEvent(event.type, event.payload);
      if (!formatted) return;
      const link = await deps.store.getLink(formatted.householdId);
      if (!link || !link.chatOptIn) return;
      if (!allowLiveChats && (!link.isTestChat || (deps.allowedTestChatIds && !deps.allowedTestChatIds.has(link.chatId)))) return;
      if (await deps.store.hasDelivered(event.pos)) return;
      const transport = deps.transports[link.channel];
      if (!transport) throw new Error(`No house-chat transport configured for ${link.channel}`);
      await transport.send({ channel: link.channel, chatId: link.chatId, text: formatted.text, idempotencyKey: `house-chat:${event.pos}` });
      await deps.store.recordDelivery(event.pos, link.householdId);
    },
  };
}
