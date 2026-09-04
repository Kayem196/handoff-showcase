import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma, basePrisma } from "@/lib/db/client";
import { verifyCredentials } from "@/lib/auth/verify-credentials";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: "jwt" },
  // Auth.js only auto-trusts the request Host header in development - in
  // production it throws UntrustedHost unless told otherwise, since a
  // spoofed Host header could otherwise redirect an OAuth callback
  // somewhere attacker-controlled. Required here (not a no-op) because this
  // app deploys behind Azure Container Apps' own reverse proxy, not Vercel
  // (whose deployments are trusted automatically) - found live, running a
  // real production build for the first time (previously only ever run via
  // `next dev`, which never exercises this check).
  trustHost: true,
  providers: [
    MicrosoftEntraID({
      clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
      clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET,
      // Multi-tenant sign-in: any organisation's Entra ID users can sign in,
      // separate from the app-only Graph/EXO tenant connection used for
      // running automations (see architecture plan's "Multi-tenant M365
      // connection model" - this is user login, that is tenant automation access).
      issuer: "https://login.microsoftonline.com/common/v2.0",
      // Auth.js's OAuth client defaults to client_secret_basic (secret sent
      // via an Authorization header) when a provider doesn't say otherwise.
      // Azure AD's token endpoint still requires client_id in the request
      // BODY regardless of how the secret itself was sent - a real,
      // well-documented Azure AD quirk, not spec-compliant OAuth behaviour -
      // and fails with AADSTS900144 ("must contain client_id") without this.
      // client_secret_post sends both client_id and client_secret in the
      // body, which is what Azure AD actually expects.
      client: { token_endpoint_auth_method: "client_secret_post" },
      // Auth.js refuses to auto-link an OAuth sign-in to an existing
      // credentials-only User by matching email, by default - a real
      // account-takeover vector for providers that don't verify email
      // ownership. Entra ID isn't one of those: the email/preferred_username
      // claims come from a signed OIDC ID token Microsoft issued after
      // authenticating the user, not a self-reported value - exactly the
      // "provider has securely verified the email" case this flag exists
      // for. Without it, someone who signed up with a password and later
      // tries "Sign in with Microsoft" on the same address gets a raw
      // OAuthAccountNotLinked error instead of just being signed in, unlike
      // how most apps handle this.
      allowDangerousEmailAccountLinking: true,
      // Entra ID only includes the `email` claim by default for guest
      // accounts - a managed (member) account's ID token only carries it if
      // the tenant has explicitly configured `email` as an optional claim,
      // which most tenants (including this app's own dev tenant) don't.
      // Found live: a real work-account sign-in crashed account creation,
      // since Prisma's User.email is required and the default provider maps
      // straight to `profile.email` with no fallback. `preferred_username`
      // is the account's UPN and is present on every work/school account
      // regardless of optional-claim configuration - see
      // https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference.
      async profile(profile) {
        return {
          id: profile.sub,
          name: profile.name,
          email: profile.email ?? profile.preferred_username,
          image: null,
        };
      },
    }),
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials, request) => {
        const ip = request?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
        return verifyCredentials(credentials?.email, credentials?.password, ip);
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        // Sign-in: this token is being minted right now, so it is by
        // definition newer than any password change that preceded it. No
        // lookup needed (and none wanted - it would run on the hot sign-in
        // path for no benefit).
        token.sub = user.id;
        return token;
      }

      // Every subsequent request. Sessions are JWTs, so a password reset has
      // no server-side session row to delete - without this check, someone
      // who already had a session (the exact person you'd be resetting your
      // password to get rid of) would keep it until the token expired on its
      // own. Rejecting here is what makes completePasswordReset's
      // passwordChangedAt stamp actually mean something.
      if (!token.sub) return token;
      // basePrisma, NOT the extended `prisma`: this runs on the auth hot path
      // of every single request, and the ambient-tenant-context extension
      // would wrap even this one-row read in its own transaction whenever an
      // organisation context happens to be set - which it is on any dashboard
      // render, since getCurrentMembership calls enterOrganisation(). `users`
      // carries no RLS policy to scope against (see the
      // password_reset_tokens migration), so that transaction would buy
      // nothing and cost a round trip per request.
      const account = await basePrisma.user.findUnique({
        where: { id: token.sub },
        select: { passwordChangedAt: true, name: true, email: true },
      });
      // Deleted user, or a token whose subject no longer exists - fail closed.
      if (!account) return null;
      // Keep the session's cached identity in sync with the DB. Without this,
      // a JWT session only ever carries whatever `name`/`email` looked like
      // at the original sign-in - found live: a user's name had gone stale
      // (out of sync with a since-changed DB value), and the nav rail's
      // avatar kept showing initials derived from that stale cached name
      // indefinitely, since nothing here ever re-read it. Same query this
      // callback was already making per-request for passwordChangedAt, so
      // this costs no extra round trip.
      token.name = account.name;
      token.email = account.email;
      if (!account.passwordChangedAt || !token.iat) return token;

      // token.iat is whole seconds; passwordChangedAt is millisecond-precise.
      // Floor the latter before comparing so a token minted in the same
      // second as the reset (exactly what happens when the reset page signs
      // the user straight back in) isn't rejected as stale by sub-second
      // rounding alone. The cost is a sub-second window in which a token
      // minted just before the change survives - far better than logging the
      // legitimate user out the instant they finish resetting.
      const changedAtSeconds = Math.floor(account.passwordChangedAt.getTime() / 1000);
      if (changedAtSeconds > token.iat) return null;
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) {
        session.user.id = token.sub;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    // Without this, Auth.js falls back to its own built-in error page at
    // /api/auth/error - which, found live just now, throws a 500 outright
    // in this app rather than showing a friendly message. /login already
    // has its own OAUTH_ERROR_MESSAGES handling (reads `?error=...` via
    // useSearchParams) for exactly this - it just was never wired up as
    // the actual error-page destination, so every auth error redirects
    // here now instead of to the broken default page.
    error: "/login",
  },
});
