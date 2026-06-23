import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import type { MemoryServer } from "./server"

const DEFAULT_HOST = "127.0.0.1"
const DEFAULT_PORT = 3765
const DEFAULT_HEARTBEAT_MS = 5_000
const STALE_HEARTBEAT_MS = 20_000
const LOCK_TIMEOUT_MS = 250
const LOCK_STALE_MS = 10_000
const RETRY_MS = 10

export type SupervisorResult =
  | Readonly<{ ok: true; url: string; owner: boolean }>
  | Readonly<{ ok: false; error: string }>

export type MemoryWebSupervisor = Readonly<{
  ensureStarted: () => Promise<SupervisorResult>
  stop: () => Promise<void>
}>

export type MemoryWebSupervisorOptions = Readonly<{
  runtimeRoot: string
  server: MemoryServer
  healthCheck?: (url: string) => Promise<boolean>
  heartbeatIntervalMs?: number
}>

export function defaultMemoryWebURL(): string {
  const port = Number.parseInt(process.env["OPENCODE_MEMORY_WEB_PORT"] ?? String(DEFAULT_PORT), 10)
  return `http://${DEFAULT_HOST}:${Number.isFinite(port) ? port : DEFAULT_PORT}`
}

export function createMemoryWebSupervisor(options: MemoryWebSupervisorOptions): MemoryWebSupervisor {
  const runtimeDir = join(options.runtimeRoot, ".runtime", "web")
  const lockPath = join(runtimeDir, "server.lock")
  const heartbeatPath = join(runtimeDir, `${process.pid}.heartbeat.json`)
  const healthCheck = options.healthCheck ?? checkHealth
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_MS
  let heartbeatTimer: Timer | undefined
  let ownsServer = false

  async function writeHeartbeat(url: string): Promise<void> {
    await mkdir(dirname(heartbeatPath), { recursive: true })
    await writeFile(heartbeatPath, JSON.stringify({ pid: process.pid, url, updatedAt: new Date().toISOString() }), "utf8")
  }

  function startMonitor(url: string): void {
    if (heartbeatTimer !== undefined) {
      clearInterval(heartbeatTimer)
    }
    heartbeatTimer = setInterval(() => {
      monitor(url).catch(() => undefined)
    }, heartbeatIntervalMs)
  }

  async function monitor(url: string): Promise<void> {
    if (ownsServer) {
      await writeHeartbeat(url)
      return
    }
    if (!(await healthCheck(url))) {
      await ensureOwned(url)
    }
  }

  async function ensureOwned(url: string): Promise<SupervisorResult> {
    const lock = await tryAcquireLock(lockPath)
    if (lock === undefined) {
      return { ok: false, error: "Memory UI owner lock is busy and health is unavailable" }
    }
    try {
      if (await healthCheck(url)) {
        return { ok: true, url, owner: false }
      }
      const startedURL = await options.server.start()
      ownsServer = true
      await writeHeartbeat(startedURL)
      startMonitor(startedURL)
      return { ok: true, url: startedURL, owner: true }
    } finally {
      await lock.release()
    }
  }

  return {
    ensureStarted: async (): Promise<SupervisorResult> => {
      try {
        const url = defaultMemoryWebURL()
        await cleanStaleHeartbeats(runtimeDir)
        if (await healthCheck(url)) {
          startMonitor(url)
          return { ok: true, url, owner: false }
        }
        return await ensureOwned(url)
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) }
      }
    },
    stop: async (): Promise<void> => {
      if (heartbeatTimer !== undefined) {
        clearInterval(heartbeatTimer)
      }
      heartbeatTimer = undefined
      await rm(heartbeatPath, { force: true })
      if (ownsServer) {
        ownsServer = false
        await options.server.stop()
      }
    },
  }
}

async function checkHealth(url: string): Promise<boolean> {
  try {
    const response = await fetch(`${url}/health`, { signal: AbortSignal.timeout(150) })
    return response.status === 200
  } catch {
    return false
  }
}

async function cleanStaleHeartbeats(runtimeDir: string): Promise<void> {
  try {
    const entries = await readdir(runtimeDir)
    await Promise.all(entries.filter((entry) => entry.endsWith(".heartbeat.json")).map((entry) => removeIfStale(join(runtimeDir, entry))))
  } catch (error) {
    if (!isMissingFileError(error)) {
      throw error
    }
  }
}

async function removeIfStale(path: string): Promise<void> {
  const stats = await stat(path)
  if (Date.now() - stats.mtimeMs > STALE_HEARTBEAT_MS) {
    await rm(path, { force: true })
  }
}

type LockHandle = Readonly<{ release: () => Promise<void> }>

async function tryAcquireLock(lockPath: string): Promise<LockHandle | undefined> {
  await mkdir(dirname(lockPath), { recursive: true })
  const startedAt = Date.now()
  while (Date.now() - startedAt <= LOCK_TIMEOUT_MS) {
    try {
      await mkdir(lockPath)
      return { release: () => rm(lockPath, { recursive: true, force: true }) }
    } catch (error) {
      if (!isFileExistsError(error)) {
        throw error
      }
      await removeStaleLock(lockPath)
      await sleep(RETRY_MS)
    }
  }
  return undefined
}

async function removeStaleLock(lockPath: string): Promise<void> {
  try {
    const stats = await stat(lockPath)
    if (Date.now() - stats.mtimeMs > LOCK_STALE_MS) {
      await rm(lockPath, { recursive: true, force: true })
    }
  } catch (error) {
    if (!isMissingFileError(error)) {
      throw error
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isFileExistsError(value: unknown): value is Error & Readonly<{ code: "EEXIST" }> {
  return value instanceof Error && "code" in value && value.code === "EEXIST"
}

function isMissingFileError(value: unknown): value is Error & Readonly<{ code: "ENOENT" }> {
  return value instanceof Error && "code" in value && value.code === "ENOENT"
}
