import { spawn } from "node:child_process"

export type Platform = "win32" | "darwin" | "linux"

export type SpawnFunction = (command: string, args: string[]) => Promise<void>

export type OpenURLOptions = Readonly<{
  platform?: Platform
  spawn?: SpawnFunction
}>

export function getOpenCommand(platform: Platform): string[] {
  switch (platform) {
    case "win32":
      return ["cmd", "/c", "start", ""]
    case "darwin":
      return ["open"]
    case "linux":
      return ["xdg-open"]
    default:
      return ["xdg-open"]
  }
}

export function createOpenURL(options: OpenURLOptions = {}): (url: string) => Promise<void> {
  const platform = options.platform ?? (process.platform as Platform)
  const spawnFn = options.spawn ?? defaultSpawn

  return async (url: string): Promise<void> => {
    const cmd = getOpenCommand(platform)
    const command = cmd[0]
    if (command === undefined) {
      throw new Error("No command found for platform")
    }
    await spawnFn(command, [...cmd.slice(1), url])
  }
}

async function defaultSpawn(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "ignore",
      detached: true,
      windowsHide: true,
    })

    child.on("error", (error) => {
      reject(error)
    })

    child.on("spawn", () => {
      // Detach and resolve immediately - we don't wait for the process to finish
      child.unref()
      resolve()
    })
  })
}

export async function openURL(url: string): Promise<void> {
  const opener = createOpenURL()
  await opener(url)
}
