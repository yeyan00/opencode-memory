import { createOpenCodeExtractor } from "./extraction/opencode-adapter"
import type { OpenCodeExtractionClient } from "./extraction/opencode-adapter"
import { MemoryManager } from "./manager"
import type { ManagerAddMemoryInput, ManagerListMemoryInput, ManagerSearchMemoryInput } from "./manager"
import { resolveModel } from "./model-resolver"
import type { ModelRef } from "./types"

export type MemoryToolMode = "add" | "search" | "list" | "delete"

type ToolPayload = Readonly<{
  mode?: unknown
  content?: unknown
  query?: unknown
  id?: unknown
  scope?: unknown
}>

type ChatPayload = Readonly<{
  sessionID?: unknown
  prompt?: unknown
}>

type SystemPayload = Readonly<{
  sessionID?: unknown
  refresh?: unknown
}>

type TextCompletePayload = Readonly<{
  sessionID?: unknown
}>

type TextCompleteOutput = Readonly<{
  text?: unknown
}>

type IdleEvent = Readonly<{
  type?: unknown
  sessionID?: unknown
  properties?: unknown
}>

type EventPayload = Readonly<{
  event?: unknown
}>

export type OpenCodeMemoryPlugin = Readonly<{
  tool: Readonly<{ memory: (payload: unknown) => Promise<unknown> }>
  chat: Readonly<{ message: <Output>(payload: unknown, output: Output) => Promise<Output> }>
  experimental: Readonly<{
    chat: Readonly<{ system: Readonly<{ transform: <Output>(payload: unknown, output: Output) => Promise<Output> }> }>
    text: Readonly<{ complete: <Output>(payload: unknown, output: Output) => Promise<Output> }>
  }>
  event: (payload: unknown) => Promise<void>
}>

export type CreateMemoryPluginOptions = Readonly<{
  manager?: MemoryManager
  client?: OpenCodeExtractionClient
  modelOverride?: ModelRef
  directory?: string
}>

export function createMemoryPlugin(options: CreateMemoryPluginOptions | MemoryManager = {}): OpenCodeMemoryPlugin {
  const manager = options instanceof MemoryManager ? options : options.manager ?? createDefaultManager(options)
  return {
    tool: { memory: (payload) => runTool(manager, payload) },
    chat: { message: (payload, output) => runChat(manager, payload, output) },
    experimental: {
      chat: { system: { transform: (payload, output) => runSystem(manager, payload, output) } },
      text: { complete: (payload, output) => runTextComplete(manager, payload, output) },
    },
    event: (payload) => runEvent(manager, payload),
  }
}

function createDefaultManager(options: CreateMemoryPluginOptions): MemoryManager {
  const resolverInput = options.modelOverride === undefined
    ? { defaultModelResolver: () => Promise.resolve(undefined) }
    : { defaultModelResolver: () => Promise.resolve(undefined), modelOverride: options.modelOverride }
  const managerOptions = options.client === undefined
    ? { modelResolver: () => resolveModel(resolverInput) }
    : { modelResolver: () => resolveModel(resolverInput), extractor: createOpenCodeExtractor(openCodeExtractorOptions(options.client, options.modelOverride, options.directory)) }
  const manager = new MemoryManager(managerOptions)
  registerBeforeExitDrain(manager)
  return manager
}

function registerBeforeExitDrain(manager: MemoryManager): void {
  process.once("beforeExit", () => {
    void manager.drain(30_000)
  })
}

function openCodeExtractorOptions(client: OpenCodeExtractionClient, model: ModelRef | undefined, directory: string | undefined) {
  if (model !== undefined && directory !== undefined) {
    return { client, model, directory }
  }
  if (model !== undefined) {
    return { client, model }
  }
  return directory === undefined ? { client } : { client, directory }
}

async function runTool(manager: MemoryManager, payload: unknown): Promise<unknown> {
  try {
    const parsed = parseToolPayload(payload)
    if (parsed === undefined) return { ok: false, error: "Invalid memory tool input" }
    switch (parsed.mode) {
      case "add":
        return { ok: true, memory: await manager.addMemory(parsed.input) }
      case "search":
        return { ok: true, memories: await manager.searchMemory(parsed.input) }
      case "list":
        return { ok: true, memories: await manager.listMemories(parsed.input) }
      case "delete":
        return { ok: true, result: await manager.deleteMemory({ id: parsed.id }) }
      default:
        return assertNever(parsed)
    }
  } catch (error: unknown) {
    return { ok: false, error: error instanceof Error ? error.message : "Memory tool failed" }
  }
}

async function runChat<Output>(manager: MemoryManager, payload: unknown, output: Output): Promise<Output> {
  try {
    const parsed = parseChatPayload(payload)
    return parsed === undefined ? output : manager.onChatMessage(parsed, output)
  } catch (error: unknown) {
    if (error instanceof Error) {
      return output
    }
    throw error
  }
}

