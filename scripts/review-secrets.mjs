import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFileSync } from 'node:fs'

// Scan the publishable working tree, including untracked files. Values are never logged.
let files
try {
  files = (await promisify(execFile)('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8' })).stdout
} catch {
  console.error('Cannot enumerate Git files. Run this review from the repository with Git available.')
  process.exit(1)
}
const candidates = [...new Set(files.split('\0').filter(Boolean))].sort()
const rules = [
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/],
  ['provider/access token', /\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[A-Z0-9]{16}|pdl_(?:live|sdbx)_apikey_[A-Za-z0-9]{20,})\b/],
  ['credential URL', /(?:postgres(?:ql)?|mysql|redis|https?):\/\/[^\s/:]+:([^\s@]+)@/],
  ['assigned credential', /(?:API_KEY|CLIENT_SECRET|SMTP_PASSWORD|SESSION_SECRET|CRON_SECRET|POSTGRES_PASSWORD)["']?[ \t]*(?::|=(?!=))[ \t]*["']?([A-Za-z0-9_+./=-]{16,})/],
]
const findings = []
for (const path of candidates) {
  if (/\.(?:dump|backup|pem|key|p12|pfx|sqlite3?|db|log|sql\.gz)$/i.test(path) || /(^|\/)\.env(?!\.example$)/.test(path)) findings.push({ path, category: 'sensitive file type' })
  let buffer
  try { buffer = readFileSync(path) } catch { continue }
  if (buffer.includes(0)) continue
  buffer.toString('utf8').split('\n').forEach((line, index) => {
    for (const [category, pattern] of rules) {
      const match = pattern.exec(line)
      if (!match) continue
      const value = match[1] || match[0]
      if (category === 'credential URL' && match[0].includes('${')) continue
      if (category === 'assigned credential' && /^[A-Z_]+$/.test(value)) continue
      if (/^(replace-with|your-|test|example|dummy|development-only|\$|\{|process\.|[A-Z_]+\})/i.test(value)) continue
      findings.push({ path, line: index + 1, category })
    }
  })
}
for (const finding of findings) console.log(`${finding.path}${finding.line ? ':' + finding.line : ''}: ${finding.category} (value withheld)`)
console.log(`Scanned ${candidates.length} publishable files; ${findings.length} potential secret findings. Heuristics cannot prove absence of secrets or customer data.`)
if (findings.length) process.exitCode = 1
