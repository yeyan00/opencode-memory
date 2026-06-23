import { describe, expect, test } from "bun:test"
import { rm } from "node:fs/promises"
import { join } from "node:path"

import { MemoryManager } from "../src/manager"
import { LocalMemoryStore } from "../src/store/local-store"
import type { MessageTransformEntry, ModelResolution } from "../src/types"

const unavailableModel = (): Promise<ModelResolution> =>
  Promise.resolve({ kind: "unavailable", reason: "no model" })

async function withManager<T>(run: (manager: MemoryManager) => Promise<T>): Promise<T> {
  const storagePath = join(import.meta.dir, ".tmp", crypto.randomUUID())
  try {
    return await run(new MemoryManager({ modelResolver: unavailableModel, store: new LocalMemoryStore({ storagePath }) }))
  } finally {
    await rm(storagePath, { recursive: true, force: true })
  }
}

describe("MemoryManager cache-friendly scoped injection", () => {
  test("Given memories When transforming system Then it injects only stable memory instructions", async () => {
    await withManager(async (manager) => {
      // Given: stored memory that should not enter the system prompt.
      await manager.addMemory({ content: "Use Bun for test commands.", scope: "global" })

      // When: transforming the system prompt.
      const output = await manager.onSystemTransform({ sessionID: "session-1", refresh: true }, { system: "Base" })

      // Then: the system prompt contains stable guidance but not dynamic memory content.
      expect(output.system).toContain("<opencode-memory-instructions>")
      expect(output.system).not.toContain("Use Bun for test commands.")
    })
  })

  test("Given relevant memories in every scope When transforming messages Then it injects grouped scoped memory context", async () => {
    await withManager(async (manager) => {
      // Given: memories across scopes, only some relevant to the latest prompt.
      await manager.addMemory({ content: "Use Bun for test commands.", scope: "global" })
      await manager.addMemory({ content: "User prefers concise replies.", scope: "user" })
      await manager.addMemory({ content: "Project stores memories in split Markdown files.", scope: "project" })
      await manager.addMemory({ content: "Session task is automatic extraction.", scope: { kind: "session", sessionId: "session-1" } })
      await manager.addMemory({ content: "Unrelated gardening note.", scope: "project" })
      await manager.onChatMessage(
        { sessionID: "session-1", prompt: "Implement automatic extraction with split Markdown storage and Bun tests." },
        { message: "Done" },
      )
      const messages = createMessages("session-1")

      // When: transforming chat messages.
      await manager.onMessagesTransform({ messages })

      // Then: relevant memories are grouped by scope and unrelated content is omitted.
      const memoryText = messages[0]?.parts[0]?.text ?? ""
      expect(memoryText).toContain("## Global Memory")
      expect(memoryText).toContain("- Use Bun for test commands.")
      expect(memoryText).toContain("## User Memory")
      expect(memoryText).toContain("- User prefers concise replies.")
      expect(memoryText).toContain("## Project Memory")
      expect(memoryText).toContain("- Project stores memories in split Markdown files.")
      expect(memoryText).toContain("## Session Memory")
      expect(memoryText).toContain("- Session task is automatic extraction.")
      expect(memoryText).not.toContain("Unrelated gardening note.")
    })
  })

  test("Given unrelated global memory When transforming messages Then it still injects global memory", async () => {
    await withManager(async (manager) => {
      // Given: global and project memories that do not overlap the latest prompt.
      await manager.addMemory({ content: "Never publish repository changes without explicit approval.", scope: "global" })
      await manager.addMemory({ content: "Project stores memories in split Markdown files.", scope: "project" })
      await manager.onChatMessage({ sessionID: "session-1", prompt: "Continue current task." }, { message: "Done" })
      const messages = createMessages("session-1")

      // When: transforming chat messages.
      await manager.onMessagesTransform({ messages })

      // Then: global memory is always included, while unrelated project memory stays filtered.
      const memoryText = messages[0]?.parts[0]?.text ?? ""
      expect(memoryText).toContain("## Global Memory")
      expect(memoryText).toContain("- Never publish repository changes without explicit approval.")
      expect(memoryText).not.toContain("Project stores memories in split Markdown files.")
    })
  })

  test("Given cached scoped memory block When memories change without refresh Then exact block bytes are preserved", async () => {
    await withManager(async (manager) => {
      // Given: a cached memory block.
      await manager.addMemory({ content: "Use Bun for tests.", scope: "project" })
      await manager.onChatMessage({ sessionID: "session-1", prompt: "Bun tests" }, { message: "Done" })
      const firstMessages = createMessages("session-1")
      await manager.onMessagesTransform({ messages: firstMessages, refresh: true })
      const first = firstMessages[0]?.parts[0]?.text ?? ""

      // When: another relevant memory is added without refresh.
      await manager.addMemory({ content: "Run typecheck too.", scope: "project" })
      const secondMessages = createMessages("session-1")
      await manager.onMessagesTransform({ messages: secondMessages })
      const second = secondMessages[0]?.parts[0]?.text ?? ""

      // Then: cache behavior preserves the previous block.
      expect(second).toBe(first)
      expect(second).not.toContain("Run typecheck too.")
    })
  })
})

function createMessages(sessionID: string): MessageTransformEntry[] {
  return [{
    info: {
      id: "msg-user",
      sessionID,
      role: "user",
      time: { created: 1 },
      agent: "build",
      model: { providerID: "test", modelID: "test" },
    },
    parts: [{
      id: "part-user",
      sessionID,
      messageID: "msg-user",
      type: "text",
      text: "Original user prompt",
    }],
  }]
}
