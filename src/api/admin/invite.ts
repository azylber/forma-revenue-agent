// Vercel Function: sends the secure invitation e-mail for a workspace invite.
// The browser never sees the service-role key. Flow:
//   1. verify the caller's token with Supabase Auth;
//   2. check (with the caller's own token) that the invite exists — RLS only shows it to Forma staff or the
//      workspace's owner/admin, so this doubles as the authorization check;
//   3. ask Supabase Auth to e-mail an invitation (new user) or a one-time sign-in link (existing user). An existing
//      account never gets a "reset your password" e-mail for this: its password stays as it is.
// On first sign-in the app calls accept_my_invites(), which adds the membership in the database.
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function POST(req: Request): Promise<Response> {
  const url = process.env.SUPABASE_URL, service = process.env.SUPABASE_SERVICE_ROLE_KEY, anon = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!url || !service) return json({ error: "not configured" }, 503);
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "unauthorized" }, 401);
  let body: { workspaceId?: string; email?: string };
  try { body = await req.json(); } catch { return json({ error: "invalid body" }, 400); }
  const email = String(body.email ?? "").trim().toLowerCase();
  const ws = String(body.workspaceId ?? "");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !/^[0-9a-f-]{36}$/i.test(ws)) return json({ error: "invalid input" }, 400);

  const user = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon ?? service, authorization: `Bearer ${token}` } });
  if (!user.ok) return json({ error: "unauthorized" }, 401);

  const inv = await fetch(`${url}/rest/v1/workspace_invites?workspace_id=eq.${ws}&email=eq.${encodeURIComponent(email)}&accepted_at=is.null&select=id`, {
    headers: { apikey: anon ?? service, authorization: `Bearer ${token}` },
  });
  if (!inv.ok || !((await inv.json()) as unknown[]).length) return json({ error: "invite not found or not allowed" }, 403);

  const redirect = `${new URL(req.url).origin}/`;
  const invite = await fetch(`${url}/auth/v1/invite?redirect_to=${encodeURIComponent(redirect)}`, {
    method: "POST", headers: { apikey: service, authorization: `Bearer ${service}`, "content-type": "application/json" }, body: JSON.stringify({ email }),
  });
  if (invite.ok) return json({ sent: "invite" });
  // Existing account: a one-time sign-in link (never creates a user, never touches the password). The access itself
  // is granted on their next sign-in or page load, whether or not they click it.
  const otp = await fetch(`${url}/auth/v1/otp?redirect_to=${encodeURIComponent(redirect)}`, {
    method: "POST", headers: { apikey: anon ?? service, "content-type": "application/json" }, body: JSON.stringify({ email, create_user: false }),
  });
  if (otp.ok) return json({ sent: "sign_in_link", existing: true });
  return json({ error: "email not sent", status: otp.status }, 502);
}
