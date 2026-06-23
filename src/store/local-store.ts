import { readFile, readdir } from "node:fs/promises"
import { join } from "node:path"

import { scopesEqual, searchMemories } from "../search/text-search"
import type {
  AddMemoryInput,
  DeleteMemoryResult,
  MemoryRecord,
  MemoryScope,
  MemorySearchResult,
  UpdateMemoryInput,
  UpdateMemoryResult,
} from "../types"
import { atomicWriteFile } from "./atomic-write"
import { withFileLock } from "./file-lock"
import { formatMarkdownMemories, parseMarkdownMemories } from "./markdown-format"
import { allKnownMemoryFiles, memoryFilePath } from "./markdown-paths"

export type LocalMemoryStoreOptions = Readonly<{
  storagePath: string
}>

export type ListMemoriesInput = Readonly<{
  scope?: MemoryScope
}>

export type SearchStoreInput = Readonly<{
  query: string
  scope?: MemoryScope
}>

type ScopedFile = Readonly<{
  scope: MemoryScope
  filePath: string
}>

export class LocalMemoryStore {
  readonly #storagePath: string

  constructor(options: LocalMemoryStoreOptions) {
    this.#storagePath = options.storagePath
  }

  async add(input: AddMemoryInput): Promise<MemoryRecord> {
    const scopedFile = this.#scopedFile(input.scope)
    return withFileLock(scopedFile.filePath, async () => {
      const records = await readScopeRecords(scopedFile)
      const now = new Date().toISOString()
      const record: MemoryRecord = {
        id: createMemoryId(),
        scope: input.scope,
        content: input.content,
        tags: [...input.tags].sort(),
        createdAt: now,
        updatedAt: now,
        source: input.source,
      }
      await writeScopeRecords(scopedFile, [record, ...records])
      return record
    })
  }

  async list(input: ListMemoriesInput = {}): Promise<readonly MemoryRecord[]> {
    const records = input.scope === undefined
      ? await this.#readAllRecords()
      : await readScopeRecords(this.#scopedFile(input.scope))
    return newestFirst(records)
  }

  async search(input: SearchStoreInput): Promise<readonly MemorySearchResult[]> {
    const records = await this.list(input.scope === undefined ? {} : { scope: input.scope })
    if (input.scope === undefined) {
      return searchMemories({ records, query: input.query })
    }
    return searchMemories({ records, query: input.query, scope: input.scope })
  }

  async delete(id: string): Promise<DeleteMemoryResult> {
    const found = await this.#findRecord(id)
    if (found === undefined) {
      return { kind: "not-found", id }
    }
    return withFileLock(found.file.filePath, async () => {
      const records = await readScopeRecords(found.file)
      const current = records.find((record) => record.id === id)
      if (current === undefined) {
        return { kind: "not-found", id }
      }
      await writeScopeRecords(found.file, records.filter((record) => record.id !== id))
      return { kind: "deleted", record: current }
    })
  }

  async update(input: UpdateMemoryInput): Promise<UpdateMemoryResult> {
    const found = await this.#findRecord(input.id)
    if (found === undefined) {
      return { kind: "not-found", id: input.id }
    }
    return withFileLock(found.file.filePath, async () => {
      const records = await readScopeRecords(found.file)
      const index = records.findIndex((record) => record.id === input.id)
      if (index === -1) {
        return { kind: "not-found", id: input.id }
      }
      const existing = records[index]
      if (existing === undefined) {
        return { kind: "not-found", id: input.id }
      }
      const updated: MemoryRecord = {
        ...existing,
        content: input.content,
        tags: [...input.tags].sort(),
        updatedAt: new Date().toISOString(),
      }
      const nextRecords = records.map((record) => (record.id === input.id ? updated : record))
      await writeScopeRecords(found.file, nextRecords)
      return { kind: "updated", record: updated }
    })
  }

  #scopedFile(scope: MemoryScope): ScopedFile {
    return { scope, filePath: memoryFilePath(this.#storagePath, scope) }
  }

  async #readAllRecords(): Promise<readonly MemoryRecord[]> {
    const files = await this.#discoverFiles()
    const recordGroups = await Promise.all(files.map(readScopeRecords))
    return recordGroups.flat()
  }

  async #findRecord(id: string): Promise<Readonly<{ file: ScopedFile; record: MemoryRecord }> | undefined> {
    for (const file of await this.#discoverFiles()) {
      const record = (await readScopeRecords(file)).find((candidate) => candidate.id === id)
      if (record !== undefined) {
        return { file, record }
      }
    }
    return undefined
  }

  async #discoverFiles(): Promise<readonly ScopedFile[]> {
    const knownFiles = allKnownMemoryFiles(this.#storagePath).map((filePath) => scopeFromFile(this.#storagePath, filePath))
    const discovered = await Promise.all([
      discoverDirectory(this.#storagePath, "users", "user"),
      discoverDirectory(this.#storagePath, "projects", "project"),
      discoverDirectory(this.#storagePath, "sessions", "session"),
    ])
    return uniqueFiles([...knownFiles, ...discovered.flat()])
  }
}

async function readScopeRecords(file: ScopedFile): Promise<readonly MemoryRecord[]> {
  try {
    return parseMarkdownMemories(await readFile(file.filePath, "utf8"), file.scope)
  } catch (error) {
    if (isMissingFileError(error)) {
      return []
    }
    throw error
  }
}

async function writeScopeRecords(file: ScopedFile, records: readonly MemoryRecord[]): Promise<void> {
  await atomicWriteFile(file.filePath, formatMarkdownMemories(file.scope, records))
}

async function discoverDirectory(storagePath: string, directory: string, kind: "user" | "project" | "session"): Promise<readonly ScopedFile[]> {
  try {
    const entries = await readdir(join(storagePath, directory))
    return entries.filter((entry) => entry.endsWith(".md")).map((entry) => scopeFromFile(storagePath, join(storagePath, directory, entry)))
  } catch (error) {
    if (isMissingFileError(error)) {
      return []
    }
    throw error
  }
}

function scopeFromFile(storagePath: string, filePath: string): ScopedFile {
  const relative = filePath.slice(storagePath.length + 1).replaceAll("\\", "/")
  if (relative === "global.md") {
    return { filePath, scope: { kind: "global" } }
  }
  const [directory, fileName] = relative.split("/")
  const id = fileName?.replace(/\.md$/, "") ?? "default"
  switch (directory) {
    case "users":
      return { filePath, scope: { kind: "user", userId: id } }
    case "projects":
      return { filePath, scope: { kind: "project", projectId: id } }
    case "sessions":
      return { filePath, scope: { kind: "session", sessionId: id } }
    default:
      return { filePath, scope: { kind: "global" } }
  }
}

function uniqueFiles(files: readonly ScopedFile[]): readonly ScopedFile[] {
  const seen = new Set<string>()
  return files.filter((file) => {
    if (seen.has(file.filePath)) {
      return false
    }
    seen.add(file.filePath)
    return true
  })
}

function newestFirst(records: readonly MemoryRecord[]): readonly MemoryRecord[] {
  return [...records].sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
}

function isMissingFileError(value: unknown): value is Error & Readonly<{ code: "ENOENT" }> {
  return value instanceof Error && "code" in value && value.code === "ENOENT"
}

function createMemoryId(): string {
  return `mem_${Date.now()}_${crypto.randomUUID().replaceAll("-", "").slice(0, 8)}`
}
