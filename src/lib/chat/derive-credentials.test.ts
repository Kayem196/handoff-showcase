import { describe, expect, it } from "vitest";
import { deriveResultCredentials } from "./derive-credentials";

describe("deriveResultCredentials", () => {
  it("returns null when the plan didn't complete", () => {
    expect(deriveResultCredentials(false, { tempPassword: "x", upn: "y" })).toBe(null);
  });

  it("wraps a singular { tempPassword, upn } shape (onboarding, single password reset) into a one-element array", () => {
    expect(deriveResultCredentials(true, { tempPassword: "Sup3rSecret!", upn: "alex@contoso.com" })).toEqual([
      { upn: "alex@contoso.com", tempPassword: "Sup3rSecret!" },
    ]);
  });

  it("passes through an already-array-shaped credentials field (bulk password reset) unchanged", () => {
    const credentials = [
      { label: "Sam Carter", upn: "sam@contoso.com", tempPassword: "pw-sam" },
      { label: "Priya Shah", upn: "priya@contoso.com", tempPassword: "pw-priya" },
    ];
    expect(deriveResultCredentials(true, { steps: [], credentials })).toEqual(credentials);
  });

  it("returns null when neither shape is present", () => {
    expect(deriveResultCredentials(true, { steps: [{ name: "block_sign_in", status: "OK", detail: "" }] })).toBe(null);
  });

  it("returns null for a non-object result", () => {
    expect(deriveResultCredentials(true, "some error")).toBe(null);
    expect(deriveResultCredentials(true, null)).toBe(null);
  });
});
