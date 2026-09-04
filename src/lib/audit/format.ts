import type { AuditLog } from "@/generated/prisma/client";
import { requirementActionPhrase } from "@/lib/conditional-access-requirements";

interface OffboardingPlanDataShape {
  request?: { Identity?: string };
}

/** Builds the human-readable summary stashed on an audit log entry's metadata at write time. */
export function summarizeOffboardingAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const identity = (planData as OffboardingPlanDataShape)?.request?.Identity ?? "someone";
  switch (phase) {
    case "confirmed":
      return `Offboarding confirmed for ${identity}`;
    case "completed":
      return `Offboarding finished for ${identity}`;
    case "failed":
      return `Offboarding attempted for ${identity} — couldn't complete`;
  }
}

/** Builds the human-readable summary stashed on an audit log entry's metadata at write time. */
export function summarizeReboardingAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const identity = (planData as OffboardingPlanDataShape)?.request?.Identity ?? "someone";
  switch (phase) {
    case "confirmed":
      return `Reboarding confirmed for ${identity}`;
    case "completed":
      return `Reboarding finished for ${identity}`;
    case "failed":
      return `Reboarding attempted for ${identity} — couldn't complete`;
  }
}

interface OnboardingPlanDataShape {
  request?: { FirstName?: string; LastName?: string };
  plan?: { upn?: string };
}

export function summarizeOnboardingAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const data = planData as OnboardingPlanDataShape;
  const name = [data?.request?.FirstName, data?.request?.LastName].filter(Boolean).join(" ") || "someone new";
  switch (phase) {
    case "confirmed":
      return `Onboarding confirmed for ${name}`;
    case "completed":
      return `Onboarding finished for ${name}${data?.plan?.upn ? ` (${data.plan.upn})` : ""}`;
    case "failed":
      return `Onboarding attempted for ${name} — couldn't complete`;
  }
}

interface AccessRemovalPlanDataShape {
  plan?: { displayName?: string; groupName?: string };
}

export function summarizeAccessRemovalAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const data = planData as AccessRemovalPlanDataShape;
  const who = data?.plan?.displayName ?? "someone";
  const group = data?.plan?.groupName ?? "a group";
  switch (phase) {
    case "confirmed":
      return `Access removal confirmed: ${who} from ${group}`;
    case "completed":
      return `Removed ${who} from ${group}`;
    case "failed":
      return `Attempted to remove ${who} from ${group} — couldn't complete`;
  }
}

interface CustomAutomationPlanDataShape {
  automationName?: string;
  subject?: { name?: string };
}

export function summarizeCustomAutomationAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const data = planData as CustomAutomationPlanDataShape;
  const automationName = data?.automationName ?? "a custom automation";
  const who = data?.subject?.name ?? "someone";
  switch (phase) {
    case "confirmed":
      return `"${automationName}" confirmed for ${who}`;
    case "completed":
      return `"${automationName}" finished for ${who}`;
    case "failed":
      return `"${automationName}" attempted for ${who} — couldn't complete`;
  }
}

interface NudgePlanDataShape {
  subject?: { name?: string };
}

export function summarizeNudgeAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const who = (planData as NudgePlanDataShape)?.subject?.name ?? "someone";
  switch (phase) {
    case "confirmed":
      return `MFA nudge confirmed for ${who}`;
    case "completed":
      return `Emailed ${who} a nudge to set up two-step sign-in`;
    case "failed":
      return `Attempted to email ${who} a two-step sign-in nudge — couldn't send it`;
  }
}

interface IntentPlanDataShape {
  event?: { summary?: string };
}

export function summarizeIntentAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const summary = (planData as IntentPlanDataShape)?.event?.summary ?? "a business event";
  switch (phase) {
    case "confirmed":
      return `Confirmed: ${summary}`;
    case "completed":
      return `Completed: ${summary}`;
    case "failed":
      return `Attempted: ${summary} — couldn't complete`;
  }
}

interface RememberPolicyPlanDataShape {
  statement?: string;
}

