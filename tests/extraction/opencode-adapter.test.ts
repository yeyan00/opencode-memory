import { describe, expect, test } from "bun:test"

import { createOpenCodeExtractor } from "../../src/extraction/opencode-adapter"
import type { ModelRef } from "../../src/types"

type TextPromptPart = Readonly<{ type: "text"; text: string }>
type CreateInput = Readonly<{
  body?: Readonly<{ parentID?: string; title?: string }>
  query?: Readonly<{ directory?: string }>
}>
type PromptInput = Readonly<{
  path: Readonly<{ id: string }>
  query?: Readonly<{ directory?: string }>
  body?: Readonly<{
    system?: string
    model?: ModelRef
    tools?: Readonly<Record<string, boolean>>
    parts: readonly TextPromptPart[]
    noReply?: boolean
  }>
}>
type FakeOpenCodeClient = Readonly<{
  session: Readonly<{
    create: (input: CreateInput) => Promise<unknown>
    prompt: (input: PromptInput) => Promise<unknown>
  }>
}>

describe("createOpenCodeExtractor", () => {
  test("Given no model override When extracting Then prompt omits model and noReply using SDK call shape", async () => {
    // Given: a fake OpenCode client that captures SDK-shaped create and prompt calls.
    const createCalls: CreateInput[] = []
    const promptCalls: PromptInput[] = []
    const client: FakeOpenCodeClient = {
      session: {
        create: (input) => {
          createCalls.push(input)
          return Promise.resolve({ data: { id: "ses_extract" } })
        },
        prompt: (input) => {
          promptCalls.push(input)
          return Promise.resolve({ data: { info: { structured: { operations: [] } } } })
        },
      },
    }

    // When: extracting without an explicit model override.
    const extractor = createOpenCodeExtractor({ client, directory: "C:/repo" })
    const result = await extractor.extract({
      sessionID: "session-1",
      previousMemories: [],
      request: "Remember Bun tests.",
      assistantResponse: "Noted.",
      toolsUsed: [],
    })

    // Then: extraction uses a separate SDK session and asks OpenCode to choose the model.
    expect(result).toEqual({ kind: "no-operations" })
    expect(createCalls).toHaveLength(1)
    expect(createCalls[0]?.body?.title).toContain("opencode-memory extraction")
    expect(createCalls[0]?.query?.directory).toBe("C:/repo")
    expect(promptCalls).toHaveLength(1)
    expect(promptCalls[0]?.path.id).toBe("ses_extract")
    expect(promptCalls[0]?.query?.directory).toBe("C:/repo")
    expect(promptCalls[0]?.body?.model).toBeUndefined()
    expect(promptCalls[0]?.body).not.toHaveProperty("format")
    expect(promptCalls[0]?.body).not.toHaveProperty("noReply")
    expect(promptCalls[0]).not.toHaveProperty("noReply")
  })

  test("Given model override and valid structured capture When extracting Then body includes model and returns parsed operations", async () => {
    // Given: a fake OpenCode client returning structured output.
    const model: ModelRef = { providerID: "openai", modelID: "gpt-test" }
    const promptCalls: PromptInput[] = []
    const client: FakeOpenCodeClient = {
      session: {
        create: () => Promise.resolve({ id: "ses_extract" }),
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
                      content: "Always run typecheck before completion.",
                      tags: ["verification"],
                      confidence: 0.9,
                    },
                  ],
                },
              },
            },
          })
        },
      },
    }

    // When: extracting with an explicit model override.
    const extractor = createOpenCodeExtractor({ client, model })
    const result = await extractor.extract({
      sessionID: "session-1",
      previousMemories: [],
      request: "Always typecheck.",
      assistantResponse: "I will typecheck before completion.",
      toolsUsed: [],
    })

    // Then: the override is passed in the SDK body and structured output is parsed.
    expect(promptCalls[0]?.body?.model).toEqual(model)
    expect(result.kind).toBe("captured")
    if (result.kind === "captured") {
      const operation = result.operations[0]
      expect(operation?.type).toBe("add")
      if (operation?.type === "add") {
        expect(operation.content).toBe("Always run typecheck before completion.")
      }
    }
  })

  test("Given text part JSON capture When extracting Then it parses operations from the assistant text", async () => {
    // Given: a fake OpenCode client returning JSON in assistant text parts.
    const client: FakeOpenCodeClient = {
      session: {
        create: () => Promise.resolve({ id: "ses_extract" }),
        prompt: () =>
          Promise.resolve({
            info: {},
            parts: [
              {
                type: "text",
                text: JSON.stringify({
                  operations: [
                    {
                      type: "add",
                      scope: { kind: "session", sessionId: "ses_source" },
                      content: "Prefer focused adapter regression tests.",
                      confidence: 0.86,
                    },
                  ],
                }),
              },
            ],
          }),
      },
    }

    // When: extracting from a response without structured output.
    const result = await createOpenCodeExtractor({ client }).extract({
      sessionID: "session-1",
      previousMemories: [],
      request: "Use focused tests.",
      assistantResponse: "I will add a focused adapter test.",
      toolsUsed: [],
    })

    // Then: JSON text is parsed as the extraction payload.
    expect(result.kind).toBe("captured")
    if (result.kind === "captured") {
      const operation = result.operations[0]
      expect(operation?.type).toBe("add")
      if (operation?.type === "add") {
        expect(operation.content).toBe("Prefer focused adapter regression tests.")
      }
    }
  })

  test("Given client failure or malformed output When extracting Then it fails open", async () => {
    // Given: two clients representing runtime and shape failures.
    const throwingClient: FakeOpenCodeClient = {
      session: {
        create: () => Promise.resolve({ id: "ses_extract" }),
        prompt: () => Promise.reject(new Error("OpenCode unavailable")),
      },
    }
    const malformedClient: FakeOpenCodeClient = {
      session: {
        create: () => Promise.resolve({ id: "ses_extract" }),
        prompt: () => Promise.resolve({ data: { info: { structured: { operations: [{ type: "bad" }] } } } }),
      },
    }

    // When: extraction cannot produce valid operations.
    const thrown = await createOpenCodeExtractor({ client: throwingClient }).extract({
      sessionID: "session-1",
      previousMemories: [],
      request: "capture",
      assistantResponse: "capture",
      toolsUsed: [],
    })
    const malformed = await createOpenCodeExtractor({ client: malformedClient }).extract({
      sessionID: "session-1",
      previousMemories: [],
      request: "capture",
      assistantResponse: "capture",
      toolsUsed: [],
    })

    // Then: both cases return no operations without throwing.
    expect(thrown).toEqual({ kind: "no-operations" })
    expect(malformed).toEqual({ kind: "no-operations" })
  })
})
