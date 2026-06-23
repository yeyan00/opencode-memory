import type { LocalMemoryStore } from "../store/local-store"
import { createAPIHandler } from "./api"
import { renderUI } from "./ui-html"

const DEFAULT_HOST = "127.0.0.1"
const DEFAULT_PORT = 3765

let serverInstance: MemoryServer | undefined

export type MemoryServer = {
  start: () => Promise<string>
  stop: () => Promise<void>
  getURL: () => string
}

export function getMemoryServer(store: LocalMemoryStore): MemoryServer {
  if (serverInstance === undefined) {
    serverInstance = createMemoryServer(store)
  }
  return serverInstance
}

export async function stopMemoryServer(): Promise<void> {
  if (serverInstance !== undefined) {
    await serverInstance.stop()
    serverInstance = undefined
  }
}

function createMemoryServer(store: LocalMemoryStore): MemoryServer {
  const handler = createAPIHandler(store)
  let server: ReturnType<typeof Bun.serve> | undefined
  let url = ""

  const host = process.env["OPENCODE_MEMORY_WEB_HOST"] ?? DEFAULT_HOST
  const port = parseInt(process.env["OPENCODE_MEMORY_WEB_PORT"] ?? String(DEFAULT_PORT), 10)

  return {
    start: async (): Promise<string> => {
      if (server !== undefined) {
        return url
      }

      server = Bun.serve({
        hostname: host,
        port: port,
        fetch: async (request): Promise<Response> => {
          const requestURL = new URL(request.url)
          const pathname = requestURL.pathname

          // Serve UI at root
          if (request.method === "GET" && pathname === "/") {
            return new Response(renderUI(), {
              headers: { "Content-Type": "text/html" },
            })
          }

          // API routes
          if (pathname.startsWith("/api/") || pathname === "/health") {
            const body = request.method !== "GET" && request.method !== "DELETE"
              ? await request.text()
              : null
            const path = requestURL.search === "" ? pathname : `${pathname}${requestURL.search}`

            const response = await handler({
              method: request.method as "GET" | "POST" | "PUT" | "DELETE",
              path,
              body,
            })

            return new Response(response.body, {
              status: response.status,
              headers: response.headers ?? { "Content-Type": "application/json" },
            })
          }

          return new Response("Not found", { status: 404 })
        },
      })

      url = `http://${host}:${server.port}`
      return url
    },

    stop: async (): Promise<void> => {
      if (server !== undefined) {
        server.stop()
        server = undefined
        url = ""
      }
    },

    getURL: (): string => url,
  }
}
