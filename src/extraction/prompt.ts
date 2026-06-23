import type { ExtractionContext } from "./schema"

const SYSTEM_RULES = [
  "Capture only durable future-use facts: technical facts, user preferences, project constraints/conventions, and current-task decisions that should survive into later turns.",
  "Skip conversation recaps, transient discussion, progress narration, tool-by-tool summaries, and ordinary assistant responses that OpenCode compact/history already captures.",
  "Skip secrets, credentials, transient logs, obvious one-off chatter, and information already present in Previous Memory Context.",
  "Rewrite 'remember this' requests into durable fact statements; do not preserve phrases like 'please remember', 'remember that', or '请记住'.",
  "When a memory is about testing this plugin, store it only if it describes a reusable project testing requirement, not a one-off test run or temporary verification note.",
  "Use global scope for facts that apply everywhere, user scope for personal preferences, project scope for repository conventions, and session scope only for durable current-task decisions.",
  "Return add operations only when confidence is at least 0.7; otherwise return noop with a short reason.",
  "Preserve the same language as the source memory when writing content.",
  "Use concise tags that help retrieval.",
  "Return only JSON matching the schema: { operations: [{ type: 'add', scope, content, tags, confidence }] } or { operations: [{ type: 'noop', reason }] }.",
] as const

export function buildExtractionPrompt(context: ExtractionContext): string {
  return [
    "You extract local OpenCode memories from a completed assistant turn.",
    "",
    "## Rules",
    ...SYSTEM_RULES.map((rule) => `- ${rule}`),
    "",
    "## Previous Memory Context",
    ...formatList(context.previousMemories),
    "",
    "## User Request",
    fenced(context.request),
    "",
    "## Assistant Response",
    fenced(context.assistantResponse),
    "",
    "## Tools Used",
    ...formatList(context.toolsUsed),
  ].join("\n")
}

function formatList(items: readonly string[]): readonly string[] {
  return items.length === 0 ? ["- None"] : items.map((item) => `- ${item}`)
}

function fenced(value: string): string {
  return ["---", value, "---"].join("\n")
}
