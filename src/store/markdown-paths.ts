import { createHash } from "node:crypto"
import { basename, join, normalize, parse, sep } from "node:path"

import type { MemoryScope } from "../types"

const PATH_SEPARATORS = /[\\/]/

export function memoryFilePath(storagePath: string, scope: MemoryScope): string {
  switch (scope.kind) {
    case "global":
      return join(storagePath, "global.md")
    case "user":
      return join(storagePath, "users", `${scope.userId}.md`)
    case "project":
      return join(storagePath, "projects", projectFileName(scope.projectId))
    case "session":
      return join(storagePath, "sessions", `${sanitizeSegment(scope.sessionId)}.md`)
    default:
      return assertNever(scope)
  }
}

export function allKnownMemoryFiles(storagePath: string): readonly string[] {
  return [
    join(storagePath, "global.md"),
    join(storagePath, "users", "default.md"),
    join(storagePath, "projects", "default.md"),
    join(storagePath, "sessions", "default.md"),
  ]
}

export function projectFileName(projectId: string): string {
  if (!looksLikePath(projectId)) {
    return `${sanitizeSegment(projectId)}.md`
  }
  const folderName = sanitizeSegment(lastPathSegment(projectId))
  const shortHash = createHash("sha256").update(projectId).digest("hex").slice(0, 8)
  return `${folderName}-${shortHash}.md`
}

export function scopeId(scope: MemoryScope): string {
  switch (scope.kind) {
    case "global":
      return "global"
    case "user":
      return scope.userId
    case "project":
      return scope.projectId
    case "session":
      return scope.sessionId
    default:
      return assertNever(scope)
  }
}

function looksLikePath(value: string): boolean {
  return PATH_SEPARATORS.test(value) || parse(value).root.length > 0
}

function lastPathSegment(value: string): string {
  const normalized = normalize(value)
  const parsed = parse(normalized)
  if (parsed.base.length > 0) {
    return parsed.base
  }
  return basename(normalized.replace(new RegExp(`${escapeRegExp(sep)}+$`), ""))
}

function sanitizeSegment(value: string): string {
  const normalized = value.trim().toLowerCase().replaceAll(/[^a-z0-9]+/g, "-").replaceAll(/^-|-$/g, "")
  return normalized.length > 0 ? normalized : "default"
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function assertNever(value: never): never {
  throw new Error(`Unexpected memory scope: ${JSON.stringify(value)}`)
}
