import { test } from "node:test";
import assert from "node:assert/strict";
import { GET } from "../../apps/web/src/app/ledger/[token]/og/route.ts";
import { renderLedgerOgSvg } from "../../apps/web/src/ledger/og.ts";
import { createReplayLedgerProvider } from "../../apps/web/src/ledger/replay.ts";

test("renderLedgerOgSvg renders title, week, rank, Keeper headline with XML escaping and zero room photos", async () => {
  const state = await createReplayLedgerProvider().load("week-2026-w49-solo");
  assert.equal(state.kind, "ready");
  const svg = renderLedgerOgSvg({ ...state.ledger, title: "A & B <Ledger>" });
  assert.match(svg, /width="1200" height="630"/);
  assert.match(svg, /A &amp; B &lt;Ledger&gt;/);
  assert.match(svg, /1–7 Dec 2026/);
  assert.match(svg, /RANK D/);
  assert.match(svg, /Four Rifts sealed/);
  assert.doesNotMatch(svg, /<image\b|<img\b/i);
});

test("OG route returns 200 image/svg+xml with no-store and noindex headers for active Ledger", async () => {
  const res = await GET(new Request("https://rift.game/ledger/week-2026-w49-solo/og"), {
    params: Promise.resolve({ token: "week-2026-w49-solo" }),
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /^image\/svg\+xml/);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  const body = await res.text();
  assert.match(body, /Persia&apos;s Weekly Ledger/);
});

test("OG route returns 410 Gone with security headers and zero owner leak for expired or revoked tokens", async () => {
  for (const token of ["expired-link", "revoked-link", "unknown"]) {
    const res = await GET(new Request(`https://rift.game/ledger/${token}/og`), {
      params: Promise.resolve({ token }),
    });
    assert.equal(res.status, 410);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");
    const body = await res.text();
    assert.doesNotMatch(body, /persia|flat 3|<svg/i);
  }
});
