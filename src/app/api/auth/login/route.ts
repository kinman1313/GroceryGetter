import { z } from "zod";
import { eq } from "drizzle-orm";
import { route, body, json } from "@/lib/api";
import { readSession, setSessionCookie } from "@/lib/auth";
import { login } from "@/lib/services/users";
import { discardGuest } from "@/lib/services/guests";
import { getDb, schema } from "@/db";

export const POST = route(async (req) => {
  const { email, password } = await body(req, z.object({ email: z.string(), password: z.string() }));
  const session = await readSession();
  const user = await login(email, password);
  await setSessionCookie({ sub: user.id, email: user.email, name: user.name, role: user.role });
  // They signed in to an existing account, so the trial sandbox they started in this browser has nowhere to go.
  if (session && session.sub !== user.id) await discardGuest(session.sub).catch(() => {});
  const db = await getDb();
  const [profile] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, user.id));
  return json({ ok: true, next: profile?.onboarded ? "/app" : "/onboarding" });
});
