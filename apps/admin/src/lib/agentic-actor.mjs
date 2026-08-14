const AGENTIC_ROLES = Object.freeze(["admin", "hq", "lead"]);

export function assertAgenticActor(actor) {
  if (!actor || !Number.isSafeInteger(actor.id) || actor.id <= 0) throw new Error("AGENTIC_ACTOR_REQUIRED");
  if (!AGENTIC_ROLES.includes(actor.role)) throw new Error("AGENTIC_ACTOR_ROLE_FORBIDDEN");
  return actor;
}

export function assertGatewayActor(audience, actor) {
  if (audience === "public") {
    if (!actor || actor.role !== "visitor" || ("id" in actor && actor.id != null)) throw new Error("PUBLIC_ACTOR_INVALID");
    return actor;
  }
  return assertAgenticActor(actor);
}
