export function detectPII(log: string) {

  const patterns = [
    /\b\d{3}-\d{2}-\d{4}\b/, // SSN
    /\b\d{16}\b/, // credit card
    /\b\d{10,15}\b/, // phone numbers
    /password\s*=\s*\S+/i,
    /api[_-]?key\s*=\s*\S+/i
  ]

  return patterns.some(p => p.test(log))

}