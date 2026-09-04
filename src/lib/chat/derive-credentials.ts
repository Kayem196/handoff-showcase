export interface ResultCredential {
  /** Shown as a small heading above the upn/password pair - set for a bulk result (the person's name), omitted for the existing single-person shape. */
  label?: string;
  upn: string;
  tempPassword: string;
}

/**
 * A just-confirmed plan's raw (unredacted) result carries a one-time
 * temp password either as a single top-level { tempPassword, upn } pair
 * (every existing single-subject workflow that reveals one - reset
 * password, onboarding's real account creation) or, for a bulk password
 * reset, an already-array-shaped `credentials` field (see
 * execute-bulk-password-reset.ts). Normalizes both into one array shape so
 * the rendering side (assistant-message.tsx) only ever needs to handle one
 * case. Shared by assistant-context.tsx and plan-review-client.tsx, which
 * used to hand-duplicate the singular-only version of this check.
 */
export function deriveResultCredentials(ok: boolean, result: unknown): ResultCredential[] | null {
  if (!ok || !result || typeof result !== "object") return null;
  const r = result as { tempPassword?: unknown; upn?: unknown; credentials?: unknown };
  if (typeof r.tempPassword === "string" && typeof r.upn === "string") {
    return [{ upn: r.upn, tempPassword: r.tempPassword }];
  }
  if (Array.isArray(r.credentials)) {
    return r.credentials as ResultCredential[];
  }
  return null;
}
