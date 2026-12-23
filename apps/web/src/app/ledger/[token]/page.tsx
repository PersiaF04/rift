import type { Metadata } from "next";
import { SharedLedgerView } from "@/components/SharedLedgerView";
import { selectLedgerProvider } from "@/ledger/replay";
import { buildLedgerMetadata } from "@/ledger/state";
import { pickScenario } from "@/ledger/scenario";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ state?: string }>;
};

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const [{ token }, { state }] = await Promise.all([params, searchParams]);
  const viewState = await selectLedgerProvider(process.env).load(token, pickScenario(state));
  return buildLedgerMetadata(viewState);
}

export default async function SharedLedgerPage({ params, searchParams }: PageProps) {
  const [{ token }, { state }] = await Promise.all([params, searchParams]);
  const initialState = await selectLedgerProvider(process.env).load(token, pickScenario(state));
  return <SharedLedgerView token={token} initialState={initialState} />;
}
