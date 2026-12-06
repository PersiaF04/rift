import { test } from "node:test";
import assert from "node:assert/strict";

import { describeState } from "../../apps/mobile/src/states/screenState.ts";

const copy = {
  empty: { title: "Sample Rifts for today", body: "Try one to see how it works.", action: "Open a sample" },
  loading: "Loading the board",
  error: { title: "The board didn't load", body: "Nothing was lost.", action: "Retry" },
  offline: { title: "You're offline", body: "Showing the last board we saved." },
};

test("every designed state has a spelled-out status and a title", () => {
  for (const state of [{ kind: "empty" }, { kind: "loading" }, { kind: "error", retryable: true }, { kind: "offline" }]) {
    const view = describeState(state, copy);
    assert.ok(view.status.length > 0 && view.title.length > 0, state.kind);
  }
});

test("loading always has words, plus a clamped percentage when progress is known", () => {
  assert.equal(describeState({ kind: "loading" }, copy).title, "Loading the board");
  const view = describeState({ kind: "loading", progress: 0.426 }, copy);
  assert.equal(view.title, "Loading the board 43%");
  assert.equal(view.progress, 43);
  assert.equal(describeState({ kind: "loading", progress: 3 }, copy).progress, 100);
});

test("errors offer a retry only when retrying can help", () => {
  assert.equal(describeState({ kind: "error", retryable: true }, copy).action, "Retry");
  assert.equal(describeState({ kind: "error", retryable: false }, copy).action, undefined);
  const { action } = describeState({ kind: "error", retryable: true }, { ...copy, error: { title: "x", body: "y" } });
  assert.equal(action, "Try again");
});

test("empty falls back to words when a screen has no empty copy", () => {
  const rest = { ...copy };
  delete rest.empty;
  assert.equal(describeState({ kind: "empty" }, rest).title, "Nothing here yet");
  assert.equal(describeState({ kind: "empty" }, copy).action, "Open a sample");
});
