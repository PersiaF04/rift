// Fixture and replay loading for the proof verification gate (issue #8, slice 1).
// Pure parsing; file access goes through an injected reader so tests use fakes.
import type { TaskType } from '../../packages/rules/src/types.ts';
import { CHEAT_KINDS } from '../../packages/rules/src/gate.ts';
import type { CheatKind } from '../../packages/rules/src/gate.ts';

export { CHEAT_KINDS };
export type { CheatKind };
export const TASK_TYPES: readonly TaskType[] = ['chore', 'study', 'workout', 'reading', 'coding'];
export type Scope = 'synthetic' | 'study';

export interface Fixture {
  id: string;
  taskType: TaskType;
  label: 'genuine' | 'cheat';
  cheatKind: CheatKind | null;
  consent: { consentId: string; grantedAt: string; scope: Scope };
  before: string;
  after: string;
}
export interface Recording { verdict: 'approve' | 'reject'; costUsd: number }
export interface Replay { provenance: { source: string; pipelineVersion: string }; verdicts: Record<string, Recording> }
export interface FixtureFs { readFile(path: string): Promise<string> }

export class FixtureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FixtureError';
  }
}

const fail = (m: string): never => {
  throw new FixtureError(m);
};
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, what: string): string => (typeof v === 'string' && v.length > 0 ? v : fail(`${what} must be a non-empty string`));

function parseConsent(c: unknown, at: (m: string) => string): Fixture['consent'] {
  if (!isObj(c)) return fail(at('consent record is required'));
  const consentId = str(c.consentId, at('consent.consentId'));
  const grantedAt = str(c.grantedAt, at('consent.grantedAt'));
  if (Number.isNaN(Date.parse(grantedAt))) fail(at('consent.grantedAt must be a date'));
  if (c.scope !== 'synthetic' && c.scope !== 'study') fail(at('consent.scope must be synthetic or study'));
  return { consentId, grantedAt, scope: c.scope as Scope };
}

function parseCheatKind(label: Fixture['label'], rawKind: unknown, at: (m: string) => string): CheatKind | null {
  const kind = rawKind ?? null;
  if (label === 'cheat' && !CHEAT_KINDS.includes(kind as CheatKind)) fail(at('a cheat needs a valid cheatKind'));
  if (label === 'genuine' && kind !== null) fail(at('a genuine fixture cannot have a cheatKind'));
  return kind as CheatKind | null;
}

export function parseFixture(raw: unknown): Fixture {
  if (!isObj(raw)) return fail('fixture must be an object');
  const id = str(raw.id, 'id');
  const at = (m: string) => `${id}: ${m}`;
  if (!TASK_TYPES.includes(raw.taskType as TaskType)) fail(at('unknown taskType'));
  if (raw.label !== 'genuine' && raw.label !== 'cheat') fail(at('label must be genuine or cheat'));
  const label = raw.label as Fixture['label'];
  return {
    id,
    taskType: raw.taskType as TaskType,
    label,
    cheatKind: parseCheatKind(label, raw.cheatKind, at),
    consent: parseConsent(raw.consent, at),
    before: str(raw.before, at('before')),
    after: str(raw.after, at('after')),
  };
}

/** Reads `<dir>/fixtures.jsonl`: one fixture per line, blank lines ignored, ids unique. */
export async function loadFixtures(dir: string, fs: FixtureFs): Promise<Fixture[]> {
  const text = await fs.readFile(`${dir}/fixtures.jsonl`);
  const seen = new Set<string>();
  return text
    .split('\n')
    .filter((l) => l.trim())
    .map((line, i) => {
      let json: unknown;
      try {
        json = JSON.parse(line);
      } catch {
        return fail(`line ${i + 1}: not valid JSON`);
      }
      const f = parseFixture(json);
      if (seen.has(f.id)) fail(`duplicate fixture id ${f.id}`);
      seen.add(f.id);
      return f;
    });
}

function parseRecording(id: string, r: unknown): Recording {
  if (!isObj(r)) return fail(`${id}: recording must be an object`);
  if (r.verdict !== 'approve' && r.verdict !== 'reject') fail(`${id}: verdict must be approve or reject`);
  if (typeof r.costUsd !== 'number' || !Number.isFinite(r.costUsd) || r.costUsd < 0) fail(`${id}: costUsd must be a finite number >= 0`);
  return { verdict: r.verdict as Recording['verdict'], costUsd: r.costUsd as number };
}

export async function loadReplay(path: string, fs: FixtureFs): Promise<Replay> {
  let json: unknown;
  try {
    json = JSON.parse(await fs.readFile(path));
  } catch {
    return fail('replay is not valid JSON');
  }
  if (!isObj(json) || !isObj(json.provenance) || !isObj(json.verdicts)) return fail('replay needs provenance and verdicts');
  const provenance = { source: str(json.provenance.source, 'provenance.source'), pipelineVersion: str(json.provenance.pipelineVersion, 'provenance.pipelineVersion') };
  // Null prototype: ids like `__proto__` or `constructor` are plain own entries.
  const verdicts: Record<string, Recording> = Object.create(null);
  for (const [id, r] of Object.entries(json.verdicts)) verdicts[id] = parseRecording(id, r);
  return { provenance, verdicts };
}

/** Every fixture needs a recording; gaps are errors, never silently skipped. */
export function requireRecordings(fixtures: Fixture[], replay: Replay): void {
  for (const f of fixtures) if (!Object.hasOwn(replay.verdicts, f.id)) fail(`no recording for fixture ${f.id}`);
}
