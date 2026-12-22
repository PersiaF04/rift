import { AccountArea } from "@/components/AccountArea";
import { selectAccountProvider } from "@/account/replay";
import type { AccountScenario } from "@/account/types";

const SCENARIOS = new Set<AccountScenario>(["active", "free", "signed_out", "expired", "loading", "error", "offline"]);

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  const { state } = await searchParams;
  const scenario: AccountScenario = state && SCENARIOS.has(state as AccountScenario) ? (state as AccountScenario) : "active";
  const initialState = await selectAccountProvider(process.env, scenario).load();
  return <AccountArea initialState={initialState} scenario={scenario} />;
}
