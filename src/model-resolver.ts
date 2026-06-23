import type { ModelRef, ModelResolution } from "./types"

export type ResolveModelInput = Readonly<{
  hookModel?: ModelRef
  defaultModelResolver?: () => Promise<ModelRef | undefined>
  modelOverride?: ModelRef
}>

export async function resolveModel(input: ResolveModelInput): Promise<ModelResolution> {
  if (input.hookModel !== undefined) {
    return { kind: "resolved", model: input.hookModel, source: "hook" }
  }

  const defaultModel = await input.defaultModelResolver?.()
  if (defaultModel !== undefined) {
    return { kind: "resolved", model: defaultModel, source: "opencode-default" }
  }

  if (input.modelOverride !== undefined) {
    return { kind: "resolved", model: input.modelOverride, source: "override" }
  }

  return { kind: "unavailable", reason: "No hook, OpenCode default, or override model available." }
}
