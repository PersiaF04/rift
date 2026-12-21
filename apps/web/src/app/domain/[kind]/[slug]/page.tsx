import { DomainStateView } from "../../../../components/DomainStates.tsx";
import { DomainView } from "../../../../components/DomainView.tsx";
import { selectDomainProvider } from "../../../../domain/replay.ts";
import { isDomainKind } from "../../../../domain/state.ts";
import type { DomainScenario } from "../../../../domain/types.ts";

const SCENARIOS = new Set<DomainScenario>(["ready", "loading", "error", "offline"]);

export default async function DomainPage({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string; slug: string }>;
  searchParams: Promise<{ state?: string }>;
}) {
  const { kind, slug } = await params;
  const { state: rawState } = await searchParams;
  if (!isDomainKind(kind)) {
    return <DomainStateView state={{ kind: "not_found", targetKind: "player", slug: `${kind}/${slug}` }} />;
  }
  const scenario = rawState && SCENARIOS.has(rawState as DomainScenario) ? (rawState as DomainScenario) : "ready";
  const result = await selectDomainProvider().load(kind, slug, scenario);
  if (result.kind === "ready") return <DomainView profile={result.profile} />;
  return <DomainStateView state={result} retryHref={`/domain/${kind}/${encodeURIComponent(slug)}`} />;
}
