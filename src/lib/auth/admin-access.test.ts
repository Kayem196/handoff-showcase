import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Unit test, not integration - there's no real Cloudflare Access to verify
// against yet (Access application + admin.gethandoff.uk are dashboard setup,
// not code). Mocks jose itself so this exercises OUR logic (env
// misconfiguration, missing header, allowlist matching, fail-closed on a
// verify error) rather than jose's own JWT-verification correctness.
vi.mock("jose", () => ({
  createRemoteJWKSet: vi.fn(() => "mock-jwks"),
  jwtVerify: vi.fn(),
}));

const ENV_KEYS = ["CF_ACCESS_TEAM_DOMAIN", "CF_ACCESS_AUD", "ADMIN_STAFF_EMAILS"] as const;
const originalEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) originalEnv[key] = process.env[key];
  process.env.CF_ACCESS_TEAM_DOMAIN = "handoff.cloudflareaccess.com";
  process.env.CF_ACCESS_AUD = "test-aud";
  process.env.ADMIN_STAFF_EMAILS = "owner@example.com, other@example.com";
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  vi.clearAllMocks();
});

function requestWithToken(token: string | null) {
  const headers = new Headers();
  if (token) headers.set("Cf-Access-Jwt-Assertion", token);
  return new Request("https://admin.gethandoff.uk/admin", { headers });
}

describe("verifyAdminAccess", () => {
  it("returns the identity for a valid token with an allowlisted email", async () => {
    const { jwtVerify } = await import("jose");
    (jwtVerify as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      payload: { email: "Owner@example.com" },
    });

    const { verifyAdminAccess } = await import("./admin-access");
    const result = await verifyAdminAccess(requestWithToken("valid-token"));

    expect(result).toEqual({ email: "owner@example.com" });
  });

  it("returns null when the email is verified but not on the allowlist", async () => {
    const { jwtVerify } = await import("jose");
    (jwtVerify as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      payload: { email: "stranger@example.com" },
    });

    const { verifyAdminAccess } = await import("./admin-access");
    const result = await verifyAdminAccess(requestWithToken("valid-token"));

    expect(result).toBeNull();
  });

  it("returns null when the Cf-Access-Jwt-Assertion header is missing", async () => {
    const { verifyAdminAccess } = await import("./admin-access");
    const result = await verifyAdminAccess(requestWithToken(null));

    expect(result).toBeNull();
  });

  it("returns null when jwtVerify rejects (bad signature, wrong audience, expired)", async () => {
    const { jwtVerify } = await import("jose");
    (jwtVerify as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("signature verification failed"));

    const { verifyAdminAccess } = await import("./admin-access");
    const result = await verifyAdminAccess(requestWithToken("bad-token"));

    expect(result).toBeNull();
  });

  it("fails closed when ADMIN_STAFF_EMAILS is unset, even with an otherwise-valid token", async () => {
    delete process.env.ADMIN_STAFF_EMAILS;
    const { jwtVerify } = await import("jose");
    (jwtVerify as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      payload: { email: "owner@example.com" },
    });

    const { verifyAdminAccess } = await import("./admin-access");
    const result = await verifyAdminAccess(requestWithToken("valid-token"));

    expect(result).toBeNull();
  });

  it("fails closed when CF_ACCESS_TEAM_DOMAIN is unset", async () => {
    delete process.env.CF_ACCESS_TEAM_DOMAIN;

    const { verifyAdminAccess } = await import("./admin-access");
    const result = await verifyAdminAccess(requestWithToken("valid-token"));

    expect(result).toBeNull();
  });
});
