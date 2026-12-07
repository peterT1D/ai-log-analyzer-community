import { readdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import pg from 'pg'
import { decryptCredential, encryptCredential, secretValue } from '../src/lib/security.mjs'

// One transaction and advisory lock protect upgrades across concurrent instances.
export async function migrate(client) {
  await client.query('BEGIN')
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('ce-database-migrations'))")
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())')
    const directory = new URL('../database/migrations/', import.meta.url)
    const files = (await readdir(directory)).filter(name => /^\d+_.*\.sql$/.test(name)).sort()
    for (const name of files) {
      const sql = await readFile(new URL(name, directory), 'utf8')
      const checksum = createHash('sha256').update(sql).digest('hex')
      const applied = await client.query('SELECT checksum FROM schema_migrations WHERE name = $1', [name])
      if (applied.rowCount) {
        if (applied.rows[0].checksum !== checksum) throw new Error('An applied migration was modified; restore it before upgrading')
        continue
      }
      await client.query(sql)
      if (name === '0002_security.sql') await rotateCredentials(client)
      await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, checksum])
    }
    await client.query('COMMIT')
  } catch (error) { await client.query('ROLLBACK'); throw error }
}

// Run offline during key rotation; supports legacy plaintext only in this migration tool.
export async function rotateCredentials(client) {
  const rows = await client.query('SELECT id, webhook_url, webhook_secret, notification_url FROM users FOR UPDATE')
  for (const row of rows.rows) {
    const protect = value => value ? encryptCredential(value.startsWith('enc:v1:') ? decryptCredential(value) : value) : null
    await client.query('UPDATE users SET webhook_url = $1, webhook_secret = $2, notification_url = $3 WHERE id = $4', [protect(row.webhook_url), protect(row.webhook_secret), protect(row.notification_url), row.id])
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = new pg.Pool({ connectionString: secretValue('DATABASE_URL'), connectionTimeoutMillis: 10000 })
  let client
  try {
    client = await pool.connect()
    if (process.argv.includes('--rotate-credentials')) {
      await client.query('BEGIN')
      await client.query("SELECT pg_advisory_xact_lock(hashtext('ce-database-migrations'))")
      await rotateCredentials(client)
      await client.query('COMMIT')
    } else await migrate(client)
    console.log('Database migration completed. Credential values are never printed.')
  } catch { if (client) await client.query('ROLLBACK').catch(() => {}); console.error('Migration failed; no changes committed. Check database access, migration checksums, and encryption keys.'); process.exitCode = 1 }
  finally { client?.release(); await pool.end() }
}
