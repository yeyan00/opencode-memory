import { debugLog } from "./debug"
import type { ExtractionAddOperation, ExtractionContext, ExtractionMemoryContext, ExtractionUpdateOperation, MemoryExtractor } from "./extraction/schema"
import { MEMORY_SYSTEM_INSTRUCTIONS, injectMemoryMessage } from "./memory-injection"
import { buildMemorySections, hashMemoryRecords } from "./memory-selection"
import { SerialQueue } from "./queue"
import { RenderCache } from "./render-cache"
import { LocalMemoryStore } from "./store/local-store"
import { resolveOpenCodeMemoryDir } from "./storage-path"
import type { DeleteMemoryResult, MemoryRecord, MemoryScope, MessagesTransformOutput, ModelResolution } from "./types"

export type ManagerScopeInput = MemoryScope | MemoryScope["kind"] | undefined
export type ManagerModelResolver = () => Promise<ModelResolution>

export type MemoryManagerOptions = Readonly<{
  store?: LocalMemoryStore
  renderCache?: RenderCache
  modelResolver: ManagerModelResolver
  extractor?: MemoryExtractor
}>

export type ManagerAddMemoryInput = Readonly<{
  content: string
  scope?: ManagerScopeInput
  tags?: readonly string[]
  source?: string
}>

export type ManagerSearchMemoryInput = Readonly<{
  query: string
  scope?: ManagerScopeInput
  limit?: number
}>

export type ManagerListMemoryInput = Readonly<{
  scope?: ManagerScopeInput
  limit?: number
}>

export type ChatMessageInput = Readonly<{
  sessionID: string
  prompt: string
}>

export type SystemTransformInput = Readonly<{
  sessionID: string
  refresh?: boolean
}>

export type SystemTransformOutput = Readonly<{
  system: string
}>

export type MessagesTransformInput = Readonly<{
  messages: MessagesTransformOutput["messages"]
  refresh?: boolean
}>

export class MemoryManager {
  readonly #store: LocalMemoryStore
  readonly #cache: RenderCache
  readonly #queue = new SerialQueue()
  readonly #modelResolver: ManagerModelResolver
  readonly #extractor: MemoryExtractor | undefined
  readonly #latestPrompts = new Map<string, string>()
  readonly #latestResponses = new Map<string, string>()
  readonly #lastExtractedPrompts = new Map<string, string>()

  constructor(options: MemoryManagerOptions) {
    this.#store = options.store ?? new LocalMemoryStore({ storagePath: resolveOpenCodeMemoryDir() })
    this.#cache = options.renderCache ?? new RenderCache()
    this.#modelResolver = options.modelResolver
    this.#extractor = options.extractor
  }

