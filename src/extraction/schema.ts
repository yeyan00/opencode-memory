import { z } from "zod"

import type { MemoryRecord } from "../types"

const ScopedObjectSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("global") }),
  z.object({ kind: z.literal("user"), userId: z.string().min(1) }),
  z.object({ kind: z.literal("project"), projectId: z.string().min(1) }),
  z.object({ kind: z.literal("session"), sessionId: z.string().min(1) }),
])

const ScopeSchema = z.preprocess(normalizeScopeInput, ScopedObjectSchema)

const AddOperationSchema = z.object({
  type: z.literal("add"),
  scope: ScopeSchema,
  content: z.string().min(1),
  tags: z.array(z.string().min(1)).default([]),
  confidence: z.number().min(0).max(1),
})

const UpdateOperationSchema = z.object({
  type: z.literal("update"),
  id: z.string().min(1),
  content: z.string().min(1),
  tags: z.array(z.string().min(1)).default([]),
  confidence: z.number().min(0).max(1),
})

const NoopOperationSchema = z.object({
  type: z.literal("noop"),
  reason: z.string().min(1),
})

const OperationSchema = z.discriminatedUnion("type", [AddOperationSchema, UpdateOperationSchema, NoopOperationSchema])

export const ExtractionPayloadSchema = z.preprocess(normalizePayloadInput, z.object({
  operations: z.array(OperationSchema),
}))

export type ExtractionOperation = z.infer<typeof ExtractionPayloadSchema>["operations"][number]
export type ExtractionAddOperation = Extract<ExtractionOperation, { readonly type: "add" }>
export type ExtractionUpdateOperation = Extract<ExtractionOperation, { readonly type: "update" }>
export type ExtractionResult =
  | Readonly<{ kind: "captured"; operations: readonly ExtractionOperation[] }>
  | Readonly<{ kind: "no-operations" }>

export type ExtractionMemoryContext = Pick<MemoryRecord, "id" | "scope" | "content" | "tags" | "source">

export type ExtractionContext = Readonly<{
  sessionID: string
  previousMemories: readonly ExtractionMemoryContext[]
  request: string
  assistantResponse: string
  toolsUsed: readonly string[]
}>

export interface MemoryExtractor {
  extract(context: ExtractionContext): Promise<ExtractionResult>
}

export function parseExtractionText(value: string): ExtractionResult {
  try {
    return parseExtractionUnknown(JSON.parse(extractJson(value)))
  } catch (error: unknown) {
    if (error instanceof Error) {
      return { kind: "no-operations" }
    }
    throw error
  }
}

export function parseExtractionUnknown(value: unknown): ExtractionResult {
  const parsed = ExtractionPayloadSchema.safeParse(value)
  if (!parsed.success) {
    return { kind: "no-operations" }
  }
  const operations = parsed.data.operations.map(normalizeOperation)
  return operations.length === 0 ? { kind: "no-operations" } : { kind: "captured", operations }
}

function normalizePayloadInput(value: unknown): unknown {
  if (isRecord(value) && Array.isArray(value["operations"])) {
    return value
  }
  if (isRecord(value) && typeof value["type"] === "string") {
    return { operations: [value] }
  }
  return value
}

function normalizeScopeInput(value: unknown): unknown {
  switch (value) {
    case "global":
      return { kind: "global" }
    case "user":
      return { kind: "user", userId: "default" }
    case "project":
      return { kind: "project", projectId: "default" }
    case "session":
      return { kind: "session", sessionId: "default" }
    default:
      return value
  }
}

function normalizeOperation(operation: ExtractionOperation): ExtractionOperation {
  switch (operation.type) {
    case "add":
    case "update":
      return { ...operation, tags: [...new Set(operation.tags)].sort() }
    case "noop":
      return operation
    default:
      return assertNever(operation)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function extractJson(value: string): string {
  const fenced = value.match(/```(?:json)?\s*([\s\S]*?)```/i)
  return fenced?.[1]?.trim() ?? value.trim()
}

function assertNever(value: never): never {
  throw new Error(`Unexpected extraction operation: ${JSON.stringify(value)}`)
}
