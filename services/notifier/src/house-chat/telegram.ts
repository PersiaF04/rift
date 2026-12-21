// Telegram Bot API transport (E6.R6): sendMessage only, never sendPhoto/sendDocument.
import type { ChatTransport, TextChatMessage } from './dispatcher.ts';
import { assertSendable, ChatTransportError, isRetryableStatus, parseChatIdList, requireEnv, type ChatGuardConfig, type FetchFn } from './transport-guard.ts';

export type TelegramConfig = ChatGuardConfig & { botToken: string; fetch: FetchFn; apiBase?: string };

export function createTelegramTransport(config: TelegramConfig): ChatTransport {
  const base = config.apiBase ?? 'https://api.telegram.org';
  return {
    async send(message: TextChatMessage): Promise<void> {
      assertSendable('telegram', message, config);
      let res;
      try {
        res = await config.fetch(`${base}/bot${config.botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: message.chatId, text: message.text, link_preview_options: { is_disabled: true } }),
        });
      } catch {
        throw new ChatTransportError('telegram request failed', true);
      }
      const body = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      if (!res.ok || body?.ok !== true) throw new ChatTransportError(`telegram sendMessage failed (${res.status})`, isRetryableStatus(res.status));
    },
  };
}

export function telegramTransportFromEnv(env: Record<string, string | undefined>, fetch: FetchFn): ChatTransport {
  return createTelegramTransport({
    botToken: requireEnv(env, 'TELEGRAM_BOT_TOKEN'),
    allowedTestChatIds: parseChatIdList(env.HOUSE_CHAT_TEST_CHAT_IDS),
    allowLiveChats: env.HOUSE_CHAT_ALLOW_LIVE === 'true',
    fetch,
  });
}
