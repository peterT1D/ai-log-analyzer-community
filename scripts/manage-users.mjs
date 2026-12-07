import pg from 'pg'
import { hash } from 'bcryptjs'
import { randomBytes } from 'node:crypto'
import { hashToken, passwordError, secretValue } from '../src/lib/security.mjs'

const command = process.argv[2]
const email = process.argv[process.argv.indexOf('--email') + 1]?.trim().toLowerCase()
if (!['bootstrap-admin', 'create-user', 'invite-user'].includes(command) || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
  console.error('Usage: node scripts/manage-users.mjs bootstrap-admin|create-user|invite-user --email EMAIL [--password-stdin]')
  process.exit(1)
}
let passwordHash
if (command !== 'invite-user') {
  if (!process.argv.includes('--password-stdin') || process.stdin.isTTY) { console.error('Supply the password over stdin using --password-stdin; never put passwords in arguments.'); process.exit(1) }
  let input = ''
  for await (const chunk of process.stdin) { input += chunk; if (Buffer.byteLength(input) > 1024) { console.error('Password input too large'); process.exit(1) } }
  const password = input.replace(/\r?\n$/, '')
  const error = passwordError(password)
  if (error) { console.error(error); process.exit(1) }
  passwordHash = await hash(password, 12)
}
const pool = new pg.Pool({ connectionString: secretValue('DATABASE_URL'), connectionTimeoutMillis: 10000 })
let client
try {
  client = await pool.connect()
  await client.query('BEGIN')
  await client.query("SELECT pg_advisory_xact_lock(hashtext('ce-initial-administrator'))")
  const admins = await client.query("SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1")
  if (command === 'bootstrap-admin' && admins.rowCount) throw new Error('Already initialized')
  if (command !== 'bootstrap-admin' && !admins.rowCount) throw new Error('Bootstrap required')
  if (command === 'invite-user') {
    const token = randomBytes(32).toString('hex')
    await client.query("INSERT INTO invitations (email, token_hash, created_by, expires_at) VALUES ($1, $2, $3, NOW() + INTERVAL '2 days')", [email, hashToken(token), admins.rows[0].id])
    await client.query("INSERT INTO audit_logs (user_id, action) VALUES ($1, 'invite_user')", [admins.rows[0].id])
    await client.query('COMMIT')
    console.log('One-time invitation (expires in 48 hours; share privately):')
    console.log(token)
  } else {
    const user = await client.query('INSERT INTO users (email, password_hash, role, email_verified_at) VALUES ($1, $2, $3, NOW()) RETURNING id', [email, passwordHash, command === 'bootstrap-admin' ? 'admin' : 'user'])
    await client.query('INSERT INTO profiles (id) VALUES ($1)', [user.rows[0].id])
    await client.query("INSERT INTO audit_logs (user_id, action) VALUES ($1, 'operator_create_user')", [user.rows[0].id])
    await client.query('COMMIT')
    console.log('Account created. Password was not logged.')
  }
} catch { if (client) await client.query('ROLLBACK'); console.error('Account operation failed. Check migrations, email uniqueness, and whether an administrator already exists.'); process.exitCode = 1 }
finally { client?.release(); await pool.end() }
