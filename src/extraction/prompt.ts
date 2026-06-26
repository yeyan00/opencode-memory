import type { ExtractionContext } from "./schema"

const SYSTEM_RULES = [
  "Capture only durable future-use facts: technical facts, user preferences, project constraints/conventions, and current-task decisions that should survive into later turns.",
  "Skip conversation recaps, transient discussion, progress narration, tool-by-tool summaries, and ordinary assistant responses that OpenCode compact/history already captures.",
  "Skip secrets, credentials, transient logs, obvious one-off chatter, and information already present in Previous Memory Context.",
  "Rewrite 'remember this' requests into durable fact statements; do not preserve phrases like 'please remember', 'remember that', or '请记住'.",
  "When a memory is about testing this plugin, store it only if it describes a reusable project testing requirement, not a one-off test run or temporary verification note.",
  "Use global scope for facts that apply everywhere, user scope for personal preferences, project scope for repository conventions, and session scope only for durable current-task decisions.",
  "Prefer update over add when the new fact revises, corrects, refines, or extends an existing memory; use the exact id from Previous Memory Context.",
  "Be conservative when updating manual-source memories: update them only when the user explicitly revises that durable fact.",
  "Return add only for genuinely new durable facts that are not already represented by Previous Memory Context.",
  "Return noop when the fact is already represented, too uncertain, transient, or confidence would be below 0.7.",
  "Preserve the same language as the source memory when writing content.",
  "Use concise tags that help retrieval.",
  "Return only JSON as { operations: [...] }. Each operation must match one of these forms: { type: 'add', scope, content, tags, confidence }, { type: 'update', id, content, tags, confidence }, or { type: 'noop', reason }.",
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

function formatList(items: ExtractionContext["previousMemories"] | readonly string[]): readonly string[] {
  if (items.length === 0) return ["- None"]
  return items.map((item) => {
    if (typeof item === "string") return `- ${item}`
    return [
      `- id: ${item.id}`,
      `  scope: ${formatScope(item.scope)}`,
      `  content: ${item.content}`,
      `  tags: ${item.tags.length === 0 ? "None" : item.tags.join(", ")}`,
      `  source: ${item.source}`,
    ].join("\n")
  })
}

function formatScope(scope: ExtractionContext["previousMemories"][number]["scope"]): string {
  switch (scope.kind) {
    case "global":
      return "global"
    case "user":
      return `user/${scope.userId}`
    case "project":
      return `project/${scope.projectId}`
    case "session":
      return `session/${scope.sessionId}`
    default:
      return assertNever(scope)
  }
}

function assertNever(value: never): never {
  throw new Error(`Unexpected memory scope: ${JSON.stringify(value)}`)
}

function fenced(value: string): string {
  return ["---", value, "---"].join("\n")
}
