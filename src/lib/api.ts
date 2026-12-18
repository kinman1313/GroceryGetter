import { NextResponse, type NextRequest } from "next/server";
import { ZodError, z } from "zod";
import { AuthError } from "@/lib/auth";
import { UserError } from "@/lib/services/users";

export const json = <T>(data: T, init?: ResponseInit) => NextResponse.json(data, init);
export const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => NextResponse.json({ error, ...extra }, { status });

type Ctx<P> = { params: Promise<P> };
type Handler<P> = (req: NextRequest, ctx: { params: P }) => Promise<Response>;

/** Wraps a route handler: awaits params, maps domain errors to JSON, never leaks stack traces. */
export function route<P = Record<string, string>>(handler: Handler<P>) {
  return async (req: NextRequest, ctx: Ctx<P>): Promise<Response> => {
    try {
      const params = (await ctx?.params) ?? ({} as P);
      return await handler(req, { params });
    } catch (e) {
      if (e instanceof AuthError) return fail(e.status, e.message, e.status === 402 ? { upgrade: "/pricing" } : e.code === "guest" ? { code: "guest", signup: "/signup" } : {});
      if (e instanceof UserError) return fail(e.status, e.message);
      if (e instanceof ZodError) return fail(400, e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "));
      console.error(`[api] ${req.method} ${req.nextUrl.pathname}:`, e);
      return fail(500, (e as Error).message || "Something went wrong");
    }
  };
}

export async function body<T extends z.ZodTypeAny>(req: NextRequest, schema: T): Promise<z.infer<T>> {
  let raw: unknown = {};
  try { raw = await req.json(); } catch { raw = {}; }
  return schema.parse(raw);
}

export function bearerOk(req: NextRequest, secret: string) {
  if (!secret) return process.env.NODE_ENV !== "production";
  const h = req.headers.get("authorization") || "";
  const q = req.nextUrl.searchParams.get("secret");
  return h === `Bearer ${secret}` || q === secret;
}
