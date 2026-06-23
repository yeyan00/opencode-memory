import { describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { LocalMemoryStore } from "../../src/store/local-store"

async function withStore<T>(run: (store: LocalMemoryStore, storagePath: string) => Promise<T>): Promise<T> {
  const storagePath = await mkdtemp(join(tmpdir(), "opencode-memory-"))
  try {
    return await run(new LocalMemoryStore({ storagePath }), storagePath)
  } finally {
    await rm(storagePath, { recursive: true, force: true })
  }
}

describe("LocalMemoryStore.update", () => {
  test("updates memory content and tags when memory exists", async () => {
    await withStore(async (store) => {
      // Given: an existing memory
      const created = await store.add({
        scope: { kind: "global" },
        content: "Original content",
        tags: ["original"],
        source: "manual",
      })

      // When: updating the memory
      const result = await store.update({
        id: created.id,
        content: "Updated content",
        tags: ["updated", "tag"],
      })

      // Then: the memory is updated
      expect(result.kind).toBe("updated")
      if (result.kind === "updated") {
        expect(result.record.content).toBe("Updated content")
        expect(result.record.tags).toEqual(["tag", "updated"])
        expect(result.record.id).toBe(created.id)
        expect(result.record.createdAt).toBe(created.createdAt)
        expect(result.record.updatedAt).not.toBe(created.updatedAt)
      }

      // And: listing shows the updated memory
      const listed = await store.list()
      expect(listed).toHaveLength(1)
      const first = listed[0]
      expect(first).toBeDefined()
      if (first !== undefined) {
        expect(first.content).toBe("Updated content")
      }
    })
  })

  test("returns not-found when updating missing memory", async () => {
    await withStore(async (store) => {
      // Given: an empty store
      // When: updating a non-existent memory
      const result = await store.update({
        id: "mem_0_missing",
        content: "New content",
        tags: [],
      })

      // Then: returns not-found
      expect(result).toEqual({ kind: "not-found", id: "mem_0_missing" })
    })
  })
})
