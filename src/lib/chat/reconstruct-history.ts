/**
 * Pure reconstruction of the Axon panel's ChatMessage[] from what's actually
 * persisted (Conversation/Message/Plan/PlanStep/ExecutionResult) - no
 * fetching here (the route in api/chat/history/route.ts does that), so this
 * is unit-testable without a database. Message.content stores raw Anthropic
 * content blocks, not the UI's ChatMessage union - see this file's own
 * comments for exactly what has to be derived vs. can't be recovered.
 */
import { assertPlanConfirmable } from "@/lib/execution/plan-guard";
import { computeCanUndo } from "@/lib/automation/undo";
import { deriveWorkflowTitle } from "@/lib/execution/workflow-title";
import type { CustomAutomationStep } from "@/lib/automation/step-registry";
import type { PlanStatus } from "@/generated/prisma/client";
import type { ChatMessage, IntentCardPayload } from "@/components/assistant-context";

export interface StoredContentBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  tool_use_id?: string;
  is_error?: boolean;
  [key: string]: unknown;
}

export interface StoredMessage {
  role: string;
  content: StoredContentBlock[];
  createdAt: Date;
}

export interface StoredPlanStep {
  name: string;
  description: string;
}

export interface StoredExecutionResult {
  status: string;
  stepResults: { name: string; status: string; detail?: string }[] | null;
}

export interface StoredPlan {
  id: string;
  workflowType: string;
  status: string;
  expiresAt: Date;
  /** Null = executes immediately on confirm; set = the date this plan is (or was) scheduled to run - see Plan's own schema comment. */
  scheduledFor: Date | null;
  /** Raw Plan.planData - only ever read for its `.steps` shape, by computeCanUndo, and only for CUSTOM plans. */
  planData: unknown;
  steps: StoredPlanStep[];
  executionResult: StoredExecutionResult | null;
}

/** Minimal shape read back from a persisted INTENT Plan.planData - see intent-plan-data.ts. */
interface StoredIntentPlanData {
  event?: { summary?: string };
  phases?: {
    key: string;
    label: string;
    steps: { name: string; description: string; provenance: { source: string; detail: string } }[];
  }[];
  provenanceSummary?: string[];
}

/** Every plan_* tool name declared in ai/tools.ts - only these ever produce a Plan; get_* report tools need no card on reload. */
const PLAN_TOOL_NAMES = new Set([
  "plan_offboard_employee",
  "plan_reboard_employee",
  "plan_onboard_employee",
  "plan_remove_group_access",
  "plan_reset_password",
  "plan_remove_licenses",
  "plan_send_mfa_nudge",
  "plan_forward_email",
  "plan_set_auto_reply",
  "plan_update_profile",
  "plan_manage_mailbox_access",
  "plan_manage_drive_access",
  "plan_assign_license",
  "plan_manage_group_membership",
  "plan_remember_policy",
  "plan_set_contract_end_date",
  "plan_run_custom_automation",
  "plan_new_starter_intent",
  "plan_leaver_intent",
  "plan_role_change_intent",
  "plan_leave_of_absence_intent",
  "plan_office_move_intent",
]);

/**
 * Rebuilds the composite provenance-card payload from a persisted INTENT
 * plan's planData - the same shape create-intent-plan.ts sends live via the
 * tool_plan event, so a reloaded card looks identical to a freshly-built
 * one. Absent (undefined) for every other workflowType, which is exactly
 * what tells AssistantMessage to render the plain flat step list instead.
 */
function buildIntentPayload(plan: StoredPlan): IntentCardPayload | undefined {
  const data = plan.planData as StoredIntentPlanData;
  if (plan.workflowType !== "INTENT" || !data?.event?.summary || !data.phases) return undefined;
  return {
    summary: data.event.summary,
    phases: data.phases.map((p) => ({ key: p.key, label: p.label, steps: p.steps })),
    provenanceSummary: data.provenanceSummary ?? [],
    // Read from the Plan column, not planData.event.effectiveDate (the
    // stated YYYY-MM-DD) - scheduledFor is the actual computed UTC instant
    // the scheduled-plan runner watches, same value the live confirm
    // response carried when this card was first built.
    scheduledFor: plan.scheduledFor ? plan.scheduledFor.toISOString() : undefined,
  };
}

