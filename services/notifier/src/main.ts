import { bindSignals, dbUrlOf, startService, type Env } from '../../runtime.ts';
export const startNotifier = (env: Env = process.env) =>
  startService({ name: 'notifier', defaultPort: 3002, checks: (e) => [dbUrlOf(e)] }, env);
bindSignals(import.meta.url, startNotifier);
