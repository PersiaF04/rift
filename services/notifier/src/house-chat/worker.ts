// House-chat worker wiring (E6.R6, #204): connects the outbox relay to the
// house-chat sink, household chat store, and text-only Telegram/WhatsApp transports.
import { createRelay, type OutboxStore, type Relay } from '../../../realtime/src/relay/relay.ts';
import type { Env } from '../../../runtime.ts';
import { createHouseChatSink, type ChatChannel, type ChatTransport, type HouseChatStore } from './dispatcher.ts';
import { telegramTransportFromEnv } from './telegram.ts';
import { parseChatIdList, type FetchFn } from './transport-guard.ts';
import { whatsAppTransportFromEnv } from './whatsapp.ts';

export const HOUSE_CHAT_CONSUMER = 'notifier:house-chat';
export type HouseChatWorkerDeps = {
  outbox: OutboxStore; store: HouseChatStore; env?: Env; fetch?: FetchFn;
  transports?: Partial<Record<ChatChannel, ChatTransport>>;
  consumer?: string; batch?: number; maxAttempts?: number; idleMs?: number; sleep?: (ms: number) => Promise<void>;
};
export type HouseChatWorker = {
  readonly relay: Relay; readonly sink: ReturnType<typeof createHouseChatSink>;
  readonly transports: Partial<Record<ChatChannel, ChatTransport>>;
  start(): void; stop(): Promise<void>;
};

export function transportsFromEnv(env: Env, fetchFn: FetchFn = globalThis.fetch as unknown as FetchFn): Partial<Record<ChatChannel, ChatTransport>> {
  const out: Partial<Record<ChatChannel, ChatTransport>> = {};
  if (env.TELEGRAM_BOT_TOKEN?.trim()) out.telegram = telegramTransportFromEnv(env, fetchFn);
  if (env.WHATSAPP_ACCESS_TOKEN?.trim() && env.WHATSAPP_PHONE_NUMBER_ID?.trim()) out.whatsapp = whatsAppTransportFromEnv(env, fetchFn);
  return out;
}

export function createHouseChatWorker(deps: HouseChatWorkerDeps): HouseChatWorker {
  const env = deps.env ?? process.env;
  const transports = deps.transports ?? transportsFromEnv(env, deps.fetch);
  const sink = createHouseChatSink({
    store: deps.store, transports,
    allowLiveChats: env.HOUSE_CHAT_ALLOW_LIVE === 'true',
    allowedTestChatIds: parseChatIdList(env.HOUSE_CHAT_TEST_CHAT_IDS),
  });
  const relay = createRelay({
    consumer: deps.consumer ?? HOUSE_CHAT_CONSUMER, store: deps.outbox, sinks: [sink],
    ...(deps.batch !== undefined ? { batch: deps.batch } : {}), ...(deps.maxAttempts !== undefined ? { maxAttempts: deps.maxAttempts } : {}),
    ...(deps.idleMs !== undefined ? { idleMs: deps.idleMs } : {}), ...(deps.sleep !== undefined ? { sleep: deps.sleep } : {}),
  });
  let controller: AbortController | null = null, running: Promise<void> | null = null;
  return {
    relay, sink, transports,
    start() { if (!controller) { controller = new AbortController(); running = relay.run(controller.signal); } },
    async stop() { if (!controller) return; controller.abort(); const done = running; controller = null; running = null; await done; },
  };
}
