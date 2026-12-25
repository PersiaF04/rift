import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SERVICES = [['api', 3000, true], ['workers', 3001, false], ['notifier', 3002, false], ['realtime', 3003, true]];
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
  const apiCfg = readFileSync('services/api/fly.toml', 'utf8');
  assert.doesNotMatch(apiCfg, /release_command/);
  assert.match(apiCfg, /RUN_NOTIFIER\s*=\s*'1'/);
  assert.match(apiCfg, /RUN_REALTIME\s*=\s*'1'/);
  assert.match(apiCfg, /RUN_WORKERS\s*=\s*'1'/);
  assert.match(apiCfg, /min_machines_running\s*=\s*1/);
  assert.match(apiCfg, /auto_stop_machines\s*=\s*'stop'/);
});

test('deploy-staging workflow targets staging on push to main and skips cleanly only when secrets are missing', () => {
  assert.match(workflow, /push:\s*\n\s*branches:\s*\[main\]/);
  assert.equal((workflow.match(/^\s+environment:\s*staging$/gm) ?? []).length, 2);
  assert.match(workflow, /if:\s*needs\.check-secrets\.outputs\.ready == 'true'/);
  assert.match(workflow, /Skipping staging deploy: missing staging environment secrets/);
  assert.doesNotMatch(workflow, /^\s+if:.*[^a-zA-Z0-9_-]secrets\./m);
});

test('deploy-staging deploys single rift-staging-api app, verifies 3-module /readyz, and cleans empty legacy apps', () => {
  const expected = ['DATABASE_URL', 'DATABASE_URL_DIRECT', 'FLY_API_TOKEN', 'REDIS_URL'];
  const referenced = [...new Set([...workflow.matchAll(/secrets\.([A-Z0-9_]+)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(referenced, expected);
  assert.match(workflow, /app="rift-staging-api"/);
  assert.match(workflow, /flyctl apps list --org personal --json/);
  assert.match(workflow, /flyctl apps create "\$app" --org personal/);
  assert.match(workflow, /flyctl secrets set --app "\$app" --stage/);
  assert.match(workflow, /flyctl deploy --config services\/api\/fly\.toml --dockerfile Dockerfile --build-target api --primary-region lhr --ha=false --remote-only/);
  assert.doesNotMatch(workflow, /--region\b/);
  assert.doesNotMatch(workflow, /rift-staging-(notifier|realtime|workers)/);
  assert.match(workflow, /https:\/\/\$app\.fly\.dev\/readyz/);
  assert.match(workflow, /m\.api!=='ready'\|\|m\.notifier!=='ready'\|\|m\.realtime!=='ready'/);
  assert.match(workflow, /flyctl checks list --app "\$app" --json/);
  assert.match(workflow, /node scripts\/ci\/cleanup-empty-fly-apps\.mjs/);
  // Legacy machines must be freed before deploy or the org machine limit fails mid-deploy.
  assert.ok(workflow.indexOf('cleanup-empty-fly-apps.mjs') < workflow.indexOf('flyctl deploy'));
  // --ha=false only shapes new machines; existing replicas must be scaled down first.
  assert.match(workflow, /flyctl scale count 1 --app "\$app" --yes/);
  assert.ok(workflow.indexOf('flyctl scale count') < workflow.indexOf('flyctl deploy'));
  assert.doesNotMatch(workflow, /postgres:\/\/|rediss:\/\/|fo1_/i);
});
