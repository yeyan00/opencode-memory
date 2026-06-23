import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"

import type { MemoryServer } from "../../src/web/server"
import { createMemoryWebSupervisor } from "../../src/web/supervisor"

type StartCall = Readonly<{ readonly count: number }>

const startedURL = "http://127.0.0.1:3765"

describe("MemoryWebSupervisor", () => {
  let runtimeRoot: string
  let previousPort: string | undefined

  beforeEach(async () => {
    previousPort = process.env["OPENCODE_MEMORY_WEB_PORT"]
    delete process.env["OPENCODE_MEMORY_WEB_PORT"]
    runtimeRoot = await mkdtemp(join(tmpdir(), "opencode-memory-supervisor-"))
  })

  afterEach(async () => {
    await rm(runtimeRoot, { recursive: true, force: true })
    if (previousPort === undefined) {
      delete process.env["OPENCODE_MEMORY_WEB_PORT"]
      return
    }
    process.env["OPENCODE_MEMORY_WEB_PORT"] = previousPort
  })

  test("Given healthy local UI When ensuring supervisor Then existing server is reused without starting", async () => {
    const starts: StartCall[] = []
    const supervisor = createMemoryWebSupervisor({
      runtimeRoot,
      server: createFakeServer(starts),
      healthCheck: () => Promise.resolve(true),
      heartbeatIntervalMs: 60_000,
    })

    const result = await supervisor.ensureStarted()
    await supervisor.stop()

    expect(result).toEqual({ ok: true, url: startedURL, owner: false })
    expect(starts).toHaveLength(0)
  })

  test("Given unhealthy local UI When ensuring supervisor Then lock owner starts server and heartbeats", async () => {
    const starts: StartCall[] = []
    const supervisor = createMemoryWebSupervisor({
      runtimeRoot,
      server: createFakeServer(starts),
      healthCheck: () => Promise.resolve(false),
      heartbeatIntervalMs: 60_000,
    })

    const result = await supervisor.ensureStarted()
    await supervisor.stop()

    expect(result).toEqual({ ok: true, url: startedURL, owner: true })
    expect(starts).toHaveLength(1)
  })

  test("Given reused UI later becomes unhealthy When monitor runs Then supervisor retries ownership", async () => {
    const starts: StartCall[] = []
    let healthy = true
    const supervisor = createMemoryWebSupervisor({
      runtimeRoot,
      server: createFakeServer(starts),
      healthCheck: () => Promise.resolve(healthy),
      heartbeatIntervalMs: 5,
    })

    const result = await supervisor.ensureStarted()
    healthy = false
    await waitForStart(starts)
    await supervisor.stop()

    expect(result).toEqual({ ok: true, url: startedURL, owner: false })
    expect(starts).toHaveLength(1)
  })

  test("Given startup throws When ensuring supervisor Then it fails open", async () => {
    const supervisor = createMemoryWebSupervisor({
      runtimeRoot,
      server: createThrowingServer(),
      healthCheck: () => Promise.resolve(false),
      heartbeatIntervalMs: 60_000,
    })

    const result = await supervisor.ensureStarted()
    await supervisor.stop()

    expect(result.ok).toBe(false)
  })
})

async function waitForStart(starts: readonly StartCall[]): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (starts.length > 0) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

function createFakeServer(starts: StartCall[]): MemoryServer {
  return {
    start: () => {
      starts.push({ count: starts.length + 1 })
      return Promise.resolve(startedURL)
    },
    stop: () => Promise.resolve(),
    getURL: () => startedURL,
  }
}

function createThrowingServer(): MemoryServer {
  return {
    start: () => Promise.reject(new Error("port unavailable")),
    stop: () => Promise.resolve(),
    getURL: () => "",
  }
}
