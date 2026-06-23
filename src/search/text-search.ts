import type { MemoryRecord, MemoryScope, MemorySearchResult } from "../types"

export type SearchMemoriesInput = Readonly<{
  records: readonly MemoryRecord[]
  query: string
  scope?: MemoryScope
}>

export function tokenizeText(value: string): readonly string[] {
  return value.toLowerCase().match(/[a-z0-9]+/g) ?? []
}

export function searchMemories(input: SearchMemoriesInput): readonly MemorySearchResult[] {
  const queryTokens = new Set(tokenizeText(input.query))
  if (queryTokens.size === 0) {
    return []
  }

  return input.records
    .filter((record) => input.scope === undefined || scopesEqual(record.scope, input.scope))
    .map((record) => ({ record, score: scoreRecord(record, queryTokens) }))
    .filter((result) => result.score > 0)
    .sort((left, right) => right.score - left.score || newestFirst(left.record, right.record))
}

export function scopesEqual(left: MemoryScope, right: MemoryScope): boolean {
  switch (left.kind) {
    case "global":
      return right.kind === "global"
    case "user":
      return right.kind === "user" && left.userId === right.userId
    case "project":
      return right.kind === "project" && left.projectId === right.projectId
    case "session":
      return right.kind === "session" && left.sessionId === right.sessionId
    default:
      return assertNever(left)
  }
}

function scoreRecord(record: MemoryRecord, queryTokens: ReadonlySet<string>): number {
  const contentTokens = new Set(tokenizeText(record.content))
  const tagTokens = new Set(record.tags.flatMap((tag) => tokenizeText(tag)))
  let score = 0

  for (const token of queryTokens) {
    if (contentTokens.has(token)) {
      score += 1
    }
    if (tagTokens.has(token)) {
      score += 2
    }
  }

  return score
}

function newestFirst(left: MemoryRecord, right: MemoryRecord): number {
  return Date.parse(right.createdAt) - Date.parse(left.createdAt)
}

function assertNever(value: never): never {
  throw new Error(`Unexpected memory scope: ${JSON.stringify(value)}`)
}
