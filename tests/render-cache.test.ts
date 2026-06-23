import { describe, expect, test } from "bun:test"

import { formatMemoryBlock } from "../src/format"
import { RenderCache } from "../src/render-cache"
import type { MemorySection } from "../src/types"

const firstSections: readonly MemorySection[] = [
  { title: "Project Memory", items: ["Prefer local-only storage."] },
]
const changedSections: readonly MemorySection[] = [
  { title: "Project Memory", items: ["Prefer local-only storage.", "Refresh cache explicitly."] },
]

describe("RenderCache", () => {
  test("Given no cached block When rendering Then it stores the formatted block", () => {
    const cache = new RenderCache()
    const block = cache.render({
      sessionID: "session-1",
      contentHash: "hash-1",
      sections: firstSections,
    })

    expect(block).toBe(formatMemoryBlock(firstSections))
    expect(block).toContain("durable background context")
    expect(block).toContain("Do not repeat these memories")
    expect(block).toContain("current user message wins")
    expect(block).toContain("compacted conversation/history may overlap")
  })

  test("Given same session and same hash When rendering again Then it reuses exact block bytes", () => {
    const cache = new RenderCache()
    const first = cache.render({ sessionID: "session-1", contentHash: "hash-1", sections: firstSections })
    const second = cache.render({ sessionID: "session-1", contentHash: "hash-1", sections: changedSections })

    expect(second).toBe(first)
  })

  test("Given same session and changed hash without refresh When rendering Then it returns old block", () => {
    const cache = new RenderCache()
    const first = cache.render({ sessionID: "session-1", contentHash: "hash-1", sections: firstSections })
    const second = cache.render({ sessionID: "session-1", contentHash: "hash-2", sections: changedSections })

    expect(second).toBe(first)
  })

  test("Given same session and changed hash with explicit refresh When rendering Then it updates block", () => {
    const cache = new RenderCache()
    const first = cache.render({ sessionID: "session-1", contentHash: "hash-1", sections: firstSections })
    const refreshed = cache.render({
      sessionID: "session-1",
      contentHash: "hash-2",
      sections: changedSections,
      refresh: true,
    })

    expect(refreshed).not.toBe(first)
    expect(refreshed).toBe(formatMemoryBlock(changedSections))
  })
})