  async addMemory(input: ManagerAddMemoryInput): Promise<MemoryRecord> {
    return this.#store.add({
      scope: normalizeScope(input.scope),
      content: input.content,
      tags: input.tags ?? [],
      source: input.source ?? "manual",
    })
  }

  async searchMemory(input: ManagerSearchMemoryInput): Promise<readonly MemoryRecord[]> {
    const scope = normalizeOptionalScope(input.scope)
    const results = await this.#store.search(scope === undefined ? { query: input.query } : { query: input.query, scope })
    return results.slice(0, input.limit ?? 10).map((result) => result.record)
  }

  async listMemories(input: ManagerListMemoryInput = {}): Promise<readonly MemoryRecord[]> {
    const scope = normalizeOptionalScope(input.scope)
    const records = await this.#store.list(scope === undefined ? {} : { scope })
    return records.slice(0, input.limit ?? records.length)
  }

  async deleteMemory(input: Readonly<{ id: string }>): Promise<DeleteMemoryResult> {
    return this.#store.delete(input.id)
  }

  async onChatMessage<Output>(input: ChatMessageInput, output: Output): Promise<Output> {
    debugLog("chat message captured", { sessionID: input.sessionID, promptLength: input.prompt.length })
    this.#latestPrompts.set(input.sessionID, input.prompt)
    this.#latestResponses.set(input.sessionID, extractAssistantText(output))
    return output
  }

  async onSystemTransform(_input: SystemTransformInput, output: SystemTransformOutput): Promise<SystemTransformOutput> {
    return { system: `${output.system}\n\n${MEMORY_SYSTEM_INSTRUCTIONS}` }
  }

  async onMessagesTransform(input: MessagesTransformInput): Promise<void> {
    const sessionID = input.messages.at(-1)?.info.sessionID ?? "default"
    const records = await this.#store.list({})
    const latestPrompt = this.#latestPrompts.get(sessionID) ?? ""
    const sections = buildMemorySections(records, sessionID, latestPrompt)
    const contentHash = hashMemoryRecords(records)
    const renderInput = input.refresh === undefined
      ? { sessionID, contentHash, sections }
      : { sessionID, contentHash, sections, refresh: input.refresh }
    injectMemoryMessage(input.messages, sessionID, sections, this.#cache.render(renderInput))
  }

  async onSessionIdle(sessionID: string): Promise<void> {
    await this.extractLatestForSession(sessionID)
  }

  async onAssistantTextComplete(sessionID: string, text: string): Promise<void> {
    debugLog("assistant text complete", { sessionID, textLength: text.length })
    this.#latestResponses.set(sessionID, text)
    await this.extractLatestForSession(sessionID)
  }

  async extractLatestForSession(sessionID: string): Promise<void> {
    await this.#queue.enqueue(async () => {
      const prompt = this.#latestPrompts.get(sessionID)
      debugLog("extraction queued", {
        sessionID,
        hasPrompt: prompt !== undefined,
        hasExtractor: this.#extractor !== undefined,
        duplicatePrompt: prompt !== undefined && this.#lastExtractedPrompts.get(sessionID) === prompt,
      })
      if (prompt === undefined || this.#extractor === undefined || this.#lastExtractedPrompts.get(sessionID) === prompt) {
        return
      }
      const records = await this.#store.list({})
      const previousMemories = selectExtractionMemoryContext(records, sessionID, prompt)
      debugLog("extraction start", { sessionID, previousMemoryCount: previousMemories.length, totalMemoryCount: records.length, promptLength: prompt.length })
      await this.#extractAndStore({
        sessionID,
        previousMemories,
        request: prompt,
        assistantResponse: this.#latestResponses.get(sessionID) ?? "",
        toolsUsed: [],
      })
      this.#lastExtractedPrompts.set(sessionID, prompt)
      debugLog("extraction finished", { sessionID })
    })
  }

  async #extractAndStore(context: ExtractionContext): Promise<void> {
    try {
      const result = await this.#extractor?.extract(context)
      debugLog("extractor returned", { kind: result?.kind })
      if (result?.kind !== "captured") return
      debugLog("store extraction operations", { operationCount: result.operations.length })
      await storeExtractionOperations(this.#store, context.sessionID, result.operations)
    } catch (error: unknown) {
      if (!(error instanceof Error)) throw error
      debugLog("extraction failed open", { message: error.message })
    }
  }

  async drain(timeoutMs: number): Promise<readonly unknown[]> {
    return this.#queue.drain(timeoutMs)
  }

  getLatestPrompt(sessionID: string): string | undefined {
    return this.#latestPrompts.get(sessionID)
  }
}

function normalizeOptionalScope(scope: ManagerScopeInput): MemoryScope | undefined {
  return scope === undefined ? undefined : normalizeScope(scope)
}

function normalizeScope(scope: ManagerScopeInput): MemoryScope {
  if (scope === undefined) {
    return { kind: "project", projectId: "default" }
  }
  if (typeof scope !== "string") {
    return scope
  }

  switch (scope) {
    case "global":
      return { kind: "global" }
    case "user":
      return { kind: "user", userId: "default" }
    case "project":
      return { kind: "project", projectId: "default" }
    case "session":
      return { kind: "session", sessionId: "default" }
    default:
      return assertNever(scope)
  }
}

