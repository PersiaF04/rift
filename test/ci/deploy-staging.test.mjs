import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SERVICES = [
  ['api', 3000, true], ['workers', 3001, false], ['notifier', 3002, false], ['realtime', 3003, true],
];
const workflow = readFileSync('.github/workflows/deploy-staging.yml', 'utf8');

test('every service has a fly.toml targeting lhr, its Dockerfile target, and health checks', () => {
  for (const [name, port, http] of SERVICES) {
    const cfg = readFileSync(`services/${name}/fly.toml`, 'utf8');
    assert.match(cfg, new RegExp(`^app\\s*=\\s*'rift-staging-${name}'`, 'm'));
    assert.match(cfg, /^primary_region\s*=\s*'lhr'/m);
    assert.match(cfg, new RegExp(`build-target\\s*=\\s*'${name}'`));
    assert.match(cfg, /path\s*=\s*'\/readyz'/);
    assert.match(cfg, new RegExp(`port\\s*=\\s*${port}[\\s\\S]*path\\s*=\\s*'/${http ? 'healthz' : 'readyz'}'`));
    if (http) assert.match(cfg, new RegExp(`internal_port\\s*=\\s*${port}`));
    assert.doesNotMatch(cfg, /postgres:\/\/|rediss:\/\/|fo1_/i);
  }
  assert.match(readFileSync('services/api/fly.toml', 'utf8'), /\[deploy\][\s\S]*release_command\s*=.*DATABASE_URL_DIRECT.*migrate\.ts/);
});

test('deploy-staging workflow targets staging on push to main and skips cleanly when secrets are missing', () => {
  assert.match(workflow, /push:\s*\n\s*branches:\s*\[main\]/);
  assert.equal((workflow.match(/^\s+environment:\s*staging$/gm) ?? []).length, 2);
  assert.match(workflow, /if:\s*needs\.check-secrets\.outputs\.ready == 'true'/);
  assert.match(workflow, /Skipping staging deploy: missing staging environment secrets/);
  assert.doesNotMatch(workflow, /^\s+if:.*[^a-zA-Z0-9_-]secrets\./m);
});

test('deploy-staging workflow reads only the four staging secrets and deploys api first', () => {
  const expected = ['DATABASE_URL', 'DATABASE_URL_DIRECT', 'FLY_API_TOKEN', 'REDIS_URL'];
  const referenced = [...new Set([...workflow.matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(referenced, expected);
  assert.match(workflow, /flyctl secrets set --app rift-staging-api --stage/);
  assert.match(workflow, /flyctl deploy --config services\/api\/fly\.toml/);
  assert.match(workflow, /for svc in workers notifier realtime; do/);
  assert.doesNotMatch(workflow, /postgres:\/\/|rediss:\/\/|fo1_/i);
});
