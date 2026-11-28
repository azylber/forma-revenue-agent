// Which providers are configured (booleans only, never keys). Lets the UI say "not configured" honestly.
import { json } from "../../server/agents/http";
import { providers } from "../../server/agents/providers";

export async function GET(): Promise<Response> {
  return json({ ...providers(), realSending: process.env.ENABLE_REAL_SENDING === "true" });
}
