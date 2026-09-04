declare global {
  var __rateLimitStore: Map<string, { count: number; windowStart: number }> | undefined;
  var __rateLimitSweepStarted: boolean | undefined;
}

/**
 * In-memory fixed-window counter - deliberately not a general-purpose rate
 * limiting library. Reused across hot reloads in dev the same way
 * db/client.ts reuses its Prisma client. Known limitation, acceptable at
 * current scale: resets on process restart and doesn't coordinate across
 * instances - if this app is ever scaled horizontally, this needs to move
 * to a shared store (e.g. Redis) instead.
 */
const store = global.__rateLimitStore ?? new Map<string, { count: number; windowStart: number }>();

if (process.env.NODE_ENV !== "production") {
  global.__rateLimitStore = store;
}

const SWEEP_INTERVAL_MS = 10 * 60 * 1000;

// Guarded via `global` (not a module-level flag) so a dev hot-reload can't
// spawn a second sweep interval on top of one still running from before.
if (!global.__rateLimitSweepStarted) {
  global.__rateLimitSweepStarted = true;
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store) {
      if (now - entry.windowStart > SWEEP_INTERVAL_MS) {
        store.delete(key);
      }
    }
  }, SWEEP_INTERVAL_MS);
  sweep.unref();
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/**
 * Checks and increments a fixed-window counter for `key`. Callers compose
 * their own fully-qualified keys (e.g. `chat:user:${userId}`) - there's no
 * bucket abstraction, since every caller in this app has exactly one limit.
 */
export function checkRateLimit(key: string, opts: { windowMs: number; max: number }): RateLimitResult {
  const now = Date.now();
  const entry = store.get(key);

  if (!entry || now - entry.windowStart >= opts.windowMs) {
    store.set(key, { count: 1, windowStart: now });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.count < opts.max) {
    entry.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  return { allowed: false, retryAfterSeconds: Math.ceil((entry.windowStart + opts.windowMs - now) / 1000) };
}
