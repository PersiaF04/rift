import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { ESLint } from 'eslint';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');
const readJson = (rel) => JSON.parse(readFileSync(resolve(root, rel), 'utf8'));

function resolveTsconfig(rel) {
  const filePath = resolve(root, rel);
  const { config, error } = ts.readConfigFile(filePath, ts.sys.readFile);
  assert.equal(error, undefined, rel);
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, dirname(filePath));
  assert.deepEqual(parsed.errors, [], rel);
  return parsed.options;
}

test('root workspaces and strict tsconfig.base.json are configured', () => {
  assert.deepEqual(readJson('package.json').workspaces, ['apps/*', 'packages/*', 'services/*']);
  const base = readJson('tsconfig.base.json').compilerOptions;
  assert.equal(base.strict, true);
  assert.equal('module' in base, false);
  assert.equal('moduleResolution' in base, false);
});

test('each workspace resolves strict mode with its own module settings', () => {
  const cases = [
    ['apps/mobile/tsconfig.json', ts.ModuleKind.Preserve, ts.ModuleResolutionKind.Bundler],
    ['packages/contracts/tsconfig.json', ts.ModuleKind.NodeNext, ts.ModuleResolutionKind.NodeNext],
    ['packages/rules/tsconfig.json', ts.ModuleKind.ESNext, ts.ModuleResolutionKind.Bundler],
    ['services/api/tsconfig.json', ts.ModuleKind.NodeNext, ts.ModuleResolutionKind.NodeNext],
    ['services/realtime/tsconfig.json', ts.ModuleKind.NodeNext, ts.ModuleResolutionKind.NodeNext],
  ];
  for (const [rel, mod, res] of cases) {
    const opts = resolveTsconfig(rel);
    assert.deepEqual([opts.strict, opts.module, opts.moduleResolution], [true, mod, res], rel);
  }
});

test('ESLint enforces complexity 10, max-lines 400 (no skip), and no-explicit-any', async () => {
  const eslint = new ESLint({ cwd: root });
  const cfg = await eslint.calculateConfigForFile('packages/rules/src/rank.ts');
  assert.deepEqual(cfg.rules.complexity, [2, 10]);
  assert.deepEqual(cfg.rules['max-lines'], [2, { max: 400 }]);
  assert.equal(cfg.rules['@typescript-eslint/no-explicit-any'][0], 2);

  const filePath = 'packages/rules/src/_tmp.ts';
  const branchy = `export function f(x: number): number {\n${Array.from({ length: 10 }, (_, i) => `  if (x === ${i}) return ${i};`).join('\n')}\n  return -1;\n}\n`;
  assert.ok((await eslint.lintText(branchy, { filePath }))[0].messages.some((m) => m.ruleId === 'complexity'));
  const padded = `${Array.from({ length: 100 }, (_, i) => (i % 2 ? '' : '// pad')).join('\n')}\n${Array.from({ length: 301 }, (_, i) => `export const v${i} = ${i};`).join('\n')}\n`;
  assert.ok((await eslint.lintText(padded, { filePath }))[0].messages.some((m) => m.ruleId === 'max-lines'));
  assert.ok((await eslint.lintText('export const bad: any = 1;\n', { filePath }))[0].messages.some((m) => m.ruleId === '@typescript-eslint/no-explicit-any'));
  assert.deepEqual((await eslint.lintText('export const ok = 1;\n', { filePath }))[0].messages, []);
});

// #157: ratchet for the stricter checks left out of tsconfig.base.json. Workspaces that
// typecheck cleanly with them opt in here; apps/mobile and services/api's
// noUncheckedIndexedAccess still have errors and are tracked on the issue.
test('workspaces that pass them resolve noUncheckedIndexedAccess and exactOptionalPropertyTypes', () => {
  const cases = [
    ['apps/web/tsconfig.json', true, true],
    ['packages/contracts/tsconfig.json', true, true],
    ['packages/rules/tsconfig.json', true, true],
    ['services/api/tsconfig.json', undefined, true],
    ['services/notifier/tsconfig.json', true, true],
    ['services/realtime/tsconfig.json', true, true],
    ['services/workers/tsconfig.json', true, true],
  ];
  for (const [rel, nuia, eopt] of cases) {
    const opts = resolveTsconfig(rel);
    assert.deepEqual([opts.noUncheckedIndexedAccess, opts.exactOptionalPropertyTypes], [nuia, eopt], rel);
  }
});
