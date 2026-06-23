import { describe, expect, test } from "bun:test"
import { createOpenURL, getOpenCommand } from "../../src/web/open-url"

describe("open-url", () => {
  describe("getOpenCommand", () => {
    test("returns cmd start invocation for Windows", () => {
      const cmd = getOpenCommand("win32")
      expect(cmd).toEqual(["cmd", "/c", "start", ""])
    })

    test("returns open for macOS", () => {
      const cmd = getOpenCommand("darwin")
      expect(cmd).toEqual(["open"])
    })

    test("returns xdg-open for Linux", () => {
      const cmd = getOpenCommand("linux")
      expect(cmd).toEqual(["xdg-open"])
    })
  })

  describe("createOpenURL", () => {
    test("calls spawn with correct arguments", async () => {
      const spawnCalls: Array<{ cmd: string; args: string[] }> = []
      const mockSpawn = async (cmd: string, args: string[]): Promise<void> => {
        spawnCalls.push({ cmd, args })
      }

      const openURL = createOpenURL({ platform: "linux", spawn: mockSpawn })
      await openURL("http://localhost:3000")

      expect(spawnCalls).toHaveLength(1)
      const firstCall = spawnCalls[0]
      expect(firstCall).toBeDefined()
      if (firstCall !== undefined) {
        expect(firstCall.cmd).toBe("xdg-open")
        expect(firstCall.args).toEqual(["http://localhost:3000"])
      }
    })

    test("uses Windows command on win32", async () => {
      const spawnCalls: Array<{ cmd: string; args: string[] }> = []
      const mockSpawn = async (cmd: string, args: string[]): Promise<void> => {
        spawnCalls.push({ cmd, args })
      }

      const openURL = createOpenURL({ platform: "win32", spawn: mockSpawn })
      await openURL("http://localhost:3000")

      const firstCall = spawnCalls[0]
      expect(firstCall).toBeDefined()
      if (firstCall !== undefined) {
        expect(firstCall.cmd).toBe("cmd")
        expect(firstCall.args).toEqual(["/c", "start", "", "http://localhost:3000"])
      }
    })

    test("uses open command on darwin", async () => {
      const spawnCalls: Array<{ cmd: string; args: string[] }> = []
      const mockSpawn = async (cmd: string, args: string[]): Promise<void> => {
        spawnCalls.push({ cmd, args })
      }

      const openURL = createOpenURL({ platform: "darwin", spawn: mockSpawn })
      await openURL("http://localhost:3000")

      const firstCall = spawnCalls[0]
      expect(firstCall).toBeDefined()
      if (firstCall !== undefined) {
        expect(firstCall.cmd).toBe("open")
        expect(firstCall.args).toEqual(["http://localhost:3000"])
      }
    })
  })
})
