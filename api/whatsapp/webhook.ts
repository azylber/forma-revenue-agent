// Vercel Function: https://<app>/api/whatsapp/webhook — register this URL in the Meta app (WhatsApp > Configuration).
import { handleEvent, handleVerify } from "../../src/server/whatsapp/route";

export function GET(request: Request): Response {
  return handleVerify(request, process.env);
}

export function POST(request: Request): Promise<Response> {
  return handleEvent(request, process.env);
}
