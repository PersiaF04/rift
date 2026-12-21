// Shared text-only transport guard (E6.R6): test chats only until launch, never media, bounded text.
import type { ChatChannel, TextChatMessage } from './dispatcher.ts';

export type FetchFn = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
export type ChatGuardConfig = { allowLiveChats?: boolean; allowedTestChatIds: ReadonlySet<string> };

export const MAX_TEXT_LENGTH = 4096;

export class ChatTransportError extends Error {
  readonly retryable: boolean;
  constructor(message: string, retryable: boolean) {
    super(message);
    this.retryable = retryable;
    this.name = 'ChatTransportError';
  }
}

export function assertSendable(channel: ChatChannel, message: TextChatMessage, guard: ChatGuardConfig): void {
  if (message.channel !== channel) throw new ChatTransportError(`${channel} transport got a ${message.channel} message`, false);
  if (!guard.allowLiveChats && !guard.allowedTestChatIds.has(message.chatId)) {
    throw new ChatTransportError(`${channel} chat is not an allowlisted test chat`, false);
  }
  if (typeof message.text !== 'string' || message.text.trim().length === 0) throw new ChatTransportError('empty house-chat text', false);
  if (message.text.length > MAX_TEXT_LENGTH) throw new ChatTransportError('house-chat text too long', false);
}

export function parseChatIdList(raw: string | undefined): ReadonlySet<string> {
  return new Set((raw ?? '').split(',').map((s) => s.trim()).filter((s) => s.length > 0));
}

export function requireEnv(env: Record<string, string | undefined>, name: string): string {
  const v = env[name]?.trim();
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

export const isRetryableStatus = (status: number): boolean => status === 429 || status >= 500;
