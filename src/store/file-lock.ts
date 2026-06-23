import { mkdir, rm, stat } from "node:fs/promises"
import { dirname } from "node:path"

const DEFAULT_STALE_MS = 30_000
const DEFAULT_TIMEOUT_MS = 5_000
const RETRY_BASE_MS = 5

export type FileLockOptions = Readonly<{
  staleMs?: number
  timeoutMs?: number
}>

export async function withFileLock<T>(filePath: string, run: () => Promise<T>, options: FileLockOptions = {}): Promise<T> {
  const lockPath = `${filePath}.lock`
  await acquireLock(lockPath, options)
  try {
    return await run()
  } finally {
    await rm(lockPath, { recursive: true, force: true })
  }
}

async function acquireLock(lockPath: string, options: FileLockOptions): Promise<void> {
  await mkdir(dirname(lockPath), { recursive: true })
  const staleMs = options.staleMs ?? DEFAULT_STALE_MS
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const startedAt = Date.now()
  let attempt = 0
  while (Date.now() - startedAt <= timeoutMs) {
    try {
      await mkdir(lockPath)
      return
    } catch (error) {
      if (!isFileExistsError(error)) {
        throw error
      }
      await removeStaleLock(lockPath, staleMs)
      await sleep(retryDelay(attempt))
      attempt += 1
    }
  }
  throw new FileLockTimeoutError(lockPath, timeoutMs)
}

async function removeStaleLock(lockPath: string, staleMs: number): Promise<void> {
  try {
    const stats = await stat(lockPath)
    if (Date.now() - stats.mtimeMs > staleMs) {
      await rm(lockPath, { recursive: true, force: true })
    }
  } catch (error) {
    if (!isMissingFileError(error)) {
      throw error
    }
  }
}

function retryDelay(attempt: number): number {
  const boundedAttempt = Math.min(attempt, 5)
  return RETRY_BASE_MS * 2 ** boundedAttempt + Math.floor(Math.random() * RETRY_BASE_MS)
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

class FileLockTimeoutError extends Error {
  override readonly name = "FileLockTimeoutError"

  constructor(readonly lockPath: string, readonly timeoutMs: number) {
    super(`Timed out acquiring file lock ${lockPath} after ${timeoutMs}ms`)
  }
}
