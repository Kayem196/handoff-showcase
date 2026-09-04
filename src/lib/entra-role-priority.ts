/**
 * Ranks Entra built-in directory role display names by privilege, highest
 * first, so a person holding several roles (common - Global Administrator
 * often also holds narrower roles) can be shown just the one that matters
 * most. Not exhaustive against Entra's ~100 built-in roles - covers the
 * ones realistic for a small-business tenant (the same roles this app's
 * own workflows already touch: CA policy provisioning, licence/mailbox
 * management, app-risk review). A role not in this list still ranks below
 * every listed one but above nothing - it's shown, never silently dropped,
 * consistent with this app's "disclose, don't guess" rule elsewhere.
 */
const ROLE_PRIORITY: readonly string[] = [
  "Global Administrator",
  "Privileged Role Administrator",
  "Security Administrator",
  "Conditional Access Administrator",
  "Authentication Administrator",
  "User Administrator",
  "Groups Administrator",
  "Exchange Administrator",
  "SharePoint Administrator",
  "Teams Administrator",
  "Application Administrator",
  "Cloud Application Administrator",
  "Compliance Administrator",
  "Billing Administrator",
  "Helpdesk Administrator",
];

function rank(roleName: string): number {
  const index = ROLE_PRIORITY.findIndex((r) => r.toLowerCase() === roleName.toLowerCase());
  return index === -1 ? ROLE_PRIORITY.length : index;
}

/** Returns the highest-privilege role name from the list, or null if empty. */
export function pickHighestPrivilegedRole(roleNames: string[]): string | null {
  if (roleNames.length === 0) return null;
  return [...roleNames].sort((a, b) => rank(a) - rank(b))[0];
}
