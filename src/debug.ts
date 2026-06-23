export function debugLog(message: string, fields: Record<string, unknown> = {}): void {
  if (process.env["OPENCODE_MEMORY_DEBUG"] !== "1") {
    return
  }
  const details = Object.entries(fields).map(([key, value]) => `${key}=${formatValue(value)}`).join(" ")
  const suffix = details.length === 0 ? "" : ` ${details}`
  console.error(`[opencode-memory] ${message}${suffix}`)
}

function formatValue(value: unknown): string {
  if (typeof value === "string") {
    return JSON.stringify(value.length > 180 ? `${value.slice(0, 177)}...` : value)
  }
  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return JSON.stringify(value)
  }
  if (value === undefined) {
    return "undefined"
  }
  return JSON.stringify(value)
}
