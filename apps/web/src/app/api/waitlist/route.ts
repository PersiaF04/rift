import { handleWaitlistPost } from "../../../waitlist/handler.ts";
import { selectWaitlistProvider, type DetailedWaitlistProvider } from "../../../waitlist/replay.ts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// One provider per process, picked on first use so an unsupported RIFT_PROVIDERS answers 503 instead of failing to load.
let cached: DetailedWaitlistProvider | undefined;
const provider = (): DetailedWaitlistProvider => (cached ??= selectWaitlistProvider(process.env));

export function POST(request: Request): Promise<Response> {
  return handleWaitlistPost(request, { provider, env: process.env, log: (line) => console.info(line) });
}
