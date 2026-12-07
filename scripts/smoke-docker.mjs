import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'

const image = process.argv[2] || 'ai-log-analyzer-ce:ci'
const name = `ce-security-smoke-${randomBytes(8).toString('hex')}`
const env = { ...process.env, SESSION_SECRET: randomBytes(32).toString('hex'), ENCRYPTION_KEY: randomBytes(32).toString('hex'), DATABASE_URL: 'postgresql://ce:test-only-password@localhost/ce_smoke', APP_URL: 'http://localhost:3000', OPENAI_API_KEY: 'test-only-key' }
function docker(args, allowFailure = false) {
  const result = spawnSync('docker', args, { env, encoding: 'utf8' })
  if (!allowFailure && result.status !== 0) throw new Error('Docker smoke test command failed; credentials withheld')
  return result
}
try {
  docker(['run', '--detach', '--name', name, '--network', 'none', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '--env', 'SESSION_SECRET', '--env', 'ENCRYPTION_KEY', '--env', 'DATABASE_URL', '--env', 'APP_URL', '--env', 'OPENAI_API_KEY', image])
  let ready = false
  for (let attempt = 0; attempt < 30; attempt++) {
    const result = docker(['exec', name, 'node', '-e', `if (!process.getuid()) process.exit(1); fetch('http://127.0.0.1:3000/').then(async response => { if (!response.ok || !response.headers.get('content-security-policy') || !(await response.text()).includes('Log Analyzer')) process.exit(1) }).catch(() => process.exit(1))`], true)
    if (result.status === 0) { ready = true; break }
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  if (!ready) throw new Error('Production container did not become ready')
  console.log('Production image smoke test passed: non-root execution, startup validation, HTTP response and CSP; no network access or real credentials.')
} finally { docker(['rm', '--force', name], true) }
