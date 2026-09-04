import { describe, expect, it } from "vitest";
import { reconstructChatHistory, type StoredMessage, type StoredPlan } from "./reconstruct-history";

const NOW = new Date("2026-07-17T12:00:00Z");

function userText(text: string): StoredMessage {
  return { role: "user", content: [{ type: "text", text }], createdAt: NOW };
}

function assistantText(text: string): StoredMessage {
  return { role: "assistant", content: [{ type: "text", text }], createdAt: NOW };
}

function assistantToolUse(id: string, name: string, text?: string): StoredMessage {
  const content: StoredMessage["content"] = [];
  if (text) content.push({ type: "text", text });
  content.push({ type: "tool_use", id, name, input: {} });
  return { role: "assistant", content, createdAt: NOW };
}

function toolResult(toolUseId: string, isError = false): StoredMessage {
  return { role: "user", content: [{ type: "tool_result", tool_use_id: toolUseId, is_error: isError, content: "..." }], createdAt: NOW };
}

function plan(overrides: Partial<StoredPlan> = {}): StoredPlan {
  return {
    id: "plan-1",
    workflowType: "OFFBOARDING",
    status: "PENDING_CONFIRMATION",
    expiresAt: new Date(NOW.getTime() + 10 * 60 * 1000),
    scheduledFor: null,
    planData: {},
    steps: [{ name: "block_sign_in", description: "Block sign-in." }],
    executionResult: null,
    ...overrides,
  };
}

