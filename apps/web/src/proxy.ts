import { NextResponse, type NextRequest } from "next/server";
import { selectLedgerProvider } from "@/ledger/replay";
import { httpStatusFor, W4_SECURITY_HEADERS } from "@/ledger/state";
import { isGone } from "@/ledger/scenario";

export const config = { matcher: ["/ledger/:token"] };

export async function proxy(request: NextRequest) {
  const token = decodeURIComponent(request.nextUrl.pathname.split("/")[2] ?? "");
  if (token === "gone") return NextResponse.next();
  const state = await selectLedgerProvider(process.env).load(token, "ready");
  if (!isGone(state)) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/ledger/gone";
  url.search = "";
  return NextResponse.rewrite(url, { status: httpStatusFor(state), headers: W4_SECURITY_HEADERS });
}
