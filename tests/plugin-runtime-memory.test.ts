import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import type { Hooks, ToolContext } from "@opencode-ai/plugin"
import type { Event, Part, UserMessage } from "@opencode-ai/sdk"
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"

import { createMemoryPluginServer } from "../src/index"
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

type RuntimeClient = Readonly<{
  session: Readonly<{
    create: (input: CapturedCreateInput) => Promise<Readonly<{ id: string }>>
    prompt: (input: CapturedPromptInput) => Promise<unknown>
  }>
}>

const sessionID = "ses_runtime_memory"
const projectRoot = "C:/00_work/greenvalley/code/llm/opencode-memory"

describe("OpenCode runtime memory update simulation", () => {
  let storagePath: string
  let previousMemoryDir: string | undefined
  let previousWebPort: string | undefined
  let previousAgentTool: string | undefined
  let previousAutostart: string | undefined

  beforeEach(async () => {
    previousMemoryDir = process.env["OPENCODE_MEMORY_DIR"]
    previousWebPort = process.env["OPENCODE_MEMORY_WEB_PORT"]
    previousAgentTool = process.env["OPENCODE_MEMORY_AGENT_TOOL"]
    previousAutostart = process.env["OPENCODE_MEMORY_WEB_AUTOSTART"]
    storagePath = await mkdtemp(join(tmpdir(), "opencode-memory-runtime-"))
    process.env["OPENCODE_MEMORY_DIR"] = storagePath
    process.env["OPENCODE_MEMORY_WEB_PORT"] = "0"
    process.env["OPENCODE_MEMORY_AGENT_TOOL"] = "full"
    process.env["OPENCODE_MEMORY_WEB_AUTOSTART"] = "0"
  })

  afterEach(async () => {
    await stopMemoryServer()
    await rm(storagePath, { recursive: true, force: true })
    restoreEnv("OPENCODE_MEMORY_DIR", previousMemoryDir)
    restoreEnv("OPENCODE_MEMORY_WEB_PORT", previousWebPort)
    restoreEnv("OPENCODE_MEMORY_AGENT_TOOL", previousAgentTool)
    restoreEnv("OPENCODE_MEMORY_WEB_AUTOSTART", previousAutostart)
  })

  test("Given plugin hooks and a structured extraction result When a session idles Then Markdown memories are written in all scopes", async () => {
    const promptCalls: CapturedPromptInput[] = []
    const hooks = await createMemoryPluginServer({
      client: createRuntimeClient(promptCalls),
      directory: projectRoot,
    })

    await hooks["chat.message"]?.({ sessionID }, createChatOutput("msg_runtime", "请记住这些当前项目和用户偏好。"))
    await hooks["experimental.text.complete"]?.(
      { sessionID, messageID: "msg_assistant", partID: "part_assistant" },
      { text: "Memory extraction should persist durable scoped facts." }
    )
    await hooks.event?.({ event: { type: "session.idle", properties: { sessionID } } satisfies Event })
    await waitForPromptCall(promptCalls)
    await waitForMemoryToolCount(hooks)
    await waitForMemoryFiles(storagePath)

    expect(promptCalls[0]?.query?.directory).toBe(projectRoot)
    expect(await readRequiredFile(join(storagePath, "global.md"))).toContain("Do not push git remotes unless explicitly requested by the user.")
    expect(await readRequiredFile(join(storagePath, "users", "default.md"))).toContain("The user prefers Chinese explanations for implementation decisions unless English is requested.")
    expect(await readProjectMemory(storagePath)).toContain("The opencode-memory project must remain local-only and avoid cloud runtime dependencies.")
    expect(await readSessionMemory(storagePath)).toContain("Current session is validating automatic memory extraction and singleton Web UI behavior.")
  })
})

function createRuntimeClient(promptCalls: CapturedPromptInput[]): RuntimeClient {
  return {
    session: {
      create: () => Promise.resolve({ id: "ses_extract_runtime" }),
      prompt: (input) => {
        promptCalls.push(input)
        return Promise.resolve({
          data: {
            info: {
              structured: {
                operations: [
                  {
                    type: "add",
                    scope: { kind: "global" },
                    content: "Do not push git remotes unless explicitly requested by the user.",
                    tags: ["git", "safety"],
                    confidence: 0.95,
                  },
                  {
                    type: "add",
                    scope: { kind: "user", userId: "default" },
                    content: "The user prefers Chinese explanations for implementation decisions unless English is requested.",
                    tags: ["language", "style"],
                    confidence: 0.95,
                  },
                  {
                    type: "add",
                    scope: { kind: "project", projectId: projectRoot },
                    content: "The opencode-memory project must remain local-only and avoid cloud runtime dependencies.",
                    tags: ["local-only", "project"],
                    confidence: 0.95,
                  },
                  {
                    type: "add",
                    scope: { kind: "session", sessionId: sessionID },
                    content: "Current session is validating automatic memory extraction and singleton Web UI behavior.",
                    tags: ["validation"],
                    confidence: 0.95,
                  },
                ],
              },
            },
          },
        })
      },
    },
  }
}

function createToolContext(): ToolContext {
  return {
    sessionID,
    messageID: "msg_runtime",
    agent: "build",
    directory: projectRoot,
    worktree: projectRoot,
    abort: new AbortController().signal,
    metadata: () => {},
    ask: () => Promise.resolve(),
  }
}

function createChatOutput(messageID: string, text: string): Parameters<NonNullable<Hooks["chat.message"]>>[1] {
  const message: UserMessage = {
    id: messageID,
    sessionID,
    role: "user",
    time: { created: 1 },
    agent: "build",
    model: { providerID: "openai", modelID: "gpt-test" },
  }
  const parts: Part[] = [{ id: "part_runtime", sessionID, messageID, type: "text", text }]
  return { message, parts }
}

async function waitForPromptCall(promptCalls: readonly CapturedPromptInput[]): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (promptCalls.length > 0) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error("Timed out waiting for extraction prompt")
}

async function waitForMemoryToolCount(hooks: Hooks): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const result = await hooks.tool?.["memory"]?.execute({ mode: "list" }, createToolContext())
    if (typeof result === "string" && result.includes("Do not push git remotes")) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error("Timed out waiting for memory tool to list extracted memories")
}

async function waitForMemoryFiles(root: string): Promise<void> {
  let lastError = "no attempt recorded"
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      await readRequiredFile(join(root, "global.md"))
      await readRequiredFile(join(root, "users", "default.md"))
      await readSessionMemory(root)
      await readProjectMemory(root)
      return
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error
      }
      lastError = error.message
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  }
  throw new Error(`Timed out waiting for scoped memory files: ${lastError}`)
}

async function readRequiredFile(path: string): Promise<string> {
  return await readFile(path, "utf8")
}

async function readSessionMemory(root: string): Promise<string> {
  const sessionDir = join(root, "sessions")
  const files = await readdir(sessionDir)
  const firstMarkdown = files.find((file) => file.endsWith(".md"))
  if (firstMarkdown === undefined) {
    throw new Error("Session memory markdown file was not created")
  }
  return await readRequiredFile(join(sessionDir, firstMarkdown))
}

async function readProjectMemory(root: string): Promise<string> {
  const projectDir = join(root, "projects")
  const files = await readdir(projectDir)
  const firstMarkdown = files.find((file) => file.endsWith(".md"))
  if (firstMarkdown === undefined) {
    throw new Error("Project memory markdown file was not created")
  }
  return await readRequiredFile(join(projectDir, firstMarkdown))
}

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name]
    return
  }
  process.env[name] = value
}
