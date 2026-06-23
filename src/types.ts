export type ModelRef = Readonly<{ providerID: string; modelID: string }>

export type ModelResolution =
  | Readonly<{ kind: "resolved"; model: ModelRef; source: "hook" | "opencode-default" | "override" }>
  | Readonly<{ kind: "unavailable"; reason: string }>

export type MemorySection = Readonly<{
  title: string
  items: readonly string[]
}>

export type RenderInput = Readonly<{
  sessionID: string
  contentHash: string
  sections: readonly MemorySection[]
  refresh?: boolean
}>

export type RenderCacheEntry = Readonly<{
  hash: string
  block: string
  renderedAt: number
  generation: number
}>

export type MessageInfo = Readonly<{
  id: string
  sessionID: string
  role: "user"
  time: Readonly<{ created: number }>
  agent: string
  model: ModelRef
}>

export type MessageTextPart = Readonly<{
  id: string
  sessionID: string
  messageID: string
  type: "text"
  text: string
  synthetic?: boolean
  metadata?: Readonly<Record<string, unknown>>
}>

export type MessageTransformEntry = Readonly<{
  info: MessageInfo
  parts: readonly MessageTextPart[]
}>

export type MessagesTransformOutput = Readonly<{
  messages: MessageTransformEntry[]
}>

export type MemoryConfig = Readonly<{
  modelOverride?: ModelRef
}>

export const MEMORY_SCOPE_KINDS = ["global", "user", "project", "session"] as const
export type MemoryScopeKind = (typeof MEMORY_SCOPE_KINDS)[number]

export type GlobalMemoryScope = Readonly<{ kind: "global" }>
export type UserMemoryScope = Readonly<{ kind: "user"; userId: string }>
export type ProjectMemoryScope = Readonly<{ kind: "project"; projectId: string }>
export type SessionMemoryScope = Readonly<{ kind: "session"; sessionId: string }>

export type MemoryScope =
  | GlobalMemoryScope
  | UserMemoryScope
  | ProjectMemoryScope
  | SessionMemoryScope

export type MemoryRecord = Readonly<{
  id: string
  scope: MemoryScope
  content: string
  tags: readonly string[]
  createdAt: string
  updatedAt: string
  source: string
}>

export type AddMemoryInput = Readonly<{
  scope: MemoryScope
  content: string
  tags: readonly string[]
  source: string
}>

export type MemorySearchResult = Readonly<{
  record: MemoryRecord
  score: number
}>

export type DeleteMemoryResult =
  | Readonly<{ kind: "deleted"; record: MemoryRecord }>
  | Readonly<{ kind: "not-found"; id: string }>

export type UpdateMemoryInput = Readonly<{
  id: string
  content: string
  tags: readonly string[]
}>

export type UpdateMemoryResult =
  | Readonly<{ kind: "updated"; record: MemoryRecord }>
  | Readonly<{ kind: "not-found"; id: string }>
