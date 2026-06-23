import { describe, expect, test } from "bun:test"
import { rm } from "node:fs/promises"
import { join } from "node:path"

import { MemoryManager } from "../src/manager"
import { LocalMemoryStore } from "../src/store/local-store"
import type { ModelResolution } from "../src/types"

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

describe("MemoryManager system transform scoped injection", () => {
  test("Given relevant memories in every scope When transforming system Then it injects grouped scoped sections", async () => {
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

      // When: transforming the system prompt.
      const output = await manager.onSystemTransform({ sessionID: "session-1", refresh: true }, { system: "Base" })

      // Then: relevant memories are grouped by scope and unrelated content is omitted.
      expect(output.system).toContain("## Global Memory")
      expect(output.system).toContain("- Use Bun for test commands.")
      expect(output.system).toContain("## User Memory")
      expect(output.system).toContain("- User prefers concise replies.")
      expect(output.system).toContain("## Project Memory")
      expect(output.system).toContain("- Project stores memories in split Markdown files.")
      expect(output.system).toContain("## Session Memory")
      expect(output.system).toContain("- Session task is automatic extraction.")
      expect(output.system).not.toContain("Unrelated gardening note.")
    })
  })

  test("Given unrelated global memory When transforming system Then it still injects global memory", async () => {
    await withManager(async (manager) => {
      // Given: global and project memories that do not overlap the latest prompt.
      await manager.addMemory({ content: "Never publish repository changes without explicit approval.", scope: "global" })
      await manager.addMemory({ content: "Project stores memories in split Markdown files.", scope: "project" })
      await manager.onChatMessage({ sessionID: "session-1", prompt: "Continue current task." }, { message: "Done" })

      // When: transforming the system prompt.
      const output = await manager.onSystemTransform({ sessionID: "session-1", refresh: true }, { system: "Base" })

      // Then: global memory is always included, while unrelated project memory stays filtered.
      expect(output.system).toContain("## Global Memory")
      expect(output.system).toContain("- Never publish repository changes without explicit approval.")
      expect(output.system).not.toContain("Project stores memories in split Markdown files.")
    })
  })

  test("Given cached scoped memory block When memories change without refresh Then exact block bytes are preserved", async () => {
    await withManager(async (manager) => {
      // Given: a cached memory block.
      await manager.addMemory({ content: "Use Bun for tests.", scope: "project" })
      await manager.onChatMessage({ sessionID: "session-1", prompt: "Bun tests" }, { message: "Done" })
      const first = await manager.onSystemTransform({ sessionID: "session-1", refresh: true }, { system: "Base" })

      // When: another relevant memory is added without refresh.
      await manager.addMemory({ content: "Run typecheck too.", scope: "project" })
      const second = await manager.onSystemTransform({ sessionID: "session-1" }, { system: "Base" })

      // Then: cache behavior preserves the previous block.
      expect(second.system).toBe(first.system)
      expect(second.system).not.toContain("Run typecheck too.")
    })
  })
})
