import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'
import ts from 'typescript'

const require = createRequire(import.meta.url)
function load(mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(new URL('../src/lib/outbound.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText
  const exports = {}
  new Function('require', 'exports', code)(name => name === 'server-only' ? {} : name in mocks ? mocks[name] : require(name), exports)
  return exports
}

test('rejects private, metadata, mapped, and special IP ranges', () => {
  const { isPublicAddress, parseOutboundUrl } = load()
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.2', '169.254.169.254', '100.64.1.1', '0.0.0.0', '224.0.0.1', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '64:ff9b::a00:1', '2002:7f00:1::', '2001:db8::1', '3fff::1']) assert.equal(isPublicAddress(ip), false, ip)
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) assert.equal(isPublicAddress(ip), true, ip)
  for (const url of ['http://127.0.0.1/', 'https://localhost/', 'http://[::1]/', 'http://0x7f000001/', 'https://metadata.google.internal/', 'https://user:test-only@example.com/', 'file:///etc/passwd']) assert.equal(parseOutboundUrl(url), null, url)
  assert.ok(parseOutboundUrl('https://example.com/hook'))
  assert.equal(parseOutboundUrl('http://example.com/hook', true), null)
})

test('rejects private and mixed DNS answers', async () => {
  const { resolvePublicAddress } = load()
  await assert.rejects(resolvePublicAddress('example.com', async () => [{ address: '169.254.169.254', family: 4 }]), /public IP/)
  await assert.rejects(resolvePublicAddress('example.com', async () => [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.2', family: 4 }]), /public IP/)
  await assert.rejects(resolvePublicAddress('example.com', async () => []), /public IP/)
  assert.equal((await resolvePublicAddress('example.com', async () => [{ address: '8.8.8.8', family: 4 }])).address, '8.8.8.8')
})

test('pins DNS resolution and returns redirects without following them', async () => {
  let lookups = 0, requests = 0, pinned
  const request = (url, options, handler) => {
    requests++
    assert.equal(url.hostname, 'example.com')
    options.lookup('example.com', {}, (err, address, family) => { assert.equal(err, null); pinned = { address, family } })
    const req = new EventEmitter()
    req.end = () => {
      const response = new EventEmitter()
      response.statusCode = 302
      response.resume = () => queueMicrotask(() => response.emit('end'))
      queueMicrotask(() => handler(response))
    }
    return req
  }
  const { postPublicWebhook } = load({
    'node:dns/promises': { lookup: async () => { lookups++; return [{ address: '8.8.8.8', family: 4 }] } },
    'node:https': { request }, 'node:http': { request },
  })
  assert.equal(await postPublicWebhook('https://example.com/hook', {}, '{}'), 302)
  assert.equal(lookups, 1); assert.equal(requests, 1)
  assert.deepEqual(pinned, { address: '8.8.8.8', family: 4 })
})
