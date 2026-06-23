import { tokenizeText } from "./search/text-search"
import type { MemoryRecord, MemorySection } from "./types"

export function buildMemorySections(records: readonly MemoryRecord[], sessionID: string, query: string): readonly MemorySection[] {
  const relevant = relevantMemoryRecords(records, sessionID, query)
  return [
    section("Global Memory", relevant.filter((record) => record.scope.kind === "global")),
    section("User Memory", relevant.filter((record) => record.scope.kind === "user")),
    section("Project Memory", relevant.filter((record) => record.scope.kind === "project")),
    section("Session Memory", relevant.filter((record) => record.scope.kind === "session")),
  ].filter((memorySection) => memorySection.items.length > 0)
}

export function hashMemoryRecords(records: readonly MemoryRecord[]): string {
  return JSON.stringify(records.map((record) => [record.id, record.updatedAt, record.content]))
}

function relevantMemoryRecords(records: readonly MemoryRecord[], sessionID: string, query: string): readonly MemoryRecord[] {
  const tokens = new Set(tokenizeText(query))
  return records.filter((record) => {
    if (record.scope.kind === "global" || record.scope.kind === "user") return true
    if (record.scope.kind === "session" && record.scope.sessionId !== sessionID) return false
    return tokens.size === 0 || hasOverlap(record, tokens)
  })
}

function section(title: string, records: readonly MemoryRecord[]): MemorySection {
  return { title, items: records.map((record) => record.content) }
}

function hasOverlap(record: MemoryRecord, queryTokens: ReadonlySet<string>): boolean {
  const memoryTokens = new Set([...tokenizeText(record.content), ...record.tags.flatMap((tag) => tokenizeText(tag))])
  for (const token of queryTokens) {
    if (memoryTokens.has(token)) return true
  }
  return false
}
