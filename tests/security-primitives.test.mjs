import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { encryptCredential, decryptCredential, passwordError, secretValue, htmlEscape } from '../src/lib/security.mjs'
import { sanitizeLog } from '../src/lib/redaction.mjs'
import { loadTs } from './helpers/load-ts.mjs'
const { readJson } = loadTs('src/lib/request.ts')

test('credentials are authenticated, randomized and recoverable during key rotation', () => {
  const before = { ...process.env }
  try {
    process.env.ENCRYPTION_KEY = 'ab'.repeat(32)
    const value = 'https://example.invalid/test-only-private-path'
    const encrypted = encryptCredential(value)
    assert.notEqual(encrypted, encryptCredential(value))
    assert.ok(!encrypted.includes(value))
    assert.equal(decryptCredential(encrypted), value)
    assert.throws(() => decryptCredential(value), /migration/)
    const parts = encrypted.split(':'); parts[3] = Buffer.alloc(16).toString('base64url')
    assert.throws(() => decryptCredential(parts.join(':')), /decrypt/)
    process.env.ENCRYPTION_KEY = 'cd'.repeat(32)
    assert.throws(() => decryptCredential(encrypted))
    process.env.ENCRYPTION_KEY_PREVIOUS = 'ab'.repeat(32)
    assert.equal(decryptCredential(encrypted), value)
    const rotated = encryptCredential(decryptCredential(encrypted))
    delete process.env.ENCRYPTION_KEY_PREVIOUS
    assert.equal(decryptCredential(rotated), value)
  } finally { process.env = before }
})

test('new passwords cannot be silently truncated by bcrypt', () => {
  assert.ok(passwordError('short-password'))
  assert.equal(passwordError('test-only-password'), null)
  assert.equal(passwordError('x'.repeat(72)), null)
  assert.ok(passwordError('x'.repeat(73)))
  assert.equal(passwordError('é'.repeat(36)), null)
  assert.ok(passwordError('é'.repeat(37)))
})

test('file secrets cannot accidentally override inline secrets', () => {
  const root = mkdtempSync(join(tmpdir(), 'ce-secret-test-'))
  try {
    const file = join(root, 'test-secret')
    writeFileSync(file, 'test-only-private-value\n', { mode: 0o600 })
    assert.equal(secretValue('VALUE', { VALUE_FILE: file }), 'test-only-private-value')
    assert.throws(() => secretValue('VALUE', { VALUE_FILE: file, VALUE: 'other' }), /not both/)
    assert.ok(!htmlEscape('<img src=x onerror="test">').includes('<img'))
  } finally { rmSync(root, { recursive: true }) }
})

test('request reader bounds streamed bodies without Content-Length and cancels early', async () => {
  let cancelled = false
  const body = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('x'.repeat(100))); }, cancel() { cancelled = true } })
  const request = new Request('http://localhost', { method: 'POST', headers: { 'content-type': 'application/json' }, body, duplex: 'half' })
  await assert.rejects(() => readJson(request, z.object({}), 50), error => error.status === 413)
  assert.equal(cancelled, true)
  await assert.rejects(() => readJson(new Request('http://localhost', { method: 'POST', body: 'bad' }), z.object({})), error => error.status === 415)
  await assert.rejects(() => readJson(new Request('http://localhost', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad' }), z.object({})), error => error.status === 400)
})

test('redaction removes structured credentials while preserving diagnostic timestamps', () => {
  const specimens = [
    ['{"password":"test-only secret with spaces","error":"failed"}', 'test-only secret with spaces'],
    ['Cookie: sid=test-only-session; auth=test-only-token', 'test-only-session'],
    ['Authorization: Bearer test-only-token-with-symbols/+=', 'test-only-token'],
    ['database=postgresql://test:test-only-password@db.example.invalid/private', 'test-only-password'],
    ['api_key=test-only-sensitive-value', 'test-only-sensitive-value'],
    ['{"aws_secret_access_key":"test-only-sensitive-value"}', 'test-only-sensitive-value'],
    ['webhook_url=https://hooks.example.invalid/test-only-private-path', 'test-only-private-path'],
    ['session_id=test-only-sensitive-value', 'test-only-sensitive-value'],
    ['ERROR user@example.invalid 192.0.2.2 2001:db8::1', 'user@example.invalid'],
    ['ERROR private key\n-----BEGIN ' + 'PRIVATE KEY-----\ntest-only-material\n-----END PRIVATE KEY-----', 'test-only-material'],
  ]
  for (const [input, sensitive] of specimens) {
    assert.ok(!sanitizeLog(input).includes(sensitive))
    assert.equal(sanitizeLog(sanitizeLog(input)), sanitizeLog(input), 'Redaction must be idempotent')
  }
  assert.equal(sanitizeLog('2026-12-07T12:34:56Z ERROR connection refused'), '2026-12-07T12:34:56Z ERROR connection refused')
  assert.equal(sanitizeLog('ERROR 2001:db8::1'), 'ERROR [IPV6]')
  assert.equal(sanitizeLog('ERROR 192.0.2.2', 'subnet'), 'ERROR 192.0.2.0')
  assert.equal(sanitizeLog('ERROR 192.0.2.2', 'none'), 'ERROR 192.0.2.2')
})

test('client-supplied forwarding headers are ignored unless proxy trust is explicit', () => {
  const before = { ...process.env }
  const { clientAddress } = loadTs('src/lib/rateLimit.ts', { '@/lib/db': {}, '../../scripts/security-cleanup.mjs': {}, './request': {} })
  try {
    delete process.env.TRUST_PROXY_HEADERS
    const request = new Request('http://localhost', { headers: { 'x-forwarded-for': '192.0.2.1, 198.51.100.2' } })
    assert.equal(clientAddress(request), 'untrusted')
    process.env.TRUST_PROXY_HEADERS = 'true'; process.env.TRUSTED_PROXY_HOPS = '1'
    assert.equal(clientAddress(request), '198.51.100.2')
    process.env.TRUSTED_PROXY_HOPS = '2'
    assert.equal(clientAddress(request), '192.0.2.1')
    assert.equal(clientAddress(new Request('http://localhost', { headers: { 'x-forwarded-for': 'untrusted' } })), 'untrusted')
  } finally { process.env = before }
})
