import { pathToFileURL } from 'node:url'

// Only names and validation failures are returned; never echo credentials or URLs.
export function configurationErrors(env = process.env) {
  const errors = []
  const present = key => typeof env[key] === 'string' && Boolean(env[key].trim()) && !/^(replace-with|your-|development-only)/i.test(env[key].trim())
  if (!present('SESSION_SECRET') || Buffer.byteLength(env.SESSION_SECRET || '') < 32) errors.push('SESSION_SECRET must contain at least 32 random bytes, without a placeholder.')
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
  const errors = configurationErrors()
  if (errors.length) {
    for (const error of errors) console.error(error)
    process.exitCode = 1
  } else console.log('Community Edition configuration is valid. AI provider charges may apply.')
}
