import Anthropic from "@anthropic-ai/sdk";

export const anthropic = new Anthropic();

/**
 * Per the approved architecture plan (2026-07-07): Sonnet, not Opus - this is
 * frequent, moderate-complexity tool-selection/narration work, not
 * long-horizon reasoning. Not Haiku - the risk of a wrong tool call reaching
 * the human confirmation stage is too high for the cheapest tier.
 */
export const CHAT_MODEL = "claude-sonnet-5";

/**
 * Reserved for background, forced-tool-choice extraction with no path to the
 * plan-confirm gate (see src/lib/hire-signal/classify.ts) - low-stakes and
 * high-volume enough that Haiku 4.5's ~3x lower cost vs Sonnet 5 is worth it.
 * Not for anything that reaches CHAT_TOOLS or a live user-facing turn.
 */
export const EXTRACTION_MODEL = "claude-haiku-4-5";
