import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'

const require = createRequire(import.meta.url)
function load(path, mocks = {}) {
  const source = fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const exports = {}
  const mockedRequire = name => name in mocks ? mocks[name] : require(name)
  new Function('require', 'exports', code)(mockedRequire, exports)
  return exports
}
const responseMock = { NextResponse: { json: (body, options) => Response.json(body, options) } }
const authenticated = { getCurrentUser: async () => ({ id: 'user-1' }) }
const request = body => new Request('http://localhost/api', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

test('saved notification URLs stay server-side and can be retained', async () => {
  const secret = 'https://example.com/private-token'
  let provider = 'slack', storedUrl = secret, enabled = false
  const query = async (sql, args) => {
    if (sql.startsWith('SELECT notification_provider')) return { rows: [{ notification_provider: provider, notification_url: storedUrl, notification_enabled: enabled }] }
    if (sql.includes('UPDATE users SET notification_provider')) {
      if (!args[1] && (!storedUrl || provider !== args[0])) return { rowCount: 0 }
      provider = args[0]; storedUrl = args[1] || storedUrl; enabled = args[2]
      return { rowCount: 1 }
    }
    throw new Error('Unexpected query')
  }
  const route = load('src/app/api/integrations/notifications/route.ts', { 'next/server': responseMock, '@/lib/auth': authenticated, '@/lib/db': { query }, '@/lib/email': {}, '@/lib/webhook': {}, '@/lib/outbound': { parseOutboundUrl: url => new URL(url) } })
  const result = await route.GET()
  assert.equal(result.headers.get('cache-control'), 'private, no-store')
  assert.equal(JSON.stringify(await result.json()).includes(secret), false)
  const payload = { provider: 'slack', url: '', enabled: true, minSeverity: 'high' }
  assert.equal((await route.PUT(request(payload))).status, 200)
  assert.equal(storedUrl, secret); assert.equal(enabled, true)
  assert.equal((await route.PUT(request({ ...payload, provider: 'teams' }))).status, 400)
  assert.equal(storedUrl, secret)
  assert.equal((await route.PUT(request({ ...payload, provider: 'teams', url: 'https://example.com/new-private-token' }))).status, 200)
})

test('saved webhook URL is hidden and retained when updating settings', async () => {
  const secretUrl = 'https://example.com/private-token'
  const signingSecret = 'private-signing-secret'
  let storedUrl = secretUrl
  const query = async (sql, args) => {
    if (sql.startsWith('SELECT webhook_url')) return { rows: [{ webhook_url: storedUrl, webhook_secret: signingSecret, webhook_enabled: true }] }
    if (sql.startsWith('SELECT webhook_secret')) return { rows: [{ webhook_url: storedUrl, webhook_secret: signingSecret }] }
    if (sql.startsWith('UPDATE users')) { storedUrl = args[0] || storedUrl; return { rowCount: 1 } }
    throw new Error('Unexpected query')
  }
  const route = load('src/app/api/integrations/webhook/route.ts', { 'next/server': responseMock, '@/lib/auth': authenticated, '@/lib/db': { query }, '@/lib/webhook': {}, '@/lib/outbound': { parseOutboundUrl: url => new URL(url) } })
  const result = await route.GET()
  assert.equal(JSON.stringify(await result.json()).includes(secretUrl), false)
  const saved = await route.PUT(request({ url: '', enabled: false }))
  assert.equal(saved.status, 200); assert.equal(storedUrl, secretUrl)
  assert.equal(JSON.stringify(await saved.json()).includes(signingSecret), false)
})

test('unexpected error messages do not reach users', () => {
  const { analysisErrorMessage } = load('src/lib/analysisErrors.ts')
  assert.equal(analysisErrorMessage('Log too large (max 20 MB)'), 'Log too large (max 20 MB)')
  assert.equal(analysisErrorMessage('sensitive-provider-key'), 'Analysis is temporarily unavailable. Please try again later.')
})
