import { getDb, schema } from "@/db";
import { newId } from "@/lib/ids";

/** Lightweight product analytics (PLG funnel: signup → onboarded → plan → trip → share). */
export async function track(userId: string | null, name: string, props: Record<string, unknown> = {}) {
  try {
    const db = await getDb();
    await db.insert(schema.events).values({ id: newId(), userId, name, props });
  } catch (e) {
    console.warn("[events] failed to record", name, (e as Error).message);
  }
}
