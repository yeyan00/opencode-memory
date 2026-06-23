import { debugLog } from "./debug"
import type { ExtractionAddOperation, ExtractionContext, MemoryExtractor } from "./extraction/schema"
import { formatMemoryBlock } from "./format"
import { SerialQueue } from "./queue"
import { RenderCache } from "./render-cache"
import { tokenizeText } from "./search/text-search"
import { LocalMemoryStore } from "./store/local-store"
import { resolveOpenCodeMemoryDir } from "./storage-path"
import type { DeleteMemoryResult, MemoryRecord, MemoryScope, MemorySection, ModelResolution } from "./types"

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

  async onSystemTransform(input: SystemTransformInput, output: SystemTransformOutput): Promise<SystemTransformOutput> {
    const records = await this.#store.list({})
    const latestPrompt = this.#latestPrompts.get(input.sessionID) ?? ""
    const sections = buildSections(records, input.sessionID, latestPrompt)
    const contentHash = hashMemories(records)
    const renderInput = input.refresh === undefined
      ? { sessionID: input.sessionID, contentHash, sections }
      : { sessionID: input.sessionID, contentHash, sections, refresh: input.refresh }
    const block = this.#cache.render(renderInput)
    return { system: `${output.system}\n\n${block}` }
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
      const previousMemories = (await this.#store.list({})).map((record) => record.content)
      debugLog("extraction start", { sessionID, previousMemoryCount: previousMemories.length, promptLength: prompt.length })
      await this.#extractAndStore({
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
      const adds = result.operations.filter(isAddOperation)
      debugLog("store add operations", { operationCount: result.operations.length, addCount: adds.length })
      await storeUniqueAdds(this.#store, adds)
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

async function storeUniqueAdds(store: LocalMemoryStore, operations: readonly ExtractionAddOperation[]): Promise<void> {
  const seen = new Set((await store.list({})).map((record) => normalizeContent(record.content)))
  for (const operation of operations) {
    const content = operation.content.trim()
    const key = normalizeContent(content)
    if (content.length === 0) {
      debugLog("memory add skipped", { reason: "empty", scope: operation.scope })
      continue
    }
    if (seen.has(key)) {
      debugLog("memory add skipped", { reason: "duplicate", scope: operation.scope, content })
      continue
    }
    if (operation.confidence < 0.7) {
      debugLog("memory add skipped", { reason: "low-confidence", confidence: operation.confidence, scope: operation.scope, content })
      continue
    }
    seen.add(key)
    const record = await store.add({ scope: operation.scope, content, tags: operation.tags, source: "auto-extraction" })
    debugLog("memory added", { id: record.id, scope: operation.scope, content })
  }
}

function buildSections(records: readonly MemoryRecord[], sessionID: string, query: string): readonly MemorySection[] {
  const relevant = relevantRecords(records, sessionID, query)
  return [
    section("Global Memory", relevant.filter((record) => record.scope.kind === "global")),
    section("User Memory", relevant.filter((record) => record.scope.kind === "user")),
    section("Project Memory", relevant.filter((record) => record.scope.kind === "project")),
    section("Session Memory", relevant.filter((record) => record.scope.kind === "session")),
  ].filter((memorySection) => memorySection.items.length > 0)
}

function relevantRecords(records: readonly MemoryRecord[], sessionID: string, query: string): readonly MemoryRecord[] {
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

function hashMemories(records: readonly MemoryRecord[]): string {
  return JSON.stringify(records.map((record) => [record.id, record.updatedAt, record.content]))
}

function isAddOperation(operation: ExtractionContext extends never ? never : unknown): operation is ExtractionAddOperation {
  return typeof operation === "object" && operation !== null && "type" in operation && operation.type === "add"
}

function hasOverlap(record: MemoryRecord, queryTokens: ReadonlySet<string>): boolean {
  const memoryTokens = new Set([...tokenizeText(record.content), ...record.tags.flatMap((tag) => tokenizeText(tag))])
  for (const token of queryTokens) {
    if (memoryTokens.has(token)) {
      return true
    }
  }
  return false
}

function normalizeContent(content: string): string {
  return content.trim().toLowerCase().replaceAll(/\s+/g, " ")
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

export { formatMemoryBlock }
