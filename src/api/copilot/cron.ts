// Vercel Cron: GET /api/copilot/cron — todo dia às 23h UTC (20h de Brasília). Manda ao dono as campanhas novas
// para aprovar e o resumo que ele escolheu. Exige o CRON_SECRET que a Vercel envia no cabeçalho.
import { copilotRepoFromEnv, runCopilotCron } from "../../server/copilot";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function GET(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return json({ error: "not configured" }, 503);
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
  const repo = copilotRepoFromEnv();
  if (!repo) return json({ error: "not configured" }, 503);
  const report = await runCopilotCron(repo);
  // só contagens: nada de telefone ou texto nos logs
  return json({ workspaces: report.length, sent: report.reduce((n, r) => n + r.sent.filter((x) => x !== "erro" && x !== "sem_whatsapp").length, 0) });
}
