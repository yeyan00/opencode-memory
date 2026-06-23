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
