// Requires an EMPTY disposable database named ce_integration_test on loopback.
// Run after npm run build. Provider and SMTP traffic goes to local test servers.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import http from 'node:http'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { migrate, rotateCredentials } from './migrate.mjs'
import { hashToken, decryptCredential } from '../src/lib/security.mjs'
import { reserveAnalysis, releaseAnalysis } from '../src/lib/analysisLimits.mjs'
import { cleanupSecurityRecords } from './security-cleanup.mjs'
import { loadTs } from '../tests/helpers/load-ts.mjs'

const databaseUrl = new URL(process.env.DATABASE_URL || 'postgresql://invalid')
if (databaseUrl.pathname !== '/ce_integration_test' || !['127.0.0.1', 'localhost', '[::1]'].includes(databaseUrl.hostname)) throw new Error('Use an empty, disposable ce_integration_test database on loopback')
const pool = new pg.Pool({ connectionString: databaseUrl.href })
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))
let providerCalls = 0, emailCount = 0, failProvider = false
const emails = []
const providerKinds = new Set()
const report = { summary: 'Database is unavailable', severity: 'high', root_cause: 'Connection refused', confidence: 0.8,
  remediation_steps: [{ action: 'Inspect database', purpose: 'Find outage', verify: 'Review health', rollback: 'No changes' }], evidence: ['ERROR postgres connection refused'], uncertainties: ['Cause unconfirmed'] }
