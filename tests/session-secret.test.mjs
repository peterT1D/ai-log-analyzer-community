import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import ts from 'typescript'

const code = ts.transpileModule(fs.readFileSync(new URL('../src/lib/sessionSecret.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const exports = {}
new Function('exports', code)(exports)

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
  const proxyCode = ts.transpileModule(fs.readFileSync(new URL('../src/proxy.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
  const proxyExports = {}
  let verified = false
  const mocks = {
    'next/server': { NextResponse: { redirect: url => ({ redirectedTo: url.pathname }), next: () => ({ passed: true }) } },
    jose: { jwtVerify: async () => { verified = true; return { payload: { sub: 'forged-user' } } } },
    '@/lib/sessionSecret': exports,
  }
  new Function('require', 'exports', proxyCode)(name => mocks[name], proxyExports)
  const previousEnv = process.env.NODE_ENV, previousSecret = process.env.SESSION_SECRET
  try {
    process.env.NODE_ENV = 'production'; delete process.env.SESSION_SECRET
    const request = { cookies: { get: () => ({ value: 'forged-token' }) }, nextUrl: { clone: () => ({ pathname: '/dashboard' }) } }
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
