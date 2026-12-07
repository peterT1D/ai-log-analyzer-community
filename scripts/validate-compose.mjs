import { spawnSync } from 'node:child_process'
// A deliberately synthetic environment prevents validation from printing secrets.
const env = { PATH: process.env.PATH, HOME: process.env.HOME, POSTGRES_DB: 'ce_test', POSTGRES_USER: 'ce_test', POSTGRES_PASSWORD: 'test-only-password', DATABASE_URL: 'postgresql://ce_test:test-only-password@postgres/ce_test', ENV_FILE: '.env.example' }
for (const file of ['docker-compose.yml', 'docker-compose.development.yml']) {
  const result = spawnSync('docker', ['compose', '--file', file, '--env-file', '.env.example', 'config', '--quiet'], { env, stdio: 'pipe' })
  if (result.status !== 0) { console.error(`${file}: validation failed; inspect configuration locally.`); process.exitCode = 1 }
  else console.log(`${file}: configuration is valid.`)
}
