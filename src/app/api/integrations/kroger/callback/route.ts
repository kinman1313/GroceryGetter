import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireMember, verifySessionToken } from "@/lib/auth";
import { krogerExchangeCode } from "@/lib/services/kroger";
import { env } from "@/lib/env";

export const GET = route(async (req) => {
  const v = await requireMember("connect your Kroger account");
  const code = req.nextUrl.searchParams.get("code");
  const state = await verifySessionToken(req.nextUrl.searchParams.get("state"));
  if (!code || !state || state.sub !== v.user.id) return NextResponse.redirect(`${env.appUrl}/app/list?kroger=error`);
  await krogerExchangeCode(v.user.id, code);
  return NextResponse.redirect(`${env.appUrl}/app/list?kroger=connected`);
});
