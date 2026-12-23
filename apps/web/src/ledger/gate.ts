import type { SharedLedgerProvider } from "./types.ts";
import { httpStatusFor } from "./state.ts";

/** Where the W4 proxy sends `/ledger/:token`: on to the page, or a rewrite to the gone view with its status. */
export type LedgerRoute = { action: "next" } | { action: "rewrite"; pathname: "/ledger/gone"; status: 410 };

export const GONE_PATH = "/ledger/gone";
const GONE: LedgerRoute = { action: "rewrite", pathname: GONE_PATH, status: 410 };

/** A malformed escape such as `%E0%A4%A` is no real link: it maps to null, and so to 410, never a 500. */
export function decodeToken(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname.split("/")[2] ?? "");
  } catch {
    return null;
  }
}

/** Pure routing decision for the proxy, so the 410 is tested without Next (ledger-privacy.md §4). */
export async function decideLedgerRoute(pathname: string, provider: SharedLedgerProvider): Promise<LedgerRoute> {
  const token = decodeToken(pathname);
  if (token === null || token === "gone") return GONE;
  const state = await provider.load(token, "ready");
  return httpStatusFor(state) === 410 ? GONE : { action: "next" };
}
