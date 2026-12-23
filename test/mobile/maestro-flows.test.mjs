import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { nextTutorialStep, tutorial, tutorialComplete } from "../../apps/mobile/src/flow/onboardingSteps.ts";
import { destination, initialParams, pathFor } from "../../apps/mobile/src/navigation/linking.ts";
import { initialRoute, route, routes } from "../../apps/mobile/src/navigation/routes.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { afterSend, appealView, initialAppeal, resultProofId } from "../../apps/mobile/src/result/verdict.ts";
import { welcomeContent } from "../../apps/mobile/src/screens/content.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const root = resolve(import.meta.dirname, "../..");
const dir = resolve(root, "apps/mobile/.maestro");
const app = JSON.parse(readFileSync(resolve(root, "apps/mobile/app.json"), "utf8")).expo;
const byPath = new Map(routes.map((r) => [pathFor(r.name), r.name]));
const required = ["onboarding.yaml", "clear-rift.yaml", "appeal.yaml", "claim-rota-turn.yaml"];

function parseFlow(file) {
  const [header, body] = readFileSync(resolve(dir, file), "utf8").split(/\n---\n/);
  assert.ok(body, `${file}: missing ---`);
  const steps = body.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => {
    const m = l.match(/^-\s*(launchApp|openLink|assertVisible|tapOn):(?:\s*(?:\{ clearState: true \}|"([^"]+)"))?$/);
    assert.ok(m, `${file}: bad step "${l}"`);
    return { cmd: m[1], arg: m[2] };
  });
  return { appId: header.match(/^appId:\s*(\S+)/m)?.[1], tags: [...header.matchAll(/^\s*-\s*(\S+)/gm)].map((m) => m[1]), steps };
}

function loadedView(s, loaded) {
  const r = route(s.name);
  const v = s.name === "Result" && s.appeal ? appealView(s.appeal) : null;
  const primary = r.primary?.label;
  const extra = v ? [v.title, v.note, v.action] : [];
  return { texts: [r.title, ...loaded.data.lines, primary, ...extra].filter(Boolean), buttons: [primary, v?.action].filter(Boolean) };
}

async function screenView(s, provider, lens) {
  if (s.name === "Welcome" || s.name === "CameraPriming") {
    const w = welcomeContent(s.name, s.params?.page);
    return { texts: [w.step, w.title, w.body, w.primary, w.secondary].filter(Boolean), buttons: [w.primary, w.secondary] };
  }
  if (s.name === "Tutorial") {
    const t = tutorial[s.step];
    return { texts: [t.kicker, t.title, t.body, t.action], buttons: [t.action] };
  }
  const loaded = await loadScreen(s.name, provider, lens);
  assert.equal(loaded.kind, "ready", `${s.name} not ready`);
  return loadedView(s, loaded);
}

async function openLinkStep(arg, file, provider) {
  assert.ok(arg.startsWith(`${app.scheme}://`), `${file}: bad scheme ${arg}`);
  const name = byPath.get(arg.slice(app.scheme.length + 3));
  assert.ok(name, `${file}: unknown route ${arg}`);
  const verdict = name === "Result" ? await provider.getVerdict(resultProofId) : null;
  return { name, params: undefined, step: 0, appeal: verdict?.ok ? initialAppeal(verdict.value) : null };
}

async function runStep(s, { cmd, arg }, file, provider, lens) {
  if (cmd === "launchApp") return { name: initialRoute, params: initialParams, step: 0, appeal: null };
  if (cmd === "openLink") return openLinkStep(arg, file, provider);
  const view = await screenView(s, provider, lens);
  if (cmd === "assertVisible") { assert.ok(view.texts.includes(arg), `${file}: "${arg}" not on ${s.name}`); return s; }
  assert.ok(view.buttons.includes(arg), `${file}: button "${arg}" not on ${s.name}`);
  if (s.name === "Result" && arg === "Appeal") return { ...s, appeal: afterSend(await provider.appeal(resultProofId, "maestro-key")) };
  if (s.name === "Tutorial") {
    const next = nextTutorialStep(s.step);
    return next === undefined ? { ...tutorialComplete, step: 0, appeal: null } : { ...s, step: next };
  }
  return { ...destination(s.name, s.params), step: 0, appeal: null };
}

test("config.yaml lists all four journeys and preview.yml wires maestro-e2e", () => {
  assert.deepEqual([...readFileSync(resolve(dir, "config.yaml"), "utf8").matchAll(/^\s*-\s*(\S+)/gm)].map((m) => m[1]), required);
  assert.match(readFileSync(resolve(root, ".github/workflows/preview.yml"), "utf8"), /maestro-e2e:[\s\S]*apps\/mobile\/\.maestro/);
});

for (const file of required) {
  test(`Maestro flow ${file} matches appId, deep links, copy and navigation`, async () => {
    const { appId, tags, steps } = parseFlow(file);
    assert.equal(appId, app.ios.bundleIdentifier);
    assert.equal(appId, app.android.package);
    const scenario = tags.includes("rejected-scenario") ? "rejected" : "normal";
    assert.equal(file === "appeal.yaml", scenario === "rejected");
    const provider = createReplayProvider({ scenario, sleep: async () => {} });
    const lens = createReplayLens();
    let s = { name: initialRoute, params: initialParams, step: 0, appeal: null };
    for (const step of steps) s = await runStep(s, step, file, provider, lens);
  });
}
