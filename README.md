# Handoff — Code Showcase

[Handoff](https://gethandoff.uk) is a Microsoft 365 administration app that gives small
businesses an AI IT assistant ("Axon") for day-to-day work — onboarding and offboarding
staff, access reviews, licence reporting, security checks, and more — aimed at
non-technical business owners who don't have an in-house IT team.

**Status:** feature-complete, not yet launched. There is a hosted version (deployed, but
not yet open to the public) and a self-hosted version. It has no users yet.

This repo is **not the full application**. It's a curated set of files pulled from the
private Handoff codebase to demonstrate real engineering work — architecture, security
reasoning, and debugging against a real deployment — without exposing the product's business
logic, pricing, or infrastructure secrets. Most of the app (the AI assistant's tool
definitions and prompt, billing, the hire/leaver signal-detection engine, internal ops
docs) stays private, either because it's the product's actual IP or because it's
operational detail that shouldn't be public regardless.

## Stack

Next.js (App Router) · TypeScript · Prisma · PostgreSQL (with row-level security) ·
NextAuth (credentials + Microsoft Entra ID) · Anthropic Claude · Azure Container Apps
(hosted version) · Docker (self-hosted version) · Cloudflare (edge/proxy) ·
Stripe (billing, not included here) · Vitest

## What's in here, and why

- **`src/lib/auth/`** — `auth.ts` (NextAuth config: dual credentials + Entra ID
  providers, JWT session invalidation on password change), `rbac.ts` (role-based access
  control), `admin-access.ts` (the internal admin console's separate auth gate, defense
  in depth behind Cloudflare Access).
- **`src/lib/chat/`** — supporting logic for the AI assistant's conversation handling:
  reconstructing chat history, repairing dangling tool-use blocks (a real failure mode
  when a conversation is interrupted mid tool-call), and normalizing one-time credential
  results for display.
- **`src/lib/tenant-connection/`** — the OAuth-style state-signing used across the
  multi-leg Microsoft Graph admin-consent flow, including a browser-binding mechanism
  that closes a real cross-tenant link-sharing gap.
- **`src/lib/ai/client.ts`** — model selection reasoning (why Sonnet for live chat,
  Haiku for background extraction).
- **`src/lib/audit/`** — the audit log's formatting and CSV export.
- **`src/lib/rate-limit.ts`** — rate limiting.
- **`src/proxy.ts`** — the edge proxy that isolates the internal admin console to its
  own hostname, including handling for Azure Container Apps' `X-Forwarded-Host`
  behaviour behind Cloudflare.
- **`src/lib/entra-role-priority.ts`** — resolving a user's effective role from
  Microsoft Entra ID's role/group data.
- **`src/components/`** — a few representative UI components.

Most files carry inline comments explaining *why*, not just what — several document
real bugs found while running the hosted deployment before launch ("found live...",
"against production" refers to that deployment) and the reasoning behind each fix,
which felt more honest to leave in than to write sanitized versions after the fact.

## What's deliberately not here

- Axon's system prompt and tool definitions (the product's actual behavior "recipe")
- Billing/Stripe integration and pricing logic
- The hire-signal / leaver-signal detection engine (the product's core differentiator)
- Internal ops docs (secret rotation policy, incident runbook, production checklist)
- Anything containing real tenant data, credentials, or infrastructure identifiers

This is a portfolio excerpt from the real, private Handoff codebase — not a runnable
standalone project. Import paths (`@/lib/...`) match the original monorepo and won't
resolve outside it.
