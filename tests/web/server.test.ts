import { describe, expect, test, beforeAll, afterAll } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { LocalMemoryStore } from "../../src/store/local-store"
import type { MemoryServer } from "../../src/web/server"
import { getMemoryServer, stopMemoryServer } from "../../src/web/server"

describe("MemoryServer", () => {
  let storagePath: string
  let store: LocalMemoryStore
  let server: MemoryServer
  let previousPort: string | undefined

  beforeAll(async () => {
    previousPort = process.env["OPENCODE_MEMORY_WEB_PORT"]
    process.env["OPENCODE_MEMORY_WEB_PORT"] = "0"
    storagePath = await mkdtemp(join(tmpdir(), "opencode-memory-server-"))
    store = new LocalMemoryStore({ storagePath })
  })

  afterAll(async () => {
    await stopMemoryServer()
    await rm(storagePath, { recursive: true, force: true })
    if (previousPort === undefined) {
      delete process.env["OPENCODE_MEMORY_WEB_PORT"]
      return
    }
    process.env["OPENCODE_MEMORY_WEB_PORT"] = previousPort
  })

  test("singleton returns same instance", () => {
    const server1 = getMemoryServer(store)
    const server2 = getMemoryServer(store)
    expect(server1).toBe(server2)
  })

  test("starts server and returns URL", async () => {
    server = getMemoryServer(store)
    const url = await server.start()
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
  })

  test("health endpoint returns ok", async () => {
    const url = server.getURL()
    const response = await fetch(`${url}/health`)
    expect(response.status).toBe(200)
    const data = await response.json()
    expect(data).toEqual({ status: "ok" })
  })

  test("serves UI at root", async () => {
    const url = server.getURL()
    const response = await fetch(url)
    expect(response.status).toBe(200)
    const html = await response.text()
    expect(html).toContain("OpenCode Memory Manager")
    expect(html).toContain("<!DOCTYPE html>")
  })

  test("API endpoints work", async () => {
    const url = server.getURL()

    // Create a memory
    const createResponse = await fetch(`${url}/api/memories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope: "global", content: "Test memory", tags: ["test"] }),
    })
    expect(createResponse.status).toBe(201)

    // List memories
    const listResponse = await fetch(`${url}/api/memories`)
    expect(listResponse.status).toBe(200)
    const data = await listResponse.json() as { memories: Array<{ content: string }> }
    expect(data.memories).toHaveLength(1)
    const firstMemory = data.memories[0]
    expect(firstMemory).toBeDefined()
    if (firstMemory !== undefined) {
      expect(firstMemory.content).toBe("Test memory")
    }
  })

  test("preserves query string for search endpoint", async () => {
    const url = server.getURL()
    const createResponse = await fetch(`${url}/api/memories`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope: "global", content: "Needle unique search memory", tags: ["query"] }),
    })
    expect(createResponse.status).toBe(201)

    const response = await fetch(`${url}/api/search?q=${encodeURIComponent("Needle unique")}`)
    expect(response.status).toBe(200)
    const data = await response.json() as { memories: Array<{ content: string }> }
    expect(data.memories.some((memory) => memory.content === "Needle unique search memory")).toBe(true)
  })

  test("stops server", async () => {
    await server.stop()
    const url = server.getURL()
    // Should throw or fail after stop
    try {
      await fetch(`${url}/health`, { signal: AbortSignal.timeout(100) })
      expect(false).toBe(true) // Should not reach here
    } catch {
      // Expected to fail
    }
  })
})
