import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth/admin-access", () => ({
  verifyAdminAccess: vi.fn().mockResolvedValue(null),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("proxy", () => {
  it("redirects admin.gethandoff.uk's bare root to /admin", async () => {
    const { proxy } = await import("./proxy");
    const response = await proxy(new NextRequest("https://admin.gethandoff.uk/"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://admin.gethandoff.uk/admin");
  });

  it("does not redirect admin.gethandoff.uk/admin itself (already at the target, and would need auth anyway)", async () => {
    const { proxy } = await import("./proxy");
    const response = await proxy(new NextRequest("https://admin.gethandoff.uk/admin"));
    // Falls through to the ordinary admin-route auth check, which fails
    // closed (mocked verifyAdminAccess returns null) rather than redirecting.
    expect(response.status).toBe(403);
  });

  it("does not redirect the root of any other hostname", async () => {
    const { proxy } = await import("./proxy");
    const response = await proxy(new NextRequest("https://some-other-host.example.com/"));
    expect(response.status).not.toBe(307);
  });

  it("still fails closed (403) on admin.gethandoff.uk/admin without a verified identity", async () => {
    const { proxy } = await import("./proxy");
    const response = await proxy(new NextRequest("https://admin.gethandoff.uk/admin"));
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body).toEqual({ error: "Not authorized." });
  });

  it("404s /admin on app.gethandoff.uk - admin.gethandoff.uk is the only hostname the console is ever reachable from", async () => {
    const { proxy } = await import("./proxy");
    const response = await proxy(new NextRequest("https://app.gethandoff.uk/admin"));
    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body).toEqual({ error: "Not found." });
  });

  it("404s /api/admin/* on the wrong hostname too, before the Access JWT check ever runs", async () => {
    const { verifyAdminAccess } = await import("@/lib/auth/admin-access");
    const { proxy } = await import("./proxy");
    const response = await proxy(new NextRequest("https://app.gethandoff.uk/api/admin/tenants"));
    expect(response.status).toBe(404);
    expect(verifyAdminAccess).not.toHaveBeenCalled();
  });

  it("does not 404 the inbound-tickets webhook on the wrong hostname - it's machine-to-machine, gated by its own shared secret, not by hostname or Access", async () => {
    const { proxy } = await import("./proxy");
    const response = await proxy(new NextRequest("https://app.gethandoff.uk/api/admin/tickets/inbound"));
    expect(response.status).not.toBe(404);
  });

  it("404s on a completely unrelated hostname too, not just app.gethandoff.uk specifically", async () => {
    const { proxy } = await import("./proxy");
    const response = await proxy(new NextRequest("https://some-other-host.example.com/admin"));
    expect(response.status).toBe(404);
  });

  // A live incident: a request to admin.gethandoff.uk/ came back 200 with
  // no Content-Security-Policy header at all - proof this file's logic
  // never ran, i.e. something served a cached response instead. Every
  // response this file issues for admin.gethandoff.uk must therefore be
  // explicitly uncacheable, so a caching layer can never short-circuit a
  // security-relevant decision like this again.
  describe("every admin.gethandoff.uk response is explicitly uncacheable", () => {
    it("on the root redirect", async () => {
      const { proxy } = await import("./proxy");
      const response = await proxy(new NextRequest("https://admin.gethandoff.uk/"));
      expect(response.headers.get("cache-control")).toBe("no-store, must-revalidate");
    });

    it("on the wrong-hostname 404", async () => {
      const { proxy } = await import("./proxy");
      const response = await proxy(new NextRequest("https://app.gethandoff.uk/admin"));
      expect(response.headers.get("cache-control")).toBe("no-store, must-revalidate");
    });

    it("on the unauthenticated 403", async () => {
      const { proxy } = await import("./proxy");
      const response = await proxy(new NextRequest("https://admin.gethandoff.uk/admin"));
      expect(response.headers.get("cache-control")).toBe("no-store, must-revalidate");
    });

    it("on a successfully authenticated pass-through", async () => {
      const { verifyAdminAccess } = await import("@/lib/auth/admin-access");
      vi.mocked(verifyAdminAccess).mockResolvedValueOnce({ email: "staff@gethandoff.uk" });
      const { proxy } = await import("./proxy");
      const response = await proxy(new NextRequest("https://admin.gethandoff.uk/admin"));
      expect(response.headers.get("cache-control")).toBe("no-store, must-revalidate");
    });

    it("is NOT forced on an ordinary app.gethandoff.uk pass-through - no reason to give up normal caching there", async () => {
      const { proxy } = await import("./proxy");
      const response = await proxy(new NextRequest("https://app.gethandoff.uk/"));
      expect(response.headers.get("cache-control")).not.toBe("no-store, must-revalidate");
    });
  });

  // The real bug, reproduced: live-observed via a real browser session
  // against production, admin.gethandoff.uk/ rendered the ordinary customer
  // dashboard (200, its own /api/chat/history and /api/notifications calls)
  // instead of redirecting to /admin - meaning `request.nextUrl.hostname`
  // wasn't actually "admin.gethandoff.uk" for real Cloudflare-proxied
  // traffic, even though the browser's address bar was. Azure Container
  // Apps' ingress can present its own default container hostname internally
  // while preserving the true original hostname only in X-Forwarded-Host.
  describe("hostname detection prefers X-Forwarded-Host over the raw request URL", () => {
    const azureDefaultHost = "example-app.internal-default-host.example.com";

    it("redirects the root when the raw URL hostname is Azure's internal default but X-Forwarded-Host says admin.gethandoff.uk - the exact live failure mode", async () => {
      const { proxy } = await import("./proxy");
      const response = await proxy(
        new NextRequest(`https://${azureDefaultHost}/`, { headers: { "x-forwarded-host": "admin.gethandoff.uk" } }),
      );
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(`https://${azureDefaultHost}/admin`);
    });

    it("404s /admin when X-Forwarded-Host says app.gethandoff.uk even if the raw URL hostname happens to be admin.gethandoff.uk", async () => {
      const { proxy } = await import("./proxy");
      const response = await proxy(
        new NextRequest("https://admin.gethandoff.uk/admin", { headers: { "x-forwarded-host": "app.gethandoff.uk" } }),
      );
      expect(response.status).toBe(404);
    });

    it("falls back to the raw URL hostname when X-Forwarded-Host is absent (e.g. local dev)", async () => {
      const { proxy } = await import("./proxy");
      const response = await proxy(new NextRequest("https://admin.gethandoff.uk/"));
      expect(response.status).toBe(307);
    });

    it("uses only the first value of a comma-separated X-Forwarded-Host (a chain of proxies)", async () => {
      const { proxy } = await import("./proxy");
      const response = await proxy(
        new NextRequest(`https://${azureDefaultHost}/`, {
          headers: { "x-forwarded-host": "admin.gethandoff.uk, some-other-proxy.internal" },
        }),
      );
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(`https://${azureDefaultHost}/admin`);
    });
  });
});
