import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/session";

const PROTECTED = [/^\/app(\/|$)/, /^\/admin(\/|$)/, /^\/onboarding(\/|$)/];
const AUTH_PAGES = [/^\/login$/, /^\/signup$/];

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const session = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  if (PROTECTED.some((re) => re.test(pathname))) {
    if (!session) {
      const url = new URL("/login", request.url);
      url.searchParams.set("next", pathname + search);
      return NextResponse.redirect(url);
    }
    // Admin access is decided from the database in app/admin/layout.tsx (the cookie's role can be stale).
  }
  // A guest still needs the sign-up and sign-in pages: that is how they keep what they built.
  if (session && !session.guest && AUTH_PAGES.some((re) => re.test(pathname))) return NextResponse.redirect(new URL("/app", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|icon|share|recipes|robots.txt|sitemap.xml|.*\\.(?:png|jpg|jpeg|svg|webp|ico|ttf|txt|webmanifest)).*)"],
};
