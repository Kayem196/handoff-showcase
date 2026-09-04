import type Anthropic from "@anthropic-ai/sdk";

/**
 * An assistant turn ending in a tool_use with no matching tool_result in
 * the very next message makes Anthropic reject EVERY future turn in the
 * conversation, not just the broken one - it can happen anywhere in a long
 * conversation's history, not only at the tail, if a client disconnected
 * mid-tool-call at any point in the past (a closed tab, a dropped
 * connection). Scans the whole reconstructed history and splices in a
 * synthetic error tool_result for any tool_use left dangling, so a single
 * interrupted call can only ever cost itself, never the conversation.
 */
export function repairDanglingToolUses(
  messages: Anthropic.MessageParam[],
): Anthropic.MessageParam[] {
  const repaired: Anthropic.MessageParam[] = [];

  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    repaired.push(message);

    if (message.role !== "assistant" || !Array.isArray(message.content)) continue;

    const toolUseIds = message.content
      .filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
      .map((b) => b.id);
    if (toolUseIds.length === 0) continue;

    const next = messages[i + 1];
    const resultedIds = new Set(
      next && next.role === "user" && Array.isArray(next.content)
        ? next.content
            .filter((b): b is Anthropic.ToolResultBlockParam => b.type === "tool_result")
            .map((b) => b.tool_use_id)
        : [],
    );
    const missingIds = toolUseIds.filter((id) => !resultedIds.has(id));
    if (missingIds.length === 0) continue;

    const repairBlocks: Anthropic.ToolResultBlockParam[] = missingIds.map((id) => ({
      type: "tool_result",
      tool_use_id: id,
      // Deliberately does NOT claim nothing happened. Whether it did is
      // genuinely unknown here: a tool handler can create a real
      // PENDING_CONFIRMATION plan row and only then have the connection drop
      // before its result was ever recorded, so "nothing happened as a
      // result of it" (what this used to assert) would be a fabrication in
      // exactly the case it matters. What IS certain is that no mutation
      // occurred without a human confirming it - that's structural, not a
      // guess - so this states the part it knows and tells Claude to check
      // rather than assert either way.
      content:
        "This tool call was interrupted before its result was recorded (e.g. a dropped connection), so whether it completed is unknown. Nothing was applied to Microsoft 365 by it - that always requires a separate human confirmation - but a plan awaiting approval may or may not have been created. Do not tell the user it succeeded or that it did nothing; check the current state, or offer to run it again.",
      is_error: true,
    }));

    // Merge into the existing next message when it's a "user" turn, rather
    // than inserting a standalone one - avoids ever creating a message
    // whose only content is a leftover repair with nothing else attached.
    if (next && next.role === "user" && Array.isArray(next.content)) {
      next.content = [...repairBlocks, ...next.content];
    } else {
      repaired.push({ role: "user", content: repairBlocks });
    }
  }

  return repaired;
}
