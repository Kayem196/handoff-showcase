import { describe, expect, it } from "vitest";
import { repairDanglingToolUses } from "./repair-dangling-tool-use";

function userText(text: string) {
  return { role: "user" as const, content: [{ type: "text" as const, text }] };
}

function toolUse(id: string) {
  return {
    role: "assistant" as const,
    content: [{ type: "tool_use" as const, id, name: "plan_reset_password", input: {} }],
  };
}

function toolResult(id: string) {
  return {
    role: "user" as const,
    content: [{ type: "tool_result" as const, tool_use_id: id, content: "ok" }],
  };
}

describe("repairDanglingToolUses", () => {
  it("leaves a well-formed conversation untouched", () => {
    const messages = [userText("hi"), toolUse("t1"), toolResult("t1"), userText("thanks")];
    expect(repairDanglingToolUses(messages)).toEqual(messages);
  });

  it("merges a synthetic tool_result into the following user message when the tool_use is dangling", () => {
    const messages = [userText("reset Sam's password"), toolUse("t1"), userText("actually, reset Priya's instead")];
    const repaired = repairDanglingToolUses(messages);

    expect(repaired).toHaveLength(3);
    const merged = repaired[2];
    expect(merged.role).toBe("user");
    const blocks = merged.content as unknown as Array<Record<string, unknown>>;
    expect(blocks[0]).toMatchObject({ type: "tool_result", tool_use_id: "t1", is_error: true });
    expect(blocks[1]).toMatchObject({ type: "text", text: "actually, reset Priya's instead" });
  });

  it("inserts a standalone repair message when the dangling tool_use is the very last message", () => {
    const messages = [userText("reset Sam's password"), toolUse("t1")];
    const repaired = repairDanglingToolUses(messages);

    expect(repaired).toHaveLength(3);
    expect(repaired[2].role).toBe("user");
    expect((repaired[2].content as unknown as Array<Record<string, unknown>>)[0]).toMatchObject({
      type: "tool_result",
      tool_use_id: "t1",
      is_error: true,
    });
  });

  it("repairs multiple dangling tool_use turns scattered through a long history, not just the last one", () => {
    const messages = [
      userText("reset Sam's password"),
      toolUse("t1"),
      userText("reset Priya's instead"), // t1 never got a result
      toolUse("t2"),
      toolResult("t2"), // t2 is fine
      userText("thanks"),
      toolUse("t3"), // trailing, also dangling
    ];
    const repaired = repairDanglingToolUses(messages);

    // t1's repair should be merged into the message right after it, not appended at the end.
    const afterT1 = repaired[2].content as unknown as Array<Record<string, unknown>>;
    expect(afterT1[0]).toMatchObject({ type: "tool_result", tool_use_id: "t1", is_error: true });

    // t2 was already fine and untouched.
    expect(repaired[4]).toEqual(toolResult("t2"));

    // t3 (trailing) gets its own standalone repair message appended at the end.
    const last = repaired[repaired.length - 1];
    expect((last.content as unknown as Array<Record<string, unknown>>)[0]).toMatchObject({
      type: "tool_result",
      tool_use_id: "t3",
      is_error: true,
    });
  });

  it("only repairs the specific tool_use ids missing a result, when a message has several", () => {
    const messages = [
      {
        role: "assistant" as const,
        content: [
          { type: "tool_use" as const, id: "a", name: "get_license_report", input: {} },
          { type: "tool_use" as const, id: "b", name: "get_security_check", input: {} },
        ],
      },
      {
        role: "user" as const,
        content: [{ type: "tool_result" as const, tool_use_id: "a", content: "ok" }],
      },
    ];
    const repaired = repairDanglingToolUses(messages);
    const mergedIds = (repaired[1].content as unknown as Array<Record<string, unknown>>).map((b) => b.tool_use_id);
    expect(mergedIds).toEqual(["b", "a"]);
  });
});
