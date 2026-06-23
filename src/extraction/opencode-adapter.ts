import { debugLog } from "../debug"
import type { ModelRef } from "../types"
import { markExtractionSession } from "./session-registry"
import { buildExtractionPrompt } from "./prompt"
import { ExtractionPayloadSchema, parseExtractionText, parseExtractionUnknown } from "./schema"
import type { ExtractionContext, ExtractionResult, MemoryExtractor } from "./schema"

export type OpenCodePromptPart = Readonly<{ type: "text"; text: string }>

type OpenCodePromptBody = Readonly<{
  system: string
  parts: OpenCodePromptPart[]
  model?: ModelRef
}>

export type OpenCodeCreateInput = Readonly<{
  body: Readonly<{ title: string; parentID?: string }>
  query?: Readonly<{ directory: string }>
}>

export type OpenCodePromptInput = Readonly<{
  path: Readonly<{ id: string }>
  query?: Readonly<{ directory: string }>
  body: OpenCodePromptBody
}>

export interface OpenCodeExtractionClient {
  readonly session: Readonly<{
    create(input: OpenCodeCreateInput): Promise<unknown>
    prompt(input: OpenCodePromptInput): Promise<unknown>
  }>
}

export type OpenCodeExtractorOptions = Readonly<{
  client: OpenCodeExtractionClient
  model?: ModelRef
  directory?: string
  parentSessionID?: string
}>

export function createOpenCodeExtractor(options: OpenCodeExtractorOptions): MemoryExtractor {
  return new OpenCodeExtractor(options)
}

class OpenCodeExtractor implements MemoryExtractor {
  readonly #client: OpenCodeExtractionClient
  readonly #model: ModelRef | undefined
  readonly #directory: string | undefined
  readonly #parentSessionID: string | undefined

  constructor(options: OpenCodeExtractorOptions) {
    this.#client = options.client
    this.#model = options.model
    this.#directory = options.directory
    this.#parentSessionID = options.parentSessionID
  }

  async extract(context: ExtractionContext): Promise<ExtractionResult> {
    try {
      debugLog("extractor create session start", { directory: this.#directory, requestLength: context.request.length, responseLength: context.assistantResponse.length })
      const sessionID = parseCreatedSessionID(await this.#client.session.create(buildCreateInput(this.#directory, this.#parentSessionID)))
      debugLog("extractor create session returned", { sessionID })
      if (sessionID === undefined) {
        return { kind: "no-operations" }
      }
      markExtractionSession(sessionID)
      const promptInput = buildPromptInput(sessionID, buildExtractionPrompt(context), this.#model, this.#directory)
      debugLog("extractor prompt start", { sessionID, promptLength: promptInput.body.parts[0]?.text.length ?? 0, hasModel: promptInput.body.model !== undefined })
      const response = await this.#client.session.prompt(promptInput)
      debugLog("extractor prompt returned", { sessionID })
      const result = parsePromptResponse(response)
      debugLog("extractor parse result", { kind: result.kind, operationCount: result.kind === "captured" ? result.operations.length : 0 })
      return result
    } catch (error: unknown) {
      if (error instanceof Error) {
        debugLog("extractor failed open", { message: error.message })
        return { kind: "no-operations" }
      }
      throw error
    }
  }
}

function buildCreateInput(directory: string | undefined, parentSessionID: string | undefined): OpenCodeCreateInput {
  const body =
    parentSessionID === undefined
      ? { title: "opencode-memory extraction" }
      : { title: "opencode-memory extraction", parentID: parentSessionID }
  return directory === undefined ? { body } : { body, query: { directory } }
}

function buildPromptInput(sessionID: string, prompt: string, model: ModelRef | undefined, directory: string | undefined): OpenCodePromptInput {
  const parts: OpenCodePromptPart[] = [{ type: "text", text: prompt }]
  const body: OpenCodePromptBody =
    model === undefined
      ? { system: "Extract durable memories as JSON.", parts }
      : { system: "Extract durable memories as JSON.", parts, model }
  return directory === undefined ? { path: { id: sessionID }, body } : { path: { id: sessionID }, query: { directory }, body }
}

function parseCreatedSessionID(value: unknown): string | undefined {
  if (isRecord(value) && typeof value["id"] === "string") {
    return value["id"]
  }
  const data = isRecord(value) ? value["data"] : undefined
  return isRecord(data) && typeof data["id"] === "string" ? data["id"] : undefined
}

function parsePromptResponse(value: unknown): ExtractionResult {
  const payload = unwrapData(value)
  const info = isRecord(payload) ? payload["info"] : undefined
  const structured = isRecord(info) ? info["structured"] : undefined
  if (ExtractionPayloadSchema.safeParse(structured).success) {
    return parseExtractionUnknown(structured)
  }
  return parseTextParts(payload)
}

function parseTextParts(value: unknown): ExtractionResult {
  const parts = isRecord(value) ? value["parts"] : undefined
  if (!Array.isArray(parts)) {
    return { kind: "no-operations" }
  }
  for (const part of parts) {
    if (isRecord(part) && part["type"] === "text" && typeof part["text"] === "string") {
      const result = parseExtractionText(part["text"])
      if (result.kind === "captured") {
        return result
      }
    }
  }
  return { kind: "no-operations" }
}

function unwrapData(value: unknown): unknown {
  const data = isRecord(value) ? value["data"] : undefined
  return isRecord(data) ? data : value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}
