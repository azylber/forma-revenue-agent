// One serverless function for the small Rights actions (keeps the deployment within the plan's function limit).
// POST /api/rights/{hash|logo|preserve|draft|embed}
import { POST as hash } from "../../server/rights/hash";
import { POST as logo } from "../../server/rights/logo";
import { POST as preserve } from "../../server/rights/preserve";
import { POST as draft } from "../../server/rights/draft";
import { POST as embed } from "../../server/rights/embed";

const ACTIONS: Record<string, (req: Request) => Promise<Response>> = { hash, logo, preserve, draft, embed };

export async function POST(req: Request): Promise<Response> {
  const action = new URL(req.url).pathname.split("/").filter(Boolean).pop() ?? "";
  const fn = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
  if (!fn) return new Response(JSON.stringify({ error: "not found" }), { status: 404, headers: { "content-type": "application/json" } });
  return fn(req);
}
