import { describe, expect, test, beforeEach, afterEach } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { LocalMemoryStore } from "../../src/store/local-store"
import { createAPIHandler } from "../../src/web/api"

let storagePath: string
let store: LocalMemoryStore
let handler: ReturnType<typeof createAPIHandler>

beforeEach(async () => {
  storagePath = await mkdtemp(join(tmpdir(), "opencode-memory-api-"))
  store = new LocalMemoryStore({ storagePath })
  handler = createAPIHandler(store)
})

afterEach(async () => {
  await rm(storagePath, { recursive: true, force: true })
})

describe("API Routes", () => {
  describe("GET /api/memories", () => {
    test("returns empty array when no memories", async () => {
      const response = await handler({ method: "GET", path: "/api/memories", body: null })
      expect(response.status).toBe(200)
      expect(JSON.parse(response.body)).toEqual({ memories: [] })
    })

    test("returns memories sorted by newest first", async () => {
      const mem1 = await store.add({ scope: { kind: "global" }, content: "First", tags: [], source: "test" })
      const mem2 = await store.add({ scope: { kind: "global" }, content: "Second", tags: [], source: "test" })

      const response = await handler({ method: "GET", path: "/api/memories", body: null })
      const data = JSON.parse(response.body)
      expect(data.memories).toHaveLength(2)
      expect(data.memories[0].id).toBe(mem2.id)
      expect(data.memories[1].id).toBe(mem1.id)
    })
  })

  describe("GET /api/search", () => {
    test("returns search results", async () => {
      await store.add({ scope: { kind: "global" }, content: "TypeScript tips", tags: [], source: "test" })

      const response = await handler({ method: "GET", path: "/api/search?q=typescript", body: null })
      expect(response.status).toBe(200)
      const data = JSON.parse(response.body)
      expect(data.memories).toHaveLength(1)
      expect(data.memories[0].content).toBe("TypeScript tips")
    })

    test("returns 400 for missing query", async () => {
      const response = await handler({ method: "GET", path: "/api/search", body: null })
      expect(response.status).toBe(400)
    })
  })

  describe("POST /api/memories", () => {
    test("creates a new memory", async () => {
      const response = await handler({
        method: "POST",
        path: "/api/memories",
        body: JSON.stringify({ scope: "global", content: "New memory", tags: ["test"] }),
      })
      expect(response.status).toBe(201)
      const data = JSON.parse(response.body)
      expect(data.memory.content).toBe("New memory")
      expect(data.memory.tags).toEqual(["test"])
    })

    test("returns 400 for invalid input", async () => {
      const response = await handler({ method: "POST", path: "/api/memories", body: "{invalid" })
      expect(response.status).toBe(400)
    })
  })

  describe("PUT /api/memories/:id", () => {
    test("updates existing memory", async () => {
      const created = await store.add({ scope: { kind: "global" }, content: "Old", tags: [], source: "test" })

      const response = await handler({
        method: "PUT",
        path: `/api/memories/${created.id}`,
        body: JSON.stringify({ content: "Updated", tags: ["updated"] }),
      })
      expect(response.status).toBe(200)
      const data = JSON.parse(response.body)
      expect(data.memory.content).toBe("Updated")
    })

    test("returns 404 for missing memory", async () => {
      const response = await handler({
        method: "PUT",
        path: "/api/memories/mem_0_missing",
        body: JSON.stringify({ content: "Updated", tags: [] }),
      })
      expect(response.status).toBe(404)
    })
  })

  describe("DELETE /api/memories/:id", () => {
    test("deletes existing memory", async () => {
      const created = await store.add({ scope: { kind: "global" }, content: "To delete", tags: [], source: "test" })

      const response = await handler({ method: "DELETE", path: `/api/memories/${created.id}`, body: null })
      expect(response.status).toBe(200)

      const listed = await store.list()
      expect(listed).toHaveLength(0)
    })

    test("returns 404 for missing memory", async () => {
      const response = await handler({ method: "DELETE", path: "/api/memories/mem_0_missing", body: null })
      expect(response.status).toBe(404)
    })
  })

  describe("GET /health", () => {
    test("returns ok status", async () => {
      const response = await handler({ method: "GET", path: "/health", body: null })
      expect(response.status).toBe(200)
      expect(JSON.parse(response.body)).toEqual({ status: "ok" })
    })
  })
})
