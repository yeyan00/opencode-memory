import { homedir } from "node:os"
import { join } from "node:path"

export type OpenCodeMemoryDirInput = Readonly<{
  env?: Readonly<Partial<Record<"OPENCODE_MEMORY_DIR" | "XDG_DATA_HOME", string>>>
  homeDir?: string
}>

export function resolveOpenCodeMemoryDir(input: OpenCodeMemoryDirInput = {}): string {
  const env = input.env ?? process.env
  const override = env.OPENCODE_MEMORY_DIR
  if (override !== undefined && override.length > 0) {
    return override
  }

  const dataHome = env.XDG_DATA_HOME
  const baseDataDir = dataHome !== undefined && dataHome.length > 0
    ? dataHome
    : join(input.homeDir ?? homedir(), ".local", "share")

  return join(baseDataDir, "opencode", "opencode-memory")
}
