export function sanitizeLog(input: string) {
  if (!input) return input

  let log = input

  // Email addresses
  log = log.replace(
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    "[EMAIL]"
  )

  // IPv4 addresses
  log = log.replace(
    /\b\d{1,3}(\.\d{1,3}){3}\b/g,
    (ip) => anonymizeIP(ip)
  )

  // IPv6 addresses
  log = log.replace(
    /\b([a-f0-9:]+:+)+[a-f0-9]+\b/gi,
    "[IPV6]"
  )

  // Authorization headers / tokens
  log = log.replace(
    /(authorization:?\s*)(bearer\s+)?[a-z0-9\-_\.]+/gi,
    "$1[TOKEN]"
  )

  // Session IDs
  log = log.replace(
    /(session[_-]?id=)[a-z0-9]+/gi,
    "$1[SESSION]"
  )

  // JWT tokens
  log = log.replace(
    /\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\b/g,
    "[JWT]"
  )

  return log
}

function anonymizeIP(ip: string) {
  const parts = ip.split(".")
  if (parts.length !== 4) return "[IP]"
  return `${parts[0]}.${parts[1]}.${parts[2]}.0`
}