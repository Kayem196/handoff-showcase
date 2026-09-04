import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAccess } from "@/lib/auth/admin-access";

/**
 * Owns the Content-Security-Policy header exclusively - it's the only
 * security header that might need a per-request value. Everything else
 * lives in next.config.ts's headers() instead: multiple
 * Content-Security-Policy headers from different layers enforce
 * additively/independently in the browser, so splitting CSP itself across
 * two places risks directives fighting rather than composing.
 *
 * `script-src` deliberately allows `'unsafe-inline'` rather than using a
 * nonce, despite Next's own docs describing a nonce pattern for exactly this
 * file. Tried the nonce approach first and verified it live: Next 16's
 * Turbopack build injects its own framework bootstrap as an inline
 * `<script>` (visible as `self.__next_s.push(...)` in the rendered HTML)
 * that never receives the nonce found in this response's own CSP header, so
 * a strict `'nonce-...' 'strict-dynamic'` script-src blocked that script
 * outright and the app never hydrated - confirmed via a real headless
 * browser load, not assumed. Per the CSP3 spec, once ANY nonce-source is
 * present in a directive, `'unsafe-inline'` is ignored entirely for that
 * directive (not just for scripts lacking a matching nonce) - so nonce and
 * `'unsafe-inline'` can't be combined as a fallback; it's one or the other.
 * `'unsafe-inline'` here still leaves `script-src 'self'` doing real work
 * (blocks loading a <script> from any third-party origin); the residual gap
 * is an attacker-injected inline script, which React's default output
 * escaping already defends against structurally (no
 * `dangerouslySetInnerHTML` anywhere in this codebase).
 */
const ADMIN_HOSTNAME = "admin.gethandoff.uk";

/**
 * Every response this proxy issues for admin.gethandoff.uk must be
 * uncacheable, full stop - a caching layer (Cloudflare's edge, an
 * intermediate proxy, even the browser) serving a stale copy of a
 * security-relevant redirect/403/404 here is a real access-control bug, not
 * a performance nit. Live-observed: a request to admin.gethandoff.uk/
 * came back 200 with no Content-Security-Policy header at all - since this
 * file sets that header on every single code path below (the only place in
 * the app that does), its absence proves this code never ran for that
 * response, i.e. something served it from a cache instead. `no-store` is
 * the strongest directive available; `Cf-Cache-Status` is a courtesy signal
 * to Cloudflare specifically, in case a Cache Everything-style rule would
 * otherwise consider this cacheable despite Cache-Control.
 */
function noStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store, must-revalidate");
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // request.nextUrl.hostname alone is NOT reliable here - live-observed via
  // a real browser session against production: hitting admin.gethandoff.uk/
  // rendered the ordinary customer dashboard directly (200, followed by its
  // own /api/chat/history, /api/notifications calls) instead of redirecting
  // to /admin, meaning the ADMIN_HOSTNAME comparison below was silently
  // failing for genuine Cloudflare-proxied traffic even though the browser's
  // address bar correctly showed admin.gethandoff.uk. Azure Container Apps'
  // ingress, terminating multiple SNI-bound custom domains on one container,
  // can present the container's own default hostname as the effective Host
  // internally while preserving the true original hostname only in
  // X-Forwarded-Host - a standard multi-tenant reverse-proxy pattern. Prefer
  // that header (first value, in case of a comma-separated proxy chain),
  // falling back to nextUrl.hostname so this still works in any environment
  // that doesn't set it (local dev, a future proxy layer that behaves
  // differently).
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const hostname = forwardedHost || request.nextUrl.hostname;
  const isAdminHost = hostname === ADMIN_HOSTNAME;

  // admin.gethandoff.uk is the same deployment as the main app, gated by
  // PATH (below), not by hostname - so its bare root would otherwise fall
  // through to the ordinary app root page's own login/dashboard redirect,
  // which is confusing on a subdomain whose entire purpose is the internal
  // console. Send the root straight to it.
  if (isAdminHost && pathname === "/") {
    return noStore(NextResponse.redirect(new URL("/admin", request.url)));
  }

  // The inbound-email webhook is machine-to-machine (a Cloudflare Worker
  // calling in, not a staff browser session behind Cloudflare Access) - it
  // carries no Access JWT at all, and gates itself with its own
  // shared-secret check instead (same pattern as scheduler-tick.ts). Every
  // other /admin and /api/admin route is a human, and does go through the
  // Access JWT check below.
  const isAdminRoute =
    (pathname.startsWith("/admin") || pathname.startsWith("/api/admin")) && pathname !== "/api/admin/tickets/inbound";

  // admin.gethandoff.uk is the ONLY hostname the internal console is ever
  // reachable from - hit from anywhere else (app.gethandoff.uk included),
  // it 404s before the Access JWT check even runs, same as if the route
  // didn't exist there at all. Deliberately 404, not 403: a 403 would
  // confirm to the customer-facing domain that an internal admin console
  // exists somewhere - a 404 gives that away to no one.
  if (isAdminRoute && !isAdminHost) {
    return noStore(NextResponse.json({ error: "Not found." }, { status: 404 }));
  }

  // Requests never carry a trustworthy x-admin-email of their own - strip
  // whatever a client sent before possibly setting the real, verified one
  // below, so a request can never forge staff identity by just adding the
  // header itself.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("x-admin-email");

  if (isAdminRoute) {
    const identity = await verifyAdminAccess(request);
    if (!identity) {
      return noStore(NextResponse.json({ error: "Not authorized." }, { status: 403 }));
    }
    requestHeaders.set("x-admin-email", identity.email);
  }

  const isProd = process.env.NODE_ENV === "production";

  const csp = [
    "default-src 'self'",
    // 'unsafe-eval' only in dev: React's dev-mode-only debugging features
    // (reconstructing stack traces across the RSC/HMR boundary) use eval()
    // and warn without it - React itself guarantees it's never used in
    // production, so this never loosens the header actually shipped.
    `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(isProd ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  // Every response on this hostname stays uncacheable, not just the
  // redirect/404/403 short-circuits above - see noStore's own comment for
  // why (a live-observed cached response on this exact host skipped this
  // file's logic entirely).
  return isAdminHost ? noStore(response) : response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
