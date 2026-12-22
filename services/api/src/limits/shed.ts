import type { BudgetStore } from './ceiling.ts';
import type { AiCostClass } from './policy.ts';

export type LoadLevel = 'normal' | 'elevated' | 'critical';

export interface AiJob {
  id: string;
  cls: AiCostClass;
  reservationId: string;
  sheddable: boolean;
}

const PRIORITY: Readonly<Record<AiCostClass, number>> = { media: 0, keeper: 1, judge: 2 };

/** Media jobs are always marked sheddable first. */
export function buildMediaJob(input: { id: string; reservationId: string }): AiJob & { cls: 'media'; sheddable: true } {
  return { id: input.id, cls: 'media', reservationId: input.reservationId, sheddable: true };
}

export function shouldShed(job: Pick<AiJob, 'cls' | 'sheddable'>, load: LoadLevel): boolean {
  if (load === 'normal') return false;
  if (load === 'elevated') return job.sheddable || job.cls === 'media';
  return job.sheddable || job.cls === 'media';
}

/** Orders jobs so sheddable/media jobs are always dropped before Keeper or proof judging work. */
export function shedOrder<T extends Pick<AiJob, 'cls' | 'sheddable'>>(jobs: readonly T[]): T[] {
  return [...jobs].sort((a, b) => Number(!a.sheddable) - Number(!b.sheddable) || PRIORITY[a.cls] - PRIORITY[b.cls]);
}

export async function shedJob(store: BudgetStore, job: Pick<AiJob, 'reservationId'>): Promise<void> {
  await store.release(job.reservationId);
}
