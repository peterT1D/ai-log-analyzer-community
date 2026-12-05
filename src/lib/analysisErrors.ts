const userMessages = new Set([
  "Log contains sensitive personal data",
  "Log too large (max 20 MB)",
])

// Provider, network, and database errors may include credentials or private data.
export function analysisErrorMessage(error: unknown) {
  return typeof error === "string" && userMessages.has(error)
    ? error
    : "Analysis is temporarily unavailable. Please try again later."
}
