export type MemberStatus = "pending" | "approved" | "rejected";

// Re-export listMembres (used by taches.astro via transitive import chain)
export { listMembres, listMembresPage } from "./moderation";

const ADMIN_ROLES = new Set(["hq", "admin", "lead"]);
const MEMBER_MANAGER_ROLES = new Set(["hq", "admin"]);

export function canAccessAdmin(member: { role: string; statut: string } | null): boolean {
  return Boolean(member && member.statut === "approved" && ADMIN_ROLES.has(member.role));
}

export function canManageMembers(role: string): boolean {
  return MEMBER_MANAGER_ROLES.has(role);
}

export function isSafeMemberTransition(before: string, after: string): after is "approved" | "rejected" {
  return before === "pending" && (after === "approved" || after === "rejected");
}

export function isSameOriginRequest(requestUrl: string, origin: string | null): boolean {
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(requestUrl).origin;
  } catch {
    return false;
  }
}
