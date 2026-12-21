import { DomainStateView } from "../components/DomainStates.tsx";

export default function NotFound() {
  return <DomainStateView state={{ kind: "not_found", targetKind: "player", slug: "unknown" }} />;
}
