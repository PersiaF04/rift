import { DomainStateView } from "../../../../components/DomainStates.tsx";

export default function DomainLoading() {
  return <DomainStateView state={{ kind: "loading", targetKind: "player", slug: "domain" }} />;
}
