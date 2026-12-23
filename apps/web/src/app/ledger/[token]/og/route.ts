import { createLedgerOgResponse } from "../../../../ledger/og.ts";
import { selectLedgerProvider } from "../../../../ledger/replay.ts";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  const state = await selectLedgerProvider(process.env).load(token);
  return createLedgerOgResponse(state);
}
