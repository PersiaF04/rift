import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createReplayDomainProvider } from "../../apps/web/src/domain/replay.ts";
import { buildDomainViewModel } from "../../apps/web/src/domain/state.ts";
import { DomainViewer } from "../../apps/web/src/components/DomainViewer.ts";
import { runAxe } from "./axe-helper.mjs";

const scenarios = ["player", "household", "private", "not_found", "loading", "error", "offline"];

test("axe passes with zero violations on every W3 Domain viewer state", async () => {
  for (const scenario of scenarios) {
    const state = await createReplayDomainProvider(scenario).load(scenario === "household" ? "elm-street" : "kieran");
    const html = renderToStaticMarkup(createElement(DomainViewer, { model: buildDomainViewModel(state) }));
    const violations = await runAxe(html);
    assert.deepEqual(violations, [], `axe violations in "${scenario}": ${JSON.stringify(violations)}`);
  }
});

test("every actionable W3 state has one primary action; private and not-found are designed and leak nothing", async () => {
  for (const scenario of ["player", "household", "private", "not_found", "error", "offline"]) {
    const state = await createReplayDomainProvider(scenario).load(scenario === "household" ? "elm-street" : "kieran");
    const html = renderToStaticMarkup(createElement(DomainViewer, { model: buildDomainViewModel(state) }));
    const primaries = html.match(/class="[^"]*\bprimary\b[^"]*"/g) ?? [];
    assert.equal(primaries.length, 1, `expected 1 primary action in "${scenario}"`);
  }

  const privHtml = renderToStaticMarkup(createElement(DomainViewer, { model: buildDomainViewModel(await createReplayDomainProvider("private").load("secret")) }));
  assert.match(privHtml, /This Domain is private/);
  assert.match(privHtml, /Back to RIFT/);
  assert.doesNotMatch(privHtml, /Rank C|1,840 XP|Discipline/);

  const missingHtml = renderToStaticMarkup(createElement(DomainViewer, { model: buildDomainViewModel(await createReplayDomainProvider("not_found").load("nobody")) }));
  assert.match(missingHtml, /role="alert"/);
  assert.match(missingHtml, /Domain not found/);
  assert.match(missingHtml, /Back to RIFT/);
});

test("player and household ready views render accessible meters, Share action, and empty clears copy", async () => {
  const playerState = await createReplayDomainProvider("player").load("kieran");
  const playerHtml = renderToStaticMarkup(createElement(DomainViewer, { model: buildDomainViewModel(playerState) }));
  assert.match(playerHtml, /Rank C/);
  assert.equal((playerHtml.match(/role="progressbar"/g) ?? []).length, 5);
  assert.match(playerHtml, /<ul role="list"/);
  assert.match(playerHtml, /class="primary">Share<\/button>/);

  const emptyModel = buildDomainViewModel({ kind: "ready", domain: { ...playerState.domain, recentClears: [] } });
  assert.match(renderToStaticMarkup(createElement(DomainViewer, { model: emptyModel })), /No public Rifts cleared yet\./);

  const houseState = await createReplayDomainProvider("household").load("elm-street");
  const houseHtml = renderToStaticMarkup(createElement(DomainViewer, { model: buildDomainViewModel(houseState) }));
  assert.match(houseHtml, /Elm Street House/);
  assert.match(houseHtml, /94% fair by effort/);
});