const ai = http.createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  const payload = JSON.parse(body)
  const claude = req.url === '/v1/messages'
  providerKinds.add(claude ? 'claude' : 'openai')
  providerCalls++
  res.setHeader('content-type', 'application/json')
  if (failProvider) { res.statusCode = 503; res.end(JSON.stringify({ error: { message: 'Test failure' } })); return }
  if (claude) {
    assert.equal(req.headers['anthropic-version'], '2026-10-21')
    assert.equal(payload.output_config.format.type, 'json_schema')
  } else assert.equal(payload.response_format.type, 'json_object')
  const text = JSON.stringify(report)
  res.end(JSON.stringify(claude ? { content: [{ type: 'text', text }], stop_reason: 'end_turn' } : { choices: [{ message: { content: text }, finish_reason: 'stop' }] }))
})
const smtp = net.createServer(socket => {
  socket.write('220 localhost ESMTP\r\n')
  let buffer = '', dataMode = false, mail = ''
  socket.on('data', chunk => {
    buffer += chunk.toString()
    for (;;) {
      const index = buffer.indexOf('\r\n')
      if (index < 0) break
      const line = buffer.slice(0, index); buffer = buffer.slice(index + 2)
      if (dataMode) { if (line === '.') { dataMode = false; emailCount++; emails.push(mail.replace(/=\r?\n/g, '').replace(/=3D/g, '=')); mail = ''; socket.write('250 queued\r\n') } else mail += line + '\n'; continue }
      if (/^EHLO/i.test(line)) socket.write('250 localhost\r\n')
      else if (/^DATA/i.test(line)) { dataMode = true; socket.write('354 send data\r\n') }
      else if (/^QUIT/i.test(line)) socket.end('221 bye\r\n')
      else socket.write('250 ok\r\n')
    }
  })
})
let app, worker, userId, verifiedUserId, invitedUserId, adminCreatedUserId
const children = new Set()
async function stop(child) {
  if (!child || child.exitCode !== null) return
  const ended = once(child, 'exit')
  child.kill('SIGTERM')
  const timeout = setTimeout(() => child.kill('SIGKILL'), 5000)
  await ended
  clearTimeout(timeout)
  children.delete(child)
}
function start(args, env) {
  const child = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
  // Avoid dumping server errors that might contain credentials or request details.
  child.stdout.on('data', () => {}); child.stderr.on('data', () => {})
  children.add(child)
  return child
}
async function until(check, label) {
  for (let i = 0; i < 200; i++) {
    const result = await check()
    if (result) return result
    await sleep(100)
  }
  throw new Error(`Timed out: ${label}`)
}
try {
  const baseline = await readFile(new URL('../database/migrations/0001_initial.sql', import.meta.url), 'utf8')
  await pool.query(baseline)
  assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM users')).rows[0].n, 0, 'Test database must be empty')
  // Reproduce a v1.0.0 installation before upgrading; never use customer data.
  const legacy = (await pool.query("INSERT INTO users (email, password_hash, webhook_url, webhook_secret, notification_url) VALUES ('legacy@example.invalid', 'test-only-unused-hash', 'https://example.invalid/test-only-path', 'test-only-signing-secret', 'https://example.invalid/test-only-notify') RETURNING id")).rows[0]
  const legacyIncident = (await pool.query("INSERT INTO incidents (user_id, title, summary, severity, root_cause, share_token) VALUES ($1, 'Legacy', 'Test', 'low', 'Test', $2) RETURNING id", [legacy.id, 'a'.repeat(64)])).rows[0]
  const migration = await pool.connect()
  try {
    delete process.env.ENCRYPTION_KEY; delete process.env.ENCRYPTION_KEY_FILE
    await assert.rejects(() => migrate(migration))
    assert.equal((await pool.query("SELECT to_regclass('sessions') AS t")).rows[0].t, null, 'Failed migration must roll back DDL')
    process.env.ENCRYPTION_KEY = 'ab'.repeat(32)
    await migrate(migration)
    await migrate(migration)
    const saved = (await pool.query('SELECT webhook_url, webhook_secret FROM users WHERE id = $1', [legacy.id])).rows[0]
    assert.ok(saved.webhook_url.startsWith('enc:v1:'))
    assert.equal(decryptCredential(saved.webhook_secret), 'test-only-signing-secret')
    const shared = (await pool.query('SELECT share_token, share_token_hash FROM incidents WHERE id = $1', [legacyIncident.id])).rows[0]
    assert.equal(shared.share_token, null)
    assert.equal(shared.share_token_hash, hashToken('a'.repeat(64)))
    process.env.ENCRYPTION_KEY_PREVIOUS = process.env.ENCRYPTION_KEY
    process.env.ENCRYPTION_KEY = 'cd'.repeat(32)
    await migration.query('BEGIN'); await rotateCredentials(migration); await migration.query('COMMIT')
    delete process.env.ENCRYPTION_KEY_PREVIOUS
    assert.equal(decryptCredential((await pool.query('SELECT webhook_secret FROM users WHERE id = $1', [legacy.id])).rows[0].webhook_secret), 'test-only-signing-secret')
    process.env.ENCRYPTION_KEY = 'ab'.repeat(32)
  } finally { migration.release() }
  await pool.query('DELETE FROM users WHERE id = $1', [legacy.id])
  const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8')
  await pool.query(schema)
  await pool.query(schema)
  const columns = (await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'users'")).rows.map(row => row.column_name)
  for (const column of ['plan', 'credit_balance', 'paddle_customer_id', 'paddle_subscription_id', 'paddle_status']) assert.ok(!columns.includes(column))
  assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_name IN ('credit_purchases', 'paddle_webhook_events')")).rows[0].n, 0)
  const aiPort = await listen(ai), smtpPort = await listen(smtp)
  const reservation = net.createServer()
  const appPort = await listen(reservation)
  await new Promise(resolve => reservation.close(resolve))
  const origin = `http://127.0.0.1:${appPort}`
  const env = { ...process.env, NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(appPort), APP_URL: origin,
    SESSION_SECRET: 'test-only-session-secret-with-more-than-32-bytes', ENCRYPTION_KEY: 'ab'.repeat(32), REGISTRATION_MODE: 'open', OPENAI_API_KEY: 'test-only', ANTHROPIC_API_KEY: 'test-only',
    CE_TEST_PROVIDER_ORIGIN: `http://127.0.0.1:${aiPort}`, REQUIRE_EMAIL_VERIFICATION: 'false',
    SMTP_HOST: '', SMTP_USER: '', SMTP_PASSWORD: '', SMTP_FROM: '', CRON_SECRET: 'test-only-cron' }
  const preload = new URL('./test-provider-preload.mjs', import.meta.url).pathname
  let cookie = ''
  async function request(path, body, method = body === undefined ? 'GET' : 'POST', authenticated = true) {
    return fetch(origin + path, { method, redirect: 'manual', headers: { ...(authenticated && cookie ? { cookie } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  }
  async function startApp(provider, overrides = {}) {
    await stop(app)
    app = start(['--import', preload, 'node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(appPort)], { ...env, AI_PROVIDER: provider, ...overrides })
    await until(async () => { try { return (await fetch(origin)).ok } catch { return false } }, 'app startup')
  }
  await startApp('openai')
  assert.equal((await request('/api/analyze', { log: 'ERROR postgres connection refused' }, 'POST', false)).status, 401)
  const registration = await request('/api/auth/register', { email: 'ce-test@example.invalid', password: 'test-only-password' })
  assert.equal(registration.status, 200)
  assert.equal((await registration.json()).verificationRequired, false)
  userId = (await pool.query("SELECT id FROM users WHERE email = 'ce-test@example.invalid'")).rows[0].id
  const login = await request('/api/auth/login', { email: 'ce-test@example.invalid', password: 'test-only-password' })
  assert.equal(login.status, 200)
  cookie = login.headers.get('set-cookie').split(';')[0]
  const claims = JSON.parse(Buffer.from(cookie.split('=')[1].split('.')[1], 'base64url'))
  assert.equal('password_hash' in claims, false)
  assert.equal('plan' in claims, false)
  const firstCookie = cookie
  assert.equal((await pool.query('SELECT token_hash FROM sessions WHERE user_id = $1', [userId])).rows[0].token_hash, hashToken(cookie.slice(cookie.indexOf('=') + 1)))
  assert.equal((await request('/api/auth/logout', {})).status, 200)
  cookie = firstCookie
  assert.equal((await request('/api/auth/sessions')).status, 401, 'Revoked session cannot be replayed')
  const loginAgain = await request('/api/auth/login', { email: 'ce-test@example.invalid', password: 'test-only-password' })
  assert.equal(loginAgain.status, 200)
  cookie = loginAgain.headers.get('set-cookie').split(';')[0]
  const activeCookie = cookie
  const invalidBody = await fetch(origin + '/api/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{invalid' })
  assert.equal(invalidBody.status, 401, 'Authenticate before JSON parsing')
  assert.equal((await fetch(origin + '/api/analyze', { method: 'POST', headers: { cookie, origin: 'https://untrusted.example.invalid', 'content-type': 'application/json' }, body: '{}' })).status, 403)
  assert.equal((await request('/api/analyze', { log: 12 })).status, 400)
  assert.equal((await request('/api/analyze?jobId=not-a-uuid')).status, 400)
  assert.equal((await request('/api/incidents/not-a-uuid')).status, 400)
  const headersCheck = await request('/dashboard')
  assert.equal(headersCheck.headers.get('x-frame-options'), 'DENY')
  assert.equal(headersCheck.headers.get('referrer-policy'), 'no-referrer')
  assert.ok(headersCheck.headers.get('content-security-policy').includes("'nonce-"))
  const htmlWithNonce = await headersCheck.text()
  assert.ok(/nonce="[^"]+"/.test(htmlWithNonce), 'Next hydration scripts must carry the CSP nonce')
  await startApp('openai', { REGISTRATION_MODE: 'closed' })
  assert.equal((await request('/api/auth/register', { email: 'closed@example.invalid', password: 'test-only-password' })).status, 403)
  await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [userId])
  const invite = await request('/api/admin/users', { email: 'invited@example.invalid', invite: true })
  assert.equal(invite.status, 200)
  const invitation = (await invite.json()).invitation
  assert.equal((await pool.query('SELECT token_hash FROM invitations WHERE email = $1', ['invited@example.invalid'])).rows[0].token_hash, hashToken(invitation))
  await startApp('openai', { REGISTRATION_MODE: 'invite' })
  assert.equal((await request('/api/auth/register', { email: 'invited@example.invalid', password: 'test-only-password' })).status, 403)
  assert.equal((await request('/api/auth/register', { email: 'other@example.invalid', password: 'test-only-password', invitation })).status, 403)
  const registrations = await Promise.all([0, 1].map(() => request('/api/auth/register', { email: 'invited@example.invalid', password: 'test-only-password', invitation })))
  assert.deepEqual(registrations.map(response => response.status).sort(), [200, 403])
  invitedUserId = (await pool.query("SELECT id FROM users WHERE email = 'invited@example.invalid'")).rows[0].id
  assert.equal((await request('/api/admin/users', { email: 'created@example.invalid', password: 'test-only-password' })).status, 200)
  adminCreatedUserId = (await pool.query("SELECT id FROM users WHERE email = 'created@example.invalid'")).rows[0].id
  await startApp('openai')
  cookie = activeCookie
  assert.equal((await request('/api/auth/forgot-password', { email: 'ce-test@example.invalid' })).status, 503)
  await pool.query("INSERT INTO usage_logs (user_id, action) SELECT $1, 'analyze' FROM generate_series(1, 10)", [userId])
  for (const provider of ['openai', 'claude']) {
    if (provider === 'claude') await startApp(provider)
    for (let index = 0; index < 3; index++) {
      const response = await request('/api/analyze', { title: `CE ${provider} ${index}`, log: 'ERROR postgres connection refused' })
      assert.equal(response.status, 202)
      const { jobId } = await response.json()
      const job = await until(async () => {
        const status = await (await request(`/api/analyze?jobId=${jobId}`)).json()
        if (status.status === 'failed') throw new Error('Manual analysis failed')
        return status.status === 'completed' ? status : false
      }, 'manual analysis')
      assert.ok(job.incidentId)
      assert.equal((await request(`/incidents/${job.incidentId}`)).status, 200)
      assert.equal((await request(`/api/incidents/${job.incidentId}`, { status: "investigating" }, "PATCH")).status, 200)
    }
  }
  await startApp('openai', { ANALYSIS_MAX_PER_USER_PER_HOUR: '1' })
  assert.equal((await request('/api/analyze', { log: 'ERROR postgres connection refused' })).status, 429)
  await startApp('claude')
  const incidentId = (await pool.query('SELECT id FROM incidents WHERE user_id = $1 LIMIT 1', [userId])).rows[0].id
  const share = await (await request(`/api/incidents/${incidentId}/share`, { days: 1 })).json()
  const sharedResponse = await fetch(share.url)
  assert.equal(sharedResponse.status, 200)
  assert.ok(sharedResponse.headers.get('x-robots-tag').includes('noindex'))
  assert.ok(sharedResponse.headers.get('cache-control').includes('no-store'))
  await request(`/api/incidents/${incidentId}/share`, undefined, 'DELETE')
  assert.equal((await fetch(share.url)).status, 404)
  // Another user's cookie must not reveal or mutate incidents, jobs or sessions.
  const guestLogin = await request('/api/auth/login', { email: 'invited@example.invalid', password: 'test-only-password' })
  const adminCookie = cookie
  cookie = guestLogin.headers.get('set-cookie').split(';')[0]
  assert.equal((await request(`/api/incidents/${incidentId}`, { status: 'resolved' }, 'PATCH')).status, 404)
  assert.equal((await request('/api/admin/users', { email: 'forbidden@example.invalid', password: 'test-only-password' })).status, 403)
  cookie = adminCookie
  for (const path of ['/dashboard', '/analyze', '/account', '/monitor', '/logs', '/privacy', '/terms']) {
    const response = await request(path)
    assert.equal(response.status, 200, path)
    const html = await response.text()
    assert.ok(!/Buy credits|Paddle|Free remaining|googletagmanager|support@loganalyzer/i.test(html), path)
  }
  for (const path of ['/pricing', '/buy-credits', '/refund-policy', '/api/paddle/checkout', '/api/paddle/webhook', '/api/paddle/verify', '/api/paddle/invoices/test']) assert.equal((await request(path)).status, 404, path)
  assert.equal((await request('/api/dashboard/stats')).status, 200)
  assert.equal((await request('/api/export-data', {})).status, 200)
  const sourceResponse = await request('/api/monitor/source', { name: 'Disposable server' })
  assert.equal(sourceResponse.status, 200)
  const { token } = await sourceResponse.json()
  const sourceId = (await pool.query('SELECT id FROM monitor_sources WHERE user_id = $1', [userId])).rows[0].id
  const batch = { batchId: randomUUID(), lines: ['ERROR postgres connection refused'] }
  const ingest = () => fetch(origin + '/api/monitor/ingest', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(batch) })
  assert.equal((await ingest()).status, 202)
  assert.equal((await (await ingest()).json()).duplicate, true)
  const group = (await pool.query("UPDATE monitor_groups SET window_start = NOW() - INTERVAL '10 minutes' WHERE source_id = $1 RETURNING id", [sourceId])).rows[0]
  failProvider = true
  worker = start(['--import', preload, 'scripts/monitor-worker.mjs'], { ...env, AI_PROVIDER: 'openai' })
  await until(async () => (await pool.query('SELECT error_message FROM monitor_groups WHERE id = $1', [group.id])).rows[0].error_message, 'failed job retry')
  failProvider = false
  await pool.query('UPDATE monitor_groups SET next_attempt_at = NOW() WHERE id = $1', [group.id])
  await until(async () => (await pool.query('SELECT email_skipped_at FROM monitor_groups WHERE id = $1', [group.id])).rows[0].email_skipped_at, 'monitoring without SMTP')
  assert.equal(emailCount, 0)
  await stop(worker)
  worker = start(['--import', preload, 'scripts/monitor-worker.mjs'], { ...env, AI_PROVIDER: 'claude', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtpPort), SMTP_SECURE: 'false', SMTP_FROM: 'ce@example.invalid' })
  for (let i = 0; i < 3; i++) {
    const queued = (await pool.query("INSERT INTO monitor_groups (source_id, user_id, window_start, log_text, event_count) VALUES ($1, $2, NOW() - ($3::int * INTERVAL '5 minutes'), 'ERROR postgres connection refused', 1) RETURNING id", [sourceId, userId, i + 4])).rows[0]
    const completed = await until(async () => {
      const row = (await pool.query('SELECT status, incident_id, email_sent_at, log_text FROM monitor_groups WHERE id = $1', [queued.id])).rows[0]
      return row.email_sent_at ? row : false
    }, 'monitoring report and email')
    assert.equal(completed.status, 'completed')
    assert.ok(completed.incident_id)
    assert.equal(completed.log_text, '')
  }
  assert.equal(emailCount, 3)
  assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM incidents WHERE user_id = $1', [userId])).rows[0].n, 10)
  assert.deepEqual([...providerKinds].sort(), ['claude', 'openai'])
  assert.ok(providerCalls >= 10)
  const collector = await request('/api/monitor/collector')
  assert.equal(collector.status, 200)
  assert.ok((await collector.text()).includes('def main():'))
  await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [userId])
  assert.equal((await request('/admin')).status, 200)
  assert.equal((await request('/admin/users')).status, 200)
  const rotated = await request('/api/monitor/source', { name: 'Rotated server' })
  assert.equal(rotated.status, 200)
  assert.equal((await ingest()).status, 401)
  await stop(worker)
  await startApp('claude', { REQUIRE_EMAIL_VERIFICATION: 'true', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtpPort), SMTP_SECURE: 'false', SMTP_FROM: 'ce@example.invalid' })
  const verifiedRegistration = await request('/api/auth/register', { email: 'ce-verified@example.invalid', password: 'test-only-password' })
  assert.equal(verifiedRegistration.status, 200)
  assert.equal((await verifiedRegistration.json()).verificationRequired, true)
  verifiedUserId = (await pool.query("SELECT id FROM users WHERE email = 'ce-verified@example.invalid'")).rows[0].id
  assert.equal((await request('/api/auth/login', { email: 'ce-verified@example.invalid', password: 'test-only-password' })).status, 403)
  const verificationToken = emails.at(-1).match(/token=([a-f0-9]{64})/)?.[1]
  assert.ok(verificationToken)
  const verified = await request(`/api/auth/verify-email?token=${verificationToken}`)
  assert.equal(verified.status, 307)
  assert.ok(verified.headers.get('location').endsWith('/login?verified=1'))
  assert.equal((await request('/api/auth/login', { email: 'ce-verified@example.invalid', password: 'test-only-password' })).status, 200)
  assert.equal((await request('/api/auth/forgot-password', { email: 'ce-verified@example.invalid' })).status, 200)
  const resetToken = emails.at(-1).match(/token=([a-f0-9]{64})/)?.[1]
  assert.ok(resetToken)
  const beforeReset = await request('/api/auth/login', { email: 'ce-verified@example.invalid', password: 'test-only-password' })
  const resetOldCookie = beforeReset.headers.get('set-cookie').split(';')[0]
  assert.equal((await request('/api/auth/reset-password', { token: resetToken, password: 'test-only-new-password' })).status, 200)
  assert.equal((await fetch(origin + '/api/auth/sessions', { headers: { cookie: resetOldCookie } })).status, 401)
  assert.equal((await request('/api/auth/reset-password', { token: resetToken, password: 'test-only-new-password' })).status, 400)

  assert.equal((await request('/api/auth/login', { email: 'ce-verified@example.invalid', password: 'test-only-new-password' })).status, 200)
  const { withTransaction } = { withTransaction: async work => { const client = await pool.connect(); try { await client.query('BEGIN'); const result = await work(client); await client.query('COMMIT'); return result } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() } } }
  const dbMock = { db: pool, query: (sql, values) => pool.query(sql, values), withTransaction }
  const requestHelpers = loadTs('src/lib/request.ts')
  const rate = () => loadTs('src/lib/rateLimit.ts', { '@/lib/db': dbMock, '../../scripts/security-cleanup.mjs': { cleanupSecurityRecords }, './request': requestHelpers })
  const attempts = await Promise.allSettled(Array.from({ length: 20 }, () => rate().consumeRateLimit(['test-concurrency-account'], 5, 900)))
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 5)
  await assert.rejects(() => rate().consumeRateLimit(['test-concurrency-account'], 5, 900), error => error.status === 429)
  const tokens = loadTs('src/lib/authTokens.ts', { '@/lib/db': dbMock })
  const resetTokens = await Promise.all([tokens.createAuthToken(userId, { tokenType: 'password_reset' }), tokens.createAuthToken(userId, { tokenType: 'password_reset' })])
  assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM auth_tokens WHERE user_id = $1 AND token_type = 'password_reset'", [userId])).rows[0].n, 1)
  const committedHash = (await pool.query("SELECT token_hash FROM auth_tokens WHERE user_id = $1 AND token_type = 'password_reset'", [userId])).rows[0].token_hash
  const committedToken = resetTokens.find(token => hashToken(token) === committedHash)
  await assert.rejects(() => tokens.consumeAuthToken(committedToken, 'password_reset', async () => { throw new Error('test-only-rollback') }))
  assert.equal(await tokens.consumeAuthToken(committedToken, 'password_reset', async () => 'consumed'), 'consumed')
  assert.equal(await tokens.consumeAuthToken(committedToken, 'password_reset', async () => 'replayed'), null)
  const reservations = Array.from({ length: 10 }, () => randomUUID())
  const admitted = await Promise.allSettled(reservations.map(id => withTransaction(client => reserveAnalysis(client, id, userId))))
  assert.equal(admitted.filter(result => result.status === 'fulfilled').length, 2, 'Concurrent instances must share admission slots')
  for (const id of reservations) await releaseAnalysis(pool, id)
  const beforeAuthLimit = process.env.AUTH_MAX_CONCURRENT
  process.env.AUTH_MAX_CONCURRENT = '2'
  let activeAuthentication = 0, peakAuthentication = 0
  await Promise.allSettled(Array.from({ length: 10 }, () => rate().withAuthSlot(async () => {
    activeAuthentication++; peakAuthentication = Math.max(peakAuthentication, activeAuthentication)
    await sleep(100); activeAuthentication--
  })))
  assert.equal(peakAuthentication, 2)
  if (beforeAuthLimit === undefined) delete process.env.AUTH_MAX_CONCURRENT
  else process.env.AUTH_MAX_CONCURRENT = beforeAuthLimit
  // Revoking all devices makes this session unusable immediately.
  const currentSessions = await (await request('/api/auth/sessions')).json()
  assert.ok(currentSessions.sessions.some(session => session.current))
  assert.equal((await request('/api/auth/sessions', { all: true }, 'DELETE')).status, 200)
  assert.equal((await request('/api/auth/sessions')).status, 401)
  // Exercise the non-interactive operator bootstrap without putting a password in argv.
  await pool.query("UPDATE users SET role = 'user' WHERE id = $1", [userId])
  const operator = (command, email, password) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/manage-users.mjs', command, '--email', email, '--password-stdin'], { env: process.env, stdio: ['pipe', 'pipe', 'pipe'] })
    child.stdout.on('data', () => {}); child.stderr.on('data', () => {})
    child.on('error', () => reject(new Error('Operator command failed to start')))
    child.on('exit', code => resolve(code))
    child.stdin.end(password)
  })
  assert.equal(await operator('bootstrap-admin', 'operator@example.invalid', 'test-only-operator-password'), 0)
  assert.notEqual(await operator('bootstrap-admin', 'second-operator@example.invalid', 'test-only-operator-password'), 0)
  assert.equal(await operator('create-user', 'operator-user@example.invalid', 'test-only-user-password'), 0)
  assert.notEqual(await operator('create-user', 'short@example.invalid', 'short'), 0)
  const operatorAdmin = (await pool.query("SELECT role FROM users WHERE email = 'operator@example.invalid'")).rows[0]
  assert.equal(operatorAdmin.role, 'admin')
  await pool.query("DELETE FROM users WHERE email IN ('operator@example.invalid', 'operator-user@example.invalid')")
  console.log('CE integration passed: upgrade/rollback/key rotation; revocable sessions; registration modes and invitations; cross-user protection; atomic rate limits and reset tokens; request validation/CSRF/CSP; optional analysis limits; both AI providers; monitoring and optional SMTP.')
} finally {
  for (const child of children) await stop(child)
  ai.closeAllConnections(); ai.close(); smtp.close()
  for (const id of [invitedUserId, adminCreatedUserId]) if (id) await pool.query('DELETE FROM users WHERE id = $1', [id])
  if (verifiedUserId) await pool.query('DELETE FROM users WHERE id = $1', [verifiedUserId])
  if (userId) await pool.query('DELETE FROM users WHERE id = $1', [userId])
  await pool.end()
}
