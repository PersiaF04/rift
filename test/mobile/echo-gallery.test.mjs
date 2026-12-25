import { test } from "node:test";
import assert from "node:assert/strict";

import { echoCard, echoDetail, gallerySummary } from "../../apps/mobile/src/echoes/gallery.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { loadScreen } from "../../apps/mobile/src/screens/load.ts";

const replay = (scenario) => createReplayProvider({ scenario, sleep: async () => {} });
const unlocked = {
  id: "full-rota", name: "Full Rota", hint: "Complete a full household rota week.", earnedAt: "2026-12-05T19:00:00Z",
  moments: [{ id: "m-2", title: "Bins (Mon)", at: "2026-12-01T18:30:00Z" }, { id: "m-3", title: "Dishes (Thu)", at: "2026-12-04T20:10:00Z" }],
};
const locked = { id: "dawn-runner", name: "Dawn Runner", hint: "Clear 10 Rifts between 04:00 and 08:00.", moments: [] };

test("gallerySummary counts earned and locked Echoes, with an honest zero-earned line", () => {
  assert.deepEqual(gallerySummary([unlocked, locked]), { earned: 1, locked: 1, total: 2, line: "1 of 2 Echoes earned, 1 locked" });
  assert.match(gallerySummary([locked]).line, /^0 of 1 Echoes earned/);
});

test("echoCard renders locked silhouettes with hints and unlocked Echoes with earned date and moment count", () => {
  assert.deepEqual(echoCard(locked), { id: "dawn-runner", locked: true, status: "Locked", title: "Dawn Runner", subtitle: locked.hint });
  assert.equal(echoCard(unlocked).subtitle, "Earned 2026-12-05 · 2 moments");
  assert.match(echoCard({ ...unlocked, moments: [unlocked.moments[0]] }).subtitle, /1 moment$/);
});

test("echoDetail shows the real moments behind an unlocked Echo and a silhouette note for a locked one", () => {
  const open = echoDetail(unlocked);
  assert.deepEqual(open.moments.map((m) => m.line), ["2026-12-01 — Bins (Mon)", "2026-12-04 — Dishes (Thu)"]);
  assert.match(echoDetail({ ...unlocked, moments: [] }).note, /No recorded moments/);
  const closed = echoDetail(locked);
  assert.deepEqual(closed.moments, []);
  assert.match(closed.note, /Locked silhouette/);
});

test("EchoGallery loads recorded Echoes and reaches designed empty, offline and error states", async () => {
  const res = await replay("normal").getEchoes();
  assert.ok(res.ok && res.value.some((e) => e.earnedAt) && res.value.some((e) => !e.earnedAt));
  const ready = await loadScreen("EchoGallery", replay("normal"));
  assert.ok(ready.kind === "ready" && ready.data.lines.some((l) => l.startsWith("Locked:")));
  assert.deepEqual(await loadScreen("EchoGallery", replay("empty")), { kind: "empty" });
  assert.deepEqual(await loadScreen("EchoGallery", replay("offline")), { kind: "offline" });
  assert.deepEqual(await loadScreen("EchoGallery", replay("error")), { kind: "error", retryable: true });
});

test("EchoGalleryScreen frames the gallery and the opened Echo in SystemPanels under the PRD primary", async () => {
  const { readFileSync } = await import("node:fs");
  const screen = readFileSync("apps/mobile/src/screens/EchoGalleryScreen.tsx", "utf8");
  const en = readFileSync("apps/mobile/src/i18n/en.ts", "utf8");
  assert.match(screen, /<SystemPanel kicker=\{t\('echo\.kicker'\)\} title=\{gallerySummary\(list\)\.line\}>/);
  assert.match(screen, /<SystemPanel kicker=\{t\('echo\.detailKicker'\)\} title=\{open\.title\} accent>/);
  assert.match(en, /'echo\.kicker':\s*'KEEPER \/\/ ECHOES'/);
  assert.match(en, /'echo\.open':\s*'Open an Echo'/, "primary label stays as docs/prd/screens.md names it");
  assert.equal(screen.match(/<Button /g)?.length, 1, "one primary action");
  assert.doesNotMatch(screen, /<Text variant="title">/, "the nav header already names the screen");
});
