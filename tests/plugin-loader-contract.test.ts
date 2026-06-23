import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import type { Hooks, PluginModule, ToolContext } from "@opencode-ai/plugin"
import type { Event, Part, UserMessage } from "@opencode-ai/sdk"

import pluginModule, { createMemoryPlugin, createMemoryPluginServer } from "../src/index"
import { stopMemoryServer } from "../src/web/server"

type CapturedCreateInput = Readonly<{
  body?: Readonly<{ title?: string; parentID?: string }>
  query?: Readonly<{ directory?: string }>
}>

type CapturedPromptInput = Readonly<{
  path: Readonly<{ id: string }>
  query?: Readonly<{ directory?: string }>
  body?: Readonly<{ parts: readonly Readonly<{ type: "text"; text: string }>[] }>
}>

type CapturingClient = Readonly<{
  session: Readonly<{
    create: (input: CapturedCreateInput) => Promise<Readonly<{ id: string }>>
    prompt: (input: CapturedPromptInput) => Promise<Readonly<{ data: Readonly<{ info: Readonly<{ structured: Readonly<{ operations: [] }> }> }> }>>
  }>
}>

describe("OpenCode plugin loader contract", () => {
  let previousAgentToolMode: string | undefined

  beforeEach(() => {
    previousAgentToolMode = process.env["OPENCODE_MEMORY_AGENT_TOOL"]
    delete process.env["OPENCODE_MEMORY_AGENT_TOOL"]
  })

  afterEach(async () => {
    await stopMemoryServer()
    if (previousAgentToolMode === undefined) {
      delete process.env["OPENCODE_MEMORY_AGENT_TOOL"]
      return
    }
    process.env["OPENCODE_MEMORY_AGENT_TOOL"] = previousAgentToolMode
  })

  test("Given source module When imported Then default export is a plugin module with id and server", () => {
    // Given: the source module surface imported like the loader would import the bundle.
    const module = pluginModule satisfies PluginModule

    // When/Then: the module exposes the OpenCode PluginModule shape.
    expect(typeof module.id).toBe("string")
    expect(module.id?.length).toBeGreaterThan(0)
    expect(typeof module.server).toBe("function")
  })

  test("Given minimal plugin input When server starts Then it returns flat OpenCode hook keys", async () => {
    // Given: a minimal typed plugin input with a fake OpenCode client.
    const input = createPluginInput(createCapturingClient())

    // When: the real server factory runs.
    const hooks = await createMemoryPluginServer(input)

    // Then: hook keys match @opencode-ai/plugin Hooks, not nested helper shape.
    expect(typeof hooks["chat.message"]).toBe("function")
    expect(typeof hooks["experimental.chat.system.transform"]).toBe("function")
    expect(typeof hooks["experimental.chat.messages.transform"]).toBe("function")
    expect(typeof hooks["experimental.text.complete"]).toBe("function")
    expect(typeof hooks.event).toBe("function")
    expect(hooks["command.execute.before"]).toBeUndefined()
    expect(hooks.tool?.["memory"]).toBeUndefined()
    expect("chat" in hooks).toBe(false)
    expect("experimental" in hooks).toBe(false)
  })

  test("Given agent memory tool env is full When server starts Then memory tool exposes full non-UI modes", async () => {
    // Given: explicit env config enables the agent-facing memory tool.
    process.env["OPENCODE_MEMORY_AGENT_TOOL"] = "full"
    const hooks = await createMemoryPluginServer(createPluginInput(createCapturingClient()))

    // When: the tool definition is inspected like OpenCode's loader would inspect it.
    const memoryTool = hooks.tool?.["memory"]

    // Then: full mode is available without exposing open-ui as an agent mode.
    expect(typeof memoryTool?.execute).toBe("function")
    expect(memoryTool?.description).toContain("add")
    expect(memoryTool?.description).toContain("delete")
    expect(memoryTool?.description).not.toContain("open-ui")
  })

  test("Given agent memory tool env is read-only When add is requested Then tool returns JSON error", async () => {
    // Given: read-only mode enables the agent-facing tool with a fake context.
    process.env["OPENCODE_MEMORY_AGENT_TOOL"] = "read-only"
    const hooks = await createMemoryPluginServer(createPluginInput(createCapturingClient()))
    const memoryTool = hooks.tool?.["memory"]
    expect(memoryTool).toBeDefined()

    // When: the agent asks for a write mode that read-only must not perform.
    const result = await memoryTool?.execute({ mode: "add", content: "do not write" }, createToolContext())

    // Then: the observable result is a clear JSON error string.
    expect(typeof result).toBe("string")
    if (typeof result === "string") {
      expect(JSON.parse(result)).toEqual({ ok: false, error: "Memory tool mode 'add' is disabled in read-only mode." })
    }
  })

  test("Given agent memory tool env is read-only When server starts Then memory tool exposes search only", async () => {
    // Given: read-only mode enables the agent-facing memory tool.
    process.env["OPENCODE_MEMORY_AGENT_TOOL"] = "read-only"
    const hooks = await createMemoryPluginServer(createPluginInput(createCapturingClient()))

    // When: the tool definition is inspected like OpenCode's loader would inspect it.
    const memoryTool = hooks.tool?.["memory"]

    // Then: only search is advertised to the agent.
    expect(typeof memoryTool?.execute).toBe("function")
    expect(memoryTool?.description).toContain("Search")
    expect(memoryTool?.description).not.toContain("add")
    expect(memoryTool?.description).not.toContain("delete")
  })

  test("Given real session idle event payload When event hook runs Then extraction uses client and directory fail-open", async () => {
    // Given: hooks backed by a capturing OpenCode client and a real plugin event wrapper.
    const createCalls: CapturedCreateInput[] = []
    const promptCalls: CapturedPromptInput[] = []
    const client = createCapturingClient(createCalls, promptCalls)
    const hooks = await createMemoryPluginServer(createPluginInput(client))
    const output = createChatOutput("msg_1", "I will remember this.")
    await hooks["chat.message"]?.({ sessionID: "ses_1" }, output)

    // When: OpenCode emits the wrapped session.idle event payload.
    const event = { type: "session.idle", properties: { sessionID: "ses_1" } } satisfies Event
    await hooks.event?.({ event })
    await waitForPromptCall(promptCalls)

    // Then: automatic extraction asks the SDK through ctx.client and preserves ctx.directory.
    expect(createCalls).toHaveLength(1)
    expect(createCalls[0]?.query?.directory).toBe("C:/repo")
    expect(promptCalls).toHaveLength(1)
    expect(promptCalls[0]?.query?.directory).toBe("C:/repo")
  })

  test("Given helper plugin When created Then direct nested helper remains available for manual tests", () => {
    // Given/When: existing helper API is created directly.
    const helper = createMemoryPlugin()

    // Then: backwards-compatible direct helper surface is still present.
    expect(typeof helper.chat.message).toBe("function")
    expect(typeof helper.experimental.chat.system.transform).toBe("function")
    expect(typeof helper.experimental.chat.messages.transform).toBe("function")
    expect(typeof helper.event).toBe("function")
  })
})

