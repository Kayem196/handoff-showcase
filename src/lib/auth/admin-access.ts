import { createRemoteJWKSet, jwtVerify } from "jose";

/**
 * Verifies the internal staff admin console's real access boundary.
 *
 * Cloudflare Access gates admin.gethandoff.uk, but it only protects requests
 * that actually arrive over that hostname - this app's Container App origin
 * has no other restriction on it (see auth.ts's own note that it deploys
 * behind Azure's reverse proxy, not Vercel), so hitting /admin on the
 * Container App's default hostname would bypass Access entirely if nothing
 * here checked for its own proof of that. Cloudflare Access forwards a
 * signed JWT in the Cf-Access-Jwt-Assertion header on every request that
 * passed its policy, whether it's a page load or an API call - this is that
 * proof, and this function is the actual enforcement, not defense-in-depth.
 *
 * Fails closed: any missing/misconfigured env var, missing header, bad
 * signature, wrong audience, or non-allowlisted email all return null.
 */

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

function getJwks(teamDomain: string) {
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
  }
  return jwks;
}

export interface AdminIdentity {
  email: string;
}

export async function verifyAdminAccess(request: Request): Promise<AdminIdentity | null> {
  const teamDomain = process.env.CF_ACCESS_TEAM_DOMAIN;
  const audience = process.env.CF_ACCESS_AUD;
  const allowlist = process.env.ADMIN_STAFF_EMAILS;

  if (!teamDomain || !audience || !allowlist) {
    console.error("Admin access misconfigured: CF_ACCESS_TEAM_DOMAIN, CF_ACCESS_AUD, or ADMIN_STAFF_EMAILS is unset.");
    return null;
  }

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getJwks(teamDomain), {
      issuer: `https://${teamDomain}`,
      audience,
    });

    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : null;
    if (!email) return null;

    const staffEmails = allowlist.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (!staffEmails.includes(email)) return null;

    return { email };
  } catch {
    return null;
  }
}
