import { Landing } from "../components/Landing.ts";

// Replay waitlist storage is in-memory and not shared across serverless instances,
// so production sign-ups stay closed until the durable live provider exists.
export default function HomePage() {
  return <Landing form={{ closed: process.env.VERCEL_ENV === "production" }} />;
}
