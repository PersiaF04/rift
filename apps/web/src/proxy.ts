import { NextResponse, type NextRequest } from "next/server";
import { selectLedgerProvider } from "@/ledger/replay";
import { W4_SECURITY_HEADERS } from "@/ledger/state";
import { decideLedgerRoute } from "@/ledger/gate";

export const config = { matcher: ["/ledger/:token"] };

export async function proxy(request: NextRequest) {
  const route = await decideLedgerRoute(request.nextUrl.pathname, selectLedgerProvider(process.env));
  if (route.action === "next") return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = route.pathname;
  url.search = "";
  return NextResponse.rewrite(url, { status: route.status, headers: W4_SECURITY_HEADERS });
}
