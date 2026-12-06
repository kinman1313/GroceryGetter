import { z } from "zod";
import { eq } from "drizzle-orm";
import { route, body, json } from "@/lib/api";
import { setSessionCookie } from "@/lib/auth";
import { login } from "@/lib/services/users";
import { getDb, schema } from "@/db";

export const POST = route(async (req) => {
  const { email, password } = await body(req, z.object({ email: z.string(), password: z.string() }));
  const user = await login(email, password);
  await setSessionCookie({ sub: user.id, email: user.email, name: user.name, role: user.role });
  const db = await getDb();
  const [profile] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, user.id));
  return json({ ok: true, next: profile?.onboarded ? "/app" : "/onboarding" });
});
