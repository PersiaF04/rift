import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const doc = readFileSync("docs/prd/social-rules.md", "utf8");

function sectionBody(heading) {
  const sections = doc.split(/^## /m).slice(1);
  const found = sections.find((s) => s.startsWith(`${heading}\n`));
  assert.ok(found, `missing section: ## ${heading}`);
  return found.slice(heading.length + 1);
}

test("social-rules spec covers all six Codex 3.12 sections", () => {
  for (const heading of [
    "1. Eligibility",
    "2. Periods and Timezone",
    "3. Ties",
    "4. Opt-Outs",
    "5. Duel Lifecycle and Forfeits",
    "6. Co-op Share to XP",
  ]) {
    assert.ok(sectionBody(heading).trim().length > 0, `empty section: ${heading}`);
  }
});

test("spec enforces server authority, outbox rebuildability and v1 board scope", () => {
  assert.match(doc, /packages\/rules/);
  assert.match(doc, /outbox.*rebuildable from Postgres/i);
  const eligibility = sectionBody("1. Eligibility");
  assert.match(eligibility, /No global leaderboard in v1/i);
  assert.match(eligibility, /13\+/);
  assert.match(eligibility, /Rest-day and return bonuses/i);
  assert.match(eligibility, /Blocked users are mutually invisible/i);
});

test("periods, timezones, ties and opt-outs are unambiguous", () => {
  const periods = sectionBody("2. Periods and Timezone");
  assert.match(periods, /Monday 00:00:00/);
  assert.match(periods, /awarded_at/);
  assert.match(periods, /IANA timezone/);
  assert.match(periods, /DST/);
  assert.match(periods, /never mutates a closed board or settled duel/i);

  const ties = sectionBody("3. Ties");
  assert.match(ties, /1, 1, 3/);
  assert.match(ties, /verified clears/);
  assert.match(ties, /last_award_at/);
  assert.match(ties, /player_id/);
  assert.match(ties, /draw/);

  const optOuts = sectionBody("4. Opt-Outs");
  assert.match(optOuts, /allow_duels/);
  assert.match(optOuts, /re-opting in/i);
  assert.match(optOuts, /tombstones/i);
});

test("duel lifecycle names every state, forfeit rule and isolation level", () => {
  const duels = sectionBody("5. Duel Lifecycle and Forfeits");
  for (const state of [
    "`pending`",
    "`active`",
    "`declined`",
    "`cancelled`",
    "`expired`",
    "`settled`",
    "`forfeited`",
  ]) {
    assert.ok(duels.includes(state), `missing duel state ${state}`);
  }
  assert.match(duels, /SERIALIZABLE/);
  assert.match(duels, /SELECT \.\.\. FOR UPDATE/);
  assert.match(duels, /idempotency_key/);
  assert.match(duels, /loses no personal XP/i);
});

test("co-op share-to-XP specifies 100% sum, isolation and exact remainder conservation", () => {
  const coop = sectionBody("6. Co-op Share to XP");
  assert.match(coop, /sum to exactly `100`/);
  assert.match(coop, /SELECT \.\.\. FOR UPDATE/);
  assert.match(coop, /largest remainder/i);
  assert.match(coop, /sum\(award_i\) === pool_xp/);
  assert.match(coop, /xp_award/);
});
