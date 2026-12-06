import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const doc = readFileSync(new URL("../../docs/isolation.md", import.meta.url), "utf8");

test("isolation.md names a level for XP grants, rota claims and duel results", () => {
  for (const race of ["XP grants", "Rota claims", "Duel results"]) {
    const row = doc.split("\n").find((l) => l.includes(`**${race}**`));
    assert.ok(row, race);
    assert.match(row, /READ COMMITTED|SERIALIZABLE/, race);
  }
});
