// Envelope for secrets at rest (Meta access tokens, app secrets, per-workspace AI keys).
// AES-256-GCM with a server-only master key (CREDENTIALS_ENCRYPTION_KEY, 32 bytes base64).
// Stored values look like "v1:<iv>:<tag>:<ciphertext>" and are bound to the workspace via AAD,
// so a ciphertext copied into another tenant's row fails to decrypt.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function masterKey(raw = process.env.CREDENTIALS_ENCRYPTION_KEY): Buffer {
  if (!raw) throw new Error("CREDENTIALS_ENCRYPTION_KEY não configurada");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("CREDENTIALS_ENCRYPTION_KEY deve ter 32 bytes (base64)");
  return key;
}

export function encryptSecret(plaintext: string, workspaceId: string, rawKey?: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(rawKey), iv);
  cipher.setAAD(Buffer.from(`ws:${workspaceId}`));
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}

export function decryptSecret(envelope: string, workspaceId: string, rawKey?: string): string {
  const [v, iv, tag, ct] = envelope.split(":");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Formato de segredo inválido");
  const decipher = createDecipheriv("aes-256-gcm", masterKey(rawKey), Buffer.from(iv, "base64"));
  decipher.setAAD(Buffer.from(`ws:${workspaceId}`));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64")), decipher.final()]).toString("utf8");
}

/** For UI display only: never return the secret itself to the browser. */
export function maskSecret(s: string): string {
  return s.length <= 8 ? "••••" : `${s.slice(0, 4)}••••${s.slice(-4)}`;
}
