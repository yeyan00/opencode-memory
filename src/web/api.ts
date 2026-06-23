import type { LocalMemoryStore } from "../store/local-store"
import type { MemoryRecord, MemoryScope } from "../types"
import {
  parseListRequest,
  parseSearchRequest,
  parseCreateRequest,
  parseUpdateRequest,
  parseDeleteRequest,
} from "./api-schema"

type HTTPMethod = "GET" | "POST" | "PUT" | "DELETE"

export type APIRequest = Readonly<{
  method: HTTPMethod
  path: string
  body: string | null
}>

export type APIResponse = Readonly<{
  status: number
  body: string
  headers?: Record<string, string>
}>

export function createAPIHandler(store: LocalMemoryStore): (request: APIRequest) => Promise<APIResponse> {
  return async (request): Promise<APIResponse> => {
    try {
      if (request.method === "GET" && request.path === "/health") {
        return jsonResponse(200, { status: "ok" })
      }

      if (request.method === "GET" && request.path === "/api/memories") {
        const input = parseListRequest(extractQueryParams(request.path))
        const memories = await store.list(input.scope === undefined ? {} : { scope: input.scope })
        return jsonResponse(200, { memories })
      }

      if (request.method === "GET" && request.path.startsWith("/api/search")) {
        const params = extractQueryParams(request.path)
        const input = parseSearchRequest(params)
        const results = await store.search(input)
        return jsonResponse(200, { memories: results.map((r) => r.record) })
      }

      if (request.method === "POST" && request.path === "/api/memories") {
        if (request.body === null) {
          return errorResponse(400, "Request body required")
        }
        const json = JSON.parse(request.body)
        const input = parseCreateRequest(json)
        const memory = await store.add({
          scope: scopeFromRequest(input.scope),
          content: input.content,
          tags: input.tags,
          source: "web-ui",
        })
        return jsonResponse(201, { memory })
      }

      if (request.method === "PUT" && request.path.startsWith("/api/memories/")) {
        const id = extractIdFromPath(request.path, "/api/memories/")
        if (request.body === null) {
          return errorResponse(400, "Request body required")
        }
        const json = JSON.parse(request.body)
        const input = parseUpdateRequest(id, json)
        const result = await store.update(input)
        if (result.kind === "not-found") {
          return errorResponse(404, "Memory not found")
        }
        return jsonResponse(200, { memory: result.record })
      }

      if (request.method === "DELETE" && request.path.startsWith("/api/memories/")) {
        const id = extractIdFromPath(request.path, "/api/memories/")
        const parsedId = parseDeleteRequest(id)
        const result = await store.delete(parsedId)
        if (result.kind === "not-found") {
          return errorResponse(404, "Memory not found")
        }
        return jsonResponse(200, { deleted: true })
      }

      return errorResponse(404, "Not found")
    } catch (error) {
      if (error instanceof Error && error.name === "ZodError") {
        return errorResponse(400, "Invalid request: " + error.message)
      }
      if (error instanceof SyntaxError) {
        return errorResponse(400, "Invalid JSON")
      }
      return errorResponse(500, "Internal server error")
    }
  }
}

function jsonResponse(status: number, data: unknown): APIResponse {
  return {
    status,
    body: JSON.stringify(data),
    headers: { "Content-Type": "application/json" },
  }
}

function errorResponse(status: number, message: string): APIResponse {
  return {
    status,
    body: JSON.stringify({ error: message }),
    headers: { "Content-Type": "application/json" },
  }
}

function extractQueryParams(path: string): Record<string, string> {
  const queryIndex = path.indexOf("?")
  if (queryIndex === -1) {
    return {}
  }
  const params: Record<string, string> = {}
  const search = path.slice(queryIndex + 1)
  for (const pair of search.split("&")) {
    const [key, value] = pair.split("=")
    if (key !== undefined && value !== undefined) {
      params[key] = decodeURIComponent(value)
    }
  }
  return params
}

function extractIdFromPath(path: string, prefix: string): string {
  return path.slice(prefix.length)
}

function scopeFromRequest(scope: "global" | "user" | "project" | "session"): MemoryScope {
  switch (scope) {
    case "global":
      return { kind: "global" }
    case "user":
      return { kind: "user", userId: "default" }
    case "project":
      return { kind: "project", projectId: "default" }
    case "session":
      return { kind: "session", sessionId: "default" }
    default:
      throw new Error(`Invalid scope: ${scope}`)
  }
}
