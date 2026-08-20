import {
  and,
  db,
  desc,
  eq,
  inArray,
  lt,
  or,
  schema,
  clampPageSize,
  toCursorPage,
  type CursorPage,
} from "@kiveclair/db";
import { canAssignMemberRole, rolePresentation, type RolePresentation } from "./agents";

export type ManagedRole = "membre" | "formateur" | "lead" | "admin" | "hq";
type MemberRow = typeof schema.membre.$inferSelect;

export interface MemberCard extends MemberRow {
  scopes: string[];
  presentation: RolePresentation;
}

export async function listMemberCardsPage(options: { limit?: number; cursor?: number } = {}): Promise<CursorPage<MemberCard>> {
  const pageSize = clampPageSize(options.limit, 50, 100);
  const members = await db
    .select()
    .from(schema.membre)
    .where(options.cursor ? lt(schema.membre.id, options.cursor) : undefined)
    .orderBy(desc(schema.membre.id))
    .limit(pageSize + 1);
  const ids = members.map((member) => member.id);
  const assignments = ids.length
    ? await db
      .select({ membreId: schema.roleAssignment.membreId, scope: schema.roleAssignment.scope })
      .from(schema.roleAssignment)
      .where(and(inArray(schema.roleAssignment.membreId, ids), eq(schema.roleAssignment.active, true)))
    : [];
  const scopesByMember = new Map<number, string[]>();
  for (const assignment of assignments) {
    const scopes = scopesByMember.get(assignment.membreId) ?? [];
    scopes.push(assignment.scope);
    scopesByMember.set(assignment.membreId, scopes);
  }
  return toCursorPage(
    members.map((member) => {
      const scopes = Array.from(new Set(scopesByMember.get(member.id) ?? [])).sort();
      return { ...member, scopes, presentation: rolePresentation(member.role, scopes) };
    }),
    pageSize,
  );
}

export async function getMemberProfile(id: number) {
  const [member] = await db.select().from(schema.membre).where(eq(schema.membre.id, id)).limit(1);
  if (!member) return null;
  const [assignments, activity] = await Promise.all([
    db
      .select({ id: schema.roleAssignment.id, scope: schema.roleAssignment.scope, role: schema.roleAssignment.role, active: schema.roleAssignment.active, createdAt: schema.roleAssignment.createdAt })
      .from(schema.roleAssignment)
      .where(eq(schema.roleAssignment.membreId, id))
      .orderBy(desc(schema.roleAssignment.active), desc(schema.roleAssignment.id)),
    db
      .select({
        id: schema.auditLog.id,
        actorType: schema.auditLog.actorType,
        action: schema.auditLog.action,
        resourceType: schema.auditLog.resourceType,
        resourceId: schema.auditLog.resourceId,
        metadata: schema.auditLog.metadata,
        createdAt: schema.auditLog.createdAt,
      })
      .from(schema.auditLog)
      .where(or(
        and(eq(schema.auditLog.actorType, "human"), eq(schema.auditLog.actorId, id)),
        and(eq(schema.auditLog.resourceType, "membre"), eq(schema.auditLog.resourceId, id)),
      ))
      .orderBy(desc(schema.auditLog.id))
      .limit(50),
  ]);
  const scopes = assignments.filter((assignment) => assignment.active).map((assignment) => assignment.scope).sort();
  return { member, assignments, scopes, presentation: rolePresentation(member.role, scopes), activity };
}

export async function updateMemberAccess(params: {
  actorId: number;
  actorRole: string;
  targetId: number;
  nextRole: ManagedRole;
  scopes: string[];
}): Promise<boolean> {
  if (!canAssignMemberRole(params.actorRole, params.actorId, params.targetId, params.nextRole)) return false;
  const allowedScopes = new Set(["media", "events", "hub", "community", "tasks", "ideas", "documents", "comments"]);
  const scopes = Array.from(new Set(params.scopes.filter((scope) => allowedScopes.has(scope)))).sort();
  if (params.nextRole === "lead" && scopes.length === 0) return false;

  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(schema.membre).where(eq(schema.membre.id, params.targetId)).limit(1);
    if (!before) return false;
    const [updated] = await tx
      .update(schema.membre)
      .set({ role: params.nextRole })
      .where(eq(schema.membre.id, params.targetId))
      .returning();
    if (!updated) return false;

    await tx
      .update(schema.roleAssignment)
      .set({ active: false })
      .where(eq(schema.roleAssignment.membreId, params.targetId));
    if (params.nextRole === "lead") {
      for (const scope of scopes) {
        await tx
          .insert(schema.roleAssignment)
          .values({ membreId: params.targetId, scope, role: "lead", active: true })
          .onConflictDoUpdate({
            target: [schema.roleAssignment.membreId, schema.roleAssignment.scope, schema.roleAssignment.role],
            set: { active: true },
          });
      }
    }
    await tx.insert(schema.auditLog).values({
      actorType: "human",
      actorId: params.actorId,
      action: "member.access.updated",
      resourceType: "membre",
      resourceId: params.targetId,
      before: { role: before.role },
      after: { role: params.nextRole, scopes: params.nextRole === "lead" ? scopes : [] },
      metadata: {},
    });
    return true;
  });
}