async function storeExtractionOperations(store: LocalMemoryStore, sessionID: string, operations: readonly unknown[]): Promise<void> {
  const seen = new Set((await store.list({})).map((record) => normalizeContent(record.content)))
  for (const operation of operations) {
    if (isAddOperation(operation)) {
      await storeUniqueAdd(store, seen, sessionID, operation)
      continue
    }
    if (isUpdateOperation(operation)) {
      await storeUpdate(store, seen, operation)
    }
  }
}

async function storeUniqueAdd(store: LocalMemoryStore, seen: Set<string>, sessionID: string, operation: ExtractionAddOperation): Promise<void> {
  const content = operation.content.trim()
  const key = normalizeContent(content)
  if (content.length === 0) {
    debugLog("memory add skipped", { reason: "empty", scope: operation.scope })
    return
  }
  if (seen.has(key)) {
    debugLog("memory add skipped", { reason: "duplicate", scope: operation.scope, content })
    return
  }
  if (operation.confidence < 0.7) {
    debugLog("memory add skipped", { reason: "low-confidence", confidence: operation.confidence, scope: operation.scope, content })
    return
  }
  const duplicate = findNearDuplicate(await store.list({}), operation.scope, content)
  if (duplicate !== undefined) {
    debugLog("memory add skipped", { reason: duplicate.reason, existingId: duplicate.record.id, scope: operation.scope, content })
    return
  }
  if (isDefaultSessionScope(operation.scope) && (await hasAnySessionMemory(store, sessionID))) {
    debugLog("memory add skipped", { reason: "default-session-already-has-memory", scope: operation.scope, content })
    return
  }
  seen.add(key)
  const record = await store.add({ scope: resolveSessionScope(operation.scope, sessionID), content, tags: operation.tags, source: "auto-extraction" })
  debugLog("memory added", { id: record.id, scope: operation.scope, content })
}

async function storeUpdate(store: LocalMemoryStore, seen: Set<string>, operation: ExtractionUpdateOperation): Promise<void> {
  const content = operation.content.trim()
  if (content.length === 0) {
    debugLog("memory update skipped", { reason: "empty", id: operation.id })
    return
  }
  if (operation.confidence < 0.7) {
    debugLog("memory update skipped", { reason: "low-confidence", confidence: operation.confidence, id: operation.id, content })
    return
  }
  const result = await store.update({ id: operation.id, content, tags: operation.tags })
  if (result.kind === "not-found") {
    debugLog("memory update skipped", { reason: "not-found", id: operation.id, content })
    return
  }
  seen.add(normalizeContent(content))
  debugLog("memory updated", { id: result.record.id, content })
}

function isAddOperation(operation: unknown): operation is ExtractionAddOperation {
  return typeof operation === "object" && operation !== null && "type" in operation && operation.type === "add"
}

function isUpdateOperation(operation: unknown): operation is ExtractionUpdateOperation {
  return typeof operation === "object" && operation !== null && "type" in operation && operation.type === "update"
}

function selectExtractionMemoryContext(records: readonly MemoryRecord[], sessionID: string, prompt: string): readonly ExtractionMemoryContext[] {
  const tokens = new Set(tokenizeForSimilarity(prompt))
  const candidates = records
    .filter((record) => shouldIncludeExtractionMemory(record, sessionID, tokens))
    .sort((left, right) => extractionPriority(left, right, tokens))
  return candidates.slice(0, 80).map((record) => ({
    id: record.id,
    scope: record.scope,
    content: record.content,
    tags: record.tags,
    source: record.source,
  }))
}

function shouldIncludeExtractionMemory(record: MemoryRecord, sessionID: string, promptTokens: ReadonlySet<string>): boolean {
  if (record.scope.kind === "global" || record.scope.kind === "user") return true
  if (record.scope.kind === "session" && (record.scope.sessionId === sessionID || record.scope.sessionId === "default")) return true
  if (promptTokens.size === 0) return true
  return tokenOverlapRatio(record.content, promptTokens) > 0 || record.tags.some((tag) => tokenOverlapRatio(tag, promptTokens) > 0)
}

