import { secretValue } from "./security.mjs"

/** Shared by the proxy and session functions; every installation needs its own key. */
export function getSessionSecret() {
  const configured = secretValue("SESSION_SECRET")
  const encoded = new TextEncoder().encode(configured || "")
  if (!configured?.trim() || encoded.length < 32 || /^(development-only|replace-with|your-)/i.test(configured.trim())) {
    throw new Error("SESSION_SECRET must be configured with at least 32 bytes")
  }
  return encoded
}
