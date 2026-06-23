import { describe, expect, test } from "bun:test"
import {
  parseListRequest,
  parseSearchRequest,
  parseCreateRequest,
  parseUpdateRequest,
  parseDeleteRequest,
} from "../../src/web/api-schema"

describe("API Schema", () => {
  describe("parseListRequest", () => {
    test("parses valid scope filter", () => {
      const result = parseListRequest({ scope: "global" })
      expect(result).toEqual({ scope: { kind: "global" } })
    })

    test("parses empty request", () => {
      const result = parseListRequest({})
      expect(result).toEqual({})
    })

    test("rejects invalid scope", () => {
      expect(() => parseListRequest({ scope: "invalid" })).toThrow()
    })
  })

  describe("parseSearchRequest", () => {
    test("parses valid query", () => {
      const result = parseSearchRequest({ q: "test query" })
      expect(result).toEqual({ query: "test query" })
    })

    test("rejects missing query", () => {
      expect(() => parseSearchRequest({})).toThrow()
    })
  })

  describe("parseCreateRequest", () => {
    test("parses valid memory", () => {
      const result = parseCreateRequest({
        scope: "project",
        content: "Test content",
        tags: ["test"],
      })
      expect(result.content).toBe("Test content")
      expect(result.tags).toEqual(["test"])
    })

    test("rejects missing content", () => {
      expect(() => parseCreateRequest({ scope: "global" })).toThrow()
    })
  })

  describe("parseUpdateRequest", () => {
    test("parses valid update", () => {
      const result = parseUpdateRequest("mem_123", {
        content: "Updated",
        tags: ["updated"],
      })
      expect(result.id).toBe("mem_123")
      expect(result.content).toBe("Updated")
    })

    test("rejects missing content", () => {
      expect(() => parseUpdateRequest("mem_123", { tags: [] })).toThrow()
    })
  })

  describe("parseDeleteRequest", () => {
    test("parses valid id", () => {
      const result = parseDeleteRequest("mem_123")
      expect(result).toBe("mem_123")
    })

    test("rejects empty id", () => {
      expect(() => parseDeleteRequest("")).toThrow()
    })
  })
})
