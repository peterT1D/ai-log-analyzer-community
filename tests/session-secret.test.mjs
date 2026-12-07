import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from './helpers/load-ts.mjs'
import { randomBytes } from 'node:crypto'

const exports = loadTs('src/lib/sessionSecret.ts')

test('all environments require an explicit non-placeholder session secret', () => {
  const previousEnv = process.env.NODE_ENV, previousSecret = process.env.SESSION_SECRET
  try {
    for (const environment of ['production', 'development', 'test']) {
      process.env.NODE_ENV = environment
      for (const secret of [undefined, '', 'short', ' '.repeat(32), 'development-only-change-me', 'replace-with-at-least-32-random-characters', 'your-' + 'a'.repeat(32)]) {
        if (secret === undefined) delete process.env.SESSION_SECRET
        else process.env.SESSION_SECRET = secret
        assert.throws(() => exports.getSessionSecret(), /SESSION_SECRET/)
      }
      process.env.SESSION_SECRET = 'a'.repeat(32)
      assert.equal(exports.getSessionSecret().length, 32)
    }
  } finally {
    if (previousEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousEnv
    if (previousSecret === undefined) delete process.env.SESSION_SECRET
    else process.env.SESSION_SECRET = previousSecret
  }
})

test('proxy rejects a token when the production secret is absent', async () => {
  let verified = false
  const mocks = {
    'next/server': { NextResponse: { redirect: url => ({ redirectedTo: url.pathname }), next: () => ({ passed: true }) } },
    jose: { jwtVerify: async () => { verified = true; return { payload: { sub: 'forged-user' } } } },
    '@/lib/sessionSecret': exports,
    'node:crypto': { randomBytes },
  }
  const proxyExports = loadTs('src/proxy.ts', mocks)
  const previousEnv = process.env.NODE_ENV, previousSecret = process.env.SESSION_SECRET
  try {
    process.env.NODE_ENV = 'production'; delete process.env.SESSION_SECRET
    const request = { method: 'GET', headers: new Headers(), cookies: { get: () => ({ value: 'forged-token' }) }, nextUrl: { pathname: '/dashboard' } }
    const result = await proxyExports.proxy(request)
    assert.equal(result.redirectedTo, '/login')
    assert.equal(verified, false)
  } finally {
    if (previousEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previousEnv
    if (previousSecret === undefined) delete process.env.SESSION_SECRET
    else process.env.SESSION_SECRET = previousSecret
  }
})
