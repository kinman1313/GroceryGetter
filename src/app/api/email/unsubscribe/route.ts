import { NextResponse } from "next/server";
import { route, json, fail } from "@/lib/api";
import { env } from "@/lib/env";
import { setWeeklyDigestOptIn, verifyDigestUnsubscribeToken } from "@/lib/services/weekly-digest";

export const GET = route(async (req) => {
  const token = req.nextUrl.searchParams.get("token");
  const userId = verifyDigestUnsubscribeToken(token);
  const baseUrl = env.appUrl.replace(/\/$/, "");
  if (!userId) return NextResponse.redirect(`${baseUrl}/unsubscribe?status=invalid`);
  await setWeeklyDigestOptIn(userId, false);
  return NextResponse.redirect(`${baseUrl}/unsubscribe?status=unsubscribed&token=${encodeURIComponent(token!)}`);
});

export const POST = route(async (req) => {
  let token = req.nextUrl.searchParams.get("token");
  let action: "unsubscribe" | "resubscribe" = "unsubscribe";

  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as { token?: string; action?: string };
    if (body.token) token = body.token;
    if (body.action === "resubscribe") action = "resubscribe";
  }

  const userId = verifyDigestUnsubscribeToken(token);
  if (!userId) return fail(400, "Invalid or expired unsubscribe link.");
  const optIn = action === "resubscribe";
  const ok = await setWeeklyDigestOptIn(userId, optIn);
  if (!ok) return fail(404, "Account not found.");
  return json({ ok: true, weeklyDigestOptIn: optIn });
});