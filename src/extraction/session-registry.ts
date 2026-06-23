const extractionSessionIDs = new Set<string>()

export function markExtractionSession(sessionID: string): void {
  extractionSessionIDs.add(sessionID)
}

export function isExtractionSession(sessionID: string): boolean {
  return extractionSessionIDs.has(sessionID)
}
