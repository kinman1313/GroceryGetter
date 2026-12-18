import { route, json } from "@/lib/api";
import { getViewer, setSessionCookie } from "@/lib/auth";
import { createGuest } from "@/lib/services/guests";

/** The connection's address as the host reports it; never stored, only hashed for rate limiting. */
const clientIp = (req: Request) => req.headers.get("x-vercel-forwarded-for") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;

/** "Try it free": starts a guest session (or resumes whoever is already signed in). */
export const POST = route(async (req) => {
  const existing = await getViewer();
  if (existing) return json({ ok: true, existing: true, next: existing.profile.onboarded ? "/app" : "/onboarding" });
  const user = await createGuest({ ip: clientIp(req) });
  await setSessionCookie({ sub: user.id, email: user.email, name: user.name, role: "user", guest: true });
  return json({ ok: true, next: "/onboarding" });
});
