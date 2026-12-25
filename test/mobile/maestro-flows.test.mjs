import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { nextTutorialStep, tutorial, tutorialComplete } from "../../apps/mobile/src/flow/onboardingSteps.ts";
import { destination, initialParams, pathFor } from "../../apps/mobile/src/navigation/linking.ts";
import { initialRoute, route, routes } from "../../apps/mobile/src/navigation/routes.ts";
import { createReplayLens } from "../../apps/mobile/src/providers/replay/ReplayLens.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { afterSend, appealView, initialAppeal, resultProofId, resultTitle } from "../../apps/mobile/src/result/verdict.ts";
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

/** Onboarding screens render fixed copy, not loaded data. */
function staticView(s) {
  if (s.name === "Welcome" || s.name === "CameraPriming") {
    const w = welcomeContent(s.name, s.params?.page);
    return { texts: [w.step, w.title, w.body, w.primary, w.secondary].filter(Boolean), buttons: [w.primary, w.secondary] };
  }
  if (s.name !== "Tutorial") return null;
  const t = tutorial[s.step];
  return { texts: [t.kicker, t.title, t.body, t.action], buttons: [t.action] };
}

async function screenView(s, provider, lens) {
  const fixed = staticView(s);
  if (fixed) return fixed;
  const loaded = await loadScreen(s.name, provider, lens);
  assert.equal(loaded.kind, "ready", `${s.name} not ready`);
  const r = route(s.name);
  const { title, v } = s.name === "Result" ? await resultParts(s, provider) : { title: r.title, v: null };
  return { texts: [title, ...loaded.data.lines, r.primary?.label, v?.title, v?.note, v?.action].filter(Boolean), buttons: [r.primary?.label, v?.action].filter(Boolean) };
}

/** ResultScreen swaps the neutral route title for the verdict's own once it loads, and shows the appeal panel when one is open. */
async function resultParts(s, provider) {
  const verdict = await provider.getVerdict(s.params?.proofId ?? resultProofId);
  return { title: resultTitle(verdict.value), v: s.appeal ? appealView(s.appeal) : null };
}

test("config.yaml lists all four journeys and preview.yml wires maestro-e2e", () => {
  assert.deepEqual([...readFileSync(resolve(dir, "config.yaml"), "utf8").matchAll(/^\s*-\s*(\S+)/gm)].map((m) => m[1]), required);
  assert.match(readFileSync(resolve(root, ".github/workflows/preview.yml"), "utf8"), /maestro-e2e:[\s\S]*apps\/mobile\/\.maestro/);
});

/** Where tapping a visible button leads: an appeal sends, the tutorial advances, anything else follows the route. */
async function afterTap(s, label, provider) {
  if (s.name === "Result" && label === "Appeal") return { ...s, appeal: afterSend(await provider.appeal(resultProofId, "maestro-key")) };
  if (s.name !== "Tutorial") return { ...destination(s.name, s.params), step: 0, appeal: null };
  const next = nextTutorialStep(s.step);
  return next === undefined ? { ...tutorialComplete, step: 0, appeal: null } : { ...s, step: next };
}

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
    for (const { cmd, arg } of steps) {
      if (cmd === "launchApp") { s = { name: initialRoute, params: initialParams, step: 0, appeal: null }; continue; }
      if (cmd === "openLink") {
        assert.ok(arg.startsWith(`${app.scheme}://`), `${file}: bad scheme ${arg}`);
        const name = byPath.get(arg.slice(app.scheme.length + 3));
        assert.ok(name, `${file}: unknown route ${arg}`);
        const verdict = name === "Result" ? await provider.getVerdict(resultProofId) : null;
        s = { name, params: undefined, step: 0, appeal: verdict?.ok ? initialAppeal(verdict.value) : null };
        continue;
      }
      const view = await screenView(s, provider, lens);
      if (cmd === "assertVisible") { assert.ok(view.texts.includes(arg), `${file}: "${arg}" not on ${s.name}`); continue; }
      assert.ok(view.buttons.includes(arg), `${file}: button "${arg}" not on ${s.name}`);
      s = await afterTap(s, arg, provider);
    }
  });
}
