import { judgeProof, type JudgeDeps, type JudgeOutcome } from './judge.ts';

/** Claims and judges jobs until the queue is empty or `max` is reached. No transaction is open here:
 *  `claim` commits before the model call and `ack`/`fail` run after it. A job that throws (say `ack`
 *  hits a DB error) is reported pending and the loop moves on; its lease expiry redelivers it. */
export async function runJudgeLoop(deps: JudgeDeps, max = 100): Promise<JudgeOutcome[]> {
  const out: JudgeOutcome[] = [];
  for (let i = 0; i < max; i++) {
    const claimed = await deps.queue.claim();
    if (!claimed) break;
    try {
      out.push(await judgeProof(claimed, deps));
    } catch {
      out.push({ kind: 'pending', reason: 'judge_error' });
    }
  }
  return out;
}
