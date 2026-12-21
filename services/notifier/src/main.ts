import { bindSignals, startService, type Env } from '../../runtime.ts';
export const startNotifier = (env: Env = process.env) =>
  startService({ name: 'notifier', defaultPort: 3002, checks: (e) => [e.DATABASE_URL] }, env);
bindSignals(import.meta.url, startNotifier);
