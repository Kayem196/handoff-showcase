import { describe, expect, it } from "vitest";
import { buildAuditLogCsv, type AuditLogWithActor } from "./export-csv";

function entry(overrides: Partial<AuditLogWithActor> = {}): AuditLogWithActor {
  return {
    id: "log_1",
    organisationId: "org_1",
    actorUserId: "user_1",
    action: "plan.confirm",
    targetType: "Plan",
    targetId: "plan_1",
    metadata: null,
    ipAddress: "203.0.113.4",
    createdAt: new Date("2026-08-01T12:00:00.000Z"),
    actor: { name: "Priya Shah", email: "priya@example.com" },
    ...overrides,
  };
}

describe("buildAuditLogCsv", () => {
  it("includes a UTF-8 BOM and the header row", () => {
    const csv = buildAuditLogCsv([]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("Timestamp (UTC),Actor,Action,Target type,Target ID,IP address,Metadata");
  });

  it("renders a real entry with the actor's name", () => {
    const csv = buildAuditLogCsv([entry()]);
    expect(csv).toContain("2026-08-01T12:00:00.000Z,Priya Shah,plan.confirm,Plan,plan_1,203.0.113.4,");
  });

  it("falls back to email when the actor has no name set", () => {
    const csv = buildAuditLogCsv([entry({ actor: { name: null, email: "priya@example.com" } })]);
    expect(csv).toContain(",priya@example.com,plan.confirm,");
  });

  it("labels a system-initiated entry (no actor) as System", () => {
    const csv = buildAuditLogCsv([entry({ actorUserId: null, actor: null })]);
    expect(csv).toContain(",System,plan.confirm,");
  });

  it("quotes and escapes a field containing a comma", () => {
    const csv = buildAuditLogCsv([entry({ targetType: "Plan, scheduled" })]);
    expect(csv).toContain('"Plan, scheduled"');
  });

  it("doubles embedded quotes per RFC 4180", () => {
    const csv = buildAuditLogCsv([entry({ targetType: 'Say "hi"' })]);
    expect(csv).toContain('"Say ""hi"""');
  });

  it("quotes a field containing a newline", () => {
    const csv = buildAuditLogCsv([entry({ targetType: "line one\nline two" })]);
    expect(csv).toContain('"line one\nline two"');
  });

  it("serialises metadata as JSON and quotes it (contains commas/quotes)", () => {
    const csv = buildAuditLogCsv([entry({ metadata: { status: "COMPLETED", steps: 3 } })]);
    expect(csv).toContain(String.raw`"{""status"":""COMPLETED"",""steps"":3}"`);
  });

  it("leaves target type/id blank, not the literal word null, when absent", () => {
    const csv = buildAuditLogCsv([entry({ targetType: null, targetId: null })]);
    expect(csv).not.toContain("null");
  });

  it("renders one row per entry, oldest order preserved as given", () => {
    const csv = buildAuditLogCsv([
      entry({ id: "log_1", action: "plan.confirm" }),
      entry({ id: "log_2", action: "plan.execute" }),
    ]);
    const rows = csv.trim().split("\r\n");
    expect(rows).toHaveLength(3); // header + 2 entries
    expect(rows[1]).toContain("plan.confirm");
    expect(rows[2]).toContain("plan.execute");
  });
});
