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
let app, worker, userId, verifiedUserId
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
  const schema = await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8')
  await pool.query(schema)
  await pool.query(schema) // Idempotence on an existing CE installation.
  assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM users')).rows[0].n, 0, 'Test database must be empty')
  const columns = (await pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'users'")).rows.map(row => row.column_name)
  for (const column of ['plan', 'credit_balance', 'paddle_customer_id', 'paddle_subscription_id', 'paddle_status']) assert.ok(!columns.includes(column))
  assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_name IN ('credit_purchases', 'paddle_webhook_events')")).rows[0].n, 0)
  const aiPort = await listen(ai), smtpPort = await listen(smtp)
  const reservation = net.createServer()
  const appPort = await listen(reservation)
  await new Promise(resolve => reservation.close(resolve))
  const origin = `http://127.0.0.1:${appPort}`
  const env = { ...process.env, NODE_ENV: 'production', HOSTNAME: '127.0.0.1', PORT: String(appPort), APP_URL: origin,
    SESSION_SECRET: 'test-only-session-secret-with-more-than-32-bytes', OPENAI_API_KEY: 'test-only', ANTHROPIC_API_KEY: 'test-only',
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
  assert.equal((await request('/api/auth/reset-password', { token: resetToken, password: 'test-only-new-password' })).status, 200)
  assert.equal((await request('/api/auth/login', { email: 'ce-verified@example.invalid', password: 'test-only-new-password' })).status, 200)
  console.log('CE integration passed: clean/idempotent schema; password auth without SMTP; six manual analyses across both providers; dashboard/reports/admin/export; removed routes; collector download/ingest/deduplication/rotation; monitoring retry and four reports; optional SMTP delivery.')
} finally {
  for (const child of children) await stop(child)
  ai.closeAllConnections(); ai.close(); smtp.close()
  if (verifiedUserId) await pool.query('DELETE FROM users WHERE id = $1', [verifiedUserId])
  if (userId) await pool.query('DELETE FROM users WHERE id = $1', [userId])
  await pool.end()
}
