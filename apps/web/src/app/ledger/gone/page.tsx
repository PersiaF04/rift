import type { Metadata } from "next";
import { SharedLedgerView } from "@/components/SharedLedgerView";
import { buildLedgerMetadata } from "@/ledger/state";

export const dynamic = "force-dynamic";

/** Target of the W4 proxy rewrite for expired/revoked/unknown links: no handle, no panels, no OG metadata. */
export const metadata: Metadata = buildLedgerMetadata({ kind: "expired" });

export default function GoneLedgerPage() {
  return <SharedLedgerView token="" initialState={{ kind: "expired" }} />;
}
