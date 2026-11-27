// Vercel Function: configuration check. Reports which settings exist — never their values.
export function GET(): Response {
  const has = (k: string) => Boolean(process.env[k]);
  const body = {
    ok: true,
    realSending: process.env.ENABLE_REAL_SENDING === "true" ? "enabled" : "disabled",
    configured: {
      whatsappVerifyToken: has("WHATSAPP_VERIFY_TOKEN"),
      metaAppSecret: has("META_APP_SECRET"),
      supabase: has("SUPABASE_URL") && has("SUPABASE_SERVICE_ROLE_KEY"),
      credentialsEncryptionKey: has("CREDENTIALS_ENCRYPTION_KEY"),
    },
  };
  return new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
