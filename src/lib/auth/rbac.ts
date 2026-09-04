import { MembershipRole } from "@/generated/prisma/client";

// Higher number = more privilege. Ordering encodes the role hierarchy from the
// architecture plan: Owner > Administrator > Operator > Viewer.
const ROLE_RANK: Record<MembershipRole, number> = {
  VIEWER: 0,
  OPERATOR: 1,
  ADMINISTRATOR: 2,
  OWNER: 3,
};

/** Does `role` meet or exceed `minimumRole` in the hierarchy? */
export function can(role: MembershipRole, minimumRole: MembershipRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimumRole];
}

export class ForbiddenError extends Error {
  constructor(minimumRole: MembershipRole) {
    super(`Requires role ${minimumRole} or higher`);
    this.name = "ForbiddenError";
  }
}

/**
 * Every route handler that mutates or reads tenant data should call this
 * first with the caller's membership role for that organisation. Throws
 * ForbiddenError (fail closed) rather than returning a boolean, so a route
 * can't accidentally ignore the result.
 */
export function requireRole(role: MembershipRole, minimumRole: MembershipRole): void {
  if (!can(role, minimumRole)) {
    throw new ForbiddenError(minimumRole);
  }
}

/**
 * OWNER can manage anyone and grant any role. ADMINISTRATOR can only touch
 * or grant OPERATOR/VIEWER - never OWNER or ADMINISTRATOR, including its own
 * peers. One function, called for both "can the actor act on this target's
 * current role" and "can the actor grant this requested role" - invite
 * creation, role changes, and removal all call this the same way so the
 * three can't drift apart from checking it ad hoc in each route.
 */
export function canManageRole(actorRole: MembershipRole, roleInQuestion: MembershipRole): boolean {
  if (actorRole === "OWNER") return true;
  if (actorRole === "ADMINISTRATOR") return roleInQuestion === "OPERATOR" || roleInQuestion === "VIEWER";
  return false;
}
