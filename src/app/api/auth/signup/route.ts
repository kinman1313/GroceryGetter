import { z } from "zod";
import { eq } from "drizzle-orm";
import { route, body, json } from "@/lib/api";
import { readSession, setSessionCookie } from "@/lib/auth";
import { signup } from "@/lib/services/users";
import { getDb, schema } from "@/db";

const Input = z.object({
  email: z.string(),
  password: z.string(),
  name: z.string(),
  inviteCode: z.string().optional().nullable(),
  referralCode: z.string().optional().nullable(),
  zip: z.string().optional().nullable(),
});

export const POST = route(async (req) => {
  const input = await body(req, Input);
  // Someone who tried the app first is converted in place, so their pantry, plan and list come with them.
  const session = await readSession();
  const user = await signup(input, { guestId: session?.sub });
  await setSessionCookie({ sub: user.id, email: user.email, name: user.name, role: user.role });
  const db = await getDb();
  const [profile] = await db.select({ onboarded: schema.profiles.onboarded }).from(schema.profiles).where(eq(schema.profiles.userId, user.id));
  return json({ ok: true, next: input.inviteCode || profile?.onboarded ? "/app" : "/onboarding" });
});