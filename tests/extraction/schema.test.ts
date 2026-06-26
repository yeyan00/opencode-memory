import { describe, expect, test } from "bun:test"

import { parseExtractionText } from "../../src/extraction/schema"

describe("parseExtractionText", () => {
  test("Given valid add and noop operations When parsing JSON Then it returns scoped operations", () => {
    // Given: an extraction response with one add and one noop operation.
    const response = JSON.stringify({
      operations: [
        {
          type: "add",
          scope: { kind: "project", projectId: "default" },
          content: "Use Bun for tests in this repository.",
          tags: ["tooling", "tests"],
          confidence: 0.92,
        },
        { type: "noop", reason: "No durable preference in the assistant reply." },
      ],
    })

    // When: parsing the response at the LLM boundary.
    const result = parseExtractionText(response)

    // Then: parsed operations preserve add/noop intent and scope.
    expect(result.kind).toBe("captured")
    if (result.kind === "captured") {
      expect(result.operations).toEqual([
        {
          type: "add",
          scope: { kind: "project", projectId: "default" },
          content: "Use Bun for tests in this repository.",
          tags: ["tests", "tooling"],
          confidence: 0.92,
        },
        { type: "noop", reason: "No durable preference in the assistant reply." },
      ])
    }
  })

  test("Given shorthand scope from model output When parsing JSON Then it normalizes to scoped object", () => {
    // Given: the real extraction model may return shorthand scope strings.
    const response = JSON.stringify({
      operations: [
        {
          type: "add",
          scope: "project",
          content: "Real opencode run should verify automatic memory extraction writes project memory.",
          tags: ["memory-extraction"],
          confidence: 0.95,
        },
      ],
    })

    // When: parsing the response at the LLM boundary.
    const result = parseExtractionText(response)

    // Then: the shorthand scope is normalized instead of rejected.
    expect(result.kind).toBe("captured")
    if (result.kind === "captured") {
      expect(result.operations[0]).toEqual({
        type: "add",
        scope: { kind: "project", projectId: "default" },
        content: "Real opencode run should verify automatic memory extraction writes project memory.",
        tags: ["memory-extraction"],
        confidence: 0.95,
      })
    }
  })

  test("Given update operation When parsing JSON Then it returns normalized update operation", () => {
    // Given: an extraction response that updates an existing memory instead of adding a duplicate.
    const response = JSON.stringify({
      operations: [
        {
          type: "update",
          id: "mem_existing",
          content: "Use Bun for tests and typecheck before completion.",
          tags: ["tests", "tooling", "tests"],
          confidence: 0.91,
        },
      ],
    })

    // When: parsing the response at the LLM boundary.
    const result = parseExtractionText(response)

    // Then: the update operation is captured and tags are deduplicated.
    expect(result.kind).toBe("captured")
    if (result.kind === "captured") {
      expect(result.operations).toEqual([
        {
          type: "update",
          id: "mem_existing",
          content: "Use Bun for tests and typecheck before completion.",
          tags: ["tests", "tooling"],
          confidence: 0.91,
        },
      ])
    }
  })

  test("Given single operation object When parsing JSON Then it wraps it as operations array", () => {
    // Given: real extraction models may return the operation object directly.
    const response = JSON.stringify({
      type: "add",
      scope: "user",
      content: "User prefers direct concise answers.",
      tags: ["style"],
      confidence: 0.88,
    })

    // When: parsing the response.
    const result = parseExtractionText(response)

    // Then: the parser accepts the singleton operation for compatibility.
    expect(result.kind).toBe("captured")
    if (result.kind === "captured") {
      expect(result.operations).toEqual([
        {
          type: "add",
          scope: { kind: "user", userId: "default" },
          content: "User prefers direct concise answers.",
          tags: ["style"],
          confidence: 0.88,
        },
      ])
    }
  })

  test("Given invalid JSON When parsing Then it fails open with no operations", () => {
    // Given: malformed model output.
    const response = "not json"

    // When: parsing the response.
    const result = parseExtractionText(response)

    // Then: the boundary fails open instead of throwing.
    expect(result).toEqual({ kind: "no-operations" })
  })

  test("Given fenced JSON When parsing Then it extracts and parses the fenced object", () => {
    // Given: a common Markdown fenced JSON response.
    const response = [
      "Here is the extraction:",
      "```json",
      JSON.stringify({
        operations: [
          {
            type: "add",
            scope: { kind: "user", userId: "default" },
            content: "User prefers concise status updates.",
            tags: ["communication"],
            confidence: 0.8,
          },
        ],
      }),
      "```",
    ].join("\n")

    // When: parsing the fenced output.
    const result = parseExtractionText(response)

    // Then: the add operation is captured.
    expect(result.kind).toBe("captured")
    if (result.kind === "captured") {
      expect(result.operations[0]).toEqual({
        type: "add",
        scope: { kind: "user", userId: "default" },
        content: "User prefers concise status updates.",
        tags: ["communication"],
        confidence: 0.8,
      })
    }
  })
})
