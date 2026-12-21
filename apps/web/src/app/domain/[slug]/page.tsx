import type { Metadata } from "next";
import { DomainViewer } from "@/components/DomainViewer";
import { DOMAIN_SCENARIOS, selectDomainProvider } from "@/domain/replay";
import { buildDomainViewModel } from "@/domain/state";
import type { DomainScenario } from "@/domain/types";

export const metadata: Metadata = {
  title: "RIFT — Domain",
  description: "View a player's or household's public progress in RIFT.",
};

export default async function DomainPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ state?: string }>;
}) {
  const { slug } = await params;
  const { state } = await searchParams;
  const scenario = state && DOMAIN_SCENARIOS.has(state as DomainScenario) ? (state as DomainScenario) : undefined;
  const viewState = await selectDomainProvider(process.env, scenario).load(slug);
  return <DomainViewer model={buildDomainViewModel(viewState, process.env.NEXT_PUBLIC_APP_URL)} />;
}
