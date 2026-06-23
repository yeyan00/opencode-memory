import { describe, expect, test } from "bun:test"
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { LocalMemoryStore } from "../src/store/local-store"

async function withStore<T>(run: (store: LocalMemoryStore, storagePath: string) => Promise<T>): Promise<T> {
  const storagePath = await mkdtemp(join(tmpdir(), "opencode-memory-"))
  try {
    return await run(new LocalMemoryStore({ storagePath }), storagePath)
  } finally {
    await rm(storagePath, { recursive: true, force: true })
  }
}

describe("LocalMemoryStore", () => {
  test("persists added project memories to scoped Markdown files", async () => {
    await withStore(async (store, storagePath) => {
      // Given: an empty local store in a temporary directory
      // When: a project memory is added
      const created = await store.add({
        scope: { kind: "project", projectId: "project-a" },
        content: "Remember to use Bun for tests",
        tags: ["tooling"],
        source: "manual",
      })

      // Then: projects/project-a.md contains a parseable memory block
      const storedMarkdown = await readFile(join(storagePath, "projects", "project-a.md"), "utf8")
      expect(storedMarkdown).toContain("# Project Memory")
      expect(storedMarkdown).toContain("<!-- opencode-memory-format: v1 -->")
      expect(storedMarkdown).toContain("<!-- scope: project -->")
      expect(storedMarkdown).toContain("<!-- memory")
      expect(storedMarkdown).toContain(created.id)
      expect(storedMarkdown).toContain("Remember to use Bun for tests")
      expect(storedMarkdown).toContain("tags: tooling")
      expect(created.id).toMatch(/^mem_\d+_[a-z0-9]+$/)
    })
  })

  test("reads existing scoped Markdown files without memories.json", async () => {
    await withStore(async (store, storagePath) => {
      // Given: Markdown files for user and project scopes exist on disk
      const userCreated = "2026-06-23T00:00:00.000Z"
      const projectCreated = "2026-06-23T00:01:00.000Z"
      await Bun.write(
        join(storagePath, "users", "default.md"),
        [
          "# User Memory",
          "<!-- opencode-memory-format: v1 -->",
          "<!-- scope: user -->",
          "<!-- scope-id: default -->",
          "",
          "<!-- memory",
          "id: mem_user_existing",
          "tags: preferences, bun",
          "source: manual",
          `createdAt: ${userCreated}`,
          `updatedAt: ${userCreated}`,
          "-->",
          "User prefers compact answers.",
          "",
        ].join("\n"),
      )
      await Bun.write(
        join(storagePath, "projects", "default.md"),
        [
          "# Project Memory",
          "<!-- opencode-memory-format: v1 -->",
          "<!-- scope: project -->",
          "<!-- scope-id: default -->",
          "",
          "<!-- memory",
          "id: mem_project_existing",
          "tags: local-only",
          "source: auto-extraction",
          `createdAt: ${projectCreated}`,
          `updatedAt: ${projectCreated}`,
          "-->",
          "Project uses Markdown persistence.",
          "",
        ].join("\n"),
      )

      // When: all memories and project-scoped memories are listed
      const allRecords = await store.list({})
      const projectRecords = await store.list({ scope: { kind: "project", projectId: "default" } })

      // Then: records are loaded from Markdown files and scope filtering reads only the requested scope
      expect(allRecords.map((record) => record.id)).toEqual(["mem_project_existing", "mem_user_existing"])
      expect(projectRecords.map((record) => record.id)).toEqual(["mem_project_existing"])
    })
  })

  test("derives project Markdown file names from path-like project ids", async () => {
    await withStore(async (store, storagePath) => {
      // Given: a project memory uses a path-like project id
      await store.add({
        scope: { kind: "project", projectId: "C:\\work\\My App" },
        content: "Path-like project ids use stable filenames.",
        tags: [],
        source: "manual",
      })

      // When: the project storage directory is inspected
      const projectFiles = await readdir(join(storagePath, "projects"))

      // Then: the filename uses sanitized folder name plus a short hash
      expect(projectFiles).toHaveLength(1)
      expect(projectFiles[0]).toMatch(/^my-app-[a-f0-9]{8}\.md$/)
    })
  })

  test("preserves Markdown memory content until the next memory block", async () => {
    await withStore(async (store, storagePath) => {
      // Given: a Markdown file with two memory blocks and multiline content
      await Bun.write(
        join(storagePath, "projects", "default.md"),
        [
          "# Project Memory",
          "<!-- opencode-memory-format: v1 -->",
          "<!-- scope: project -->",
          "<!-- scope-id: default -->",
          "",
          "<!-- memory",
          "id: mem_first",
          "tags: bun, local-only",
          "source: manual",
          "createdAt: 2026-06-23T00:00:00.000Z",
          "updatedAt: 2026-06-23T00:00:00.000Z",
          "-->",
          "First line.",
          "Second line.",
          "",
          "<!-- memory",
          "id: mem_second",
          "tags:",
          "source: auto-extraction",
          "createdAt: 2026-06-23T00:01:00.000Z",
          "updatedAt: 2026-06-23T00:01:00.000Z",
          "-->",
          "Second content.",
          "",
        ].join("\n"),
      )

      // When: listing project memories
      const records = await store.list({ scope: { kind: "project", projectId: "default" } })

      // Then: content is preserved until the next memory block
      expect(records.map((record) => record.content)).toEqual(["Second content.", "First line.\nSecond line."])
    })
  })

  test("lists newest memories first when multiple memories exist", async () => {
    await withStore(async (store) => {
      // Given: two memories added in order
      const first = await store.add({
        scope: { kind: "global" },
        content: "Older memory",
        tags: [],
        source: "manual",
      })
      const second = await store.add({
        scope: { kind: "global" },
        content: "Newer memory",
        tags: [],
        source: "manual",
      })

      // When: memories are listed
      const listed = await store.list({ scope: { kind: "global" } })

      // Then: newest memory appears first
      expect(listed.map((record) => record.id)).toEqual([second.id, first.id])
    })
  })

  test("ranks search by token overlap and respects requested scope", async () => {
    await withStore(async (store) => {
      // Given: matching memories across project and user scopes
      const lowScore = await store.add({
        scope: { kind: "project", projectId: "project-a" },
        content: "Use strict TypeScript",
        tags: ["types"],
        source: "manual",
      })
      const highScore = await store.add({
        scope: { kind: "project", projectId: "project-a" },
        content: "Strict TypeScript search tokens rank higher",
        tags: ["search"],
        source: "manual",
      })
      await store.add({
        scope: { kind: "user", userId: "user-a" },
        content: "Strict TypeScript search tokens should be hidden",
        tags: ["search"],
        source: "manual",
      })

      // When: searching project scope
      const results = await store.search({
        query: "strict typescript search",
        scope: { kind: "project", projectId: "project-a" },
      })

      // Then: project results are ranked by score and user result is excluded
      expect(results.map((result) => result.record.id)).toEqual([highScore.id, lowScore.id])
    })
  })

  test("removes memory when deleting an existing memory", async () => {
    await withStore(async (store) => {
      // Given: a stored global memory
      const created = await store.add({
        scope: { kind: "global" },
        content: "Delete this memory",
        tags: [],
        source: "manual",
      })

      // When: deleting the memory by id
      const result = await store.delete(created.id)

      // Then: the memory is deleted and no longer listed
      expect(result).toEqual({ kind: "deleted", record: created })
      expect(await store.list()).toEqual([])
    })
  })

  test("does not lose same-scope memories when writes run concurrently", async () => {
    await withStore(async (store, storagePath) => {
      // Given: multiple add operations target the same project scope
      const inputs = Array.from({ length: 20 }, (_, index) => ({
        scope: { kind: "project", projectId: "default" } as const,
        content: `Concurrent memory ${index}`,
        tags: ["concurrent"],
        source: "manual",
      }))

      // When: those writes run concurrently
      await Promise.all(inputs.map((input) => store.add(input)))

      // Then: every write is present in the same Markdown scope file
      const records = await store.list({ scope: { kind: "project", projectId: "default" } })
      const markdown = await readFile(join(storagePath, "projects", "default.md"), "utf8")
      expect(records).toHaveLength(inputs.length)
      for (const input of inputs) {
        expect(records.map((record) => record.content)).toContain(input.content)
        expect(markdown).toContain(input.content)
      }
    })
  })

  test("returns not-found when deleting a missing memory", async () => {
    await withStore(async (store) => {
      // Given: an empty local store
      // When: deleting an unknown memory id
      const result = await store.delete("mem_0_missing")

      // Then: a discriminated not-found result is returned
      expect(result).toEqual({ kind: "not-found", id: "mem_0_missing" })
    })
  })
})
