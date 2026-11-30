// One serverless function for the smaller Rights actions (keeps the deployment within the plan's function limit).
// POST /api/rights/{hash|logo|preserve|draft|embed|catalog|page}  ·  GET /api/rights/cron (weekly monitoring)
import { POST as hash } from "../../server/rights/hash";
import { POST as logo } from "../../server/rights/logo";
import { POST as preserve } from "../../server/rights/preserve";
import { POST as draft } from "../../server/rights/draft";
import { POST as embed } from "../../server/rights/embed";
import { POST as catalog } from "../../server/rights/catalog";
import { POST as page } from "../../server/rights/page";
import { GET as cron } from "../../server/rights/cron";

const ACTIONS: Record<string, (req: Request) => Promise<Response>> = { hash, logo, preserve, draft, embed, catalog, page };
const nf = () => new Response(JSON.stringify({ error: "not found" }), { status: 404, headers: { "content-type": "application/json" } });
const action = (req: Request) => new URL(req.url).pathname.split("/").filter(Boolean).pop() ?? "";

export async function POST(req: Request): Promise<Response> {
  const fn = Object.hasOwn(ACTIONS, action(req)) ? ACTIONS[action(req)] : null;
  return fn ? fn(req) : nf();
}
export async function GET(req: Request): Promise<Response> {
  if (action(req) !== "cron") return nf();
  try { return await cron(req); } catch (e) { console.error(e); return new Response(JSON.stringify({ error: "internal error" }), { status: 500 }); }
}
