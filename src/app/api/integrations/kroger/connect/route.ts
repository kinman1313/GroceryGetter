import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireMember, signSession } from "@/lib/auth";
import { krogerAuthorizeUrl } from "@/lib/services/kroger";

export const GET = route(async () => {
  const v = await requireMember("connect your Kroger account");
  // state = short-lived signed token bound to this user
  const state = await signSession({ sub: v.user.id, email: v.user.email, name: "kroger-oauth", role: v.user.role });
  return NextResponse.redirect(krogerAuthorizeUrl(state));
});