/** Exported so a standalone single-plan view (e.g. /plans/[id], for a Plan reached outside any live chat conversation) can reuse the exact same status -> card mapping, rather than a second parallel implementation drifting from this one. Pure - takes one plan, pushes 0-2 cards onto the caller's array. */
export function pushPlanCards(result: ChatMessage[], plan: StoredPlan, now: Date): void {
  const title = deriveWorkflowTitle(plan.workflowType, plan.planData);
  const steps = plan.steps;
  const intent = buildIntentPayload(plan);

  if (plan.status === "PENDING_CONFIRMATION") {
    const check = assertPlanConfirmable({ status: plan.status as PlanStatus, expiresAt: plan.expiresAt }, now);
    result.push({ kind: "plan", planId: plan.id, title, steps, pending: check.ok, intent });
    // A merely-expired plan (the only way assertPlanConfirmable can fail
    // here - status is already confirmed PENDING_CONFIRMATION above) never
    // got a Confirm/Cancel outcome of its own, so without this the card
    // above renders with pending:false and nothing else: no buttons, no
    // running-step ticker, no explanation - a dead end. Same paired
    // plan+done shape every other resolved status below already uses.
    if (!check.ok) {
      result.push({
        kind: "done",
        planId: plan.id,
        title,
        ok: false,
        stepResults: null,
        canUndo: false,
        note: "This plan expired before it was approved - ask again to get a fresh one.",
      });
    }
    return;
  }

  if (plan.status === "SCHEDULED") {
    // No longer pending in the chat thread - cancelling a scheduled plan
    // happens from Home's Upcoming card from here on, not this card's own
    // (now-gone) approve/cancel buttons. Simpler static note than the live
    // approve() flow's own (no per-run failureDetail to recover), same
    // "resumed history is a disclosed simplification" precedent as
    // WORKFLOW_TITLES above.
    result.push({ kind: "plan", planId: plan.id, title, steps, pending: false, intent });
    const when = plan.scheduledFor
      ? plan.scheduledFor.toLocaleString(undefined, {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "later";
    result.push({
      kind: "done",
      planId: plan.id,
      title,
      ok: true,
      scheduled: true,
      stepResults: null,
      canUndo: false,
      note: `Scheduled — will run ${when}. You can cancel it from Home until then.`,
    });
    return;
  }

  if (plan.status === "CONFIRMED" || plan.status === "EXECUTING") {
    // Confirmed/executing in a still-in-flight tick - the outcome genuinely
    // isn't available until the next reload, not a fallthrough bug.
    result.push({ kind: "plan", planId: plan.id, title, steps, pending: false, intent });
    return;
  }

  if (plan.status === "COMPLETED" || plan.status === "FAILED") {
    result.push({ kind: "plan", planId: plan.id, title, steps, pending: false, intent });
    const ok = plan.status === "COMPLETED";
    const executionResult = plan.executionResult;
    const stepResults = executionResult?.stepResults?.map((s) => ({ ...s, detail: s.detail ?? "" })) ?? null;
    const canUndo = executionResult
      ? computeCanUndo(
          { workflowType: plan.workflowType, planData: plan.planData as { steps: CustomAutomationStep[] } },
          { status: executionResult.status, stepResults: executionResult.stepResults },
        )
      : false;
    result.push({
      kind: "done",
      planId: plan.id,
      title,
      ok,
      stepResults,
      canUndo,
      // Never re-shows onetime credentials (e.g. a new starter's temp
      // password) on reload - those are only ever meant to be seen once at
      // confirm time and are redacted before persistence anyway.
      note: ok ? "All done." : "This one didn't complete - see Activity for the details.",
    });
    return;
  }

  // CANCELLED (now real, see api/plans/[id]/cancel) has nothing to show.
  // Any other/unreachable status also falls through to nothing, rather
  // than guessing.
}

export function reconstructChatHistory(messages: StoredMessage[], plans: StoredPlan[], now: Date): ChatMessage[] {
  const result: ChatMessage[] = [];
  let planCursor = 0;

  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];

    if (message.role === "user") {
      const first = message.content[0];
      if (!first || first.type === "tool_result") continue; // internal tool-loop payload, never user-visible
      const text = message.content
        .filter((b) => b.type === "text" && typeof b.text === "string")
        .map((b) => b.text as string)
        .join("\n");
      if (text) result.push({ kind: "user", text });
      continue;
    }

    if (message.role === "assistant") {
      // The paired tool_result message (if any) immediately follows this
      // one in persistence order - needed to confirm which tool_use calls
      // actually produced a real Plan before consuming one positionally.
      // Every plan_* handler in chat/route.ts has an error branch (an
      // ambiguous/not-found identity, a build failure, ...) that does
      // `continue` without ever creating a Plan - matching on tool name
      // alone would desync this against every subsequent plan in the
      // conversation, not just that one call.
      const next = messages[i + 1];
      const resultByUseId = new Map<string, boolean>();
      if (next?.role === "user") {
        for (const block of next.content) {
          if (block.type === "tool_result" && typeof block.tool_use_id === "string") {
            resultByUseId.set(block.tool_use_id, block.is_error === true);
          }
        }
      }

      for (const block of message.content) {
        if (block.type === "text" && block.text) {
          result.push({ kind: "text", text: block.text });
        } else if (block.type === "tool_use" && block.name && PLAN_TOOL_NAMES.has(block.name)) {
          const isError = block.id ? resultByUseId.get(block.id) : undefined;
          if (isError === undefined || isError) continue; // no matching success result - never created a Plan
          const plan = plans[planCursor];
          if (!plan) continue; // defensive - shouldn't happen if persistence stayed consistent
          planCursor++;
          pushPlanCards(result, plan, now);
        }
      }
    }
  }

  return result;
}