async function runSystem<Output>(manager: MemoryManager, payload: unknown, output: Output): Promise<Output> {
  try {
    if (!isSystemOutput(output)) {
      return output
    }
    const parsed = parseSystemPayload(payload)
    if (parsed === undefined) {
      return output
    }
    return { ...output, ...(await manager.onSystemTransform(parsed, output)) }
  } catch (error: unknown) {
    if (error instanceof Error) {
      return output
    }
    throw error
  }
}

async function runTextComplete<Output>(manager: MemoryManager, payload: unknown, output: Output): Promise<Output> {
  try {
    const parsed = parseTextCompletePayload(payload, output)
    if (parsed === undefined) {
      return output
    }
    await manager.onAssistantTextComplete(parsed.sessionID, parsed.text)
    return output
  } catch (error: unknown) {
    if (error instanceof Error) {
      return output
    }
    throw error
  }
}

async function runEvent(manager: MemoryManager, payload: unknown): Promise<void> {
  try {
    const event = parseIdleEvent(payload)
    if (event !== undefined) {
      await manager.onSessionIdle(event.sessionID)
    }
  } catch (error: unknown) {
    if (error instanceof Error) {
      return
    }
    throw error
  }
}

type ParsedTool =
  | Readonly<{ mode: "add"; input: ManagerAddMemoryInput }>
  | Readonly<{ mode: "search"; input: ManagerSearchMemoryInput }>
  | Readonly<{ mode: "list"; input: ManagerListMemoryInput }>
  | Readonly<{ mode: "delete"; id: string }>

function parseToolPayload(payload: unknown): ParsedTool | undefined {
  if (!isRecord(payload)) {
    return undefined
  }
  const tool = payload as ToolPayload
  if (!isToolMode(tool.mode)) {
    return undefined
  }
  switch (tool.mode) {
    case "add":
      return typeof tool.content === "string" ? { mode: "add", input: { content: tool.content } } : undefined
    case "search":
      return typeof tool.query === "string" ? { mode: "search", input: { query: tool.query } } : undefined
    case "list":
      return { mode: "list", input: {} }
    case "delete":
      return typeof tool.id === "string" ? { mode: "delete", id: tool.id } : undefined
    default:
      return assertNever(tool.mode)
  }
}

function parseChatPayload(payload: unknown): ChatPayload & { sessionID: string; prompt: string } | undefined {
  if (!isRecord(payload)) {
    return undefined
  }
  const chat = payload as ChatPayload
  return typeof chat.sessionID === "string" && typeof chat.prompt === "string"
    ? { sessionID: chat.sessionID, prompt: chat.prompt }
    : undefined
}

function parseSystemPayload(payload: unknown): SystemPayload & { sessionID: string; refresh?: boolean } | undefined {
  if (!isRecord(payload)) return undefined
  const system = payload as SystemPayload
  if (typeof system.sessionID !== "string") return undefined
  return typeof system.refresh === "boolean" ? { sessionID: system.sessionID, refresh: system.refresh } : { sessionID: system.sessionID }
}

function parseTextCompletePayload(payload: unknown, output: unknown): Readonly<{ sessionID: string; text: string }> | undefined {
  if (!isRecord(payload) || !isRecord(output)) {
    return undefined
  }
  const textPayload = payload as TextCompletePayload
  const textOutput = output as TextCompleteOutput
  return typeof textPayload.sessionID === "string" && typeof textOutput.text === "string"
    ? { sessionID: textPayload.sessionID, text: textOutput.text }
    : undefined
}

function parseIdleEvent(payload: unknown): IdleEvent & { sessionID: string } | undefined {
  if (!isRecord(payload)) {
    return undefined
  }
  const wrapped = payload as EventPayload
  const eventPayload = wrapped.event === undefined ? payload : wrapped.event
  if (!isRecord(eventPayload)) {
    return undefined
  }
  const event = eventPayload as IdleEvent
  if (event.type !== "session.idle") {
    return undefined
  }
  if (typeof event.sessionID === "string") {
    return { sessionID: event.sessionID }
  }
  const properties = event.properties
  return isRecord(properties) && typeof properties["sessionID"] === "string" ? { sessionID: properties["sessionID"] } : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function isToolMode(value: unknown): value is MemoryToolMode {
  return value === "add" || value === "search" || value === "list" || value === "delete"
}

function isSystemOutput(value: unknown): value is { system: string } {
  return isRecord(value) && typeof value["system"] === "string"
}

function assertNever(value: never): never {
  throw new Error(`Unhandled memory plugin variant: ${JSON.stringify(value)}`)
}

export type { ModelRef }
