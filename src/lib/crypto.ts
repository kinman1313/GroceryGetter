import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { env } from "@/lib/env";

/** AES-256-GCM with a key derived from AUTH_SECRET, so a leaked database alone doesn't expose the values. */
function key(purpose: string, secret = env.authSecret) {
  return createHash("sha256").update(`grocerygetter:${purpose}:v1:`).update(secret).digest();
}

export function encryptField(plain: string, purpose: string, secret?: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(purpose, secret), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `v1:${Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64")}`;
}

/** Returns null when the value can't be decrypted (tampered, or AUTH_SECRET changed). */
export function decryptField(stored: string, purpose: string, secret?: string): string | null {
  if (!stored.startsWith("v1:")) return null;
  try {
    const raw = Buffer.from(stored.slice(3), "base64");
    const d = createDecipheriv("aes-256-gcm", key(purpose, secret), raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
