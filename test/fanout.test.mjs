import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const root = resolve(import.meta.dirname, '..');
const rootPkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

function makeFixture(failB = false) {
  const dir = mkdtempSync(join(tmpdir(), 'rift-fanout-'));
  const write = (rel, content) => {
    const p = join(dir, rel);
    mkdirSync(resolve(p, '..'), { recursive: true });
    writeFileSync(p, content);
  };
  write('package.json', JSON.stringify({
    name: 'fanout-fixture',
    private: true,
    type: 'module',
    workspaces: rootPkg.workspaces,
    scripts: { 'test:root': rootPkg.scripts['test:root'], test: rootPkg.scripts.test },
  }));
  write('test/root.test.mjs', `import { writeFileSync } from 'node:fs';\nimport { test } from 'node:test';\ntest('root', () => writeFileSync('root.ran', '1'));\n`);
  write('packages/a/package.json', JSON.stringify({
    name: '@fx/a',
    version: '0.1.0',
    scripts: { test: `node -e "require('node:fs').writeFileSync('ran', '1')"` },
  }));
  write('packages/b/package.json', JSON.stringify({
    name: '@fx/b',
    version: '0.1.0',
    scripts: { test: failB ? 'node -e "process.exit(1)"' : `node -e "require('node:fs').writeFileSync('ran', '1')"` },
  }));
  write('packages/c/package.json', JSON.stringify({ name: '@fx/c', version: '0.1.0' }));
  return dir;
}

test('root test script fans out to workspaces and CI runs typecheck, lint, and test on ubuntu-latest', () => {
  assert.match(rootPkg.scripts.test, /npm test --workspaces --if-present/);
  const ci = readFileSync(resolve(root, '.github/workflows/ci.yml'), 'utf8');
  for (const needle of ['runs-on: ubuntu-latest', 'npm ci', 'typecheck:', 'npm run typecheck', 'lint:', 'npm run lint', 'test:', 'npm test']) {
    assert.ok(ci.includes(needle), `ci.yml missing ${needle}`);
  }
});

const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('NODE_TEST') && !k.startsWith('npm_')),
);

test('npm test runs root and every workspace with a test script, skips others, and fails on error', () => {
  const okDir = makeFixture(false);
  try {
    execFileSync('npm', ['test'], { cwd: okDir, env: cleanEnv, stdio: 'pipe' });
    assert.equal(existsSync(join(okDir, 'root.ran')), true);
    assert.equal(existsSync(join(okDir, 'packages/a/ran')), true);
    assert.equal(existsSync(join(okDir, 'packages/b/ran')), true);
  } finally {
    rmSync(okDir, { recursive: true, force: true });
  }

  const badDir = makeFixture(true);
  try {
    assert.throws(() => execFileSync('npm', ['test'], { cwd: badDir, env: cleanEnv, stdio: 'pipe' }));
  } finally {
    rmSync(badDir, { recursive: true, force: true });
  }
});
