import type { MemorySection } from "./types"

const MEMORY_GUIDANCE = "These memories are durable background context. Do not repeat these memories unless useful; current user message wins; compacted conversation/history may overlap."

const EMPTY_BLOCK = `<opencode-memory>
${MEMORY_GUIDANCE}
</opencode-memory>`

export function formatMemoryBlock(sections: readonly MemorySection[]): string {
  if (sections.length === 0) {
    return EMPTY_BLOCK
  }

  const body = sections.flatMap((section) => [
    `## ${section.title}`,
    ...section.items.map((item) => `- ${item}`),
  ])

  return [
    "<opencode-memory>",
    MEMORY_GUIDANCE,
    "",
    ...body,
    "</opencode-memory>",
  ].join("\n")
}
