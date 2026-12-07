import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { route, fail } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { loadAvatar } from "@/lib/services/account";

/** A profile photo, visible to its owner and to members of the same household. */
export const GET = route<{ userId: string }>(async (_req, { params }) => {
  const v = await requireViewer();
  if (params.userId !== v.user.id) {
    const db = await getDb();
    const [m] = await db.select({ userId: schema.householdMembers.userId }).from(schema.householdMembers).where(and(eq(schema.householdMembers.userId, params.userId), eq(schema.householdMembers.householdId, v.household.id))).limit(1);
    if (!m) return fail(404, "Not found");
  }
  const a = await loadAvatar(params.userId);
  if (!a) return fail(404, "Not found");
  return new Response(Buffer.from(a.data, "base64"), {
    headers: { "Content-Type": a.mime, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" },
  });
});
