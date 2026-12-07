import { createRequire } from 'node:module'
import fs from 'node:fs'
import ts from 'typescript'
import * as security from '../../src/lib/security.mjs'
import * as redaction from '../../src/lib/redaction.mjs'

const require = createRequire(import.meta.url)
export function loadTs(path, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(new URL('../../' + path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText
  const exports = {}
  const base = { './security.mjs': security, '@/lib/security.mjs': security, '@/lib/sanitizeLog': redaction }
  new Function('require', 'exports', code)(name => name in mocks ? mocks[name] : name in base ? base[name] : name === '@/lib/request' ? loadTs('src/lib/request.ts') : require(name), exports)
  return exports
}
