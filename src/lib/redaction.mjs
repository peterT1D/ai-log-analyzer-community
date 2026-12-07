import ipaddr from 'ipaddr.js'

/** Best-effort redaction, shared by manual ingestion, monitoring and delivery. */
export function sanitizeLog(input, policy = process.env.LOG_IP_REDACTION || 'full') {
  if (!input) return input
  let log = input
  log = log.replace(/-----BEGIN (?:[A-Z ]*PRIVATE KEY)-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[PRIVATE KEY]')
  log = log.replace(/\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|amqps?):\/\/[^\s"'<>]+/gi, '[DATABASE URL]')
  log = log.replace(/\b(?:authorization|proxy-authorization|cookie|set-cookie)\s*:\s*[^\r\n]+/gi, '[CREDENTIAL HEADER]')
  log = log.replace(/(["']?(?:password|passwd|pwd|aws_secret_access_key|aws_access_key_id|private_key|webhook_url|webhook_secret|smtp_password|connection_string|api[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|secret|client[_-]?secret|authorization|cookie|session(?:[_-]?id)?|token)["']?\s*[:=]\s*)(?!\[REDACTED\])(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;&}\]]+)/gi, '$1[REDACTED]')
  log = log.replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[JWT]')
  log = log.replace(/\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16}|la_[a-f0-9]{64})\b/g, '[API KEY]')
  log = log.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[EMAIL]')
  log = log.replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[PERSONAL ID]')
  log = log.replace(/\b\d{10,16}\b/g, '[PERSONAL NUMBER]')
  if (policy !== 'none') {
    log = log.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, value => {
      if (!ipaddr.isValid(value)) return value
      return policy === 'subnet' ? value.split('.').slice(0, 3).join('.') + '.0' : '[IP]'
    })
    log = log.replace(/[a-f0-9]*:[a-f0-9:.]*:[a-f0-9:.]+/gi, value => {
      try { return ipaddr.parse(value).kind() === 'ipv6' ? '[IPV6]' : value } catch { return value }
    })
  }
  return log
}

export function sanitizeValue(value) {
  if (typeof value === 'string') return sanitizeLog(value)
  if (Array.isArray(value)) return value.map(sanitizeValue)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitizeValue(item)]))
  return value
}
