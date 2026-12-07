import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { UserError } from "./users";
import { track } from "./events";

export const NAME_MAX = 60;
/** Photos are resized to 256x256 on the device; anything bigger than this is not one of ours. */
export const AVATAR_MAX_BYTES = 200 * 1024;
type AvatarMime = "image/jpeg" | "image/png" | "image/webp";

/** Trim, collapse inner whitespace and bound a display name. */
export function cleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) throw new UserError(400, "Your name can't be empty.");
  if (name.length > NAME_MAX) throw new UserError(400, `Keep your name under ${NAME_MAX} characters.`);
  if (/[\u0000-\u001f\u007f<>]/.test(name)) throw new UserError(400, "Your name has characters we can't show.");
  return name;
}

/** The file type the bytes actually are, from their signature, or null. Never trust the declared type alone. */
export function sniffImage(bytes: Uint8Array): AvatarMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return "image/png";
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

/** Validate a `data:image/...;base64,...` URL from the uploader. */
export function parseAvatarDataUrl(dataUrl: string): { mime: AvatarMime; data: string; bytes: number } {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl.trim());
  if (!m) throw new UserError(400, "Upload a JPEG, PNG or WebP image.");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length === 0) throw new UserError(400, "That image is empty.");
  if (buf.length > AVATAR_MAX_BYTES) throw new UserError(413, "That photo is too large. Try a smaller one.");
  const real = sniffImage(buf);
  if (!real || real !== m[1]) throw new UserError(400, "That file isn't a valid JPEG, PNG or WebP image.");
  return { mime: real, data: m[2], bytes: buf.length };
}

export async function renameUser(userId: string, raw: string) {
  const name = cleanName(raw);
  const db = await getDb();
  await db.update(schema.users).set({ name }).where(eq(schema.users.id, userId));
  await track(userId, "user.renamed", {});
  return name;
}

export async function setAvatar(userId: string, dataUrl: string) {
  const { mime, data, bytes } = parseAvatarDataUrl(dataUrl);
  const db = await getDb();
  const now = Date.now();
  await db.insert(schema.userAvatars).values({ userId, mime, data, updatedAt: now }).onConflictDoUpdate({ target: schema.userAvatars.userId, set: { mime, data, updatedAt: now } });
  await db.update(schema.users).set({ avatarUpdatedAt: now }).where(eq(schema.users.id, userId));
  await track(userId, "user.avatar_set", { bytes });
  return avatarUrl(userId, now);
}

export async function removeAvatar(userId: string) {
  const db = await getDb();
  await db.delete(schema.userAvatars).where(eq(schema.userAvatars.userId, userId));
  await db.update(schema.users).set({ avatarUpdatedAt: null }).where(eq(schema.users.id, userId));
}

export async function loadAvatar(userId: string) {
  const db = await getDb();
  const [row] = await db.select().from(schema.userAvatars).where(eq(schema.userAvatars.userId, userId)).limit(1);
  return row ?? null;
}

/** Versioned URL so a new photo shows up immediately despite long caching. */
export function avatarUrl(userId: string, updatedAt: number | null | undefined): string | null {
  return updatedAt ? `/api/avatar/${userId}?v=${updatedAt}` : null;
}
