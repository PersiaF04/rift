import { httpStatusFor, RANK_COLORS, W4_SECURITY_HEADERS } from "./state.ts";
import type { SharedLedger, SharedLedgerViewState } from "./types.ts";

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** Privacy-safe 1200x630 OG card: title, week range, rank badge, Keeper headline; never embeds room photos. */
export function renderLedgerOgSvg(ledger: SharedLedger): string {
  const rankColor = RANK_COLORS[ledger.rank];
  const title = escapeXml(ledger.title.slice(0, 64));
  const week = escapeXml(ledger.weekRange.slice(0, 40));
  const headline = escapeXml(ledger.keeperHeadline.slice(0, 90));
  const handle = escapeXml(ledger.ownerHandle.slice(0, 32));
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${title}">`,
    `<rect width="1200" height="630" fill="#090c10"/>`,
    `<rect x="48" y="48" width="1104" height="534" rx="4" fill="#111722" stroke="#4ea8ba" stroke-width="2"/>`,
    `<rect x="48" y="48" width="1104" height="52" fill="#0d1822" stroke="#4ea8ba" stroke-width="1"/>`,
    `<text x="80" y="82" fill="#38e8ff" font-family="monospace" font-size="22" font-weight="700">[ SYSTEM // WEEKLY LEDGER ]</text>`,
    `<text x="1120" y="82" fill="#96b0bf" font-family="sans-serif" font-size="20" text-anchor="end">${week}</text>`,
    `<rect x="80" y="148" width="120" height="120" rx="4" fill="#090c10" stroke="${rankColor}" stroke-width="3"/>`,
    `<text x="140" y="232" fill="${rankColor}" font-family="sans-serif" font-size="76" font-weight="700" text-anchor="middle">${ledger.rank}</text>`,
    `<text x="232" y="196" fill="#96b0bf" font-family="sans-serif" font-size="22">RANK ${ledger.rank} · ${handle}</text>`,
    `<text x="232" y="256" fill="#eef6fa" font-family="sans-serif" font-size="44" font-weight="700">${title}</text>`,
    `<text x="80" y="366" fill="#eef6fa" font-family="sans-serif" font-size="30">${headline}</text>`,
    `<text x="80" y="540" fill="#38e8ff" font-family="monospace" font-size="20">RIFT — REAL-LIFE PROGRESSION GAME</text>`,
    `</svg>`,
  ].join("");
}

export function createLedgerOgResponse(state: SharedLedgerViewState): Response {
  if (state.kind !== "ready") {
    return new Response("Ledger link expired", {
      status: httpStatusFor(state),
      headers: { ...W4_SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new Response(renderLedgerOgSvg(state.ledger), {
    status: 200,
    headers: { ...W4_SECURITY_HEADERS, "Content-Type": "image/svg+xml; charset=utf-8" },
  });
}
