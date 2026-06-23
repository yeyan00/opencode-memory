import { z } from "zod"

export const ModelRefSchema = z.object({
  providerID: z.string().min(1),
  modelID: z.string().min(1),
})

export const MemoryConfigSchema = z.object({
  modelOverride: ModelRefSchema.optional(),
})

export type ParsedMemoryConfig = z.infer<typeof MemoryConfigSchema>

export function parseMemoryConfig(input: unknown): ParsedMemoryConfig {
  return MemoryConfigSchema.parse(input)
}
