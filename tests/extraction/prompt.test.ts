import { describe, expect, test } from "bun:test"

import { buildExtractionPrompt } from "../../src/extraction/prompt"

describe("buildExtractionPrompt", () => {
  test("Given extraction context When building prompt Then it includes Markdown context sections", () => {
    // Given: a session turn with previous memory, assistant response, and tools.
    const prompt = buildExtractionPrompt({
      sessionID: "session-1",
      previousMemories: [
        { id: "mem_tests", scope: { kind: "project", projectId: "default" }, content: "Use Bun for tests.", tags: ["tests"], source: "auto-extraction" },
        { id: "mem_style", scope: { kind: "user", userId: "default" }, content: "Keep replies concise.", tags: ["style"], source: "manual" },
      ],
      request: "Please add automatic memory capture.",
      assistantResponse: "Implemented a fail-open extractor.",
      toolsUsed: ["read(package.json)", "edit(src/manager.ts)"],
    })

    // When/Then: the prompt follows the expected opencode-mem-style Markdown sections.
    expect(prompt).toContain("## Previous Memory Context")
    expect(prompt).toContain("- id: mem_tests")
    expect(prompt).toContain("scope: project/default")
    expect(prompt).toContain("content: Use Bun for tests.")
    expect(prompt).toContain("source: auto-extraction")
    expect(prompt).toContain("## User Request")
    expect(prompt).toContain("Please add automatic memory capture.")
    expect(prompt).toContain("## Assistant Response")
    expect(prompt).toContain("Implemented a fail-open extractor.")
    expect(prompt).toContain("## Tools Used")
    expect(prompt).toContain("- read(package.json)")
  })

  test("Given extraction context When building prompt Then it includes durable capture, compact-overlap skip, scope, tag, and language rules", () => {
    // Given: a minimal session turn.
    const prompt = buildExtractionPrompt({
      sessionID: "session-1",
      previousMemories: [],
      request: "记住我喜欢中文回答。",
      assistantResponse: "好的，我会用中文回答。",
      toolsUsed: [],
    })

    // When/Then: rules are explicit without relying on exact prompt wording.
    expect(prompt).toContain("durable")
    expect(prompt).toContain("future-use")
    expect(prompt).toContain("Skip")
    expect(prompt).toContain("conversation recaps")
    expect(prompt).toContain("compact")
    expect(prompt).toContain("global")
    expect(prompt).toContain("user")
    expect(prompt).toContain("project")
    expect(prompt).toContain("session")
    expect(prompt).toContain("tags")
    expect(prompt).toContain("same language")
    expect(prompt).toContain("add")
    expect(prompt).toContain("update")
    expect(prompt).toContain("noop")
  })

  test("Given remember/test wording When building prompt Then it instructs normalization into reusable requirements", () => {
    // Given: a user asks to remember a testing practice.
    const prompt = buildExtractionPrompt({
      sessionID: "session-1",
      previousMemories: [],
      request: "请记住：这个项目需要真实运行测试。",
      assistantResponse: "好的，我会记住。",
      toolsUsed: [],
    })

    // When/Then: the model is instructed to save durable facts, not request wording.
    expect(prompt).toContain("Rewrite")
    expect(prompt).toContain("remember")
    expect(prompt).toContain("durable fact statements")
    expect(prompt).toContain("reusable project testing requirement")
    expect(prompt).toContain("one-off test run")
  })
})
