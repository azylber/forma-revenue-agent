// One Vercel Function for WhatsApp (keeps the deployment within the plan's function limit):
//   /api/whatsapp/webhook  GET verification · POST Meta events (register this URL in the Meta app)
//   /api/whatsapp/<panel action>  the Sales → WhatsApp panel (connection, mode, conversations, replies)
import { handleEvent, handleVerify } from "../../server/whatsapp/route";
import { panelGET, panelPOST } from "../../server/wa-panel";

const action = (req: Request) => new URL(req.url).pathname.split("/").filter(Boolean).pop() ?? "";

export function GET(request: Request): Response | Promise<Response> {
  return action(request) === "webhook" ? handleVerify(request, process.env) : panelGET(request, action(request));
}

export function POST(request: Request): Promise<Response> {
  return action(request) === "webhook" ? handleEvent(request, process.env) : panelPOST(request, action(request));
}