function extractionPriority(left: MemoryRecord, right: MemoryRecord, promptTokens: ReadonlySet<string>): number {
  return extractionScore(right, promptTokens) - extractionScore(left, promptTokens) || Date.parse(right.updatedAt) - Date.parse(left.updatedAt)
}

function extractionScore(record: MemoryRecord, promptTokens: ReadonlySet<string>): number {
  let score = 0
  if (record.scope.kind === "global") score += 8
  if (record.scope.kind === "user") score += 7
  if (record.scope.kind === "session") score += 6
  score += Math.round(tokenOverlapRatio(record.content, promptTokens) * 20)
  score += record.tags.some((tag) => tokenOverlapRatio(tag, promptTokens) > 0) ? 4 : 0
  return score
}

function resolveSessionScope(scope: MemoryScope, sessionID: string): MemoryScope {
  return isDefaultSessionScope(scope) ? { kind: "session", sessionId: sessionID } : scope
}

function isDefaultSessionScope(scope: MemoryScope): boolean {
  return scope.kind === "session" && scope.sessionId === "default"
}

async function hasAnySessionMemory(store: LocalMemoryStore, sessionID: string): Promise<boolean> {
  return (await store.list({})).some((record) => record.scope.kind === "session" && (record.scope.sessionId === sessionID || record.scope.sessionId === "default"))
}

function findNearDuplicate(records: readonly MemoryRecord[], scope: MemoryScope, content: string): Readonly<{ record: MemoryRecord; reason: string }> | undefined {
  const normalized = normalizeContent(content)
  const sameScopeRecords = records.filter((record) => scopesEqual(record.scope, scope))
  const exact = sameScopeRecords.find((record) => normalizeContent(record.content) === normalized)
  if (exact !== undefined) return { record: exact, reason: "duplicate" }

  const contentTokens = new Set(tokenizeForSimilarity(content))
  if (contentTokens.size < 4) return undefined

  for (const record of sameScopeRecords) {
    const recordTokens = new Set(tokenizeForSimilarity(record.content))
    if (recordTokens.size < 4) continue
    if (containsMostTokens(contentTokens, recordTokens) || containsMostTokens(recordTokens, contentTokens)) {
      return { record, reason: "near-duplicate-containment" }
    }
    const overlap = jaccardSimilarity(contentTokens, recordTokens)
    if (overlap >= 0.82) return { record, reason: "near-duplicate-overlap" }
  }
  return undefined
}

function normalizeContent(content: string): string {
  return content.trim().toLowerCase().replaceAll(/\s+/g, " ")
}

function tokenizeForSimilarity(value: string): readonly string[] {
  return value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
}

function tokenOverlapRatio(value: string, tokens: ReadonlySet<string>): number {
  const valueTokens = new Set(tokenizeForSimilarity(value))
  if (valueTokens.size === 0 || tokens.size === 0) return 0
  let overlap = 0
  for (const token of valueTokens) {
    if (tokens.has(token)) overlap += 1
  }
  return overlap / valueTokens.size
}

function containsMostTokens(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size === 0 || right.size === 0) return false
  let overlap = 0
  for (const token of left) {
    if (right.has(token)) overlap += 1
  }
  return overlap / Math.min(left.size, right.size) >= 0.9
}

function jaccardSimilarity(left: ReadonlySet<string>, right: ReadonlySet<string>): number {
  let intersection = 0
  for (const token of left) {
    if (right.has(token)) intersection += 1
  }
  const union = new Set([...left, ...right]).size
  return union === 0 ? 0 : intersection / union
}

function scopesEqual(left: MemoryScope, right: MemoryScope): boolean {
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

function extractAssistantText(output: unknown): string {
  if (typeof output === "string") {
    return output
  }
  if (typeof output === "object" && output !== null && "message" in output && typeof output.message === "string") {
    return output.message
  }
  if (typeof output === "object" && output !== null && "text" in output && typeof output.text === "string") {
    return output.text
  }
  return ""
}

function assertNever(value: never): never {
  throw new Error(`Unexpected scope: ${value}`)
}

export { renderMemoryBlock as formatMemoryBlock } from "./memory-injection"
