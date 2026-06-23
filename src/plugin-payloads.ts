import type { ManagerAddMemoryInput, ManagerListMemoryInput, ManagerSearchMemoryInput } from "./manager"
import type { MessagesTransformOutput } from "./types"

export type MemoryToolMode = "add" | "search" | "list" | "delete"

export type TextCompleteOutput = Readonly<{
  text?: unknown
}>

export type ParsedTool =
  | Readonly<{ mode: "add"; input: ManagerAddMemoryInput }>
  | Readonly<{ mode: "search"; input: ManagerSearchMemoryInput }>
  | Readonly<{ mode: "list"; input: ManagerListMemoryInput }>
  | Readonly<{ mode: "delete"; id: string }>

export function parseToolPayload(payload: unknown): ParsedTool | undefined {
  if (!isRecord(payload)) return undefined
  const tool = payload as ToolPayload
  if (!isToolMode(tool.mode)) return undefined
  switch (tool.mode) {
    case "add":
      return typeof tool.content === "string" ? { mode: "add", input: { content: tool.content } } : undefined
    case "search":
      return typeof tool.query === "string" ? { mode: "search", input: { query: tool.query } } : undefined
    case "list":
      return { mode: "list", input: {} }
    case "delete":
      return typeof tool.id === "string" ? { mode: "delete", id: tool.id } : undefined
    default:
      return assertNever(tool.mode)
  }
}

export function parseChatPayload(payload: unknown): ChatPayload & { sessionID: string; prompt: string } | undefined {
  if (!isRecord(payload)) return undefined
  const chat = payload as ChatPayload
  return typeof chat.sessionID === "string" && typeof chat.prompt === "string"
    ? { sessionID: chat.sessionID, prompt: chat.prompt }
    : undefined
}

export function parseSystemPayload(payload: unknown): SystemPayload & { sessionID: string; refresh?: boolean } | undefined {
  if (!isRecord(payload)) return undefined
  const system = payload as SystemPayload
  if (typeof system.sessionID !== "string") return undefined
  return typeof system.refresh === "boolean" ? { sessionID: system.sessionID, refresh: system.refresh } : { sessionID: system.sessionID }
}

export function parseMessagesPayload(payload: unknown): Readonly<{ refresh?: boolean }> | undefined {
  if (!isRecord(payload)) return {}
  const messages = payload as MessagesPayload
  return typeof messages.refresh === "boolean" ? { refresh: messages.refresh } : {}
}

export function parseTextCompletePayload(payload: unknown, output: unknown): Readonly<{ sessionID: string; text: string }> | undefined {
  if (!isRecord(payload) || !isRecord(output)) return undefined
  const textPayload = payload as TextCompletePayload
  const textOutput = output as TextCompleteOutput
  return typeof textPayload.sessionID === "string" && typeof textOutput.text === "string"
    ? { sessionID: textPayload.sessionID, text: textOutput.text }
    : undefined
}

export function parseIdleEvent(payload: unknown): IdleEvent & { sessionID: string } | undefined {
  if (!isRecord(payload)) return undefined
  const wrapped = payload as EventPayload
  const eventPayload = wrapped.event === undefined ? payload : wrapped.event
  if (!isRecord(eventPayload)) return undefined
  const event = eventPayload as IdleEvent
  if (event.type !== "session.idle") return undefined
  if (typeof event.sessionID === "string") return { sessionID: event.sessionID }
  const properties = event.properties
  return isRecord(properties) && typeof properties["sessionID"] === "string" ? { sessionID: properties["sessionID"] } : undefined
}

export function isSystemOutput(value: unknown): value is { system: string } {
  return isRecord(value) && typeof value["system"] === "string"
}

export function isMessagesOutput(value: unknown): value is MessagesTransformOutput {
  return isRecord(value) && Array.isArray(value["messages"])
}

type ToolPayload = Readonly<{
  mode?: unknown
  content?: unknown
  query?: unknown
  id?: unknown
  scope?: unknown
}>

type ChatPayload = Readonly<{
  sessionID?: unknown
  prompt?: unknown
}>

type SystemPayload = Readonly<{
  sessionID?: unknown
  refresh?: unknown
}>

type TextCompletePayload = Readonly<{
  sessionID?: unknown
}>

type MessagesPayload = Readonly<{
  refresh?: unknown
}>

type IdleEvent = Readonly<{
  type?: unknown
  sessionID?: unknown
  properties?: unknown
}>

type EventPayload = Readonly<{
  event?: unknown
}>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function isToolMode(value: unknown): value is MemoryToolMode {
  return value === "add" || value === "search" || value === "list" || value === "delete"
}

function assertNever(value: never): never {
  throw new Error(`Unhandled memory plugin variant: ${JSON.stringify(value)}`)
}
