import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

export const SESSION_COOKIE = "gg_session";
const MAX_AGE_SEC = 30 * 24 * 3600;

/** `guest` marks a try-it-first session, so the proxy still lets it reach /signup and /login. The database row is the authority for everything else. */
export type SessionClaims = { sub: string; email: string; name: string; role: "user" | "admin"; guest?: boolean };

const key = () => new TextEncoder().encode(env.authSecret);

export async function signSession(claims: SessionClaims): Promise<string> {
  return new SignJWT({ email: claims.email, name: claims.name, role: claims.role, ...(claims.guest ? { guest: true } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SEC}s`)
    .sign(key());
}

export async function verifySessionToken(token: string | undefined | null): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (!payload.sub) return null;
    return { sub: payload.sub, email: String(payload.email ?? ""), name: String(payload.name ?? ""), role: payload.role === "admin" ? "admin" : "user", guest: payload.guest === true };
  } catch {
    return null;
  }
}

export async function setSessionCookie(claims: SessionClaims) {
  const token = await signSession(claims);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: env.isProd, path: "/", maxAge: MAX_AGE_SEC });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", secure: env.isProd, path: "/", maxAge: 0 });
}

export async function readSession(): Promise<SessionClaims | null> {
  const jar = await cookies();
  return verifySessionToken(jar.get(SESSION_COOKIE)?.value);
}
