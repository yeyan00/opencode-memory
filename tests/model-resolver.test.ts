import { describe, expect, test } from "bun:test"

import { resolveModel } from "../src/model-resolver"
import type { ModelRef } from "../src/types"

const hookModel: ModelRef = { providerID: "hook-provider", modelID: "hook-model" }
const defaultModel: ModelRef = { providerID: "default-provider", modelID: "default-model" }
const overrideModel: ModelRef = { providerID: "override-provider", modelID: "override-model" }

describe("resolveModel", () => {
  test("Given hook input has providerID and modelID When resolving Then it returns hook model", async () => {
    const result = await resolveModel({ hookModel, modelOverride: overrideModel })

    expect(result).toEqual({ kind: "resolved", model: hookModel, source: "hook" })
  })

  test("Given no hook model and OpenCode default resolver returns a model When resolving Then it returns OpenCode default", async () => {
    const result = await resolveModel({
      defaultModelResolver: () => Promise.resolve(defaultModel),
      modelOverride: overrideModel,
    })

    expect(result).toEqual({ kind: "resolved", model: defaultModel, source: "opencode-default" })
  })

  test("Given explicit override and no hook or default model When resolving Then it returns override", async () => {
    const result = await resolveModel({
      defaultModelResolver: () => Promise.resolve(undefined),
      modelOverride: overrideModel,
    })

    expect(result).toEqual({ kind: "resolved", model: overrideModel, source: "override" })
  })

  test("Given no model anywhere When resolving Then it returns unavailable without throwing", async () => {
    const result = await resolveModel({
      defaultModelResolver: () => Promise.resolve(undefined),
    })

    expect(result.kind).toBe("unavailable")
  })
})