function createCapturingClient(createCalls: CapturedCreateInput[] = [], promptCalls: CapturedPromptInput[] = []): CapturingClient {
  return {
    session: {
      create: (input) => {
        createCalls.push(input)
        return Promise.resolve({ id: "ses_extract" })
      },
      prompt: (input) => {
        promptCalls.push(input)
        return Promise.resolve({ data: { info: { structured: { operations: [] } } } })
      },
    },
  }
}

function createPluginInput(client: CapturingClient): Parameters<typeof createMemoryPluginServer>[0] {
  return { client, directory: "C:/repo" }
}

async function waitForPromptCall(promptCalls: readonly CapturedPromptInput[]): Promise<void> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (promptCalls.length > 0) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

function createToolContext(): ToolContext {
  return {
    sessionID: "ses_1",
    messageID: "msg_1",
    agent: "build",
    directory: "C:/repo",
    worktree: "C:/repo",
    abort: new AbortController().signal,
    metadata: () => {},
    ask: () => Promise.resolve(),
  }
}

function createChatOutput(messageID: string, text: string): Parameters<NonNullable<Hooks["chat.message"]>>[1] {
  const message: UserMessage = {
    id: messageID,
    sessionID: "ses_1",
    role: "user",
    time: { created: 1 },
    agent: "build",
    model: { providerID: "openai", modelID: "gpt-test" },
  }
  const parts: Part[] = [
    { id: "part_1", sessionID: "ses_1", messageID, type: "text", text },
  ]
  return { message, parts }
}
