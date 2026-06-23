import { formatMemoryBlock } from "./format"
import type { MemorySection, MessageTransformEntry, RenderInput } from "./types"

export const MEMORY_SYSTEM_INSTRUCTIONS = `<opencode-memory-instructions>
Durable memory may appear as background context in the conversation. Treat it as advisory context; current user message wins.
</opencode-memory-instructions>`

const MEMORY_MESSAGE_ID = "opencode-memory-context"
const MEMORY_PART_ID = "opencode-memory-context-text"

export function renderMemoryBlock(input: RenderInput): string {
  return formatMemoryBlock(input.sections)
}

export function injectMemoryMessage(messages: MessageTransformEntry[], sessionID: string, sections: readonly MemorySection[], block: string): void {
  removeExistingMemoryMessage(messages)
  if (sections.length === 0) return
  messages.unshift(createMemoryMessage(sessionID, block))
}

function removeExistingMemoryMessage(messages: MessageTransformEntry[]): void {
  const index = messages.findIndex((message) => message.info.id === MEMORY_MESSAGE_ID)
  if (index !== -1) messages.splice(index, 1)
}

function createMemoryMessage(sessionID: string, text: string): MessageTransformEntry {
  return {
    info: {
      id: MEMORY_MESSAGE_ID,
      sessionID,
      role: "user",
      time: { created: 0 },
      agent: "opencode-memory",
      model: { providerID: "opencode-memory", modelID: "context" },
    },
    parts: [{
      id: MEMORY_PART_ID,
      sessionID,
      messageID: MEMORY_MESSAGE_ID,
      type: "text",
      text,
      synthetic: true,
      metadata: { source: "opencode-memory" },
    }],
  }
}
