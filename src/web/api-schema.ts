import { z } from "zod"
import type { MemoryScope, UpdateMemoryInput } from "../types"

const ScopeKindSchema = z.enum(["global", "user", "project", "session"])

const ListRequestSchema = z.object({
  scope: ScopeKindSchema.optional(),
})

const SearchRequestSchema = z.object({
  q: z.string().min(1),
})

const CreateRequestSchema = z.object({
  scope: ScopeKindSchema.default("project"),
  content: z.string().min(1),
  tags: z.array(z.string()).default([]),
})

const UpdateRequestSchema = z.object({
  content: z.string().min(1),
  tags: z.array(z.string()).default([]),
})

export type ListRequest = z.infer<typeof ListRequestSchema>
export type SearchRequest = z.infer<typeof SearchRequestSchema>
export type CreateRequest = z.infer<typeof CreateRequestSchema>
export type UpdateRequest = z.infer<typeof UpdateRequestSchema>

export function parseListRequest(input: unknown): { scope?: MemoryScope } {
  const parsed = ListRequestSchema.parse(input)
  if (parsed.scope === undefined) {
    return {}
  }
  return { scope: scopeFromKind(parsed.scope) }
}

export function parseSearchRequest(input: unknown): { query: string } {
  const parsed = SearchRequestSchema.parse(input)
  return { query: parsed.q }
}

export function parseCreateRequest(input: unknown): CreateRequest {
  return CreateRequestSchema.parse(input)
}

export function parseUpdateRequest(id: string, input: unknown): UpdateMemoryInput {
  const parsed = UpdateRequestSchema.parse(input)
  return { id, content: parsed.content, tags: parsed.tags }
}

export function parseDeleteRequest(id: string): string {
  if (id.length === 0) {
    throw new Error("Memory ID is required")
  }
  return id
}

function scopeFromKind(kind: z.infer<typeof ScopeKindSchema>): MemoryScope {
  switch (kind) {
    case "global":
      return { kind: "global" }
    case "user":
      return { kind: "user", userId: "default" }
    case "project":
      return { kind: "project", projectId: "default" }
    case "session":
      return { kind: "session", sessionId: "default" }
    default:
      throw new Error(`Invalid scope kind: ${kind}`)
  }
}
