import type { AuditLog, User } from "@/generated/prisma/client";

export type AuditLogWithActor = AuditLog & { actor: Pick<User, "name" | "email"> | null };

const COLUMNS = ["Timestamp (UTC)", "Actor", "Action", "Target type", "Target ID", "IP address", "Metadata"] as const;

/**
 * RFC 4180 field escaping - wraps in quotes and doubles any embedded quote
 * whenever the value contains a comma, quote, or newline. Metadata is
 * arbitrary JSON (a plan's step results, a policy statement, etc.) so it's
 * the field most likely to actually need this, but every field goes through
 * the same rule rather than special-casing just that one.
 */
function csvField(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function csvRow(values: string[]): string {
  return values.map(csvField).join(",") + "\r\n";
}

/**
 * Pure formatter, deliberately separate from the route handler - testable
 * without a database or a Request object. Chronological ascending order
 * (oldest first): an audit trail reads as a timeline, unlike the Activity
 * page's own newest-first feed, which is optimised for "what just happened"
 * rather than "reconstruct what happened, in order."
 */
export function buildAuditLogCsv(entries: AuditLogWithActor[]): string {
  let csv = "﻿" + csvRow([...COLUMNS]); // BOM so Excel opens it as UTF-8, not the system codepage
  for (const entry of entries) {
    csv += csvRow([
      entry.createdAt.toISOString(),
      entry.actor ? (entry.actor.name ?? entry.actor.email) : "System",
      entry.action,
      entry.targetType ?? "",
      entry.targetId ?? "",
      entry.ipAddress ?? "",
      entry.metadata ? JSON.stringify(entry.metadata) : "",
    ]);
  }
  return csv;
}
