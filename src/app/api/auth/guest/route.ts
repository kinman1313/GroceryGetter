import { after } from "next/server";
import { route, json } from "@/lib/api";
import { getViewer, setSessionCookie } from "@/lib/auth";
import { createGuest, guestMayUseZip, recordGuestZipScan } from "@/lib/services/guests";
import { updateProfile } from "@/lib/services/profile";
import { ensureFreshDeals } from "@/lib/ingest/pipeline";

/** The connection's address as the host reports it; never stored, only hashed for rate limiting. */
const clientIp = (req: Request) =>
  req.headers.get("x-vercel-forwarded-for") ||
  req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
  req.headers.get("x-real-ip") ||
  null;

async function readOptionalZip(req: Request): Promise<string | null> {
  try {
    const raw = (await req.json()) as { zip?: unknown } | null;
    if (typeof raw?.zip === "string") {
      const clean = raw.zip.trim();
      if (/^\d{5}$/.test(clean)) return clean;
    }
  } catch {
    // Empty or non-JSON request body is valid.
  }
  return null;
}

/** "Try it free": starts a guest session (or resumes whoever is already signed in), optionally pre-loading a ZIP. */
export const POST = route(async (req) => {
  const zip = await readOptionalZip(req);
  const existing = await getViewer();
  if (existing) {
    return json({ ok: true, existing: true, next: existing.profile.onboarded ? "/app" : "/onboarding" });
  }
  const user = await createGuest({ ip: clientIp(req) });
  await setSessionCookie({ sub: user.id, email: user.email, name: user.name, role: "user", guest: true });

  if (zip) {
    const gate = await guestMayUseZip(user.id, zip);
    if (gate.ok) {
      await updateProfile(user.id, { zip });
      if (gate.scan) {
        await recordGuestZipScan(user.id, zip);
        const warm = () =>
          ensureFreshDeals(zip, 5, { force: false, trigger: "lazy", wait: true }).catch((e) =>
            console.error("[guest] background ZIP refresh failed:", e),
          );
        try {
          after(warm);
        } catch {
          void warm();
        }
      }
      return json({ ok: true, next: "/onboarding?zipped=1", zipReady: !gate.scan });
    }
  }

  return json({ ok: true, next: "/onboarding" });
});