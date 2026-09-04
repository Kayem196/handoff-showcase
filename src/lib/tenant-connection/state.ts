import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Signs the `state` param carried through the two admin-consent redirect
 * legs (Graph admin-consent, then the delegated Exchange authorize) so a
 * callback can trust which Organisation it belongs to without any server-side
 * session storage - the browser round-trips this value through Microsoft and
 * back unmodified. HMAC-signed and short-lived rather than encrypted: nothing
 * in the payload is secret (an organisation id and a purpose tag), only its
 * integrity matters - a forged or reused state must be rejected.
 */

export type ConnectionStatePurpose = "GRAPH_CONSENT" | "EXCHANGE_DELEGATED";

export interface ConnectionState {
  organisationId: string;
  purpose: ConnectionStatePurpose;
  nonce: string;
  exp: number;
  /**
   * Binds this state to the browser that started the flow (see
   * browser-binding.ts) - closes a real gap where a signed state carried
   * only an organisationId + purpose, so an Administrator's in-flight
   * consent link (shareable within the 10-minute TTL) could be handed to an
   * unrelated tenant's Global Admin, who'd unknowingly link THEIR tenant to
   * the sharer's org if they clicked through. The nonce itself is opaque
   * and unguessable, but never secret on its own - what makes this binding
   * meaningful is that the browserNonce here must match a same-origin,
   * httpOnly cookie the callback route can read but a shared URL can't.
   */
  browserNonce: string;
}

export const TTL_MS = 10 * 60 * 1000; // plenty for a human to click through a consent screen, short enough to bound replay risk

function sign(payload: string): string {
  const secret = process.env.TENANT_CONNECTION_STATE_SECRET;
  if (!secret) {
    throw new Error("TENANT_CONNECTION_STATE_SECRET is not set.");
  }
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createConnectionState(
  organisationId: string,
  purpose: ConnectionStatePurpose,
  browserNonce: string,
): string {
  const state: ConnectionState = {
    organisationId,
    purpose,
    nonce: randomBytes(12).toString("base64url"),
    exp: Date.now() + TTL_MS,
    browserNonce,
  };
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** Throws on a missing/malformed/tampered/expired/wrong-purpose state - callers should treat any throw as "reject the callback". */
export function verifyConnectionState(state: string, expectedPurpose: ConnectionStatePurpose): ConnectionState {
  const [payload, signature] = (state ?? "").split(".");
  if (!payload || !signature) {
    throw new Error("Malformed state parameter.");
  }

  const expectedSignature = sign(payload);
  const actual = Buffer.from(signature);
  const expected = Buffer.from(expectedSignature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new Error("Invalid state signature - possible tampering.");
  }

  const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as ConnectionState;
  if (decoded.purpose !== expectedPurpose) {
    throw new Error(`State purpose mismatch: expected ${expectedPurpose}, got ${decoded.purpose}.`);
  }
  if (Date.now() > decoded.exp) {
    throw new Error("State parameter expired - restart the connection flow.");
  }
  return decoded;
}
