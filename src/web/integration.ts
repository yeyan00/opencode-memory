import type { LocalMemoryStore } from "../store/local-store"
import { getMemoryServer, stopMemoryServer } from "./server"
import { createMemoryWebSupervisor } from "./supervisor"

export type CommandExecuteInput = Readonly<{
  command: string
  args: readonly string[]
}>

export type CommandExecuteOutput = {
  parts: Array<{ type: string; text?: string }>
}

export type CommandExecuteResult = Readonly<{
  handled: boolean
}>

export type ToolInput = Readonly<{
  mode: string
}>

export type ToolResult =
  | Readonly<{ ok: true; url: string }>
  | Readonly<{ ok: false; error: string }>

export type ConfigInput = {
  command?: Record<string, unknown>
  commands?: Record<string, unknown>
  [key: string]: unknown
}

export type WebIntegration = Readonly<{
  config: (cfg: ConfigInput) => void
  ensureStarted: () => Promise<ToolResult>
  handleTool: (input: ToolInput) => Promise<ToolResult>
  stop: () => Promise<void>
}>

export function createWebIntegration(store: LocalMemoryStore, runtimeRoot: string): WebIntegration {
  const server = getMemoryServer(store)
  const supervisor = createMemoryWebSupervisor({ runtimeRoot, server })

  async function ensureStarted(): Promise<ToolResult> {
    const result = await supervisor.ensureStarted()
    if (result.ok) {
      return { ok: true, url: result.url }
    }
    return { ok: false, error: `Failed to start memory UI: ${result.error}` }
  }

  return {
    config: (_cfg: ConfigInput): void => {},

    ensureStarted,

    handleTool: async (input): Promise<ToolResult> => {
      if (input.mode !== "open-ui") {
        return { ok: false, error: "Invalid mode. Use 'open-ui' to open the memory UI." }
      }
      return ensureStarted()
    },

    stop: async (): Promise<void> => {
      await supervisor.stop()
      await stopMemoryServer()
    },
  }
}