describe("reconstructChatHistory", () => {
  it("reconstructs a plain user/assistant text exchange", () => {
    const result = reconstructChatHistory([userText("hi"), assistantText("hello")], [], NOW);
    expect(result).toEqual([
      { kind: "user", text: "hi" },
      { kind: "text", text: "hello" },
    ]);
  });

  it("skips a tool_result message persisted with role user - never user-visible", () => {
    const messages = [userText("offboard Aisha"), assistantToolUse("t1", "plan_offboard_employee"), toolResult("t1")];
    const result = reconstructChatHistory(messages, [plan()], NOW);
    expect(result.some((m) => m.kind === "user" && m.text.includes("tool_result"))).toBe(false);
  });

  it("consumes a Plan for a successful plan_* tool call and builds a pending card", () => {
    const messages = [userText("offboard Aisha"), assistantToolUse("t1", "plan_offboard_employee"), toolResult("t1", false)];
    const result = reconstructChatHistory(messages, [plan()], NOW);
    expect(result).toContainEqual({ kind: "plan", planId: "plan-1", title: "Offboard an employee", steps: plan().steps, pending: true });
  });

  it("does NOT consume a Plan when the paired tool_result is an error (ambiguous/not-found identity)", () => {
    const messages = [userText("offboard someone"), assistantToolUse("t1", "plan_offboard_employee"), toolResult("t1", true)];
    const result = reconstructChatHistory(messages, [plan()], NOW);
    expect(result.some((m) => m.kind === "plan")).toBe(false);
  });

  it("does NOT consume a Plan when no tool_result exists at all for that tool_use_id", () => {
    const messages = [userText("offboard someone"), assistantToolUse("t1", "plan_offboard_employee")];
    const result = reconstructChatHistory(messages, [plan()], NOW);
    expect(result.some((m) => m.kind === "plan")).toBe(false);
  });

  it("ignores a non-plan_* (read-only get_*) tool call entirely - never looks for a Plan", () => {
    const messages = [
      userText("what's my licence usage?"),
      assistantToolUse("t1", "get_license_report", "Here's your report"),
      toolResult("t1", false),
    ];
    const result = reconstructChatHistory(messages, [], NOW);
    expect(result).toEqual([{ kind: "user", text: "what's my licence usage?" }, { kind: "text", text: "Here's your report" }]);
  });

  it("stays correctly positioned across multiple plan_* calls even when one in between errors - the real bug this guards against", () => {
    const planA = plan({ id: "plan-a" });
    const planB = plan({ id: "plan-b" });
    const messages = [
      userText("offboard X"),
      assistantToolUse("t1", "plan_offboard_employee"),
      toolResult("t1", false), // succeeds -> consumes planA
      userText("offboard Y, ambiguous name"),
      assistantToolUse("t2", "plan_offboard_employee"),
      toolResult("t2", true), // errors -> consumes nothing
      userText("offboard Z"),
      assistantToolUse("t3", "plan_offboard_employee"),
      toolResult("t3", false), // succeeds -> consumes planB, NOT a stale/wrong plan
    ];
    const result = reconstructChatHistory(messages, [planA, planB], NOW);
    const planCards = result.filter((m) => m.kind === "plan");
    expect(planCards.map((m) => (m as { planId: string }).planId)).toEqual(["plan-a", "plan-b"]);
  });

  it("derives pending:false for a PENDING_CONFIRMATION plan that has already expired", () => {
    const expired = plan({ expiresAt: new Date(NOW.getTime() - 1000) });
    const messages = [userText("offboard Aisha"), assistantToolUse("t1", "plan_offboard_employee"), toolResult("t1", false)];
    const result = reconstructChatHistory(messages, [expired], NOW);
    expect(result).toContainEqual(expect.objectContaining({ kind: "plan", pending: false }));
  });

  it("pairs an expired PENDING_CONFIRMATION plan with an explanatory done card, not a dead end with no buttons and no explanation", () => {
    const expired = plan({ expiresAt: new Date(NOW.getTime() - 1000) });
    const messages = [userText("offboard Aisha"), assistantToolUse("t1", "plan_offboard_employee"), toolResult("t1", false)];
    const result = reconstructChatHistory(messages, [expired], NOW);
    expect(result).toContainEqual(
      expect.objectContaining({ kind: "done", planId: "plan-1", ok: false, note: expect.stringContaining("expired") }),
    );
  });

  it("shows both a non-pending plan card and a done card for a COMPLETED plan", () => {
    const completed = plan({
      status: "COMPLETED",
      executionResult: { status: "COMPLETED", stepResults: [{ name: "block_sign_in", status: "OK", detail: "" }] },
    });
    const messages = [userText("offboard Aisha"), assistantToolUse("t1", "plan_offboard_employee"), toolResult("t1", false)];
    const result = reconstructChatHistory(messages, [completed], NOW);
    expect(result).toContainEqual(expect.objectContaining({ kind: "plan", pending: false }));
    expect(result).toContainEqual(expect.objectContaining({ kind: "done", ok: true }));
  });

  it("shows nothing for a CANCELLED plan", () => {
    const cancelled = plan({ status: "CANCELLED" });
    const messages = [userText("offboard Aisha"), assistantToolUse("t1", "plan_offboard_employee"), toolResult("t1", false)];
    const result = reconstructChatHistory(messages, [cancelled], NOW);
    expect(result.some((m) => m.kind === "plan" || m.kind === "done")).toBe(false);
  });

  it("shows a non-pending plan card with no done card for a still-CONFIRMED/EXECUTING plan", () => {
    const executing = plan({ status: "EXECUTING" });
    const messages = [userText("offboard Aisha"), assistantToolUse("t1", "plan_offboard_employee"), toolResult("t1", false)];
    const result = reconstructChatHistory(messages, [executing], NOW);
    expect(result).toContainEqual(expect.objectContaining({ kind: "plan", pending: false }));
    expect(result.some((m) => m.kind === "done")).toBe(false);
  });

  it("shows a non-pending plan card and a scheduled done card for a SCHEDULED plan", () => {
    const scheduledFor = new Date("2026-07-20T07:00:00Z");
    const scheduled = plan({
      workflowType: "INTENT",
      status: "SCHEDULED",
      scheduledFor,
      planData: { event: { summary: "Alex Morgan starts Mon 20 Jul" }, phases: [], provenanceSummary: [] },
    });
    const messages = [userText("Alex starts Monday"), assistantToolUse("t1", "plan_new_starter_intent"), toolResult("t1", false)];
    const result = reconstructChatHistory(messages, [scheduled], NOW);
    expect(result).toContainEqual(expect.objectContaining({ kind: "plan", pending: false }));
    const done = result.find((m) => m.kind === "done");
    expect(done).toMatchObject({ kind: "done", ok: true, scheduled: true, stepResults: null, canUndo: false });
  });
});
