import { describe, expect, test, beforeEach, afterEach } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { LocalMemoryStore } from "../../src/store/local-store"
import { createWebIntegration } from "../../src/web/integration"

describe("Plugin Integration", () => {
  let storagePath: string
  let store: LocalMemoryStore
  let integration: ReturnType<typeof createWebIntegration>
  let previousPort: string | undefined

  beforeEach(async () => {
    previousPort = process.env["OPENCODE_MEMORY_WEB_PORT"]
    process.env["OPENCODE_MEMORY_WEB_PORT"] = "0"
    storagePath = await mkdtemp(join(tmpdir(), "opencode-memory-integration-"))
    store = new LocalMemoryStore({ storagePath })
    integration = createWebIntegration(store, storagePath)
  })

  afterEach(async () => {
    await integration.stop()
    await rm(storagePath, { recursive: true, force: true })
    if (previousPort === undefined) {
      delete process.env["OPENCODE_MEMORY_WEB_PORT"]
      return
    }
    process.env["OPENCODE_MEMORY_WEB_PORT"] = previousPort
  })

  describe("config hook", () => {
    test("Given empty OpenCode config When web integration config runs Then no prompt-template command is registered", () => {
      const config: { command?: Record<string, { description?: string; template?: string }> } = { command: {} }
      integration.config(config)

      expect(config.command?.["open-memory"]).toBeUndefined()
      expect(config.command?.["show-memory"]).toBeUndefined()
    })
  })

  describe("tool handler", () => {
    test("handles open-ui mode", async () => {
      const result = await integration.handleTool({ mode: "open-ui" })

      if (!result.ok) {
        console.log("Tool error:", result.error)
      }
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
      }
    })

    test("returns error for invalid mode", async () => {
      const result = await integration.handleTool({ mode: "invalid" })

      expect(result.ok).toBe(false)
    })
  })
})
