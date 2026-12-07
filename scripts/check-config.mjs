import { pathToFileURL } from 'node:url'
import { secretValue } from '../src/lib/security.mjs'

// Only names and validation failures are returned; never echo credentials or URLs.
export function configurationErrors(input = process.env, worker = false) {
  const errors = []
  const env = { ...input }
  for (const name of ['DATABASE_URL', 'SESSION_SECRET', 'ENCRYPTION_KEY', 'ENCRYPTION_KEY_PREVIOUS', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'SMTP_PASSWORD', 'GITHUB_CLIENT_SECRET', 'CRON_SECRET']) {
    try { env[name] = secretValue(name, input) } catch { errors.push(`${name}: unable to read secret; configure a value or a readable file, not both.`) }
  }
  const present = key => typeof env[key] === 'string' && Boolean(env[key].trim()) && !/^(replace-with|your-|development-only)/i.test(env[key].trim())
  if (!worker && (!present('SESSION_SECRET') || Buffer.byteLength(env.SESSION_SECRET || '') < 32)) errors.push('SESSION_SECRET must contain at least 32 random bytes, without a placeholder.')
  if (!worker && !/^[a-f0-9]{64}$/i.test(env.ENCRYPTION_KEY || '')) errors.push('ENCRYPTION_KEY must be 32 random bytes encoded as 64 hexadecimal characters.')
  if (env.ENCRYPTION_KEY_PREVIOUS && !/^[a-f0-9]{64}$/i.test(env.ENCRYPTION_KEY_PREVIOUS)) errors.push('ENCRYPTION_KEY_PREVIOUS must be a 64-character hexadecimal key.')
  if (!worker && env.REGISTRATION_MODE && !['closed', 'invite', 'open'].includes(env.REGISTRATION_MODE)) errors.push('REGISTRATION_MODE must be closed, invite, or open.')
  if (env.TRUST_PROXY_HEADERS && !['true', 'false'].includes(env.TRUST_PROXY_HEADERS)) errors.push('TRUST_PROXY_HEADERS must be true or false.')
  if (env.LOG_IP_REDACTION && !['full', 'subnet', 'none'].includes(env.LOG_IP_REDACTION)) errors.push('LOG_IP_REDACTION must be full, subnet, or none.')
  for (const name of ['ANALYSIS_MAX_CONCURRENT_GLOBAL', 'ANALYSIS_MAX_CONCURRENT_PER_USER', 'ANALYSIS_MAX_PER_USER_PER_HOUR', 'ANALYSIS_MAX_PER_USER_PER_DAY', 'ANALYSIS_MAX_GLOBAL_PER_HOUR']) {
    if (env[name] && (!/^\d+$/.test(env[name]) || Number(env[name]) > 1000000)) errors.push(`${name} must be an integer between 0 and 1000000.`)
  }
  for (const [name, maximum] of [['SESSION_TTL_HOURS', 8760], ['AUTH_MAX_CONCURRENT', 100], ['TRUSTED_PROXY_HOPS', 10], ['DATABASE_POOL_MAX', 100]]) {
    if (env[name] && (!/^\d+$/.test(env[name]) || Number(env[name]) < 1 || Number(env[name]) > maximum)) errors.push(`${name} must be a positive integer no greater than ${maximum}.`)
  }
  try {
    const db = new URL(env.DATABASE_URL)
    if (!['postgres:', 'postgresql:'].includes(db.protocol) || !db.hostname || !db.pathname.slice(1) || !db.password || /replace-with/i.test(db.password)) throw new Error()
  } catch { errors.push('DATABASE_URL must be a PostgreSQL connection URL with a database and non-placeholder password.') }
  try {
    const url = new URL(env.APP_URL)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    if (!(url.protocol === 'https:' || (url.protocol === 'http:' && local)) || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new Error()
  } catch { errors.push('APP_URL must be your HTTPS origin, or HTTP localhost for local use, without a path or credentials.') }
  const provider = (env.AI_PROVIDER || 'openai').trim().toLowerCase()
  if (!['openai', 'claude'].includes(provider)) errors.push('AI_PROVIDER must be openai or claude.')
  else if (!present(provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY')) errors.push('The selected AI provider requires its API key. Provider charges may apply.')
  if (env.REQUIRE_EMAIL_VERIFICATION && !['true', 'false'].includes(env.REQUIRE_EMAIL_VERIFICATION)) errors.push('REQUIRE_EMAIL_VERIFICATION must be true or false.')
  const smtp = Boolean(env.SMTP_HOST?.trim() && (env.SMTP_FROM?.trim() || env.SMTP_USER?.trim()) && Boolean(env.SMTP_USER) === Boolean(env.SMTP_PASSWORD))
  if ((env.SMTP_HOST || env.REQUIRE_EMAIL_VERIFICATION === 'true') && !smtp) errors.push('SMTP requires SMTP_HOST, SMTP_FROM (or SMTP_USER), and either both auth credentials or neither.')
  if (smtp && (!Number.isInteger(Number(env.SMTP_PORT || 587)) || Number(env.SMTP_PORT || 587) < 1 || Number(env.SMTP_PORT || 587) > 65535)) errors.push('SMTP_PORT must be a valid port.')
  if (Boolean(env.GITHUB_CLIENT_ID) !== Boolean(env.GITHUB_CLIENT_SECRET)) errors.push('GitHub OAuth requires both GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET.')
  return errors
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const errors = configurationErrors(process.env, process.argv.includes('--worker'))
  if (errors.length) {
    for (const error of errors) console.error(error)
    process.exitCode = 1
  } else console.log('Community Edition configuration is valid. AI provider charges may apply.')
}
