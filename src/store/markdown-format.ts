import type { MemoryRecord, MemoryScope, MemoryScopeKind } from "../types"
import { scopeId } from "./markdown-paths"

const MEMORY_BLOCK_START = "<!-- memory"
const MEMORY_BLOCK_END = "-->"

export function formatMarkdownMemories(scope: MemoryScope, records: readonly MemoryRecord[]): string {
  const header = [
    `# ${scopeTitle(scope.kind)}`,
    "<!-- opencode-memory-format: v1 -->",
    `<!-- scope: ${scope.kind} -->`,
    `<!-- scope-id: ${scopeId(scope)} -->`,
    "",
  ]
  const blocks = records.map(formatMemoryBlock)
  return `${[...header, ...blocks].join("\n").trimEnd()}\n`
}

export function parseMarkdownMemories(markdown: string, scope: MemoryScope): readonly MemoryRecord[] {
  const lines = markdown.split(/\r?\n/)
  const records: MemoryRecord[] = []
  let index = 0
  while (index < lines.length) {
    if (lines[index] !== MEMORY_BLOCK_START) {
      index += 1
      continue
    }
    const metadataStart = index + 1
    const metadataEnd = lines.indexOf(MEMORY_BLOCK_END, metadataStart)
    if (metadataEnd === -1) {
      break
    }
    const nextBlock = findNextBlock(lines, metadataEnd + 1)
    const metadata = parseMetadata(lines.slice(metadataStart, metadataEnd))
    const content = lines.slice(metadataEnd + 1, nextBlock).join("\n").trim()
    records.push({
      id: metadata.id,
      scope,
      content,
      tags: metadata.tags,
      source: metadata.source,
      createdAt: metadata.createdAt,
      updatedAt: metadata.updatedAt,
    })
    index = nextBlock
  }
  return records
}

type MemoryMetadata = Readonly<{
  id: string
  tags: readonly string[]
  source: string
  createdAt: string
  updatedAt: string
}>

function formatMemoryBlock(record: MemoryRecord): string {
  return [
    MEMORY_BLOCK_START,
    `id: ${record.id}`,
    `tags: ${record.tags.join(", ")}`,
    `source: ${record.source}`,
    `createdAt: ${record.createdAt}`,
    `updatedAt: ${record.updatedAt}`,
    MEMORY_BLOCK_END,
    record.content.trim(),
    "",
  ].join("\n")
}

function parseMetadata(lines: readonly string[]): MemoryMetadata {
  const metadata = new Map(lines.map(parseMetadataLine))
  const tagsValue = metadata.get("tags") ?? ""
  return {
    id: requiredMetadata(metadata, "id"),
    tags: tagsValue.length === 0 ? [] : tagsValue.split(",").map((tag) => tag.trim()).filter((tag) => tag.length > 0),
    source: requiredMetadata(metadata, "source"),
    createdAt: requiredMetadata(metadata, "createdAt"),
    updatedAt: requiredMetadata(metadata, "updatedAt"),
  }
}

function parseMetadataLine(line: string): readonly [string, string] {
  const separator = line.indexOf(":")
  if (separator === -1) {
    return [line, ""]
  }
  return [line.slice(0, separator), line.slice(separator + 1).trim()]
}

function requiredMetadata(metadata: ReadonlyMap<string, string>, key: string): string {
  const value = metadata.get(key)
  if (value === undefined || value.length === 0) {
    throw new MarkdownMemoryFormatError(key)
  }
  return value
}

function findNextBlock(lines: readonly string[], start: number): number {
  const index = lines.indexOf(MEMORY_BLOCK_START, start)
  return index === -1 ? lines.length : index
}

function scopeTitle(kind: MemoryScopeKind): string {
  switch (kind) {
    case "global":
      return "Global Memory"
    case "user":
      return "User Memory"
    case "project":
      return "Project Memory"
    case "session":
      return "Session Memory"
    default:
      return assertNever(kind)
  }
}

class MarkdownMemoryFormatError extends Error {
  override readonly name = "MarkdownMemoryFormatError"

  constructor(readonly field: string) {
    super(`Markdown memory block missing ${field}`)
  }
}

function assertNever(value: never): never {
  throw new Error(`Unexpected memory scope kind: ${value}`)
}
