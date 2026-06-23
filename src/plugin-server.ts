import { tool } from "@opencode-ai/plugin"
import type { Hooks, PluginModule, ToolDefinition } from "@opencode-ai/plugin"

import { debugLog } from "./debug"
import type { OpenCodeExtractionClient } from "./extraction/opencode-adapter"
import { isExtractionSession } from "./extraction/session-registry"
import { createMemoryPlugin } from "./plugin"
import { LocalMemoryStore } from "./store/local-store"
import { resolveOpenCodeMemoryDir } from "./storage-path"
import { createWebIntegration } from "./web/integration"

export const pluginID = "opencode-memory"

type MemoryPluginInput = Readonly<{
  client: OpenCodeExtractionClient
  directory: string
}>

export async function createMemoryPluginServer(input: MemoryPluginInput): Promise<Hooks> {
  const helper = createMemoryPlugin({ client: input.client, directory: input.directory })
  const storagePath = resolveOpenCodeMemoryDir()
  const store = new LocalMemoryStore({ storagePath })
  const webIntegration = createWebIntegration(store, storagePath)
  if (process.env["OPENCODE_MEMORY_WEB_AUTOSTART"] !== "0") {
    await webIntegration.ensureStarted()
  }

  const memoryTool = createAgentMemoryTool(helper, parseAgentMemoryToolMode(process.env["OPENCODE_MEMORY_AGENT_TOOL"]))
  const toolHooks = memoryTool === undefined ? undefined : { memory: memoryTool }

  return {
    config: async (cfg) => {
      webIntegration.config(cfg)
    },
    "chat.message": async (chatInput, output) => {
      if (isExtractionSession(chatInput.sessionID)) {
        debugLog("hook chat.message skipped extraction session", { sessionID: chatInput.sessionID })
        return
      }
      const prompt = extractTextParts(output.parts)
      debugLog("hook chat.message", { sessionID: chatInput.sessionID, promptLength: prompt.length })
      await helper.chat.message({ sessionID: chatInput.sessionID, prompt }, output)
    },
    "experimental.chat.system.transform": async (systemInput, output) => {
      const sessionID = systemInput.sessionID ?? "default"
      if (isExtractionSession(sessionID)) {
        debugLog("hook system.transform skipped extraction session", { sessionID })
        return
      }
      const currentSystem = output.system.join("\n")
      const transformed = await helper.experimental.chat.system.transform({ sessionID }, { system: currentSystem })
      output.system.splice(0, output.system.length, transformed.system)
    },
    "experimental.chat.messages.transform": async (_messagesInput, output) => {
      const sessionID = output.messages.at(-1)?.info.sessionID ?? "default"
      if (isExtractionSession(sessionID)) {
        debugLog("hook messages.transform skipped extraction session", { sessionID })
        return
      }
      await helper.experimental.chat.messages.transform({}, output)
    },
    "experimental.text.complete": async (textInput, output) => {
      if (isExtractionSession(textInput.sessionID)) {
        debugLog("hook text.complete skipped extraction session", { sessionID: textInput.sessionID })
        return
      }
      debugLog("hook text.complete", { sessionID: textInput.sessionID, textLength: output.text.length })
      await helper.experimental.text.complete({ sessionID: textInput.sessionID }, { text: output.text })
    },
    event: (eventInput) => helper.event(eventInput),
    ...(toolHooks === undefined ? {} : { tool: toolHooks }),
  }
}

const pluginModule = {
  id: pluginID,
  server: createMemoryPluginServer,
} satisfies PluginModule

export default pluginModule

type AgentMemoryToolMode = "off" | "read-only" | "full"

type MemoryToolMode = "add" | "search" | "list" | "delete"

type MemoryToolArgs = Readonly<{
  mode: MemoryToolMode
  content?: string
  query?: string
  id?: string
}>

function parseAgentMemoryToolMode(value: string | undefined): AgentMemoryToolMode {
  switch (value) {
    case undefined:
    case "off":
      return "off"
    case "read-only":
      return "read-only"
    case "full":
      return "full"
    default:
      return "off"
  }
}

function createAgentMemoryTool(helper: ReturnType<typeof createMemoryPlugin>, mode: AgentMemoryToolMode): ToolDefinition | undefined {
  switch (mode) {
    case "off":
      return undefined
    case "read-only":
      return tool({
        description: "Search local OpenCode memories.",
        args: createMemoryToolArgs(["search"]),
        execute: (args) => runReadOnlyMemoryTool(helper, normalizeToolArgs(args)),
      })
    case "full":
      return tool({
        description: "Manage local OpenCode memories: add, search, list, or delete.",
        args: createMemoryToolArgs(["add", "search", "list", "delete"]),
        execute: (args) => runMemoryTool(helper, normalizeToolArgs(args)),
      })
  }
}

function createMemoryToolArgs(modes: readonly [MemoryToolMode, ...MemoryToolMode[]]) {
  return {
    mode: tool.schema.enum(modes),
    content: tool.schema.string().optional(),
    query: tool.schema.string().optional(),
    id: tool.schema.string().optional(),
  }
}

async function runReadOnlyMemoryTool(helper: ReturnType<typeof createMemoryPlugin>, args: MemoryToolArgs): Promise<string> {
  if (args.mode !== "search") {
    return JSON.stringify({ ok: false, error: `Memory tool mode '${args.mode}' is disabled in read-only mode.` })
  }
  return runMemoryTool(helper, args)
}

async function runMemoryTool(helper: ReturnType<typeof createMemoryPlugin>, args: MemoryToolArgs): Promise<string> {
  const result = await helper.tool.memory(args)
  return JSON.stringify(result)
}

function normalizeToolArgs(args: Readonly<{ mode: MemoryToolMode; content?: string | undefined; query?: string | undefined; id?: string | undefined }>): MemoryToolArgs {
  const withContent = args.content === undefined ? { mode: args.mode } : { mode: args.mode, content: args.content }
  const withQuery = args.query === undefined ? withContent : { ...withContent, query: args.query }
  return args.id === undefined ? withQuery : { ...withQuery, id: args.id }
}

function extractTextParts(parts: readonly Readonly<{ type: string; text?: string }>[]): string {
  return parts.flatMap((part) => (part.type === "text" && typeof part.text === "string" ? [part.text] : [])).join("\n")
}
