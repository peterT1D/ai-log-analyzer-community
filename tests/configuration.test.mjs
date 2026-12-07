import test from 'node:test'
import assert from 'node:assert/strict'
import { configurationErrors } from '../scripts/check-config.mjs'
import { isEmailConfigured } from '../src/lib/smtp.mjs'

const valid = { ENCRYPTION_KEY: 'ab'.repeat(32), DATABASE_URL: 'postgresql://ce:test-only@postgres/ce', SESSION_SECRET: 'test-only-random-session-secret-32-bytes', APP_URL: 'http://localhost:3000', AI_PROVIDER: 'openai', OPENAI_API_KEY: 'test-only' }

test('minimal CE configuration needs no payment or SMTP credentials', () => {
  assert.deepEqual(configurationErrors(valid), [])
  assert.deepEqual(configurationErrors({ ...valid, AI_PROVIDER: 'claude', OPENAI_API_KEY: '', ANTHROPIC_API_KEY: 'test-only' }), [])
})

test('configuration rejects missing keys, placeholders, and unsafe origins without echoing values', () => {
  for (const changes of [{ SESSION_SECRET: 'replace-with-at-least-32-random-characters' }, { OPENAI_API_KEY: '' }, { APP_URL: 'http://logs.example.com' }, { APP_URL: 'https://user:test-only@example.com' }, { DATABASE_URL: 'invalid-private-value' }, { REQUIRE_EMAIL_VERIFICATION: 'yes' }]) {
    const errors = configurationErrors({ ...valid, ...changes })
    assert.ok(errors.length)
    assert.ok(!errors.join().includes('private'))
  }
})

test('verification requires email, with authenticated or unauthenticated relay support', () => {
  assert.ok(configurationErrors({ ...valid, REQUIRE_EMAIL_VERIFICATION: 'true' }).length)
  assert.deepEqual(configurationErrors({ ...valid, REQUIRE_EMAIL_VERIFICATION: 'true', SMTP_HOST: 'smtp.example.com', SMTP_FROM: 'ce@example.com' }), [])
  assert.ok(configurationErrors({ ...valid, SMTP_HOST: 'smtp.example.com', SMTP_USER: 'ce', SMTP_PASSWORD: '' }).length)
  const before = { ...process.env }
  try {
    for (const key of ['SMTP_HOST', 'SMTP_FROM', 'SMTP_USER', 'SMTP_PASSWORD']) delete process.env[key]
    assert.equal(isEmailConfigured(), false)
    process.env.SMTP_HOST = 'smtp.example.com'; process.env.SMTP_FROM = 'ce@example.com'
    assert.equal(isEmailConfigured(), true)
    process.env.SMTP_USER = 'ce'
    assert.equal(isEmailConfigured(), false)
  } finally { process.env = before }
})
