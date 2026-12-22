import { judgeProof, type JudgeDeps, type JudgeOutcome } from './judge.ts';

/** Claims and judges jobs until the queue is empty or `max` is reached. No transaction is open here:
 *  `claim` commits before the model call and `ack`/`fail` run after it. */
export async function runJudgeLoop(deps: JudgeDeps, max = 100): Promise<JudgeOutcome[]> {
  const out: JudgeOutcome[] = [];
  for (let i = 0; i < max; i++) {
    const claimed = await deps.queue.claim();
    if (!claimed) break;
    out.push(await judgeProof(claimed, deps));
  }
  return out;
}
