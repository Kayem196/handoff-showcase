import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Set before importing state.ts so `sign()`'s process.env read never hits an
// undefined secret - kept self-contained rather than relying on .env being
// loaded by whatever runs `npm test` (e.g. CI).
process.env.TENANT_CONNECTION_STATE_SECRET = "test-secret-do-not-use-in-real-env";

import { createConnectionState, verifyConnectionState, TTL_MS } from "./state";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createConnectionState / verifyConnectionState", () => {
  it("round-trips organisationId, purpose, and browserNonce", () => {
    const state = createConnectionState("org-1", "GRAPH_CONSENT", "nonce-abc");
    const decoded = verifyConnectionState(state, "GRAPH_CONSENT");
    expect(decoded.organisationId).toBe("org-1");
    expect(decoded.purpose).toBe("GRAPH_CONSENT");
    expect(decoded.browserNonce).toBe("nonce-abc");
  });

  it("rejects a malformed state with no signature segment", () => {
    expect(() => verifyConnectionState("not-a-real-state", "GRAPH_CONSENT")).toThrow();
  });

  it("rejects a tampered payload", () => {
    const state = createConnectionState("org-1", "GRAPH_CONSENT", "nonce-abc");
    const [payload, signature] = state.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), organisationId: "org-evil" }),
    ).toString("base64url");
    expect(() => verifyConnectionState(`${tamperedPayload}.${signature}`, "GRAPH_CONSENT")).toThrow(/tampering/);
  });

  it("rejects a state signed for a different purpose", () => {
    const state = createConnectionState("org-1", "GRAPH_CONSENT", "nonce-abc");
    expect(() => verifyConnectionState(state, "EXCHANGE_DELEGATED")).toThrow(/purpose mismatch/i);
  });

  it("allows a state right up to its expiry", () => {
    const state = createConnectionState("org-1", "GRAPH_CONSENT", "nonce-abc");
    vi.advanceTimersByTime(TTL_MS - 1);
    expect(() => verifyConnectionState(state, "GRAPH_CONSENT")).not.toThrow();
  });

  it("rejects a state past its expiry", () => {
    const state = createConnectionState("org-1", "GRAPH_CONSENT", "nonce-abc");
    vi.advanceTimersByTime(TTL_MS + 1);
    expect(() => verifyConnectionState(state, "GRAPH_CONSENT")).toThrow(/expired/);
  });
});
