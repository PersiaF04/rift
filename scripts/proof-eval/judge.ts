// Pluggable judge interface and deterministic replay judge (issue #8, slice 2).
import { FixtureError } from './fixture.ts';
import type { Fixture, Recording, Replay } from './fixture.ts';

export interface JudgeResult extends Recording { provenanceSource: string }
export type Judge = (fixture: Fixture) => Promise<JudgeResult> | JudgeResult;
export interface EvaluatedFixture extends JudgeResult { fixture: Fixture }

/** Deterministic judge backed by recorded verdicts; missing recordings throw. */
export function replayJudge(replay: Replay): Judge {
  return (fixture: Fixture): JudgeResult => {
    if (!Object.hasOwn(replay.verdicts, fixture.id)) throw new FixtureError(`no recording for fixture ${fixture.id}`);
    const { verdict, costUsd } = replay.verdicts[fixture.id];
    return { verdict, costUsd, provenanceSource: replay.provenance.source };
  };
}

export async function runJudge(fixtures: readonly Fixture[], judge: Judge): Promise<EvaluatedFixture[]> {
  const results: EvaluatedFixture[] = [];
  for (const fixture of fixtures) results.push({ fixture, ...(await judge(fixture)) });
  return results;
}
