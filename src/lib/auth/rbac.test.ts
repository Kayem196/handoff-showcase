import { describe, expect, it } from "vitest";
import { can, ForbiddenError, requireRole } from "./rbac";
import { MembershipRole } from "@/generated/prisma/client";

const { OWNER, ADMINISTRATOR, OPERATOR, VIEWER } = MembershipRole;

describe("can", () => {
  it("allows a role to act at its own level", () => {
    expect(can(OPERATOR, OPERATOR)).toBe(true);
  });

  it("allows a higher role to act at a lower minimum", () => {
    expect(can(OWNER, VIEWER)).toBe(true);
    expect(can(ADMINISTRATOR, OPERATOR)).toBe(true);
  });

  it("rejects a lower role acting above its level", () => {
    expect(can(VIEWER, OPERATOR)).toBe(false);
    expect(can(OPERATOR, ADMINISTRATOR)).toBe(false);
    expect(can(ADMINISTRATOR, OWNER)).toBe(false);
  });

  it("respects the full hierarchy order: Owner > Administrator > Operator > Viewer", () => {
    expect(can(OWNER, ADMINISTRATOR)).toBe(true);
    expect(can(OWNER, OPERATOR)).toBe(true);
    expect(can(ADMINISTRATOR, VIEWER)).toBe(true);
    expect(can(OPERATOR, VIEWER)).toBe(true);
    expect(can(VIEWER, OWNER)).toBe(false);
  });
});

describe("requireRole", () => {
  it("does not throw when the role meets the minimum", () => {
    expect(() => requireRole(OWNER, ADMINISTRATOR)).not.toThrow();
  });

  it("throws ForbiddenError when the role is below the minimum", () => {
    expect(() => requireRole(VIEWER, ADMINISTRATOR)).toThrow(ForbiddenError);
  });

  it("fails closed: an unrecognized/undefined-like comparison never silently passes", () => {
    // Viewer must never satisfy any check above its own level - this is the
    // property that protects the "Viewer gets no AI Assistant access" rule.
    for (const minimum of [OWNER, ADMINISTRATOR, OPERATOR]) {
      expect(() => requireRole(VIEWER, minimum)).toThrow(ForbiddenError);
    }
  });
});
