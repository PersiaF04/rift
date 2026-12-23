import { Landing } from "../components/Landing.ts";
import { isWaitlistClosed } from "../waitlist/handler.ts";

export default function HomePage() {
  return <Landing form={{ closed: isWaitlistClosed(process.env) }} />;
}
