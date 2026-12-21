// WhatsApp Cloud API transport (E6.R6): /messages with type "text" only, never image/document.
import type { ChatTransport, TextChatMessage } from './dispatcher.ts';
import { assertSendable, ChatTransportError, isRetryableStatus, parseChatIdList, requireEnv, type ChatGuardConfig, type FetchFn } from './transport-guard.ts';

export type WhatsAppConfig = ChatGuardConfig & { accessToken: string; phoneNumberId: string; fetch: FetchFn; apiBase?: string };

export function createWhatsAppTransport(config: WhatsAppConfig): ChatTransport {
  const base = config.apiBase ?? 'https://graph.facebook.com/v21.0';
  return {
    async send(message: TextChatMessage): Promise<void> {
      assertSendable('whatsapp', message, config);
      let res;
      try {
        res = await config.fetch(`${base}/${encodeURIComponent(config.phoneNumberId)}/messages`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${config.accessToken}` },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: message.chatId,
            type: 'text',
            text: { body: message.text, preview_url: false },
          }),
        });
      } catch {
        throw new ChatTransportError('whatsapp request failed', true);
      }
      if (!res.ok) throw new ChatTransportError(`whatsapp messages failed (${res.status})`, isRetryableStatus(res.status));
    },
  };
}

export function whatsAppTransportFromEnv(env: Record<string, string | undefined>, fetch: FetchFn): ChatTransport {
  return createWhatsAppTransport({
    accessToken: requireEnv(env, 'WHATSAPP_ACCESS_TOKEN'),
    phoneNumberId: requireEnv(env, 'WHATSAPP_PHONE_NUMBER_ID'),
    allowedTestChatIds: parseChatIdList(env.HOUSE_CHAT_TEST_CHAT_IDS),
    allowLiveChats: env.HOUSE_CHAT_ALLOW_LIVE === 'true',
    fetch,
  });
}
