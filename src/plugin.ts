import { createOpenCodeExtractor } from "./extraction/opencode-adapter"
import type { OpenCodeExtractionClient } from "./extraction/opencode-adapter"
import { MemoryManager } from "./manager"
import { resolveModel } from "./model-resolver"
import { isMessagesOutput, isSystemOutput, parseChatPayload, parseIdleEvent, parseMessagesPayload, parseSystemPayload, parseTextCompletePayload, parseToolPayload } from "./plugin-payloads"
import type { ModelRef } from "./types"

export type OpenCodeMemoryPlugin = Readonly<{
  tool: Readonly<{ memory: (payload: unknown) => Promise<unknown> }>
  chat: Readonly<{ message: <Output>(payload: unknown, output: Output) => Promise<Output> }>
  experimental: Readonly<{
    chat: Readonly<{
      system: Readonly<{ transform: <Output>(payload: unknown, output: Output) => Promise<Output> }>
      messages: Readonly<{ transform: <Output>(payload: unknown, output: Output) => Promise<Output> }>
    }>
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
      chat: {
        system: { transform: (payload, output) => runSystem(manager, payload, output) },
        messages: { transform: (payload, output) => runMessages(manager, payload, output) },
      },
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

async function runMessages<Output>(manager: MemoryManager, payload: unknown, output: Output): Promise<Output> {
  try {
    if (!isMessagesOutput(output)) {
      return output
    }
    const parsed = parseMessagesPayload(payload)
    if (parsed === undefined) {
      return output
    }
    await manager.onMessagesTransform({ ...parsed, messages: output.messages })
    return output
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


function assertNever(value: never): never {
  throw new Error(`Unhandled memory plugin variant: ${JSON.stringify(value)}`)
}

export type { MemoryToolMode } from "./plugin-payloads"
export type { ModelRef }
