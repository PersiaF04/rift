import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveDirectDatabaseUrl, runStagingMigrations } from '../../scripts/ci/migrate-staging.mjs';

test('resolveDirectDatabaseUrl requires a valid postgres URL and never leaks secrets', () => {
  assert.throws(() => resolveDirectDatabaseUrl({}), /DATABASE_URL_DIRECT is required/);
  assert.throws(() => resolveDirectDatabaseUrl({ DATABASE_URL_DIRECT: '   ' }), /DATABASE_URL_DIRECT is required/);
  assert.throws(() => resolveDirectDatabaseUrl({ DATABASE_URL_DIRECT: 'not-a-url-secret-123' }), (err) => {
    assert.match(err.message, /valid postgres URL/);
    assert.ok(!err.message.includes('secret-123'));
    return true;
  });
  assert.throws(() => resolveDirectDatabaseUrl({ DATABASE_URL_DIRECT: 'http://user:pw@host/db' }), /postgres or postgresql/);
  assert.equal(
    resolveDirectDatabaseUrl({ DATABASE_URL_DIRECT: 'postgresql://u:p@ep-direct.neon.tech/rift?sslmode=require' }),
    'postgresql://u:p@ep-direct.neon.tech/rift?sslmode=require',
  );
});

test('runStagingMigrations passes DATABASE_URL_DIRECT as DATABASE_URL and fails on non-zero exit', () => {
  let captured = null;
  const direct = 'postgres://u:p@ep-direct.neon.tech/rift?sslmode=require';
  const result = runStagingMigrations(
    { DATABASE_URL: 'postgres://pooled/rift', DATABASE_URL_DIRECT: direct },
    { run: (cmd, args, opts) => { captured = { cmd, args, opts }; return { status: 0 }; } },
  );
  assert.deepEqual(result, { ok: true });
  assert.deepEqual(captured.args, ['--experimental-strip-types', 'services/api/src/db/migrate.ts']);
  assert.equal(captured.opts.env.DATABASE_URL, direct);

  assert.throws(
    () => runStagingMigrations({ DATABASE_URL_DIRECT: direct }, { run: () => ({ status: 2 }) }),
    /exit code 2/,
  );
});

test('deploy-staging workflow runs Neon migrations before flyctl deploy', () => {
  const yml = readFileSync('.github/workflows/deploy-staging.yml', 'utf8');
  const migrateIdx = yml.indexOf('node scripts/ci/migrate-staging.mjs');
  const deployIdx = yml.indexOf('flyctl deploy');
  assert.ok(migrateIdx > 0, 'missing migrate-staging step');
  assert.ok(deployIdx > migrateIdx, 'migrations must run before flyctl deploy');
  assert.match(yml, /DATABASE_URL_DIRECT:\s*\$\{\{\s*secrets\.DATABASE_URL_DIRECT\s*\}\}/);
});
