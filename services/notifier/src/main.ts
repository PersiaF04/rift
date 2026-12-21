import { bindSignals, createPubSub, dbUrlOf, probeTcp, startService, type Env, type PubSubBus } from '../../runtime.ts';

export const NOTIFIER_CHANNEL = 'rift:notifications';
export interface NotifierModule {
  readonly name: 'notifier';
  readonly bus: PubSubBus;
  checkReady(): Promise<void>;
  stop(): Promise<void>;
}

export function createNotifierModule(env: Env = process.env, sharedBus?: PubSubBus): NotifierModule {
  const bus = sharedBus ?? createPubSub(env.REDIS_URL);
  const unsub = bus.subscribe(NOTIFIER_CHANNEL, () => {});
  return {
    name: 'notifier',
    bus,
    async checkReady() {
      await probeTcp(dbUrlOf(env));
      if (bus.redisUrl) await bus.checkReady();
    },
    async stop() {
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