export function summarizeRememberPolicyAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const statement = (planData as RememberPolicyPlanDataShape)?.statement ?? "a company policy";
  switch (phase) {
    case "confirmed":
      return `Policy confirmed: ${statement}`;
    case "completed":
      return `Remembered: ${statement}`;
    case "failed":
      return `Attempted to remember: ${statement} — couldn't complete`;
  }
}

interface DismissSignalPlanDataShape {
  kind?: "hire" | "leaver";
  personLabel?: string;
}

export function summarizeDismissSignalAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const data = planData as DismissSignalPlanDataShape;
  const kindLabel = data?.kind ?? "";
  const person = data?.personLabel ?? "someone";
  switch (phase) {
    case "confirmed":
      return `Confirmed dismissing the ${kindLabel} signal for ${person}`;
    case "completed":
      return `Dismissed the ${kindLabel} signal for ${person}`;
    case "failed":
      return `Attempted to dismiss the ${kindLabel} signal for ${person} — couldn't complete`;
  }
}

interface AccessRestrictionPlanDataShape {
  department?: string;
  employeeType?: string;
  sharedDriveName?: string;
}

export function summarizeAccessRestrictionAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const data = planData as AccessRestrictionPlanDataShape;
  const cohortLabel = data?.department ?? data?.employeeType ?? "a group";
  const driveName = data?.sharedDriveName ?? "a shared drive";
  switch (phase) {
    case "confirmed":
      return `Access restriction rule confirmed: ${cohortLabel} shouldn't have access to "${driveName}"`;
    case "completed":
      return `Now checking weekly: ${cohortLabel} shouldn't have access to "${driveName}"`;
    case "failed":
      return `Attempted to remember an access restriction rule for "${driveName}" — couldn't complete`;
  }
}

interface ProvisionAccessPolicyPlanDataShape {
  request?: { GroupName?: string | null; Requirement?: string };
}

export function summarizeConditionalAccessAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const request = (planData as ProvisionAccessPolicyPlanDataShape)?.request;
  const groupName = request?.GroupName ?? "all users";
  const phrase = requirementActionPhrase(request?.Requirement);
  switch (phase) {
    case "confirmed":
      return `Conditional Access policy confirmed: ${phrase} ${groupName}`;
    case "completed":
      return `Created a report-only Conditional Access policy to ${phrase} ${groupName}`;
    case "failed":
      return `Attempted to create a Conditional Access policy for ${groupName} — couldn't complete`;
  }
}

interface EnforceAccessPolicyPlanDataShape {
  request?: { GroupName?: string | null };
}

export function summarizeConditionalAccessEnforcementAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const groupName = (planData as EnforceAccessPolicyPlanDataShape)?.request?.GroupName ?? "all users";
  switch (phase) {
    case "confirmed":
      return `Conditional Access enforcement confirmed: switch the Conditional Access policy for ${groupName} from report-only to fully enforced`;
    case "completed":
      return `Switched the Conditional Access policy for ${groupName} from report-only to fully enforced`;
    case "failed":
      return `Attempted to enforce the Conditional Access policy for ${groupName} — couldn't complete`;
  }
}

interface CreateGroupPlanDataShape {
  request?: { Groups?: { GroupName?: string; MemberIds?: string[] }[] };
}

export function summarizeCreateGroupAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const groups = (planData as CreateGroupPlanDataShape)?.request?.Groups ?? [];
  const totalMembers = groups.reduce((sum, g) => sum + (g.MemberIds?.length ?? 0), 0);
  const memberNote = totalMembers > 0 ? ` with ${totalMembers} initial member${totalMembers === 1 ? "" : "s"}` : "";

  if (groups.length === 1) {
    const groupName = groups[0].GroupName ?? "a group";
    switch (phase) {
      case "confirmed":
        return `Group creation confirmed: create "${groupName}"${memberNote}`;
      case "completed":
        return `Created the "${groupName}" group${memberNote}`;
      case "failed":
        return `Attempted to create the "${groupName}" group — couldn't complete`;
    }
  }

  const count = groups.length;
  switch (phase) {
    case "confirmed":
      return `Group creation confirmed: create ${count} new groups${memberNote}`;
    case "completed":
      return `Created ${count} new groups${memberNote}`;
    case "failed":
      return `Attempted to create ${count} new groups — couldn't complete`;
  }
}

