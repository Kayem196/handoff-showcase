import { cookies } from "next/headers";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { TTL_MS } from "./state";

/**
 * Binds the tenant-connection consent flow to the browser that started it -
 * see state.ts's `browserNonce` doc comment for why this exists. Kept
 * separate from state.ts (which stays framework-agnostic/pure) the same way
 * current-org-cookie.ts is split out from auth.ts.
 */
const CONNECT_FLOW_COOKIE = "handoff_connect_nonce";

export async function createBrowserNonceCookie(): Promise<string> {
  const nonce = randomBytes(16).toString("base64url");
  const store = await cookies();
  store.set(CONNECT_FLOW_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    // Deliberately "lax", not "strict": this cookie must survive Microsoft's
    // cross-site top-level GET redirect back to our own callback route -
    // "strict" cookies are withheld on exactly that navigation type.
    sameSite: "lax",
    path: "/api/tenant-connection",
    maxAge: TTL_MS / 1000,
  });
  return nonce;
}

/** True only if a same-origin cookie matching `expectedNonce` is present. */
export async function verifyBrowserNonceCookie(expectedNonce: string): Promise<boolean> {
  const store = await cookies();
  const actualNonce = store.get(CONNECT_FLOW_COOKIE)?.value;
  if (!actualNonce) return false;

  const actual = Buffer.from(actualNonce);
  const expected = Buffer.from(expectedNonce);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Called on any terminal outcome of the flow - belt-and-suspenders, it self-expires within TTL_MS regardless. */
export async function clearBrowserNonceCookie(): Promise<void> {
  const store = await cookies();
  store.set(CONNECT_FLOW_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/tenant-connection",
    maxAge: 0,
  });
}
