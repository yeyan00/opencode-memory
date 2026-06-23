import { renderMemoryBlock } from "./memory-injection"
import type { RenderCacheEntry, RenderInput } from "./types"

/** Session keyed cache; mutation is the purpose of this type. */
export class RenderCache {
  readonly #entries = new Map<string, RenderCacheEntry>()

  render(input: RenderInput): string {
    const existing = this.#entries.get(input.sessionID)
    if (existing === undefined) {
      return this.#store(input, 1)
    }

    if (existing.hash === input.contentHash || input.refresh !== true) {
      return existing.block
    }

    return this.#store(input, existing.generation + 1)
  }

  get(sessionID: string): RenderCacheEntry | undefined {
    return this.#entries.get(sessionID)
  }

  #store(input: RenderInput, generation: number): string {
    const block = renderMemoryBlock(input)
    this.#entries.set(input.sessionID, {
      hash: input.contentHash,
      block,
      renderedAt: generation,
      generation,
    })
    return block
  }
}
