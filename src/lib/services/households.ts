import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { UserError, uniqueInviteCode } from "./users";
import { track } from "./events";

export async function householdOverview(householdId: string) {
  const db = await getDb();
  const [household] = await db.select().from(schema.households).where(eq(schema.households.id, householdId));
  if (!household) throw new UserError(404, "Household not found");
  const members = await db.select({ userId: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.householdMembers.role, joinedAt: schema.householdMembers.joinedAt, lastSeenAt: schema.users.lastSeenAt, avatarUpdatedAt: schema.users.avatarUpdatedAt })
    .from(schema.householdMembers).innerJoin(schema.users, eq(schema.users.id, schema.householdMembers.userId)).where(eq(schema.householdMembers.householdId, householdId));
  const trips = await db.select().from(schema.trips).where(eq(schema.trips.householdId, householdId)).orderBy(desc(schema.trips.completedAt)).limit(12);
  return { household, members, trips };
}

export async function renameHousehold(householdId: string, userId: string, name: string) {
  const db = await getDb();
  const clean = name.trim().slice(0, 60);
  if (!clean) throw new UserError(400, "Name can't be empty");
  await db.update(schema.households).set({ name: clean }).where(eq(schema.households.id, householdId));
}

export async function rotateInviteCode(householdId: string) {
  const db = await getDb();
  const code = await uniqueInviteCode();
  await db.update(schema.households).set({ inviteCode: code }).where(eq(schema.households.id, householdId));
  return code;
}

/** Join another household by invite code. Leaves the current one (deleting it when empty). */
export async function joinHousehold(userId: string, codeRaw: string) {
  const db = await getDb();
  const code = codeRaw.trim().toUpperCase();
  const [target] = await db.select().from(schema.households).where(eq(schema.households.inviteCode, code)).limit(1);
  if (!target) throw new UserError(404, "That invite code is not valid.");
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!user) throw new UserError(404, "User not found");
  if (user.householdId === target.id) return target;
  await db.transaction(async (tx) => {
    if (user.householdId) await leaveInternal(tx, userId, user.householdId);
    await tx.insert(schema.householdMembers).values({ householdId: target.id, userId, role: "member" }).onConflictDoNothing();
    await tx.update(schema.users).set({ householdId: target.id }).where(eq(schema.users.id, userId));
  });
  await track(userId, "household.joined", { viaInvite: true });
  return target;
}

/** Leave the shared household and start a fresh solo one. */
export async function leaveHousehold(userId: string) {
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!user?.householdId) throw new UserError(400, "No household to leave");
  const members = await db.select().from(schema.householdMembers).where(eq(schema.householdMembers.householdId, user.householdId));
  if (members.length <= 1) throw new UserError(400, "You are the only member; nothing to leave.");
  const newId = crypto.randomUUID();
  await db.transaction(async (tx) => {
    await leaveInternal(tx, userId, user.householdId!);
    await tx.insert(schema.households).values({ id: newId, name: `${user.name.split(" ")[0]}'s household`, inviteCode: await uniqueInviteCode(), ownerId: userId });
    await tx.insert(schema.householdMembers).values({ householdId: newId, userId, role: "owner" });
    await tx.update(schema.users).set({ householdId: newId }).where(eq(schema.users.id, userId));
  });
  return newId;
}

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>["transaction"]>[0]>[0];
async function leaveInternal(tx: Tx, userId: string, householdId: string) {
  await tx.delete(schema.householdMembers).where(and(eq(schema.householdMembers.householdId, householdId), eq(schema.householdMembers.userId, userId)));
  const remaining = await tx.select().from(schema.householdMembers).where(eq(schema.householdMembers.householdId, householdId));
  if (!remaining.length) { await tx.delete(schema.households).where(eq(schema.households.id, householdId)); return; }
  const [h] = await tx.select().from(schema.households).where(eq(schema.households.id, householdId));
  if (h?.ownerId === userId) {
    await tx.update(schema.households).set({ ownerId: remaining[0].userId }).where(eq(schema.households.id, householdId));
    await tx.update(schema.householdMembers).set({ role: "owner" }).where(and(eq(schema.householdMembers.householdId, householdId), eq(schema.householdMembers.userId, remaining[0].userId)));
  }
}
