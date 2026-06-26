import { describe, expect, test } from "bun:test"
import { rm } from "node:fs/promises"
import { join } from "node:path"

import { MemoryManager } from "../src/manager"
import { LocalMemoryStore } from "../src/store/local-store"
import type { ExtractionResult, MemoryExtractor } from "../src/extraction/schema"
import type { ModelResolution } from "../src/types"

const resolvedModel = (): Promise<ModelResolution> =>
  Promise.resolve({ kind: "resolved", model: { providerID: "opencode", modelID: "default" }, source: "opencode-default" })

async function withExtractingManager<T>(
  extractor: MemoryExtractor,
  run: (manager: MemoryManager) => Promise<T>,
): Promise<T> {
  const storagePath = join(import.meta.dir, ".tmp", crypto.randomUUID())
  try {
    const manager = new MemoryManager({
      modelResolver: resolvedModel,
      store: new LocalMemoryStore({ storagePath }),
      extractor,
    })
    return await run(manager)
  } finally {
    await rm(storagePath, { recursive: true, force: true })
  }
}

describe("MemoryManager automatic extraction", () => {
  test("Given latest prompt and assistant response When session idles Then all scoped memories are stored", async () => {
    // Given: an extractor returns add operations for every supported scope.
    const extractor: MemoryExtractor = {
      extract: () => Promise.resolve<ExtractionResult>({
        kind: "captured",
        operations: [
          { type: "add", scope: { kind: "global" }, content: "Run verification before completion.", tags: ["process"], confidence: 0.9 },
          { type: "add", scope: { kind: "user", userId: "default" }, content: "User prefers concise updates.", tags: ["style"], confidence: 0.9 },
          { type: "add", scope: { kind: "project", projectId: "default" }, content: "This project uses Bun test.", tags: ["tooling"], confidence: 0.9 },
          { type: "add", scope: { kind: "session", sessionId: "session-1" }, content: "Current task is memory extraction.", tags: ["task"], confidence: 0.9 },
        ],
      }),
    }

    await withExtractingManager(extractor, async (manager) => {
      await manager.onChatMessage(
        { sessionID: "session-1", prompt: "Implement extraction." },
        { message: "Stored after idle." },
      )

      // When: the session becomes idle.
      manager.onSessionIdle("session-1")
      await manager.drain(500)

      // Then: memories are persisted in all scopes.
      expect((await manager.listMemories({ scope: "global" })).map((memory) => memory.content)).toEqual([
        "Run verification before completion.",
      ])
      expect((await manager.listMemories({ scope: "user" })).map((memory) => memory.content)).toEqual([
        "User prefers concise updates.",
      ])
      expect((await manager.listMemories({ scope: "project" })).map((memory) => memory.content)).toEqual([
        "This project uses Bun test.",
      ])
      expect((await manager.listMemories({ scope: { kind: "session", sessionId: "session-1" } })).map((memory) => memory.content)).toEqual([
        "Current task is memory extraction.",
      ])
    })
  })

  test("Given extractor updates existing memory When session idles Then old memory is replaced without growing the store", async () => {
    // Given: an existing durable memory and an extractor that refines it.
    let existingId = ""
    const extractor: MemoryExtractor = {
      extract: () => Promise.resolve<ExtractionResult>({
        kind: "captured",
        operations: [
          {
            type: "update",
            id: existingId,
            content: "Use Bun tests and typecheck before completion.",
            tags: ["tests", "tooling"],
            confidence: 0.95,
          },
        ],
      }),
    }

    await withExtractingManager(extractor, async (manager) => {
      existingId = (await manager.addMemory({
        content: "Use Bun tests before completion.",
        scope: "project",
        tags: ["tests"],
      })).id
      await manager.onChatMessage(
        { sessionID: "session-1", prompt: "Also typecheck before completion." },
        { message: "Updated testing requirement." },
      )

      // When: the session becomes idle.
      manager.onSessionIdle("session-1")
      await manager.drain(500)

      // Then: the existing record is updated instead of appending a second memory.
      const memories = await manager.listMemories({ scope: "project" })
      expect(memories.map((memory) => memory.content)).toEqual(["Use Bun tests and typecheck before completion."])
      expect(memories[0]?.id).toBe(existingId)
      expect(memories[0]?.tags).toEqual(["tests", "tooling"])
    })
  })

  test("Given no latest prompt When session idles Then extractor is skipped", async () => {
    // Given: an extractor that records attempts.
    let attempts = 0
    const extractor: MemoryExtractor = {
      extract: () => {
        attempts += 1
        return Promise.resolve({ kind: "no-operations" })
      },
    }

    await withExtractingManager(extractor, async (manager) => {
      // When: an idle event arrives before any prompt.
      manager.onSessionIdle("session-1")
      await manager.drain(500)

      // Then: extraction is skipped.
      expect(attempts).toBe(0)
      expect(await manager.listMemories({})).toEqual([])
    })
  })

  test("Given extractor add overlaps existing memory When session idles Then add is skipped to avoid growth", async () => {
    // Given: an existing memory and an extractor that incorrectly returns an add instead of update.
    const extractor: MemoryExtractor = {
      extract: () => Promise.resolve({
        kind: "captured",
        operations: [
          {
            type: "add",
            scope: { kind: "project", projectId: "default" },
            content: "Use Bun tests and typecheck before completion.",
            tags: ["tests", "tooling"],
            confidence: 0.95,
          },
        ],
      }),
    }

    await withExtractingManager(extractor, async (manager) => {
      await manager.addMemory({
        content: "Use Bun tests before completion.",
        scope: "project",
        tags: ["tests"],
      })
      await manager.onChatMessage(
        { sessionID: "session-1", prompt: "Also typecheck before completion." },
        { message: "Updated testing requirement." },
      )

      // When: extraction returns a near-duplicate add.
      manager.onSessionIdle("session-1")
      await manager.drain(500)

      // Then: the manager does not append a second overlapping memory.
      const memories = await manager.listMemories({ scope: "project" })
      expect(memories.map((memory) => memory.content)).toEqual(["Use Bun tests before completion."])
    })
  })

  test("Given many previous memories When session idles Then extractor receives bounded relevant memory context", async () => {
    // Given: many unrelated project memories and a few always-included memories.
    let previousMemoryCount = 0
    const extractor: MemoryExtractor = {
      extract: (context) => {
        previousMemoryCount = context.previousMemories.length
        return Promise.resolve({ kind: "no-operations" })
      },
    }

    await withExtractingManager(extractor, async (manager) => {
      await manager.addMemory({ content: "Global rule should be visible.", scope: "global" })
      await manager.addMemory({ content: "User preference should be visible.", scope: "user" })
      for (let index = 0; index < 120; index += 1) {
        await manager.addMemory({ content: `Unrelated gardening note ${index}.`, scope: "project" })
      }
      await manager.addMemory({ content: "Use TypeScript typecheck before completion.", scope: "project", tags: ["typecheck"] })
      await manager.onChatMessage({ sessionID: "session-1", prompt: "Remember typecheck guidance." }, { message: "Done." })

      // When: extraction starts.
      manager.onSessionIdle("session-1")
      await manager.drain(500)

      // Then: the context is bounded and excludes most unrelated project memories.
      expect(previousMemoryCount).toBeLessThanOrEqual(80)
      expect(previousMemoryCount).toBe(3)
    })
  })

  test("Given extractor adds default session memory When session idles Then manager writes it to the actual session", async () => {
    // Given: an extractor returns shorthand/default session scope.
    const extractor: MemoryExtractor = {
      extract: () => Promise.resolve({
        kind: "captured",
        operations: [
          {
            type: "add",
            scope: { kind: "session", sessionId: "default" },
            content: "Current session should use the real session id.",
            tags: ["session"],
            confidence: 0.95,
          },
        ],
      }),
    }

    await withExtractingManager(extractor, async (manager) => {
      await manager.onChatMessage({ sessionID: "session-real", prompt: "Remember this for this session." }, { message: "Done." })

      // When: extraction stores a default-scoped session memory.
      manager.onSessionIdle("session-real")
      await manager.drain(500)

      // Then: it is rewritten to the current session id instead of sessions/default.md.
      expect((await manager.listMemories({ scope: { kind: "session", sessionId: "session-real" } })).map((memory) => memory.content)).toEqual([
        "Current session should use the real session id.",
      ])
      expect(await manager.listMemories({ scope: { kind: "session", sessionId: "default" } })).toEqual([])
    })
  })

  test("Given default session already has memory When extractor adds another default session memory Then add is skipped", async () => {
    // Given: a legacy sessions/default.md memory and an extractor that adds another default session memory.
    const extractor: MemoryExtractor = {
      extract: () => Promise.resolve({
        kind: "captured",
        operations: [
          {
            type: "add",
            scope: { kind: "session", sessionId: "default" },
            content: "Another current task note that should not grow default session memory.",
            tags: ["session"],
            confidence: 0.95,
          },
        ],
      }),
    }

    await withExtractingManager(extractor, async (manager) => {
      await manager.addMemory({ content: "Existing default session memory.", scope: "session" })
      await manager.onChatMessage({ sessionID: "session-real", prompt: "Remember another session note." }, { message: "Done." })

      // When: extraction tries to append another default-scoped session memory.
      manager.onSessionIdle("session-real")
      await manager.drain(500)

      // Then: the manager does not grow session memories.
      expect((await manager.listMemories({ scope: { kind: "session", sessionId: "default" } })).map((memory) => memory.content)).toEqual([
        "Existing default session memory.",
      ])
      expect(await manager.listMemories({ scope: { kind: "session", sessionId: "session-real" } })).toEqual([])
    })
  })

  test("Given extractor throws or returns duplicate empty candidates When session idles Then manager fails open and skips invalid adds", async () => {
    // Given: one throwing extractor and one extractor with duplicate/empty candidates.
    const throwingExtractor: MemoryExtractor = { extract: () => Promise.reject(new Error("extract failed")) }
    const noisyExtractor: MemoryExtractor = {
      extract: () => Promise.resolve({
        kind: "captured",
        operations: [
          { type: "add", scope: { kind: "project", projectId: "default" }, content: "", tags: [], confidence: 0.95 },
          { type: "add", scope: { kind: "project", projectId: "default" }, content: "Use split Markdown storage.", tags: [], confidence: 0.95 },
          { type: "add", scope: { kind: "project", projectId: "default" }, content: "Use split Markdown storage.", tags: ["duplicate"], confidence: 0.95 },
        ],
      }),
    }

    await withExtractingManager(throwingExtractor, async (manager) => {
      await manager.onChatMessage({ sessionID: "session-1", prompt: "Remember storage." }, { message: "Use Markdown." })
      manager.onSessionIdle("session-1")
      await manager.drain(500)
      expect(await manager.listMemories({})).toEqual([])
    })

    await withExtractingManager(noisyExtractor, async (manager) => {
      await manager.onChatMessage({ sessionID: "session-1", prompt: "Remember storage." }, { message: "Use Markdown." })
      manager.onSessionIdle("session-1")
      await manager.drain(500)
      expect((await manager.listMemories({ scope: "project" })).map((memory) => memory.content)).toEqual([
        "Use split Markdown storage.",
      ])
    })
  })
})