interface BulkOffboardingPlanDataShape {
  request?: { People?: { targetName?: string }[] };
}

export function summarizeBulkOffboardingAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const people = (planData as BulkOffboardingPlanDataShape)?.request?.People ?? [];

  if (people.length === 1) {
    const targetName = people[0].targetName ?? "someone";
    switch (phase) {
      case "confirmed":
        return `Offboarding confirmed for ${targetName}`;
      case "completed":
        return `Offboarding finished for ${targetName}`;
      case "failed":
        return `Offboarding attempted for ${targetName} — couldn't complete`;
    }
  }

  const count = people.length;
  switch (phase) {
    case "confirmed":
      return `Bulk offboarding confirmed for ${count} people`;
    case "completed":
      return `Finished offboarding ${count} people`;
    case "failed":
      return `Attempted to offboard ${count} people — couldn't complete`;
  }
}

interface BulkOnboardingPlanDataShape {
  request?: { People?: { firstName?: string; lastName?: string }[] };
}

export function summarizeBulkOnboardingAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const people = (planData as BulkOnboardingPlanDataShape)?.request?.People ?? [];

  if (people.length === 1) {
    const name = [people[0].firstName, people[0].lastName].filter(Boolean).join(" ") || "someone new";
    switch (phase) {
      case "confirmed":
        return `Onboarding confirmed for ${name}`;
      case "completed":
        return `Onboarding finished for ${name}`;
      case "failed":
        return `Onboarding attempted for ${name} — couldn't complete`;
    }
  }

  const count = people.length;
  switch (phase) {
    case "confirmed":
      return `Bulk onboarding confirmed for ${count} people`;
    case "completed":
      return `Finished onboarding ${count} people`;
    case "failed":
      return `Attempted to onboard ${count} people — couldn't complete`;
  }
}

interface BulkGroupMembershipPlanDataShape {
  request?: { People?: unknown[]; GroupName?: string; Action?: "grant" | "revoke" };
}

export function summarizeBulkGroupMembershipAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const request = (planData as BulkGroupMembershipPlanDataShape)?.request;
  const count = request?.People?.length ?? 0;
  const groupName = request?.GroupName ?? "a group";
  const verb = request?.Action === "grant" ? "add" : "remove";
  const verbPast = request?.Action === "grant" ? "Added" : "Removed";
  const prep = request?.Action === "grant" ? "to" : "from";

  switch (phase) {
    case "confirmed":
      return `Group membership confirmed: ${verb} ${count} people ${prep} "${groupName}"`;
    case "completed":
      return `${verbPast} ${count} people ${prep} "${groupName}"`;
    case "failed":
      return `Attempted to ${verb} ${count} people ${prep} "${groupName}" — couldn't complete`;
  }
}

interface BulkPasswordResetPlanDataShape {
  request?: { People?: unknown[] };
}

/** Never logs a password or even whether one was revealed - count-only, same discipline as every other audit summary that touches sensitive data. */
export function summarizeBulkPasswordResetAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const count = (planData as BulkPasswordResetPlanDataShape)?.request?.People?.length ?? 0;
  switch (phase) {
    case "confirmed":
      return `Bulk password reset confirmed for ${count} people`;
    case "completed":
      return `Reset passwords for ${count} people`;
    case "failed":
      return `Attempted to reset ${count} people's passwords — couldn't complete`;
  }
}

interface BulkLicenseAssignmentPlanDataShape {
  request?: { People?: unknown[]; LicenseName?: string; Action?: "assign" | "remove" };
}

export function summarizeBulkLicenseAssignmentAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const request = (planData as BulkLicenseAssignmentPlanDataShape)?.request;
  const count = request?.People?.length ?? 0;
  const licenseName = request?.LicenseName ?? "a licence";
  const verb = request?.Action === "assign" ? "assign" : "remove";
  const verbPast = request?.Action === "assign" ? "Assigned" : "Removed";
  const prep = request?.Action === "assign" ? "to" : "from";

  switch (phase) {
    case "confirmed":
      return `Licence assignment confirmed: ${verb} ${licenseName} ${prep} ${count} people`;
    case "completed":
      return `${verbPast} ${licenseName} ${prep} ${count} people`;
    case "failed":
      return `Attempted to ${verb} ${licenseName} ${prep} ${count} people — couldn't complete`;
  }
}

interface BulkUpdateProfilePlanDataShape {
  request?: { People?: unknown[] };
}

export function summarizeBulkUpdateProfileAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const count = (planData as BulkUpdateProfilePlanDataShape)?.request?.People?.length ?? 0;
  switch (phase) {
    case "confirmed":
      return `Bulk profile update confirmed for ${count} people`;
    case "completed":
      return `Updated profile details for ${count} people`;
    case "failed":
      return `Attempted to update profile details for ${count} people — couldn't complete`;
  }
}

interface BulkMailboxAccessPlanDataShape {
  request?: { People?: unknown[]; MailboxAddress?: string; Action?: "grant" | "revoke" };
}

export function summarizeBulkMailboxAccessAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const request = (planData as BulkMailboxAccessPlanDataShape)?.request;
  const count = request?.People?.length ?? 0;
  const mailbox = request?.MailboxAddress ?? "a shared mailbox";
  const verb = request?.Action === "grant" ? "grant" : "revoke";
  const verbPast = request?.Action === "grant" ? "Granted" : "Revoked";
  const prep = request?.Action === "grant" ? "to" : "from";

  switch (phase) {
    case "confirmed":
      return `Mailbox access confirmed: ${verb} ${count} people's access ${prep} ${mailbox}`;
    case "completed":
      return `${verbPast} ${count} people's access ${prep} ${mailbox}`;
    case "failed":
      return `Attempted to ${verb} ${count} people's access ${prep} ${mailbox} — couldn't complete`;
  }
}

interface BulkDriveAccessPlanDataShape {
  request?: { People?: unknown[]; SiteName?: string; Action?: "grant" | "revoke" };
}

export function summarizeBulkDriveAccessAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const request = (planData as BulkDriveAccessPlanDataShape)?.request;
  const count = request?.People?.length ?? 0;
  const site = request?.SiteName ?? "a shared drive";
  const verb = request?.Action === "grant" ? "grant" : "revoke";
  const verbPast = request?.Action === "grant" ? "Granted" : "Revoked";
  const prep = request?.Action === "grant" ? "to" : "from";

  switch (phase) {
    case "confirmed":
      return `Drive access confirmed: ${verb} ${count} people's access ${prep} ${site}`;
    case "completed":
      return `${verbPast} ${count} people's access ${prep} ${site}`;
    case "failed":
      return `Attempted to ${verb} ${count} people's access ${prep} ${site} — couldn't complete`;
  }
}

interface BulkCustomAutomationPlanDataShape {
  request?: { People?: unknown[]; AutomationName?: string };
}

export function summarizeBulkCustomAutomationAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const request = (planData as BulkCustomAutomationPlanDataShape)?.request;
  const count = request?.People?.length ?? 0;
  const automationName = request?.AutomationName ?? "a custom automation";

  switch (phase) {
    case "confirmed":
      return `"${automationName}" confirmed for ${count} people`;
    case "completed":
      return `"${automationName}" finished for ${count} people`;
    case "failed":
      return `"${automationName}" attempted for ${count} people — couldn't complete`;
  }
}

interface BulkNudgePlanDataShape {
  subjects?: unknown[];
}

export function summarizeBulkMfaNudgeAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const count = (planData as BulkNudgePlanDataShape)?.subjects?.length ?? 0;
  switch (phase) {
    case "confirmed":
      return `Bulk MFA nudge confirmed for ${count} people`;
    case "completed":
      return `Emailed ${count} people a nudge to set up two-step sign-in`;
    case "failed":
      return `Attempted to email ${count} people a two-step sign-in nudge — couldn't send it`;
  }
}

interface BulkRemoveLicensesPlanDataShape {
  request?: { People?: unknown[] };
}

export function summarizeBulkRemoveLicensesAudit(
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  const count = (planData as BulkRemoveLicensesPlanDataShape)?.request?.People?.length ?? 0;
  switch (phase) {
    case "confirmed":
      return `Bulk licence removal confirmed for ${count} people`;
    case "completed":
      return `Removed licences from ${count} people`;
    case "failed":
      return `Attempted to remove licences from ${count} people — couldn't complete`;
  }
}

/** Picks the right per-workflow summarizer so callers don't need a switch of their own. */
export function summarizePlanAudit(
  workflowType: string,
  planData: unknown,
  phase: "confirmed" | "completed" | "failed",
): string {
  switch (workflowType) {
    case "ONBOARDING":
      return summarizeOnboardingAudit(planData, phase);
    case "ACCESS_REMOVAL":
      return summarizeAccessRemovalAudit(planData, phase);
    case "CUSTOM":
      return summarizeCustomAutomationAudit(planData, phase);
    case "NUDGE":
      return summarizeNudgeAudit(planData, phase);
    case "REBOARDING":
      return summarizeReboardingAudit(planData, phase);
    case "INTENT":
      return summarizeIntentAudit(planData, phase);
    case "REMEMBER_POLICY":
      return summarizeRememberPolicyAudit(planData, phase);
    case "DISMISS_SIGNAL":
      return summarizeDismissSignalAudit(planData, phase);
    case "CONDITIONAL_ACCESS_POLICY":
      return summarizeConditionalAccessAudit(planData, phase);
    case "CONDITIONAL_ACCESS_ENFORCEMENT":
      return summarizeConditionalAccessEnforcementAudit(planData, phase);
    case "ACCESS_RESTRICTION_POLICY":
      return summarizeAccessRestrictionAudit(planData, phase);
    case "CREATE_GROUP":
      return summarizeCreateGroupAudit(planData, phase);
    case "BULK_OFFBOARDING":
      return summarizeBulkOffboardingAudit(planData, phase);
    case "BULK_ONBOARDING":
      return summarizeBulkOnboardingAudit(planData, phase);
    case "BULK_GROUP_MEMBERSHIP":
      return summarizeBulkGroupMembershipAudit(planData, phase);
    case "BULK_PASSWORD_RESET":
      return summarizeBulkPasswordResetAudit(planData, phase);
    case "BULK_LICENSE_ASSIGNMENT":
      return summarizeBulkLicenseAssignmentAudit(planData, phase);
    case "BULK_UPDATE_PROFILE":
      return summarizeBulkUpdateProfileAudit(planData, phase);
    case "BULK_MAILBOX_ACCESS":
      return summarizeBulkMailboxAccessAudit(planData, phase);
    case "BULK_DRIVE_ACCESS":
      return summarizeBulkDriveAccessAudit(planData, phase);
    case "BULK_CUSTOM_AUTOMATION":
      return summarizeBulkCustomAutomationAudit(planData, phase);
    case "BULK_MFA_NUDGE":
      return summarizeBulkMfaNudgeAudit(planData, phase);
    case "BULK_REMOVE_LICENSES":
      return summarizeBulkRemoveLicensesAudit(planData, phase);
    case "OFFBOARDING":
    default:
      return summarizeOffboardingAudit(planData, phase);
  }
}

/** Renders an audit log row for display. Prefers the summary stashed at write time; falls back to the raw action name for anything that predates it or wasn't given one. */
export function formatAuditEntry(entry: Pick<AuditLog, "action" | "metadata">): string {
  const metadata = entry.metadata as { summary?: string } | null;
  if (metadata?.summary) return metadata.summary;
  return entry.action;
}

export function timeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString();
}
