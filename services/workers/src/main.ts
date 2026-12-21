import { bindSignals, dbUrlOf, startService, type Env } from '../../runtime.ts';
export const startWorkers = (env: Env = process.env) =>
  startService({ name: 'workers', defaultPort: 3001, checks: (e) => [dbUrlOf(e)] }, env);
bindSignals(import.meta.url, startWorkers);
