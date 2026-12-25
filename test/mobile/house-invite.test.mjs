import { test } from "node:test";
import assert from "node:assert/strict";

import { encodeQr, inviteLink, parseInviteCode } from "../../apps/mobile/src/house/qr.ts";
import { createReplayProvider } from "../../apps/mobile/src/providers/replay/ReplayProvider.ts";
import { recordings } from "../../apps/mobile/src/providers/replay/recordings.ts";

const fast = () => Promise.resolve();

test("encodeQr builds a deterministic 25x25 ISO Version 2-L matrix with finder patterns", () => {
  const link = inviteLink("rift-4821");
  assert.equal(link, "rift://invite?code=RIFT-4821");
  const m = encodeQr(link);
  assert.equal(m.length, 25);
  assert.ok(m.every((row) => row.length === 25));
  assert.deepEqual(m, encodeQr(link));
  for (const [r, c] of [[0, 0], [0, 18], [18, 0]]) {
    assert.equal(m[r][c], true);
    assert.equal(m[r + 3][c + 3], true);
    assert.equal(m[r + 1][c + 1], false);
  }
  assert.equal(m[17][8], true); // dark module
  assert.throws(() => encodeQr(""));
  assert.throws(() => encodeQr("x".repeat(33)));
});

test("parseInviteCode accepts raw codes, deep links and https links", () => {
  assert.equal(parseInviteCode(" rift-4821 "), "RIFT-4821");
  assert.equal(parseInviteCode("rift://invite?code=rift-4821"), "RIFT-4821");
  assert.equal(parseInviteCode("https://rift.app/invite/RIFT-4821"), "RIFT-4821");
});

test("joinHousehold validates codes, rejects expired invites and replays by idempotency key; rotateInvite refreshes", async () => {
  const expired = { ...recordings, household: { ...recordings.household, invite: { ...recordings.household.invite, expired: true } } };
  const p = createReplayProvider({ recordings: expired, sleep: fast });
  const bad = await p.joinHousehold("RIFT-4821", "k-exp");
  assert.equal(bad.ok, false);
  const rot1 = await p.rotateInvite("k-rot");
  const rot2 = await p.rotateInvite("k-rot");
  assert.equal(rot1.ok, true);
  assert.deepEqual(rot1, rot2);
  assert.equal(rot1.value.invite.expired, false);
  const wrong = await p.joinHousehold("NOPE-0000", "k-wrong");
  assert.equal(wrong.ok, false);
  const joined = await p.joinHousehold(rot1.value.invite.code, "k-join");
  assert.equal(joined.ok, true);
  assert.deepEqual(await p.joinHousehold("IGNORED", "k-join"), joined);
});

test("encodeQr output for the sample invite link is pinned to the reviewed matrix", async () => {
  // Locks the exact modules so refactors (like the noUncheckedIndexedAccess cleanup) can't shift a bit.
  const { createHash } = await import("node:crypto");
  const m = encodeQr("rift://invite?code=FLAT3-7Q2K");
  const digest = createHash("sha256").update(m.map((r) => r.map(Number).join("")).join("\n")).digest("hex");
  assert.equal(digest, "27984abb6fca1740e58fbfc6573f3c3d30aeff00474b8b56721f5df1a747b122");
});
