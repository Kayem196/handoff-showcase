import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit } from "./rate-limit";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("checkRateLimit", () => {
  it("allows requests up to the max within a window", () => {
    const key = "test:under-threshold";
    for (let i = 0; i < 3; i++) {
      expect(checkRateLimit(key, { windowMs: 1000, max: 3 }).allowed).toBe(true);
    }
  });

  it("rejects the request immediately after the max is reached", () => {
    const key = "test:over-threshold";
    for (let i = 0; i < 3; i++) {
      checkRateLimit(key, { windowMs: 1000, max: 3 });
    }
    const result = checkRateLimit(key, { windowMs: 1000, max: 3 });
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("allows again once the window has elapsed", () => {
    const key = "test:window-reset";
    for (let i = 0; i < 3; i++) {
      checkRateLimit(key, { windowMs: 1000, max: 3 });
    }
    expect(checkRateLimit(key, { windowMs: 1000, max: 3 }).allowed).toBe(false);

    vi.advanceTimersByTime(1001);

    expect(checkRateLimit(key, { windowMs: 1000, max: 3 }).allowed).toBe(true);
  });

  it("tracks independent keys separately", () => {
    const keyA = "test:independent-a";
    const keyB = "test:independent-b";
    for (let i = 0; i < 3; i++) {
      checkRateLimit(keyA, { windowMs: 1000, max: 3 });
    }
    expect(checkRateLimit(keyA, { windowMs: 1000, max: 3 }).allowed).toBe(false);
    expect(checkRateLimit(keyB, { windowMs: 1000, max: 3 }).allowed).toBe(true);
  });

  it("reports a retryAfterSeconds that shrinks as the window elapses", () => {
    const key = "test:retry-after-shrinks";
    for (let i = 0; i < 3; i++) {
      checkRateLimit(key, { windowMs: 10_000, max: 3 });
    }
    const first = checkRateLimit(key, { windowMs: 10_000, max: 3 });
    vi.advanceTimersByTime(5000);
    const second = checkRateLimit(key, { windowMs: 10_000, max: 3 });
    expect(second.retryAfterSeconds).toBeLessThan(first.retryAfterSeconds);
  });
});
