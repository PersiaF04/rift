import { bindSignals, createPubSub, dbUrlOf, probeTcp, startService, type Env, type PubSubBus } from '../../runtime.ts';
import { createHouseChatWorker, transportsFromEnv, type HouseChatWorker, type HouseChatWorkerDeps } from './house-chat/worker.ts';

export { createHouseChatWorker, transportsFromEnv };
export { createPgHouseChatStore } from './house-chat/pg-store.ts';

export const NOTIFIER_CHANNEL = 'rift:notifications';
export type NotifierModuleOptions = { houseChat?: Omit<HouseChatWorkerDeps, 'env'> };
export interface NotifierModule {
  readonly name: 'notifier';
  readonly bus: PubSubBus;
  readonly houseChat?: HouseChatWorker;
  checkReady(): Promise<void>;
  stop(): Promise<void>;
}

export function createNotifierModule(env: Env = process.env, sharedBus?: PubSubBus, opts?: NotifierModuleOptions): NotifierModule {
  const bus = sharedBus ?? createPubSub(env.REDIS_URL);
  const unsub = bus.subscribe(NOTIFIER_CHANNEL, () => {});
  const houseChat = opts?.houseChat ? createHouseChatWorker({ env, ...opts.houseChat }) : undefined;
  houseChat?.start();
  return {
    name: 'notifier',
    bus,
    ...(houseChat ? { houseChat } : {}),
    async checkReady() {
      await probeTcp(dbUrlOf(env));
      if (bus.redisUrl) await bus.checkReady();
    },
    async stop() {
      if (houseChat) await houseChat.stop();
      unsub();
      if (!sharedBus) await bus.close();
    },
  };
}

export function startNotifier(env: Env = process.env) {
  const mod = createNotifierModule(env);
  const svc = startService({ name: mod.name, defaultPort: 3002, checkReady: () => mod.checkReady() }, env);
  return { server: svc.server, stop: async () => { await svc.stop(); await mod.stop(); } };
}
bindSignals(import.meta.url, startNotifier);
