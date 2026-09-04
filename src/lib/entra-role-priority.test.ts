import { describe, expect, it } from "vitest";
import { pickHighestPrivilegedRole } from "./entra-role-priority";

describe("pickHighestPrivilegedRole", () => {
  it("returns null for an empty list", () => {
    expect(pickHighestPrivilegedRole([])).toBeNull();
  });

  it("returns the only role when there's just one", () => {
    expect(pickHighestPrivilegedRole(["Exchange Administrator"])).toBe("Exchange Administrator");
  });

  it("prefers Global Administrator over a narrower role", () => {
    expect(pickHighestPrivilegedRole(["Exchange Administrator", "Global Administrator"])).toBe("Global Administrator");
  });

  it("ranks unlisted roles below every known role, but still returns them", () => {
    expect(pickHighestPrivilegedRole(["Some Custom Role", "Helpdesk Administrator"])).toBe("Helpdesk Administrator");
    expect(pickHighestPrivilegedRole(["Some Custom Role"])).toBe("Some Custom Role");
  });

  it("is case-insensitive when matching known roles", () => {
    expect(pickHighestPrivilegedRole(["exchange administrator", "global administrator"])).toBe("global administrator");
  });
});
