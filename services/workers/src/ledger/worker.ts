// Async weekly Ledger worker (E8.R4). Off the critical path, cached, cost-capped,
// and sheddable under load. All I/O is injected behind ports so tests use fakes.
import { buildPanelPlan, fallbackNarration, type LedgerEvent, type PanelDraft } from './plan.ts';

export interface LedgerPanel extends PanelDraft { narration: string; costUsd: number; }
export interface Ledger { playerId: string; weekId: string; panels: LedgerPanel[]; totalCostUsd: number; generatedAt: string; }
export interface LedgerJob { id: string; playerId: string; weekId: string; sheddable: true; }

export interface EventSource { listWeekEvents(playerId: string, weekId: string): Promise<LedgerEvent[]>; }
export interface LedgerCache { get(playerId: string, weekId: string): Promise<Ledger | null>; set(ledger: Ledger): Promise<void>; }
export interface PanelNarrator {
  estimateCostUsd(panel: PanelDraft): number;
  narrate(panel: PanelDraft, maxCostUsd: number): Promise<{ text: string; costUsd: number }>;
}
export interface JobQueue {
  dequeue(): Promise<LedgerJob | null>;
  ack(jobId: string): Promise<void>;
  nack(jobId: string, error: string): Promise<void>;
}

export interface LedgerWorkerDeps {
  events: EventSource; cache: LedgerCache; narrator: PanelNarrator; queue: JobQueue;
  costCeilingUsd?: number; shedLoad?: () => boolean; now?: () => Date;
  sleep?: (ms: number) => Promise<void>; idleMs?: number;
}

export interface LedgerWorker {
  generate(playerId: string, weekId: string): Promise<{ ledger: Ledger; cached: boolean }>;
  tick(): Promise<boolean>;
  run(signal: AbortSignal): Promise<void>;
}

export const DEFAULT_COST_CEILING_USD = 0.05;

export function createLedgerWorker(deps: LedgerWorkerDeps): LedgerWorker {
  const ceiling = deps.costCeilingUsd ?? DEFAULT_COST_CEILING_USD;
  if (!Number.isFinite(ceiling) || ceiling < 0) throw new RangeError('costCeilingUsd must be >= 0');
  const now = deps.now ?? (() => new Date());
  const idleMs = deps.idleMs ?? 200;
  const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));

  async function generate(playerId: string, weekId: string): Promise<{ ledger: Ledger; cached: boolean }> {
    const hit = await deps.cache.get(playerId, weekId);
    if (hit) return { ledger: hit, cached: true };
    const plan = buildPanelPlan(await deps.events.listWeekEvents(playerId, weekId));
    const panels: LedgerPanel[] = [];
    let total = 0;
    for (const draft of plan) {
      const remaining = Math.max(0, ceiling - total);
      const est = Math.max(0, deps.narrator.estimateCostUsd(draft));
      let narration = fallbackNarration(draft), costUsd = 0;
      if (est <= remaining + 1e-9) {
        try {
          const res = await deps.narrator.narrate(draft, remaining);
          const ok = Number.isFinite(res.costUsd) && res.costUsd >= 0 && total + res.costUsd <= ceiling + 1e-9;
          if (ok && res.text.trim().length > 0) { narration = res.text.trim(); costUsd = res.costUsd; }
        } catch { /* vendor outage degrades to deterministic Keeper copy */ }
      }
      total = Number((total + costUsd).toFixed(6));
      panels.push({ ...draft, narration, costUsd });
    }
    const ledger: Ledger = { playerId, weekId, panels, totalCostUsd: total, generatedAt: now().toISOString() };
    await deps.cache.set(ledger);
    return { ledger, cached: false };
  }

  async function tick(): Promise<boolean> {
    if (deps.shedLoad?.()) return false;
    const job = await deps.queue.dequeue();
    if (!job) return false;
    try {
      await generate(job.playerId, job.weekId);
      await deps.queue.ack(job.id);
    } catch (e) {
      await deps.queue.nack(job.id, e instanceof Error ? e.message : String(e));
    }
    return true;
  }

  async function run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) if (!(await tick())) await sleep(idleMs);
  }

  return { generate, tick, run };
}
