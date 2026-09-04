import { withTenantScope } from "@/lib/db/tenant-scope";
import type { Prisma } from "@/generated/prisma/client";

interface AuditEntry {
  organisationId: string;
  actorUserId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}

/**
 * Append-only audit trail write. Called from backend middleware/route
 * handlers around safety-relevant transitions (plan confirm, execution
 * completion) - never something a caller can opt out of, per the
 * architecture plan's audit logging section.
 *
 * Wrapped in withTenantScope so `audit_log`'s FORCE ROW LEVEL SECURITY
 * policy is satisfied - without this, every call site (21 of them, across
 * the whole app) would have its write rejected outright the moment RLS is
 * actually enforced against a real Postgres, since local dev's `db push`
 * never runs the raw RLS statements a migration contains.
 */
export function writeAuditLog(entry: AuditEntry) {
  return withTenantScope(entry.organisationId, (tx) =>
    tx.auditLog.create({
      data: {
        organisationId: entry.organisationId,
        actorUserId: entry.actorUserId ?? null,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        metadata: entry.metadata,
        ipAddress: entry.ipAddress ?? null,
      },
    }),
  );
}
